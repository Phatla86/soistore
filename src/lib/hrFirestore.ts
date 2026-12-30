import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, logFirestoreError, OperationType } from './firebase';
import {
  HR_WORKFORCE_CLOUD_SECTIONS,
  HR_WORKFORCE_LIST_SECTIONS,
  isHrSeedRecordId,
  mergeHrWorkforceSectionItems,
  type EmployeeCompProfile,
  type HrWorkforceState,
} from '../utils/hrWorkforce';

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

const BOOTSTRAP_ADMIN_EMAIL = 'phatla1456@gmail.com';
const HR_CLOUD_BOOTSTRAP_FLAG = 'soi_hr_cloud_bootstrapped_v1';

export function isDemoSeedEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith('@soistudio.vn');
}

export async function hashHrEmailKey(email: string): Promise<string> {
  const clean = email.trim().toLowerCase();
  const data = new TextEncoder().encode(clean);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function clamp(n: unknown, fallback: number, min: number, max: number): number {
  const num = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function sanitizeId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `emp-${Date.now()}`;
}

function normalizeSections(raw: unknown): string[] {
  if (!Array.isArray(raw)) return ['hr'];
  const out = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      out.add(item.trim().slice(0, 40));
    }
  }
  out.add('hr');
  return Array.from(out).slice(0, 25);
}

function buildEmployeeFirestoreFields(emp: EmployeeCompProfile, emailHash: string) {
  const email = emp.email.trim().toLowerCase().slice(0, 160);
  const kpiRole = emp.kpiRole === 'warehouse' || emp.kpiRole === 'cskh' || emp.kpiRole === 'manager'
    ? emp.kpiRole
    : 'warehouse';
  const position =
    emp.position === 'cashier' ||
    emp.position === 'packer' ||
    emp.position === 'support' ||
    emp.position === 'manager'
      ? emp.position
      : 'cashier';
  const roleTitle = emp.roleTitle === 'owner' || emp.roleTitle === 'manager' || emp.roleTitle === 'staff'
    ? emp.roleTitle
    : 'staff';

  const base: Record<string, unknown> = {
    emailHash,
    id: sanitizeId(emp.id || `emp-${Date.now()}`),
    email,
    fullName: (emp.fullName || email.split('@')[0] || 'Nhân viên').trim().slice(0, 80),
    kpiRole,
    position,
    roleTitle,
    allowedSections: normalizeSections(emp.allowedSections),
    baseMonthlySalary: Math.round(clamp(emp.baseMonthlySalary, 8_000_000, 0, 100_000_000)),
    hourlyRate: Math.round(clamp(emp.hourlyRate, 40_000, 0, 1_000_000)),
    mealAllowancePerDay: Math.round(clamp(emp.mealAllowancePerDay, 35_000, 0, 500_000)),
    overtimeMultiplier: clamp(emp.overtimeMultiplier, 1.5, 1, 5),
    latePenaltyPerMinute: Math.round(clamp(emp.latePenaltyPerMinute, 2_000, 0, 100_000)),
    salesCommissionPct: clamp(emp.salesCommissionPct, 1, 0, 30),
    gradeLevel: Math.round(clamp(emp.gradeLevel, 1, 1, 5)),
    active: emp.active !== false,
  };

  if (typeof emp.uid === 'string' && emp.uid.trim()) {
    base.uid = emp.uid.trim().slice(0, 128);
  }
  if (typeof emp.lastLinkedAt === 'string' && emp.lastLinkedAt.trim()) {
    base.lastLinkedAt = emp.lastLinkedAt.trim().slice(0, 40);
  }
  return base;
}

