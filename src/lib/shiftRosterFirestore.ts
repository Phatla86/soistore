import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, logFirestoreError, OperationType } from './firebase';
import {
  getIsoWeekStart,
  type RosterLeaveRequest,
  type RosterLeaveStatus,
  type WeeklyShiftRosterDoc,
} from '../utils/shiftRoster';

const SHIFT_ROSTERS_COLLECTION = 'shiftRosters';
const LEAVE_REQUESTS_COLLECTION = 'leaveRequests';

function stripUndefinedDeep<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }
  return val;
}

function sanitizeDocId(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || fallback;
}

function toIsoString(raw: unknown): string {
  if (typeof raw === 'string' && raw.trim()) return raw;
  if (raw && typeof raw === 'object') {
    const maybe = raw as { toDate?: () => Date; toMillis?: () => number; seconds?: number };
    if (typeof maybe.toDate === 'function') return maybe.toDate().toISOString();
    if (typeof maybe.toMillis === 'function') return new Date(maybe.toMillis()).toISOString();
    if (typeof maybe.seconds === 'number') return new Date(maybe.seconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

export async function loadWeeklyShiftRoster(
  weekStart: string,
): Promise<WeeklyShiftRosterDoc | null> {
  const weekId = getIsoWeekStart(weekStart);
  const path = `${SHIFT_ROSTERS_COLLECTION}/${weekId}`;
  try {
    const snap = await getDoc(doc(db, SHIFT_ROSTERS_COLLECTION, weekId));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      weekStart: weekId,
      assignments:
        data.assignments && typeof data.assignments === 'object'
          ? (data.assignments as WeeklyShiftRosterDoc['assignments'])
          : {},
      updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
      updatedAt: toIsoString(data.updatedAt),
    };
  } catch (err) {
    logFirestoreError(err, OperationType.GET, path);
    throw err;
  }
}

export async function saveWeeklyShiftRoster(
  roster: WeeklyShiftRosterDoc,
  updatedBy: string,
): Promise<void> {
  const weekId = getIsoWeekStart(roster.weekStart);
  const path = `${SHIFT_ROSTERS_COLLECTION}/${weekId}`;
  const payload = stripUndefinedDeep({
    weekStart: weekId,
    assignments: roster.assignments,
    updatedBy: updatedBy.trim().slice(0, 80) || 'Manager',
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, SHIFT_ROSTERS_COLLECTION, weekId), payload);
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

export async function listLeaveRequests(maxCount = 120): Promise<RosterLeaveRequest[]> {
  try {
    const q = query(
      collection(db, LEAVE_REQUESTS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(200, maxCount))),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        employeeId: typeof data.employeeId === 'string' ? data.employeeId : '',
        employeeName: typeof data.employeeName === 'string' ? data.employeeName : '',
        employeeEmail: typeof data.employeeEmail === 'string' ? data.employeeEmail : '',
        type: data.type === 'swap' ? 'swap' : 'leave',
        date: typeof data.date === 'string' ? data.date : '',
        shift:
          data.shift === 'morning' ||
          data.shift === 'afternoon' ||
          data.shift === 'full' ||
          data.shift === 'off'
            ? data.shift
            : 'morning',
        ...(typeof data.swapWithEmployeeId === 'string'
          ? { swapWithEmployeeId: data.swapWithEmployeeId }
          : {}),
        ...(typeof data.swapWithEmployeeName === 'string'
          ? { swapWithEmployeeName: data.swapWithEmployeeName }
          : {}),
        reason: typeof data.reason === 'string' ? data.reason : '',
        status:
          data.status === 'approved' || data.status === 'rejected'
            ? data.status
            : 'pending',
        ...(typeof data.reviewedBy === 'string' ? { reviewedBy: data.reviewedBy } : {}),
        ...(data.reviewedAt ? { reviewedAt: toIsoString(data.reviewedAt) } : {}),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, LEAVE_REQUESTS_COLLECTION);
    throw err;
  }
}

export async function createLeaveRequestDoc(
  request: Omit<RosterLeaveRequest, 'createdAt' | 'updatedAt' | 'status'>,
): Promise<RosterLeaveRequest> {
  const id = sanitizeDocId(request.id, `lv-${Date.now()}`);
  const path = `${LEAVE_REQUESTS_COLLECTION}/${id}`;
  const nowIso = new Date().toISOString();
  const payload = stripUndefinedDeep({
    id,
    employeeId: request.employeeId.trim().slice(0, 128),
    employeeName: request.employeeName.trim().slice(0, 80),
    employeeEmail: request.employeeEmail.trim().toLowerCase().slice(0, 160),
    type: request.type === 'swap' ? 'swap' : 'leave',
    date: request.date.trim().slice(0, 10),
    shift: request.shift,
    swapWithEmployeeId: request.swapWithEmployeeId?.trim().slice(0, 128),
    swapWithEmployeeName: request.swapWithEmployeeName?.trim().slice(0, 80),
    reason: request.reason.trim().slice(0, 400),
    status: 'pending' as RosterLeaveStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, LEAVE_REQUESTS_COLLECTION, id), payload);
    return {
      ...request,
      id,
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    logFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

export async function decideLeaveRequestDoc(
  requestId: string,
  status: 'approved' | 'rejected',
  reviewerName: string,
): Promise<void> {
  const id = sanitizeDocId(requestId, '');
  if (!id) throw new Error('Invalid leave request id.');
  const path = `${LEAVE_REQUESTS_COLLECTION}/${id}`;
  try {
    await updateDoc(doc(db, LEAVE_REQUESTS_COLLECTION, id), {
      status,
      reviewedBy: reviewerName.trim().slice(0, 80) || 'Manager',
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}