function fromFirestoreDoc(data: Record<string, unknown>): EmployeeCompProfile | null {
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const id = typeof data.id === 'string' ? data.id.trim() : '';
  if (!email || !id) return null;
  const kpiRole = data.kpiRole === 'warehouse' || data.kpiRole === 'cskh' || data.kpiRole === 'manager'
    ? data.kpiRole
    : 'warehouse';
  const position =
    data.position === 'cashier' ||
    data.position === 'packer' ||
    data.position === 'support' ||
    data.position === 'manager'
      ? data.position
      : 'cashier';
  const roleTitle = data.roleTitle === 'owner' || data.roleTitle === 'manager' || data.roleTitle === 'staff'
    ? data.roleTitle
    : 'staff';

  return {
    id,
    email,
    uid: typeof data.uid === 'string' && data.uid.trim() ? data.uid.trim() : undefined,
    fullName: typeof data.fullName === 'string' && data.fullName.trim() ? data.fullName.trim() : email.split('@')[0],
    kpiRole,
    position,
    roleTitle,
    allowedSections: normalizeSections(data.allowedSections),
    lastLinkedAt: typeof data.lastLinkedAt === 'string' && data.lastLinkedAt.trim() ? data.lastLinkedAt.trim() : undefined,
    baseMonthlySalary: Math.round(clamp(data.baseMonthlySalary, 8_000_000, 0, 100_000_000)),
    hourlyRate: Math.round(clamp(data.hourlyRate, 40_000, 0, 1_000_000)),
    mealAllowancePerDay: Math.round(clamp(data.mealAllowancePerDay, 35_000, 0, 500_000)),
    overtimeMultiplier: clamp(data.overtimeMultiplier, 1.5, 1, 5),
    latePenaltyPerMinute: Math.round(clamp(data.latePenaltyPerMinute, 2_000, 0, 100_000)),
    salesCommissionPct: clamp(data.salesCommissionPct, 1, 0, 30),
    gradeLevel: Math.round(clamp(data.gradeLevel, 1, 1, 5)),
    active: data.active !== false,
  };
}

export async function listHrEmployeesFromFirestore(): Promise<EmployeeCompProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'hrEmployees'), limit(100)));
    const list: EmployeeCompProfile[] = [];
    snap.forEach((docSnap) => {
      const parsed = fromFirestoreDoc(docSnap.data() as Record<string, unknown>);
      if (parsed) list.push(parsed);
    });
    return list;
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, 'hrEmployees');
    throw err;
  }
}

export async function upsertHrEmployeeToFirestore(
  emp: EmployeeCompProfile,
  previousEmail?: string,
): Promise<void> {
  const email = emp.email.trim().toLowerCase();
  if (!email || email === BOOTSTRAP_ADMIN_EMAIL) return;

  const emailHash = await hashHrEmailKey(email);
  const fields = buildEmployeeFirestoreFields(emp, emailHash);

  if (previousEmail && previousEmail.trim().toLowerCase() !== email) {
    try {
      await deleteHrEmployeeFromFirestore(previousEmail);
    } catch {
      // non-fatal if old doc didn't exist
    }
  }

  const ref = doc(db, 'hrEmployees', emailHash);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const mutable: Record<string, unknown> = {
        fullName: fields.fullName,
        kpiRole: fields.kpiRole,
        position: fields.position,
        roleTitle: fields.roleTitle,
        allowedSections: fields.allowedSections,
        baseMonthlySalary: fields.baseMonthlySalary,
        hourlyRate: fields.hourlyRate,
        mealAllowancePerDay: fields.mealAllowancePerDay,
        overtimeMultiplier: fields.overtimeMultiplier,
        latePenaltyPerMinute: fields.latePenaltyPerMinute,
        salesCommissionPct: fields.salesCommissionPct,
        gradeLevel: fields.gradeLevel,
        active: fields.active,
        updatedAt: serverTimestamp(),
      };
      if (fields.uid) mutable.uid = fields.uid;
      if (fields.lastLinkedAt) mutable.lastLinkedAt = fields.lastLinkedAt;
      await updateDoc(ref, mutable);
    } else {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, `hrEmployees/${emailHash}`);
    throw err;
  }
}

export async function deleteHrEmployeeFromFirestore(email: string): Promise<void> {
  const clean = email.trim().toLowerCase();
  if (!clean || clean === BOOTSTRAP_ADMIN_EMAIL) return;
  const emailHash = await hashHrEmailKey(clean);
  try {
    await deleteDoc(doc(db, 'hrEmployees', emailHash));
  } catch (err) {
    logFirestoreError(err, OperationType.DELETE, `hrEmployees/${emailHash}`);
    throw err;
  }
}

function canCallerWriteEmployeeToFirestore(
  emp: EmployeeCompProfile,
  callerRole: 'owner' | 'manager' | 'staff',
): boolean {
  const email = (emp.email || '').trim().toLowerCase();
  if (!email || email === BOOTSTRAP_ADMIN_EMAIL) return false;
  if (callerRole === 'owner') return true;
  if (callerRole === 'manager') {
    const role = emp.roleTitle || (emp.position === 'manager' ? 'manager' : 'staff');
    if (role !== 'staff') return false;
    const sections = Array.isArray(emp.allowedSections) ? emp.allowedSections : [];
    return !sections.some((s) => s === 'audit' || s === 'shop' || s === 'extensions');
  }
  return false;
}

export async function syncHrEmployeesCloudBridge(params: {
  headers: Record<string, string>;
  isOwner?: boolean;
  isManagerOrOwner?: boolean;
  callerRole?: 'owner' | 'manager' | 'staff';
  localEmployees?: EmployeeCompProfile[];
  pushAllLocal?: boolean;
}): Promise<{ synced: number; source: 'cloud' | 'local' | 'merged' | 'none' }> {
  const {
    headers,
    isOwner = false,
    isManagerOrOwner,
    callerRole,
    pushAllLocal = false,
  } = params;
  const effectiveCanSync = Boolean(isManagerOrOwner ?? isOwner);
  if (!effectiveCanSync) return { synced: 0, source: 'none' };
  const effectiveRole: 'owner' | 'manager' | 'staff' =
    callerRole || (isOwner ? 'owner' : 'manager');

  const cloudList = await listHrEmployeesFromFirestore();

  let localList = params.localEmployees;
  if (!localList) {
    const resp = await fetch('/api/hr/state', { headers });
    if (resp.ok) {
      const data = (await resp.json()) as { employees?: EmployeeCompProfile[] };
      localList = Array.isArray(data.employees) ? data.employees : [];
    } else {
      localList = [];
    }
  }

  const alreadyBootstrapped =
    typeof window !== 'undefined' && window.localStorage.getItem(HR_CLOUD_BOOTSTRAP_FLAG) === '1';

  if (pushAllLocal) {
    const writableLocal = localList.filter((e) => canCallerWriteEmployeeToFirestore(e, effectiveRole));
    for (const emp of writableLocal) {
      await upsertHrEmployeeToFirestore(emp);
    }
    if (typeof window !== 'undefined' && writableLocal.length > 0) {
      window.localStorage.setItem(HR_CLOUD_BOOTSTRAP_FLAG, '1');
    }
    return { synced: writableLocal.length, source: 'local' };
  }

  if (cloudList.length > 0) {
    const cloudEmails = new Set(cloudList.map((e) => e.email.trim().toLowerCase()));
    const merged = [...cloudList];

    // Preserve any non-demo employee added locally before cloud sync existed
    if (!alreadyBootstrapped) {
      const unmigratedReal = localList.filter(
        (e) =>
          e.email &&
          !isDemoSeedEmail(e.email) &&
          !cloudEmails.has(e.email.trim().toLowerCase()),
      );
      for (const emp of unmigratedReal) {
        if (!canCallerWriteEmployeeToFirestore(emp, effectiveRole)) continue;
        try {
          await upsertHrEmployeeToFirestore(emp);
          merged.push(emp);
        } catch {
          // ignore individual failure
        }
      }
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(HR_CLOUD_BOOTSTRAP_FLAG, '1');
      }
    }

    // Hydrate server disk cache from Firestore source of truth
    const syncResp = await fetch('/api/hr/employees/sync-from-cloud', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ employees: merged }),
    });
    if (!syncResp.ok) {
      throw new Error('Không thể nạp danh sách nhân viên từ cloud vào máy chủ.');
    }
    return { synced: merged.length, source: merged.length > cloudList.length ? 'merged' : 'cloud' };
  }

  // Cloud empty: migrate any real (non-demo) local accounts up to Firestore so they survive publish
  const realLocal = localList.filter(
    (e) =>
      e.email &&
      !isDemoSeedEmail(e.email) &&
      canCallerWriteEmployeeToFirestore(e, effectiveRole),
  );
  if (realLocal.length > 0) {
    for (const emp of realLocal) {
      await upsertHrEmployeeToFirestore(emp);
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(HR_CLOUD_BOOTSTRAP_FLAG, '1');
    }
    return { synced: realLocal.length, source: 'local' };
  }

  return { synced: 0, source: 'none' };
}

function buildConfigSectionPayload(config: HrWorkforceState['config']): Record<string, unknown> {
  return stripUndefinedDeep({
    shopLat: config.shopLat,
    shopLng: config.shopLng,
    geofenceRadiusMeters: config.geofenceRadiusMeters,
    qrSecret: config.qrSecret,
    defaultMealAllowancePerDay: config.defaultMealAllowancePerDay,
    defaultOvertimeMultiplier: config.defaultOvertimeMultiplier,
    defaultOtHourlyRate: config.defaultOtHourlyRate,
    defaultLatePenaltyPerMinute: config.defaultLatePenaltyPerMinute,
  });
}

export async function syncHrWorkforceDataCloudBridge(params: {
  headers: Record<string, string>;
  isManagerOrOwner: boolean;
  localState?: HrWorkforceState;
  pushAllLocal?: boolean;
}): Promise<{ syncedSections: number; hydratedFromCloud: boolean }> {
  const { headers, isManagerOrOwner, pushAllLocal = false } = params;
  if (!isManagerOrOwner) {
    return { syncedSections: 0, hydratedFromCloud: false };
  }

  const [cloudSnap, exportResp] = await Promise.all([
    getDocs(query(collection(db, 'hrWorkforceData'), limit(20))),
    params.localState
      ? Promise.resolve(null)
      : fetch('/api/hr/workforce/cloud-export', { headers }),
  ]);

  const cloudSections: Record<string, { config?: Record<string, unknown>; items?: unknown[] }> = {};
  cloudSnap.forEach((docSnap) => {
    const d = docSnap.data() as Record<string, unknown>;
    const secId = typeof d.sectionId === 'string' ? d.sectionId : docSnap.id;
    if (!HR_WORKFORCE_CLOUD_SECTIONS.includes(secId as (typeof HR_WORKFORCE_CLOUD_SECTIONS)[number])) return;
    cloudSections[secId] = {
      config: d.config && typeof d.config === 'object' ? (d.config as Record<string, unknown>) : undefined,
      items: Array.isArray(d.items) ? d.items : undefined,
    };
  });

  if (exportResp && !exportResp.ok && Object.keys(cloudSections).length === 0) {
    return { syncedSections: 0, hydratedFromCloud: false };
  }

  // Hydrate server disk state from cloud sections
  const hydrateResp = await fetch('/api/hr/workforce/sync-from-cloud', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ sections: cloudSections }),
  });

  if (!hydrateResp.ok) {
    throw new Error('Không thể nạp dữ liệu ca trực, chấm công, KPI & lương từ cloud.');
  }

  const hydratedJson = (await hydrateResp.json()) as { state?: HrWorkforceState };
  const mergedState = hydratedJson.state || params.localState;
  if (!mergedState) {
    return { syncedSections: 0, hydratedFromCloud: Object.keys(cloudSections).length > 0 };
  }

  let syncedSections = 0;

  // 1. Config section (GPS + QR secret + default payroll constants)
  const nextConfigPayload = buildConfigSectionPayload(mergedState.config);
  const cloudConfigPayload = cloudSections.config?.config
    ? stripUndefinedDeep(cloudSections.config.config)
    : null;
  if (
    pushAllLocal ||
    !cloudConfigPayload ||
    JSON.stringify(nextConfigPayload) !== JSON.stringify(cloudConfigPayload)
  ) {
    try {
      await setDoc(doc(db, 'hrWorkforceData', 'config'), {
        sectionId: 'config',
        config: nextConfigPayload,
        updatedAt: serverTimestamp(),
      });
      syncedSections += 1;
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, 'hrWorkforceData/config');
    }
  }

  // 2. All 8 operational list sections
  for (const sec of HR_WORKFORCE_LIST_SECTIONS) {
    const cloudDoc = cloudSections[sec];
    const cloudItems = Array.isArray(cloudDoc?.items) ? (cloudDoc.items as Array<{ id: string }>) : [];
    const mergedItemsRaw = Array.isArray(mergedState[sec])
      ? (mergedState[sec] as Array<{ id: string }>)
      : [];
    const mergedItems = mergeHrWorkforceSectionItems(cloudItems, mergedItemsRaw, 800);
    const cleanMerged = stripUndefinedDeep(mergedItems.slice(0, 800));
    const cleanCloud = stripUndefinedDeep(cloudItems.slice(0, 800));

    const onlySeedsLocally =
      mergedItemsRaw.length === 0 || mergedItemsRaw.every((item) => isHrSeedRecordId(item?.id));
    if (!pushAllLocal && !cloudDoc && onlySeedsLocally) {
      continue;
    }

    if (
      pushAllLocal ||
      !cloudDoc ||
      JSON.stringify(cleanMerged) !== JSON.stringify(cleanCloud)
    ) {
      try {
        await setDoc(doc(db, 'hrWorkforceData', sec), {
          sectionId: sec,
          items: cleanMerged,
          updatedAt: serverTimestamp(),
        });
        syncedSections += 1;
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, `hrWorkforceData/${sec}`);
      }
    }
  }

  return {
    syncedSections,
    hydratedFromCloud: Object.keys(cloudSections).length > 0,
  };
}
