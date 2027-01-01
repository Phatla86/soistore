import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import {
  DEFAULT_OT_HOURLY_RATE,
  HR_WORKFORCE_LIST_SECTIONS,
  SHIFT_LABELS,
  STAFF_POSITION_LABELS,
  applyApprovedLeaveOrSwapToShifts,
  calculateMonthlyPayroll,
  clampNum,
  computeAttendanceTiming,
  computeOtHoursFromRange,
  computeRoleKpiScore,
  computeSalaryProgression,
  computeTotpWindow,
  filterHrStateToRealEmployees,
  mergeHrWorkforceSectionItems,
  parseUserAgentDeviceInfo,
  sanitizeHrWorkforceState,
  sanitizeStr,
  verifyGpsGeofence,
  type AdminDeviceSession,
  type AttendanceRecord,
  type EmployeeCompProfile,
  type HrWorkforceState,
  type InternalNoticeRecord,
  type KpiRoleType,
  type LeaveSwapRequest,
  type NoticeCategory,
  type OtRequestRecord,
  type PayslipRecord,
  type QuarterlyReviewRecord,
  type RoleKpiEvaluation,
  type SalaryAdvanceRecord,
  type ShiftAssignment,
  type ShiftSlot,
} from './src/utils/hrWorkforce';
import {
  getCollectionDocs,
  getServerStateDoc,
  isFirestoreConnected,
  registerFirestoreHydrator,
  setCollectionDoc,
  setServerStateDoc,
  sha256Hex,
  syncCollectionDocs,
  toFirestoreTimestamp,
} from './serverFirestoreStore';
import { getAuthoritativeShopInfo } from './server/repositories/firestoreRepository';
import { sendHrDecisionEmail, sendPayslipEmail } from './server/services/emailService';
import { formatVietnamTimestamp } from './server/services/orderStateService';
import { resolvePublicStoreUrl } from './server/config/env';
import {
  buildAdvanceApprovalTelegramPayload,
  buildKpiApprovalTelegramPayload,
  buildLeaveSwapApprovalTelegramPayload,
  buildOtTelegramMessageText,
  editTelegramMessageText,
  formatVietnamTimeHHmm,
  registerTelegramWebhook,
  resolveTelegramCredentials,
  sendTelegramApprovalMessage,
  sendTelegramOtApprovalMessage,
} from './server/services/telegramService';

export interface HrDecisionResult<T = unknown> {
  ok: boolean;
  notFound?: boolean;
  alreadyProcessed?: boolean;
  currentStatus?: string;
  item?: T;
  toastText: string;
  telegramFooter?: string;
  telegramChatId?: string;
  telegramMessageId?: number;
  telegramBaseText?: string;
}

interface HrApprovalBridge {
  decideOt: (id: string, decision: 'approve' | 'reject', actorLabel: string, rejectedReason?: string) => Promise<HrDecisionResult<OtRequestRecord>>;
  decideLeaveSwap: (id: string, decision: 'approve' | 'reject', actorLabel: string) => Promise<HrDecisionResult<LeaveSwapRequest>>;
  decideAdvance: (id: string, decision: 'approve' | 'reject', actorLabel: string, rejectedReason?: string) => Promise<HrDecisionResult<SalaryAdvanceRecord>>;
  decideRoleKpi: (id: string, decision: 'approve' | 'reject', actorLabel: string, rejectedReason?: string) => Promise<HrDecisionResult<RoleKpiEvaluation>>;
  findEmployeeEmail: (params: { employeeId?: string; employeeName?: string; employeeEmail?: string }) => string | null;
  getPendingSnapshot: () => {
    otRequests: OtRequestRecord[];
    leaveSwapRequests: LeaveSwapRequest[];
    advances: SalaryAdvanceRecord[];
    roleKpis: RoleKpiEvaluation[];
  };
  getDailySnapshot: (dateYmd: string) => {
    attendanceRecords: AttendanceRecord[];
    otRequests: OtRequestRecord[];
    activeEmployees: Array<Pick<EmployeeCompProfile, 'id' | 'email' | 'fullName' | 'active'>>;
  };
  getRangeSnapshot: (startYmd: string, endYmd: string) => {
    attendanceRecords: AttendanceRecord[];
    otRequests: OtRequestRecord[];
    activeEmployees: Array<Pick<EmployeeCompProfile, 'id' | 'email' | 'fullName' | 'active'>>;
  };
  cleanupDemoHr: () => Promise<HrDemoCleanupResult>;
}

export interface HrDemoCleanupResult {
  employeesDeleted: number;
  deletedEmployeeNames: string[];
  attendanceDeleted: number;
  shiftsDeleted: number;
  leaveSwapDeleted: number;
  otDeleted: number;
  advancesDeleted: number;
  roleKpisDeleted: number;
  quarterlyReviewsDeleted: number;
  payslipsDeleted: number;
  noticesDeleted: number;
  totalDeleted: number;
}

let activeHrApprovalBridge: HrApprovalBridge | null = null;

export async function decideHrOtRequest(
  id: string,
  decision: 'approve' | 'reject',
  actorLabel: string,
  rejectedReason?: string,
): Promise<HrDecisionResult<OtRequestRecord>> {
  if (!activeHrApprovalBridge) return { ok: false, notFound: true, toastText: 'Hệ thống nhân sự chưa sẵn sàng.' };
  return activeHrApprovalBridge.decideOt(id, decision, actorLabel, rejectedReason);
}

export async function decideHrLeaveSwapRequest(
  id: string,
  decision: 'approve' | 'reject',
  actorLabel: string,
): Promise<HrDecisionResult<LeaveSwapRequest>> {
  if (!activeHrApprovalBridge) return { ok: false, notFound: true, toastText: 'Hệ thống nhân sự chưa sẵn sàng.' };
  return activeHrApprovalBridge.decideLeaveSwap(id, decision, actorLabel);
}

export async function decideHrAdvanceRequest(
  id: string,
  decision: 'approve' | 'reject',
  actorLabel: string,
  rejectedReason?: string,
): Promise<HrDecisionResult<SalaryAdvanceRecord>> {
  if (!activeHrApprovalBridge) return { ok: false, notFound: true, toastText: 'Hệ thống nhân sự chưa sẵn sàng.' };
  return activeHrApprovalBridge.decideAdvance(id, decision, actorLabel, rejectedReason);
}

export async function decideHrRoleKpi(
  id: string,
  decision: 'approve' | 'reject',
  actorLabel: string,
  rejectedReason?: string,
): Promise<HrDecisionResult<RoleKpiEvaluation>> {
  if (!activeHrApprovalBridge) return { ok: false, notFound: true, toastText: 'Hệ thống nhân sự chưa sẵn sàng.' };
  return activeHrApprovalBridge.decideRoleKpi(id, decision, actorLabel, rejectedReason);
}

export function findHrEmployeeEmail(params: {
  employeeId?: string;
  employeeName?: string;
  employeeEmail?: string;
}): string | null {
  if (!activeHrApprovalBridge) return params.employeeEmail?.includes('@') ? params.employeeEmail.trim().toLowerCase() : null;
  return activeHrApprovalBridge.findEmployeeEmail(params);
}

export function getHrPendingApprovalsSnapshot() {
  if (!activeHrApprovalBridge) {
    return { otRequests: [], leaveSwapRequests: [], advances: [], roleKpis: [] };
  }
  return activeHrApprovalBridge.getPendingSnapshot();
}

export function getHrDailySnapshot(dateYmd: string): {
  attendanceRecords: AttendanceRecord[];
  otRequests: OtRequestRecord[];
  activeEmployees: Array<Pick<EmployeeCompProfile, 'id' | 'email' | 'fullName' | 'active'>>;
} {
  if (!activeHrApprovalBridge) {
    return { attendanceRecords: [], otRequests: [], activeEmployees: [] };
  }
  return activeHrApprovalBridge.getDailySnapshot(dateYmd);
}

export function getHrRangeSnapshot(startYmd: string, endYmd: string): {
  attendanceRecords: AttendanceRecord[];
  otRequests: OtRequestRecord[];
  activeEmployees: Array<Pick<EmployeeCompProfile, 'id' | 'email' | 'fullName' | 'active'>>;
} {
  if (!activeHrApprovalBridge) {
    return { attendanceRecords: [], otRequests: [], activeEmployees: [] };
  }
  return activeHrApprovalBridge.getRangeSnapshot(startYmd, endYmd);
}

export async function cleanupDemoHrData(): Promise<HrDemoCleanupResult> {
  if (!activeHrApprovalBridge) {
    return {
      employeesDeleted: 0,
      deletedEmployeeNames: [],
      attendanceDeleted: 0,
      shiftsDeleted: 0,
      leaveSwapDeleted: 0,
      otDeleted: 0,
      advancesDeleted: 0,
      roleKpisDeleted: 0,
      quarterlyReviewsDeleted: 0,
      payslipsDeleted: 0,
      noticesDeleted: 0,
      totalDeleted: 0,
    };
  }
  return activeHrApprovalBridge.cleanupDemoHr();
}

export interface AdminCheckResult {
  ok: boolean;
  email?: string;
  uid?: string;
  roleTitle?: 'owner' | 'manager' | 'staff';
  allowedSections?: string[] | null;
  revoked?: boolean;
  error?: string;
}

export function generateDynamicQrCodeToken(secret: string, windowIndex: number): string {
  const sig = crypto
    .createHmac('sha256', secret || 'soi-studio-hr-qr-secret-2026')
    .update(`SOI-HR-${windowIndex}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
  return `SOI-ATT-${windowIndex}-${sig}`;
}

export function verifyDynamicQrCodeToken(
  token: string,
  secret: string,
  nowMs: number,
  stepMs = 30_000,
): { valid: boolean; windowIndex?: number; reason?: string } {
  const clean = token.trim().toUpperCase();
  const match = clean.match(/^SOI-ATT-(\d+)-([A-F0-9]{8})$/);
  if (!match) {
    return { valid: false, reason: 'Mã QR chấm công không đúng định dạng.' };
  }
  const candidateWindow = Number(match[1]);
  const { windowIndex } = computeTotpWindow(nowMs, stepMs);
  if (candidateWindow > windowIndex || candidateWindow < windowIndex - 1) {
    return { valid: false, reason: 'Mã QR đã hết hạn (quá chu kỳ 30 giây). Vui lòng quét mã mới.' };
  }
  const expected = generateDynamicQrCodeToken(secret, candidateWindow);
  if (clean !== expected) {
    return { valid: false, reason: 'Mã QR chấm công không hợp lệ.' };
  }
  return { valid: true, windowIndex: candidateWindow };
}

export function registerHrWorkforce(params: {
  app: Express;
  dataDir: string;
  broadcast: (event: { type: string; payload: Record<string, unknown>; timestamp: number }) => void;
  verifyAdminRequest: (
    authHeader: unknown,
    adminGateHeader: unknown,
    deviceIdHeader?: unknown,
  ) => Promise<AdminCheckResult>;
  bootstrapAdminEmail?: string;
}): {
  isDeviceSessionRevoked: (deviceId: string) => boolean;
  lookupActiveEmployeeByEmail: (
    email: string,
    uid?: string,
  ) => { roleTitle: 'owner' | 'manager' | 'staff'; allowedSections: string[]; employee: EmployeeCompProfile } | null;
  isEmployeeEmailLocked: (email: string) => boolean;
  upsertHydratedEmployee: (emp: Partial<EmployeeCompProfile>, uid?: string) => EmployeeCompProfile | null;
} {
  const { app, dataDir, broadcast, verifyAdminRequest } = params;
  const bootstrapEmail = (params.bootstrapAdminEmail || 'phatla1456@gmail.com').trim().toLowerCase();
  fs.mkdirSync(dataDir, { recursive: true });
  const filePath = path.resolve(dataDir, 'hr-workforce.json');

  function readLocalFallback(): HrWorkforceState {
    try {
      if (!fs.existsSync(filePath)) return sanitizeHrWorkforceState({});
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return sanitizeHrWorkforceState(parsed);
    } catch {
      return sanitizeHrWorkforceState({});
    }
  }

  let cachedState: HrWorkforceState = readLocalFallback();
  const revokedDeviceCache = new Set<string>();

  function refreshRevokedCache(state: HrWorkforceState): void {
    revokedDeviceCache.clear();
    for (const s of state.sessions) {
      if (s.revoked && s.deviceId) revokedDeviceCache.add(s.deviceId);
    }
  }
  refreshRevokedCache(cachedState);

  function toHrEmployeeFirestoreDoc(emp: EmployeeCompProfile): { id: string; data: Record<string, unknown> } {
    const cleanEmail = emp.email.trim().toLowerCase();
    const emailHash = sha256Hex(cleanEmail);
    const nowTs = toFirestoreTimestamp(new Date().toISOString());
    return {
      id: emailHash,
      data: {
        emailHash,
        id: emp.id,
        uid: emp.uid || '',
        email: cleanEmail,
        fullName: emp.fullName,
        kpiRole: emp.kpiRole,
        position: emp.position,
        roleTitle: emp.roleTitle || 'staff',
        allowedSections: Array.isArray(emp.allowedSections) ? emp.allowedSections : ['hr'],
        lastLinkedAt: emp.lastLinkedAt || '',
        baseMonthlySalary: emp.baseMonthlySalary,
        hourlyRate: emp.hourlyRate,
        mealAllowancePerDay: emp.mealAllowancePerDay,
        overtimeMultiplier: emp.overtimeMultiplier,
        latePenaltyPerMinute: emp.latePenaltyPerMinute,
        salesCommissionPct: emp.salesCommissionPct,
        gradeLevel: emp.gradeLevel,
        active: emp.active !== false,
        createdAt: toFirestoreTimestamp(emp.lastLinkedAt || new Date().toISOString()),
        updatedAt: nowTs,
      },
    };
  }

  async function persistHrToFirestore(state: HrWorkforceState, reason: string): Promise<void> {
    const nowTs = toFirestoreTimestamp(state.updatedAt || new Date().toISOString());
    const jobs: Array<Promise<unknown>> = [];
    const syncAll = reason === 'init' || reason === 'workforceCloudHydrate';

    if (
      syncAll ||
      reason === 'employees' ||
      reason === 'employeeLinked' ||
      reason === 'employeeCloudHydrate' ||
      reason === 'quarterlyReviews'
    ) {
      const entries = state.employees
        .filter((e) => e.email && e.email.trim().includes('@'))
        .map((e) => toHrEmployeeFirestoreDoc(e));
      jobs.push(syncCollectionDocs('hrEmployees', entries, { pruneRemoved: true }));
    }

    if (syncAll || reason === 'config') {
      jobs.push(
        setCollectionDoc('hrWorkforceData', 'config', {
          sectionId: 'config',
          config: state.config,
          updatedAt: nowTs,
        }),
      );
    }

    if (syncAll || reason === 'shifts' || reason === 'leaveSwapDecision') {
      jobs.push(
        setCollectionDoc('hrWorkforceData', 'shifts', {
          sectionId: 'shifts',
          items: state.shifts,
          updatedAt: nowTs,
        }),
      );
    }

    if (syncAll || reason === 'attendance') {
      jobs.push(
        setCollectionDoc('hrWorkforceData', 'attendance', {
          sectionId: 'attendance',
          items: state.attendance,
          updatedAt: nowTs,
        }),
      );
    }

    if (syncAll || reason === 'leaveSwapRequests' || reason === 'leaveSwapDecision') {
      jobs.push(
        setCollectionDoc('hrWorkforceData', 'leaveSwapRequests', {
          sectionId: 'leaveSwapRequests',
          items: state.leaveSwapRequests,
          updatedAt: nowTs,
        }),
      );
    }

    if (syncAll || reason === 'otRequests' || reason === 'otDecision') {
      jobs.push(
        setCollectionDoc('hrWorkforceData', 'otRequests', {
          sectionId: 'otRequests',
          items: state.otRequests,
          updatedAt: nowTs,
        }),
      );
    }

    if (syncAll || reason === 'advances') {
      jobs.push(
        setCollectionDoc('hrWorkforceData', 'advances', {
          sectionId: 'advances',
          items: state.advances,
          updatedAt: nowTs,
        }),
      );
    }

    if (
      syncAll ||
      reason === 'payroll' ||
      reason === 'payslipPublish' ||
      reason === 'payslipAck' ||
      reason === 'payslipEmail'
    ) {
      jobs.push(
        setCollectionDoc('hrWorkforceData', 'payslips', {
          sectionId: 'payslips',
          items: state.payslips,
          updatedAt: nowTs,
        }),
      );
    }

    if (syncAll || reason === 'roleKpis') {
      jobs.push(
        setCollectionDoc('hrWorkforceData', 'roleKpis', {
          sectionId: 'roleKpis',
          items: state.roleKpis,
          updatedAt: nowTs,
        }),
      );
    }

    if (syncAll || reason === 'quarterlyReviews') {
      jobs.push(
        setCollectionDoc('hrWorkforceData', 'quarterlyReviews', {
          sectionId: 'quarterlyReviews',
          items: state.quarterlyReviews,
          updatedAt: nowTs,
        }),
      );
    }

    if (syncAll || reason === 'notices' || reason === 'noticesAck') {
      jobs.push(
        setCollectionDoc('hrWorkforceData', 'notices', {
          sectionId: 'notices',
          items: state.notices,
          updatedAt: nowTs,
        }),
      );
    }

    if (
      syncAll ||
      reason === 'sessions' ||
      reason === 'sessionRevoked' ||
      reason === 'sessionsRevokeOthers'
    ) {
      jobs.push(setServerStateDoc('hrSessions', { sessions: state.sessions }));
    }

    if (jobs.length > 0) {
      await Promise.all(jobs);
    }
  }

  registerFirestoreHydrator('hrWorkforce', async () => {
    if (!isFirestoreConnected()) return;
    const [empDocs, sectionDocs, sessionPayload] = await Promise.all([
      getCollectionDocs<Record<string, unknown>>('hrEmployees', 500),
      getCollectionDocs<Record<string, unknown>>('hrWorkforceData', 50),
      getServerStateDoc<{ sessions?: AdminDeviceSession[] }>('hrSessions'),
    ]);

    const mergedRaw: Record<string, unknown> = {
      ...cachedState,
    };

    const hasRemoteEmployees = empDocs.length > 0;
    const hasRemoteSections = sectionDocs.length > 0;

    if (hasRemoteEmployees) {
      mergedRaw.employees = empDocs.map((d) => d.data);
    }

    for (const sec of sectionDocs) {
      const id = sec.id;
      const data = sec.data || {};
      if (id === 'config' && data.config && typeof data.config === 'object') {
        mergedRaw.config = { ...(cachedState.config || {}), ...(data.config as Record<string, unknown>) };
      } else if (
        (id === 'shifts' ||
          id === 'attendance' ||
          id === 'advances' ||
          id === 'roleKpis' ||
          id === 'quarterlyReviews' ||
          id === 'payslips' ||
          id === 'notices' ||
          id === 'leaveSwapRequests' ||
          id === 'otRequests') &&
        Array.isArray(data.items)
      ) {
        mergedRaw[id] = data.items;
      }
    }

    if (sessionPayload && Array.isArray(sessionPayload.sessions)) {
      mergedRaw.sessions = sessionPayload.sessions;
    }

    cachedState = sanitizeHrWorkforceState(mergedRaw);
    refreshRevokedCache(cachedState);

    if (!hasRemoteEmployees && !hasRemoteSections) {
      await persistHrToFirestore(cachedState, 'init');
    }
  });

  function loadState(): HrWorkforceState {
    return cachedState;
  }

  async function saveState(state: HrWorkforceState, reason: string, emit = true): Promise<void> {
    state.updatedAt = new Date().toISOString();
    cachedState = state;
    refreshRevokedCache(state);
    if (isFirestoreConnected()) {
      await persistHrToFirestore(state, reason);
    }
    if (emit) {
      broadcast({
        type: 'product:updated',
        payload: { hrSync: reason },
        timestamp: Date.now(),
      });
    }
  }

  function isDeviceSessionRevoked(deviceId: string): boolean {
    const clean = sanitizeStr(deviceId, 120);
    if (!clean) return false;
    return revokedDeviceCache.has(clean);
  }

  function sanitizeAllowedSections(raw: unknown): string[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const allowed = new Set<string>();
    const valid = new Set([
      'analytics',
      'orders',
      'pos',
      'returns',
      'uniforms',
      'vouchers',
      'gift_cards',
      'kol',
      'products',
      'articles',
      'crm',
      'notifications',
      'reviews',
      'support',
      'checklist',
      'hr',
      'extensions',
      'audit',
      'shop',
    ]);
    for (const item of raw) {
      if (typeof item !== 'string') continue;
      const clean = item.trim();
      if (clean === 'inventory') allowed.add('products');
      else if (clean === 'quick_replies') allowed.add('support');
      else if (clean === 'kpi' || clean === 'roles') allowed.add('hr');
      else if (clean === 'suite100') allowed.add('extensions');
      else if (valid.has(clean)) allowed.add(clean);
    }
    return Array.from(allowed);
  }

  function lookupActiveEmployeeByEmail(
    rawEmail: string,
    uid?: string,
  ): { roleTitle: 'owner' | 'manager' | 'staff'; allowedSections: string[]; employee: EmployeeCompProfile } | null {
    const cleanEmail = sanitizeStr(rawEmail, 160).toLowerCase();
    if (!cleanEmail) return null;
    const st = loadState();
    const idx = st.employees.findIndex(
      (e) => e.active !== false && e.email.trim().toLowerCase() === cleanEmail,
    );
    if (idx === -1) return null;
    const emp = st.employees[idx];
    // Auto-link verified Google UID on first login so owner never has to copy UID manually
    if (uid && uid.trim() && (emp.uid !== uid.trim() || !emp.lastLinkedAt)) {
      emp.uid = sanitizeStr(uid, 128);
      emp.lastLinkedAt = new Date().toISOString();
      st.employees[idx] = emp;
      void saveState(st, 'employeeLinked', false);
    }
    const roleTitle: 'owner' | 'manager' | 'staff' =
      emp.roleTitle === 'owner' || emp.roleTitle === 'manager' || emp.roleTitle === 'staff'
        ? emp.roleTitle
        : emp.position === 'manager'
          ? 'manager'
          : 'staff';
    const fallbackSections =
      roleTitle === 'owner'
        ? [
            'analytics', 'orders', 'pos', 'returns', 'uniforms', 'vouchers', 'gift_cards', 'kol',
            'products', 'articles', 'crm', 'notifications', 'reviews', 'support', 'checklist',
            'hr', 'extensions', 'audit', 'shop',
          ]
        : roleTitle === 'manager'
          ? [
              'analytics', 'orders', 'pos', 'returns', 'uniforms', 'vouchers', 'gift_cards', 'kol',
              'products', 'articles', 'crm', 'notifications', 'reviews', 'support', 'checklist', 'hr',
            ]
          : ['orders', 'pos', 'returns', 'crm', 'uniforms', 'notifications', 'support', 'checklist', 'hr'];
    const allowedSections =
      Array.isArray(emp.allowedSections) && emp.allowedSections.length > 0
        ? Array.from(new Set([...(sanitizeAllowedSections(emp.allowedSections) || fallbackSections), 'hr']))
        : fallbackSections;
    return { roleTitle, allowedSections, employee: emp };
  }

  function isEmployeeEmailLocked(rawEmail: string): boolean {
    const cleanEmail = sanitizeStr(rawEmail, 160).toLowerCase();
    if (!cleanEmail || cleanEmail === bootstrapEmail) return false;
    const st = loadState();
    return st.employees.some(
      (e) => e.email.trim().toLowerCase() === cleanEmail && e.active === false,
    );
  }

  function upsertHydratedEmployee(
    raw: Partial<EmployeeCompProfile>,
    linkedUid?: string,
  ): EmployeeCompProfile | null {
    const cleanEmail = sanitizeStr(raw.email, 160).toLowerCase();
    if (!cleanEmail || cleanEmail === bootstrapEmail) return null;
    const st = loadState();
    const cleanId = sanitizeStr(raw.id, 128) || `emp-${crypto.createHash('sha1').update(cleanEmail).digest('hex').slice(0, 10)}`;
    const idx = st.employees.findIndex(
      (e) => e.email.trim().toLowerCase() === cleanEmail || e.id === cleanId,
    );
    const existing = idx >= 0 ? st.employees[idx] : undefined;
    const roleTitle: 'owner' | 'manager' | 'staff' =
      raw.roleTitle === 'owner' || raw.roleTitle === 'manager' || raw.roleTitle === 'staff'
        ? raw.roleTitle
        : existing?.roleTitle || 'staff';
    const position: EmployeeCompProfile['position'] =
      raw.position === 'cashier' ||
      raw.position === 'packer' ||
      raw.position === 'support' ||
      raw.position === 'manager'
        ? raw.position
        : existing?.position || 'cashier';
    const kpiRole: KpiRoleType =
      raw.kpiRole === 'warehouse' || raw.kpiRole === 'cskh' || raw.kpiRole === 'manager'
        ? raw.kpiRole
        : existing?.kpiRole || 'warehouse';
    const cleanedSections = sanitizeAllowedSections(raw.allowedSections);
    const nextUid = sanitizeStr(linkedUid || raw.uid || existing?.uid || '', 128) || undefined;
    const nextEmp: EmployeeCompProfile = {
      id: existing?.id || cleanId,
      email: cleanEmail,
      uid: nextUid,
      lastLinkedAt: linkedUid ? new Date().toISOString() : raw.lastLinkedAt || existing?.lastLinkedAt,
      fullName: sanitizeStr(raw.fullName, 80) || existing?.fullName || cleanEmail.split('@')[0],
      position,
      kpiRole,
      roleTitle,
      allowedSections:
        cleanedSections && cleanedSections.length > 0
          ? Array.from(new Set([...cleanedSections, 'hr']))
          : existing?.allowedSections,
      baseMonthlySalary: Math.round(clampNum(raw.baseMonthlySalary, existing?.baseMonthlySalary ?? 8_000_000, 0, 100_000_000)),
      hourlyRate: Math.round(clampNum(raw.hourlyRate, existing?.hourlyRate ?? 40_000, 0, 1_000_000)),
      mealAllowancePerDay: Math.round(clampNum(raw.mealAllowancePerDay, existing?.mealAllowancePerDay ?? 35_000, 0, 500_000)),
      overtimeMultiplier: clampNum(raw.overtimeMultiplier, existing?.overtimeMultiplier ?? 1.5, 1, 5),
      latePenaltyPerMinute: Math.round(clampNum(raw.latePenaltyPerMinute, existing?.latePenaltyPerMinute ?? 2_000, 0, 100_000)),
      salesCommissionPct: clampNum(raw.salesCommissionPct, existing?.salesCommissionPct ?? 1, 0, 30),
      gradeLevel: Math.round(clampNum(raw.gradeLevel, existing?.gradeLevel ?? 1, 1, 5)),
      active: typeof raw.active === 'boolean' ? raw.active : (existing?.active ?? true),
    };

    const changed =
      !existing ||
      existing.email !== nextEmp.email ||
      existing.fullName !== nextEmp.fullName ||
      existing.roleTitle !== nextEmp.roleTitle ||
      existing.position !== nextEmp.position ||
      existing.kpiRole !== nextEmp.kpiRole ||
      existing.active !== nextEmp.active ||
      existing.uid !== nextEmp.uid ||
      JSON.stringify(existing.allowedSections || []) !== JSON.stringify(nextEmp.allowedSections || []) ||
      existing.baseMonthlySalary !== nextEmp.baseMonthlySalary ||
      existing.hourlyRate !== nextEmp.hourlyRate ||
      existing.mealAllowancePerDay !== nextEmp.mealAllowancePerDay ||
      existing.salesCommissionPct !== nextEmp.salesCommissionPct ||
      existing.gradeLevel !== nextEmp.gradeLevel;

    if (idx >= 0) st.employees[idx] = nextEmp;
    else st.employees.push(nextEmp);

    if (changed) {
      void saveState(st, 'employeeCloudHydrate', false);
    }
    return nextEmp;
  }

  async function requireAdmin(
    req: Request,
    res: Response,
    minRole: 'staff' | 'manager' | 'owner' = 'staff',
  ): Promise<AdminCheckResult | null> {
    const check = await verifyAdminRequest(
      req.headers.authorization,
      req.headers['x-admin-gate-token'],
      req.headers['x-admin-device-id'],
    );
    if (!check.ok) {
      res.status(401).json({
        error: check.error || 'Yêu cầu xác thực nhân sự / quản trị.',
        revoked: Boolean(check.revoked),
      });
      return null;
    }
    const role = check.roleTitle || 'owner';
    if (minRole === 'owner' && role !== 'owner') {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu mới có quyền thực hiện thao tác này.' });
      return null;
    }
    if (minRole === 'manager' && role === 'staff') {
      res.status(403).json({ error: 'Thao tác này yêu cầu quyền Quản lý hoặc Chủ sở hữu.' });
      return null;
    }
    return check;
  }

  // 0. Resolve current signed-in user's HR permissions (auto-links Google UID on first login)
  app.get('/api/hr/me', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'staff');
    if (!auth) return;
    const email = (auth.email || '').toLowerCase();
    const isBootstrap = email === bootstrapEmail || email === 'admin-gate';
    if (isBootstrap) {
      res.json({
        ok: true,
        isAdmin: true,
        email,
        uid: auth.uid || '',
        roleTitle: 'owner',
        allowedSections: null,
        employee: null,
      });
      return;
    }
    if (isEmployeeEmailLocked(email)) {
      res.status(403).json({
        ok: false,
        isAdmin: false,
        locked: true,
        error: 'Tài khoản nhân viên đã bị tạm khóa đăng nhập cổng quản trị.',
      });
      return;
    }
    const matched = lookupActiveEmployeeByEmail(email, auth.uid);
    if (matched) {
      res.json({
        ok: true,
        isAdmin: true,
        email,
        uid: auth.uid || '',
        roleTitle: auth.roleTitle === 'owner' ? 'owner' : matched.roleTitle,
        allowedSections: auth.roleTitle === 'owner' ? null : matched.allowedSections,
        employee: matched.employee,
      });
      return;
    }
    res.json({
      ok: true,
      isAdmin: true,
      email,
      uid: auth.uid || '',
      roleTitle: auth.roleTitle || 'staff',
      allowedSections: null,
      employee: null,
    });
  });

  // 1. Live 30s Rotating QR Token
  app.get('/api/hr/qr-token', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'staff');
    if (!auth) return;
    const st = loadState();
    const now = Date.now();
    const win = computeTotpWindow(now, 30_000);
    const token = generateDynamicQrCodeToken(st.config.qrSecret, win.windowIndex);
    res.json({
      token,
      windowIndex: win.windowIndex,
      secondsRemaining: win.secondsRemaining,
      expiresAtMs: win.expiresAtMs,
      shopLat: st.config.shopLat,
      shopLng: st.config.shopLng,
      geofenceRadiusMeters: st.config.geofenceRadiusMeters,
    });
  });

  // 2. Get Full HR State (scoped for staff privacy)
  app.get('/api/hr/state', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'staff');
    if (!auth) return;
    const st = filterHrStateToRealEmployees(loadState());
    const role = auth.roleTitle || 'owner';
    const callerEmail = (auth.email || '').toLowerCase();

    if (role === 'staff') {
      const ownPayslips = st.payslips.filter(
        (p) =>
          p.status === 'published' &&
          ((auth.uid && p.employeeUid === auth.uid) ||
            (callerEmail && p.employeeEmail.toLowerCase() === callerEmail)),
      );
      const ownAdvances = st.advances.filter((a) => {
        const emp = st.employees.find((e) => e.id === a.employeeId);
        return emp && callerEmail && emp.email.toLowerCase() === callerEmail;
      });
      const ownReviews = st.quarterlyReviews.filter((r) => {
        const emp = st.employees.find((e) => e.id === r.employeeId);
        return emp && callerEmail && emp.email.toLowerCase() === callerEmail;
      });
      const ownSessions = st.sessions.filter(
        (s) => !s.revoked && (!callerEmail || s.email.toLowerCase() === callerEmail),
      );
      res.json({
        role,
        config: {
          shopLat: st.config.shopLat,
          shopLng: st.config.shopLng,
          geofenceRadiusMeters: st.config.geofenceRadiusMeters,
          defaultMealAllowancePerDay: st.config.defaultMealAllowancePerDay,
          defaultOvertimeMultiplier: st.config.defaultOvertimeMultiplier,
          defaultOtHourlyRate: st.config.defaultOtHourlyRate ?? DEFAULT_OT_HOURLY_RATE,
          defaultLatePenaltyPerMinute: st.config.defaultLatePenaltyPerMinute,
        },
        employees: st.employees.map((e) => ({
          id: e.id,
          email: e.email,
          fullName: e.fullName,
          kpiRole: e.kpiRole,
          position: e.position,
          gradeLevel: e.gradeLevel,
          active: e.active,
        })),
        attendance: st.attendance.filter(
          (a) => !callerEmail || callerEmail === 'admin-gate' || a.employeeEmail.toLowerCase() === callerEmail,
        ),
        shifts: st.shifts,
        leaveSwapRequests: st.leaveSwapRequests.filter(
          (r) =>
            !callerEmail ||
            callerEmail === 'admin-gate' ||
            r.requesterEmail.toLowerCase() === callerEmail ||
            st.employees.some((e) => e.id === r.targetEmployeeId && e.email.toLowerCase() === callerEmail),
        ),
        otRequests: st.otRequests.filter(
          (r) => !callerEmail || callerEmail === 'admin-gate' || r.employeeEmail.toLowerCase() === callerEmail,
        ),
        advances: ownAdvances,
        roleKpis: st.roleKpis.filter(
          (k) => !callerEmail || callerEmail === 'admin-gate' || k.employeeEmail.toLowerCase() === callerEmail,
        ),
        quarterlyReviews: ownReviews,
        payslips: ownPayslips,
        notices: st.notices,
        sessions: ownSessions,
        updatedAt: st.updatedAt,
      });
      return;
    }

    res.json({
      role,
      ...st,
      sessions: st.sessions.filter((s) => !s.revoked),
    });
  });

  // 3. Config GPS / Payroll defaults (Manager+)
  app.put('/api/hr/config', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const b = req.body as Record<string, unknown>;
    const st = loadState();
    st.config = {
      ...st.config,
      shopLat: clampNum(b.shopLat, st.config.shopLat, -90, 90),
      shopLng: clampNum(b.shopLng, st.config.shopLng, -180, 180),
      geofenceRadiusMeters: Math.round(
        clampNum(b.geofenceRadiusMeters, st.config.geofenceRadiusMeters, 25, 5000),
      ),
      defaultMealAllowancePerDay: Math.round(
        clampNum(b.defaultMealAllowancePerDay, st.config.defaultMealAllowancePerDay, 0, 500000),
      ),
      defaultOvertimeMultiplier: clampNum(
        b.defaultOvertimeMultiplier,
        st.config.defaultOvertimeMultiplier,
        1,
        4,
      ),
      defaultOtHourlyRate: Math.round(
        clampNum(
          b.defaultOtHourlyRate,
          st.config.defaultOtHourlyRate ?? DEFAULT_OT_HOURLY_RATE,
          0,
          1_000_000,
        ),
      ),
      defaultLatePenaltyPerMinute: Math.round(
        clampNum(b.defaultLatePenaltyPerMinute, st.config.defaultLatePenaltyPerMinute, 0, 100000),
      ),
    };
    await saveState(st, 'config');
    res.json({ config: st.config });
  });

  // 4. Employee compensation profile & RBAC CRUD (Manager+)
  app.post('/api/hr/employees', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const b = req.body as Record<string, unknown>;
    const fullName = sanitizeStr(b.fullName, 80);
    const email = sanitizeStr(b.email, 120).toLowerCase();
    if (!fullName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Vui lòng nhập họ tên và email hợp lệ của nhân viên.' });
      return;
    }
    const st = loadState();
    const id = sanitizeStr(b.id, 60) || `emp-${crypto.randomBytes(4).toString('hex')}`;
    const existingIdx = st.employees.findIndex(
      (e) => e.id === id || e.email.toLowerCase() === email,
    );
    const existing = existingIdx >= 0 ? st.employees[existingIdx] : undefined;
    const callerRole = auth.roleTitle || 'owner';

    const requestedRoleRaw = sanitizeStr(b.roleTitle, 20);
    let roleTitle: 'owner' | 'manager' | 'staff' =
      requestedRoleRaw === 'owner' || requestedRoleRaw === 'manager' || requestedRoleRaw === 'staff'
        ? requestedRoleRaw
        : existing?.roleTitle || (b.position === 'manager' ? 'manager' : 'staff');

    // Only Owner can create/modify owner or manager roles
    if (callerRole !== 'owner') {
      if (existing && (existing.roleTitle === 'owner' || existing.roleTitle === 'manager')) {
        res.status(403).json({ error: 'Chỉ Chủ sở hữu mới được chỉnh sửa quyền của Quản lý / Chủ sở hữu.' });
        return;
      }
      roleTitle = 'staff';
    }

    const posRaw = sanitizeStr(b.position, 20);
    const position = (['cashier', 'packer', 'support', 'manager'].includes(posRaw)
      ? posRaw
      : existing?.position || 'cashier') as EmployeeCompProfile['position'];
    const roleRaw = sanitizeStr(b.kpiRole, 20);
    const kpiRole = (['warehouse', 'cskh', 'manager'].includes(roleRaw)
      ? roleRaw
      : position === 'packer'
        ? 'warehouse'
        : position === 'manager'
          ? 'manager'
          : 'cskh') as KpiRoleType;

    const cleanedSections = sanitizeAllowedSections(b.allowedSections);
    const defaultSections =
      roleTitle === 'owner'
        ? [
            'analytics', 'orders', 'pos', 'returns', 'uniforms', 'vouchers', 'gift_cards', 'kol',
            'products', 'articles', 'crm', 'notifications', 'reviews', 'support', 'checklist',
            'hr', 'extensions', 'audit', 'shop',
          ]
        : roleTitle === 'manager'
          ? [
              'analytics', 'orders', 'pos', 'returns', 'uniforms', 'vouchers', 'gift_cards', 'kol',
              'products', 'articles', 'crm', 'notifications', 'reviews', 'support', 'checklist', 'hr',
            ]
          : ['orders', 'pos', 'returns', 'crm', 'uniforms', 'notifications', 'support', 'checklist', 'hr'];

    const finalSections =
      roleTitle === 'owner'
        ? defaultSections
        : Array.from(new Set([...(cleanedSections && cleanedSections.length > 0 ? cleanedSections : existing?.allowedSections || defaultSections), 'hr'])).filter((s) =>
            callerRole === 'owner' ? true : s !== 'audit' && s !== 'shop' && s !== 'extensions',
          );

    const record: EmployeeCompProfile = {
      id: existing ? existing.id : id,
      uid: sanitizeStr(b.uid, 120) || existing?.uid,
      lastLinkedAt: existing?.lastLinkedAt,
      email,
      fullName,
      kpiRole,
      position,
      roleTitle,
      allowedSections: finalSections,
      baseMonthlySalary: Math.round(clampNum(b.baseMonthlySalary, existing?.baseMonthlySalary ?? 8_000_000, 0, 100_000_000)),
      hourlyRate: Math.round(clampNum(b.hourlyRate, existing?.hourlyRate ?? 40_000, 0, 1_000_000)),
      mealAllowancePerDay: Math.round(
        clampNum(b.mealAllowancePerDay, existing?.mealAllowancePerDay ?? st.config.defaultMealAllowancePerDay, 0, 500_000),
      ),
      overtimeMultiplier: clampNum(
        b.overtimeMultiplier,
        existing?.overtimeMultiplier ?? st.config.defaultOvertimeMultiplier,
        1,
        4,
      ),
      latePenaltyPerMinute: Math.round(
        clampNum(b.latePenaltyPerMinute, existing?.latePenaltyPerMinute ?? st.config.defaultLatePenaltyPerMinute, 0, 100_000),
      ),
      salesCommissionPct: clampNum(b.salesCommissionPct, existing?.salesCommissionPct ?? 1, 0, 30),
      gradeLevel: Math.round(clampNum(b.gradeLevel, existing?.gradeLevel ?? 1, 1, 5)),
      birthday: sanitizeStr(b.birthday, 20) || existing?.birthday || undefined,
      lastBirthdaySentYear: existing?.lastBirthdaySentYear,
      active: b.active !== false,
    };

    if (existingIdx >= 0) {
      st.employees[existingIdx] = record;
    } else {
      st.employees.push(record);
    }
    await saveState(st, 'employees');
    res.status(existingIdx >= 0 ? 200 : 201).json({ employee: record });
  });

  app.put('/api/hr/employees/:empId', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const empId = sanitizeStr(req.params.empId, 60);
    const st = loadState();
    const idx = st.employees.findIndex((e) => e.id === empId);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy hồ sơ nhân viên.' });
      return;
    }
    const existing = st.employees[idx];
    if (existing.email.toLowerCase() === bootstrapEmail) {
      res.status(403).json({ error: 'Không thể hạ quyền hoặc khóa tài khoản Chủ sở hữu hệ thống.' });
      return;
    }
    const callerRole = auth.roleTitle || 'owner';
    if (callerRole !== 'owner' && (existing.roleTitle === 'owner' || existing.roleTitle === 'manager')) {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu mới được chỉnh sửa Quản lý hoặc Chủ sở hữu.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const rawEmail = sanitizeStr(b.email, 120).toLowerCase();
    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      res.status(400).json({ error: 'Email nhân viên không đúng định dạng.' });
      return;
    }
    const nextEmail = rawEmail || existing.email;
    if (nextEmail !== existing.email.toLowerCase()) {
      if (nextEmail === bootstrapEmail) {
        res.status(403).json({ error: 'Không thể gán email trùng với Chủ sở hữu hệ thống.' });
        return;
      }
      if (st.employees.some((e, i) => i !== idx && e.email.toLowerCase() === nextEmail)) {
        res.status(409).json({ error: 'Email này đã được sử dụng cho một hồ sơ nhân viên khác.' });
        return;
      }
    }
    const nextName = sanitizeStr(b.fullName, 80) || existing.fullName;
    const nextRoleRaw = sanitizeStr(b.roleTitle, 20);
    let nextRole: 'owner' | 'manager' | 'staff' =
      nextRoleRaw === 'owner' || nextRoleRaw === 'manager' || nextRoleRaw === 'staff'
        ? nextRoleRaw
        : existing.roleTitle || 'staff';
    if (callerRole !== 'owner') nextRole = 'staff';
    const nextPosRaw = sanitizeStr(b.position, 20);
    const nextPos = (['cashier', 'packer', 'support', 'manager'].includes(nextPosRaw)
      ? nextPosRaw
      : existing.position) as EmployeeCompProfile['position'];
    const cleanedSections = sanitizeAllowedSections(b.allowedSections);
    const nextSections =
      cleanedSections !== undefined
        ? Array.from(new Set([...cleanedSections, 'hr'])).filter((s) =>
            callerRole === 'owner' ? true : s !== 'audit' && s !== 'shop' && s !== 'extensions',
          )
        : existing.allowedSections;

    st.employees[idx] = {
      ...existing,
      email: nextEmail,
      fullName: nextName,
      position: nextPos,
      kpiRole:
        b.kpiRole === 'warehouse' || b.kpiRole === 'cskh' || b.kpiRole === 'manager'
          ? b.kpiRole
          : existing.kpiRole,
      roleTitle: nextRole,
      allowedSections: nextSections,
      baseMonthlySalary: Math.round(clampNum(b.baseMonthlySalary, existing.baseMonthlySalary, 0, 100_000_000)),
      hourlyRate: Math.round(clampNum(b.hourlyRate, existing.hourlyRate, 0, 1_000_000)),
      mealAllowancePerDay: Math.round(clampNum(b.mealAllowancePerDay, existing.mealAllowancePerDay, 0, 500_000)),
      salesCommissionPct: clampNum(b.salesCommissionPct, existing.salesCommissionPct, 0, 30),
      gradeLevel: Math.round(clampNum(b.gradeLevel, existing.gradeLevel, 1, 5)),
      birthday: typeof b.birthday === 'string' ? sanitizeStr(b.birthday, 20) || undefined : existing.birthday,
      active: typeof b.active === 'boolean' ? b.active : existing.active,
    };
    await saveState(st, 'employees');
    res.json({ employee: st.employees[idx] });
  });

  app.delete('/api/hr/employees/:empId', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const empId = sanitizeStr(req.params.empId, 60);
    const st = loadState();
    const idx = st.employees.findIndex((e) => e.id === empId);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy nhân viên.' });
      return;
    }
    const target = st.employees[idx];
    if (target.email.toLowerCase() === bootstrapEmail) {
      res.status(403).json({ error: 'Không thể xóa tài khoản Chủ sở hữu hệ thống.' });
      return;
    }
    if ((auth.roleTitle || 'owner') !== 'owner' && (target.roleTitle === 'owner' || target.roleTitle === 'manager')) {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu mới được xóa Quản lý hoặc Chủ sở hữu.' });
      return;
    }
    st.employees.splice(idx, 1);
    await saveState(st, 'employees');
    res.json({ ok: true, deletedId: empId });
  });

  // 5. Attendance Check-In / Check-Out (QR 30s OR GPS Geofence)
  app.post('/api/hr/attendance/check', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'staff');
    if (!auth) return;
    const b = req.body as Record<string, unknown>;
    const st = loadState();
    const method = b.method === 'gps' ? 'gps' : 'qr';
    const action = b.action === 'checkout' ? 'checkout' : 'checkin';
    const shiftRaw = sanitizeStr(b.shift, 20);
    const shift = (['morning', 'afternoon', 'evening'].includes(shiftRaw)
      ? shiftRaw
      : 'morning') as ShiftSlot;

    const reqEmployeeId = sanitizeStr(b.employeeId, 128);
    const reqEmployeeEmail = sanitizeStr(b.employeeEmail, 160).toLowerCase();
    const callerEmail = (auth.email || '').toLowerCase();
    const isStaffOnly = (auth.roleTitle || 'owner') === 'staff' && callerEmail !== 'admin-gate';
    const emp = isStaffOnly
      ? st.employees.find((e) => callerEmail && e.email.toLowerCase() === callerEmail)
      : st.employees.find((e) => reqEmployeeId && e.id === reqEmployeeId) ||
        st.employees.find((e) => reqEmployeeEmail && e.email.toLowerCase() === reqEmployeeEmail) ||
        st.employees.find((e) => callerEmail && e.email.toLowerCase() === callerEmail) ||
        st.employees[0];
    if (!emp) {
      res.status(400).json({ error: 'Chưa tìm thấy hồ sơ nhân viên trùng với email đăng nhập để chấm công.' });
      return;
    }

    let distanceMeters: number | undefined;
    let qrWindowUsed: number | undefined;
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const todayStr = new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);

    if (method === 'qr') {
      const qrToken = sanitizeStr(b.qrToken, 80);
      const qrCheck = verifyDynamicQrCodeToken(qrToken, st.config.qrSecret, now, 30_000);
      if (!qrCheck.valid) {
        res.status(400).json({ error: qrCheck.reason || 'Mã QR không hợp lệ.' });
        return;
      }
      qrWindowUsed = qrCheck.windowIndex;
      const replay = st.attendance.find(
        (a) =>
          a.employeeId === emp.id &&
          a.date === todayStr &&
          a.shift === shift &&
          a.qrWindowUsed === qrWindowUsed &&
          ((action === 'checkin' && !a.checkOutAt) || (action === 'checkout' && a.checkOutAt)),
      );
      if (replay) {
        res.status(409).json({ error: 'Mã QR 30 giây này đã được sử dụng cho lượt chấm công này.' });
        return;
      }
    } else {
      const lat = Number(b.lat);
      const lng = Number(b.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        res.status(400).json({ error: 'Vui lòng cấp tọa độ GPS hợp lệ để chấm công.' });
        return;
      }
      const geo = verifyGpsGeofence({
        staffLat: lat,
        staffLng: lng,
        shopLat: st.config.shopLat,
        shopLng: st.config.shopLng,
        radiusMeters: st.config.geofenceRadiusMeters,
      });
      distanceMeters = geo.distanceMeters;
      if (!geo.allowed) {
        res.status(400).json({
          error: `Vị trí hiện tại cách cửa hàng ${geo.distanceMeters}m (vượt bán kính cho phép ${st.config.geofenceRadiusMeters}m).`,
          distanceMeters: geo.distanceMeters,
        });
        return;
      }
    }

    if (action === 'checkout') {
      const openRecord = st.attendance.find(
        (a) => a.employeeId === emp.id && a.date === todayStr && !a.checkOutAt,
      );
      if (!openRecord) {
        res.status(400).json({ error: 'Không tìm thấy lượt Check-in đang mở trong ngày để Check-out.' });
        return;
      }
      const timing = computeAttendanceTiming({
        shift: openRecord.shift,
        checkInIso: openRecord.checkInAt,
        checkOutIso: nowIso,
      });
      openRecord.checkOutAt = nowIso;
      openRecord.workedHours = timing.workedHours;
      openRecord.overtimeHours = timing.overtimeHours;
      if (distanceMeters !== undefined) openRecord.distanceMeters = distanceMeters;
      await saveState(st, 'attendance');
      res.json({ record: openRecord });
      return;
    }

    const timing = computeAttendanceTiming({
      shift,
      checkInIso: nowIso,
    });
    const record: AttendanceRecord = {
      id: `att-${crypto.randomBytes(4).toString('hex')}`,
      employeeId: emp.id,
      employeeEmail: emp.email,
      employeeName: emp.fullName,
      date: todayStr,
      shift,
      method,
      checkInAt: nowIso,
      distanceMeters,
      lateMinutes: timing.lateMinutes,
      workedHours: 0,
      overtimeHours: 0,
      qrWindowUsed,
      note: sanitizeStr(b.note, 160),
    };
    st.attendance = [record, ...st.attendance].slice(0, 2000);
    await saveState(st, 'attendance');
    res.status(201).json({ record });
  });

  // 6. Shift Scheduler CRUD (Manager+)
  app.post('/api/hr/shifts', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const b = req.body as Record<string, unknown>;
    const date = sanitizeStr(b.date, 20);
    const shiftRaw = sanitizeStr(b.shift, 20);
    const shift = (['morning', 'afternoon', 'evening'].includes(shiftRaw)
      ? shiftRaw
      : 'morning') as ShiftSlot;
    const posRaw = sanitizeStr(b.position, 20);
    const position = (['cashier', 'packer', 'support', 'manager'].includes(posRaw)
      ? posRaw
      : 'cashier') as ShiftAssignment['position'];
    const employeeId = sanitizeStr(b.employeeId, 128);
    const employeeEmail = sanitizeStr(b.employeeEmail, 160).toLowerCase();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (!employeeId && !employeeEmail)) {
      res.status(400).json({ error: 'Vui lòng chọn ngày (YYYY-MM-DD) và nhân viên xếp ca.' });
      return;
    }
    const st = loadState();
    const emp =
      st.employees.find((e) => employeeId && e.id === employeeId) ||
      st.employees.find((e) => employeeEmail && e.email.toLowerCase() === employeeEmail);
    if (!emp) {
      res.status(404).json({ error: 'Không tìm thấy nhân viên. Vui lòng tải lại danh sách nhân sự.' });
      return;
    }
    const duplicate = st.shifts.find(
      (s) =>
        s.date === date &&
        s.shift === shift &&
        s.employeeId === emp.id &&
        s.position === position &&
        s.status === 'scheduled',
    );
    if (duplicate) {
      res.status(409).json({ error: 'Nhân viên này đã được xếp vào vị trí này trong ca.' });
      return;
    }
    const item: ShiftAssignment = {
      id: `sh-${crypto.randomBytes(4).toString('hex')}`,
      date,
      shift,
      employeeId: emp.id,
      employeeName: emp.fullName,
      employeeEmail: emp.email,
      position,
      status: 'scheduled',
      note: sanitizeStr(b.note, 140),
    };
    st.shifts.push(item);
    await saveState(st, 'shifts');
    res.status(201).json({ shift: item });
  });

  app.delete('/api/hr/shifts/:id', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const id = sanitizeStr(req.params.id, 80);
    const st = loadState();
    st.shifts = st.shifts.filter((s) => s.id !== id);
    await saveState(st, 'shifts');
    res.json({ ok: true });
  });

  // 7. Leave / Shift Swap Requests + 1-Tap Approval
  app.post('/api/hr/requests', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'staff');
    if (!auth) return;
    const b = req.body as Record<string, unknown>;
    const st = loadState();
    const type = b.type === 'swap' ? 'swap' : 'leave';
    const date = sanitizeStr(b.date, 20);
    const shiftRaw = sanitizeStr(b.shift, 20);
    const shift = (['morning', 'afternoon', 'evening'].includes(shiftRaw)
      ? shiftRaw
      : 'morning') as ShiftSlot;
    const reason = sanitizeStr(b.reason, 240);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !reason) {
      res.status(400).json({ error: 'Vui lòng chọn ngày ca trực và nhập lý do.' });
      return;
    }
    const requesterId = sanitizeStr(b.requesterId, 60);
    const callerEmail = (auth.email || '').toLowerCase();
    const emp =
      st.employees.find((e) => e.id === requesterId) ||
      st.employees.find((e) => callerEmail && e.email.toLowerCase() === callerEmail) ||
      st.employees[0];
    if (!emp) {
      res.status(400).json({ error: 'Chưa có hồ sơ nhân viên.' });
      return;
    }
    const targetEmp = b.targetEmployeeId
      ? st.employees.find((e) => e.id === sanitizeStr(b.targetEmployeeId, 60))
      : undefined;
    if (type === 'swap' && !targetEmp) {
      res.status(400).json({ error: 'Đơn đổi ca cần chọn nhân sự nhận ca thay thế.' });
      return;
    }

    const item: LeaveSwapRequest = {
      id: `lreq-${crypto.randomBytes(4).toString('hex')}`,
      type,
      requesterId: emp.id,
      requesterEmail: emp.email,
      requesterName: emp.fullName,
      date,
      shift,
      targetEmployeeId: targetEmp?.id,
      targetEmployeeName: targetEmp?.fullName,
      targetDate: sanitizeStr(b.targetDate, 20) || date,
      targetShift: (['morning', 'afternoon', 'evening'].includes(sanitizeStr(b.targetShift, 20))
        ? sanitizeStr(b.targetShift, 20)
        : shift) as ShiftSlot,
      reason,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    st.leaveSwapRequests = [item, ...st.leaveSwapRequests].slice(0, 500);
    await saveState(st, 'leaveSwapRequests');

    try {
      const shopInfo = await getAuthoritativeShopInfo();
      const shiftLabel = SHIFT_LABELS[item.shift] || item.shift;
      const payload = buildLeaveSwapApprovalTelegramPayload({
        id: item.id,
        requesterName: item.requesterName,
        type: item.type,
        date: item.date,
        shiftLabel,
        targetEmployeeName: item.targetEmployeeName,
        reason: item.reason,
        brandName: shopInfo.brandName || 'SỢI STORE',
      });
      const sent = await sendTelegramApprovalMessage(payload.text, payload.replyMarkup, shopInfo);
      if (sent.sent) {
        item.telegramChatId = sent.chatId;
        item.telegramMessageId = sent.messageId;
        await saveState(st, 'leaveSwapRequests', false);
      }
    } catch {
      // non-blocking telegram notify
    }

    res.status(201).json({ request: item });
  });

  app.post('/api/hr/requests/:id/decide', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const id = sanitizeStr(req.params.id, 80);
    const decision = (req.body as Record<string, unknown>).decision === 'rejected' ? 'reject' : 'approve';
    const result = await decideLeaveSwapInternal(id, decision, auth.email || 'Quản lý');
    if (result.notFound) {
      res.status(404).json({ error: 'Không tìm thấy đơn nghỉ phép / đổi ca.' });
      return;
    }
    if (result.alreadyProcessed) {
      res.status(409).json({ error: 'Đơn này đã được xử lý trước đó.' });
      return;
    }
    const st = loadState();
    res.json({ request: result.item, shifts: st.shifts });
  });

  // 8. Salary Advances & Payroll Generate / Publish / Staff Acknowledge
  app.post('/api/hr/advances', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'staff');
    if (!auth) return;
    const b = req.body as Record<string, unknown>;
    const employeeId = sanitizeStr(b.employeeId, 128);
    const employeeEmail = sanitizeStr(b.employeeEmail, 160).toLowerCase();
    const callerEmail = (auth.email || '').toLowerCase();
    const isManagerOrOwner = auth.roleTitle === 'owner' || auth.roleTitle === 'manager';
    const month = sanitizeStr(b.month, 10) || new Date().toISOString().slice(0, 7);
    const amount = Math.round(clampNum(b.amount, 0, 50_000, 50_000_000));
    const st = loadState();
    const emp = isManagerOrOwner
      ? st.employees.find((e) => employeeId && e.id === employeeId) ||
        st.employees.find((e) => employeeEmail && e.email.toLowerCase() === employeeEmail) ||
        st.employees.find((e) => callerEmail && e.email.toLowerCase() === callerEmail)
      : st.employees.find((e) => callerEmail && e.email.toLowerCase() === callerEmail) ||
        st.employees.find((e) => employeeId && e.id === employeeId);
    if (!emp) {
      res.status(404).json({ error: 'Không tìm thấy nhân viên. Vui lòng tải lại danh sách nhân sự.' });
      return;
    }
    if (amount <= 0) {
      res.status(400).json({ error: 'Vui lòng nhập số tiền tạm ứng hợp lệ.' });
      return;
    }
    const item: SalaryAdvanceRecord = {
      id: `adv-${crypto.randomBytes(4).toString('hex')}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      month,
      amount,
      reason: sanitizeStr(b.reason, 180) || 'Tạm ứng lương',
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    st.advances = [item, ...st.advances].slice(0, 500);
    await saveState(st, 'advances');

    try {
      const shopInfo = await getAuthoritativeShopInfo();
      const payload = buildAdvanceApprovalTelegramPayload({
        id: item.id,
        employeeName: item.employeeName,
        month: item.month,
        amount: item.amount,
        reason: item.reason,
        brandName: shopInfo.brandName || 'SỢI STORE',
      });
      const sent = await sendTelegramApprovalMessage(payload.text, payload.replyMarkup, shopInfo);
      if (sent.sent) {
        item.telegramChatId = sent.chatId;
        item.telegramMessageId = sent.messageId;
        await saveState(st, 'advances', false);
      }
    } catch {
      // non-blocking telegram notify
    }

    res.status(201).json({ advance: item });
  });

  app.post('/api/hr/advances/:id/decide', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const id = sanitizeStr(req.params.id, 80);
    const b = (req.body || {}) as Record<string, unknown>;
    const decision = b.decision === 'rejected' ? 'reject' : 'approve';
    const rejectedReason = sanitizeStr(b.rejectedReason, 200);
    const result = await decideAdvanceInternal(id, decision, auth.email || 'Quản lý', rejectedReason);
    if (result.notFound) {
      res.status(404).json({ error: 'Không tìm thấy yêu cầu tạm ứng lương.' });
      return;
    }
    if (result.alreadyProcessed) {
      res.status(409).json({ error: 'Yêu cầu tạm ứng này đã được xử lý trước đó.' });
      return;
    }
    res.json({ advance: result.item });
  });

  app.post('/api/hr/payroll/generate', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const b = req.body as Record<string, unknown>;
    const month = sanitizeStr(b.month, 10) || new Date().toISOString().slice(0, 7);
    const salesByEmployee =
      b.salesByEmployee && typeof b.salesByEmployee === 'object'
        ? (b.salesByEmployee as Record<string, number>)
        : {};
    const publishNow = Boolean(b.publish);

    const st = loadState();
    const nowIso = new Date().toISOString();
    const nextPayslips: PayslipRecord[] = [];

    for (const emp of st.employees.filter((e) => e.active !== false)) {
      const existing = st.payslips.find((p) => p.month === month && p.employeeId === emp.id);
      const rev = clampNum(salesByEmployee[emp.id] ?? salesByEmployee[emp.email], 0, 0, 5_000_000_000);
      const computed = calculateMonthlyPayroll({
        month,
        employee: emp,
        attendance: st.attendance,
        kpis: st.roleKpis,
        advances: st.advances,
        otRequests: st.otRequests,
        otHourlyRate: st.config.defaultOtHourlyRate ?? DEFAULT_OT_HOURLY_RATE,
        attributedSalesRevenue: rev,
      });
      const isPub = publishNow || existing?.status === 'published';
      nextPayslips.push({
        ...computed,
        status: isPub ? 'published' : 'draft',
        publishedAt: isPub ? existing?.publishedAt || nowIso : undefined,
        sentToEmail: isPub ? emp.email : undefined,
        acknowledgedAt: existing?.acknowledgedAt,
        acknowledgedBy: existing?.acknowledgedBy,
      });
    }

    st.payslips = [
      ...st.payslips.filter((p) => p.month !== month),
      ...nextPayslips,
    ].slice(0, 1000);
    await saveState(st, 'payroll');
    res.json({ payslips: nextPayslips });
  });

  app.post('/api/hr/payslips/:id/publish', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const id = sanitizeStr(req.params.id, 80);
    const st = loadState();
    const p = st.payslips.find((item) => item.id === id);
    if (!p) {
      res.status(404).json({ error: 'Không tìm thấy phiếu lương.' });
      return;
    }
    p.status = 'published';
    p.publishedAt = new Date().toISOString();
    p.sentToEmail = p.employeeEmail;
    await saveState(st, 'payslipPublish');
    res.json({ payslip: p });
  });

  app.post('/api/hr/payslips/:id/send-email', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const id = sanitizeStr(req.params.id, 80);
    const st = loadState();
    const p = st.payslips.find((item) => item.id === id);
    if (!p) {
      res.status(404).json({ error: 'Không tìm thấy phiếu lương.' });
      return;
    }
    const shopInfo = await getAuthoritativeShopInfo();
    const result = await sendPayslipEmail(p, shopInfo);
    if (!result.ok) {
      res.status(400).json({
        ok: false,
        error: result.error || 'Không thể gửi email phiếu lương qua Resend.',
        email: result,
      });
      return;
    }
    p.status = 'published';
    p.publishedAt = p.publishedAt || new Date().toISOString();
    p.sentToEmail = p.employeeEmail;
    await saveState(st, 'payslipEmail');
    res.json({ ok: true, payslip: p, email: result });
  });

  app.post('/api/hr/payslips/:id/ack', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'staff');
    if (!auth) return;
    const id = sanitizeStr(req.params.id, 80);
    const st = loadState();
    const p = st.payslips.find((item) => item.id === id);
    if (!p) {
      res.status(404).json({ error: 'Không tìm thấy phiếu lương.' });
      return;
    }
    const callerEmail = (auth.email || '').toLowerCase();
    if (
      auth.roleTitle === 'staff' &&
      callerEmail !== 'admin-gate' &&
      p.employeeEmail.toLowerCase() !== callerEmail &&
      p.employeeUid !== auth.uid
    ) {
      res.status(403).json({ error: 'Bạn chỉ có thể xác nhận phiếu lương của chính mình.' });
      return;
    }
    p.acknowledgedAt = new Date().toISOString();
    p.acknowledgedBy = auth.email || p.employeeEmail;
    await saveState(st, 'payslipAck');
    res.json({ payslip: p });
  });

  // 8B. OT Requests (50k/hour default) & 1-Tap Telegram Bot Approval
  app.post('/api/hr/ot-requests', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'staff');
    if (!auth) return;
    const b = (req.body || {}) as Record<string, unknown>;
    const date = sanitizeStr(b.date, 16);
    const startTime = sanitizeStr(b.startTime, 8);
    const endTime = sanitizeStr(b.endTime, 8);
    const workDescription = sanitizeStr(b.workDescription, 500);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Vui lòng chọn ngày OT hợp lệ (YYYY-MM-DD).' });
      return;
    }
    const computedHours = computeOtHoursFromRange(startTime, endTime);
    if (computedHours <= 0 || computedHours > 16) {
      res.status(400).json({ error: 'Vui lòng nhập giờ bắt đầu và giờ kết thúc OT hợp lệ (tối đa 16 giờ).' });
      return;
    }
    if (workDescription.length < 3) {
      res.status(400).json({ error: 'Vui lòng nhập nội dung công việc đã làm khi tăng ca.' });
      return;
    }

    const st = loadState();
    const callerEmail = (auth.email || '').toLowerCase();
    const requestedEmpId = sanitizeStr(b.employeeId, 80);
    const isManagerOrOwner = auth.roleTitle === 'owner' || auth.roleTitle === 'manager';

    let emp = isManagerOrOwner && requestedEmpId
      ? st.employees.find((e) => e.id === requestedEmpId)
      : undefined;
    if (!emp && callerEmail && callerEmail !== 'admin-gate') {
      emp = st.employees.find((e) => e.email.toLowerCase() === callerEmail);
    }
    if (!emp && isManagerOrOwner) {
      emp = st.employees[0];
    }

    const employeeId = emp?.id || `emp-${crypto.createHash('sha1').update(callerEmail || 'staff').digest('hex').slice(0, 8)}`;
    const employeeEmail = emp?.email || callerEmail || 'staff@soistore.id.vn';
    const employeeName = emp?.fullName || sanitizeStr(b.employeeName, 80) || employeeEmail.split('@')[0] || 'Nhân viên';
    const positionLabel = emp
      ? STAFF_POSITION_LABELS[emp.position] || emp.position
      : auth.roleTitle === 'owner'
        ? 'Chủ shop'
        : auth.roleTitle === 'manager'
          ? 'Quản lý ca'
          : 'Nhân viên';

    const ratePerHour = Math.max(
      0,
      Math.round(st.config.defaultOtHourlyRate ?? DEFAULT_OT_HOURLY_RATE),
    );
    const estimatedPay = Math.round(computedHours * ratePerHour);
    const nowIso = new Date().toISOString();

    const otRecord: OtRequestRecord = {
      id: `ot-${crypto.randomBytes(5).toString('hex')}`,
      employeeId,
      employeeEmail,
      employeeName,
      positionLabel,
      date,
      startTime,
      endTime,
      hours: computedHours,
      ratePerHour,
      estimatedPay,
      workDescription,
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    st.otRequests = [otRecord, ...st.otRequests].slice(0, 1000);
    await saveState(st, 'otRequests');

    let telegramResult: { sent: boolean; warning?: string } = { sent: false };
    try {
      const shopInfo = await getAuthoritativeShopInfo();
      const sentRes = await sendTelegramOtApprovalMessage(otRecord, shopInfo);
      telegramResult = { sent: sentRes.sent, warning: sentRes.warning };
      if (sentRes.sent) {
        otRecord.telegramChatId = sentRes.chatId;
        otRecord.telegramMessageId = sentRes.messageId;
        otRecord.updatedAt = new Date().toISOString();
        await saveState(st, 'otRequests', false);
      }
    } catch {
      telegramResult = { sent: false, warning: 'Không gửi được thông báo Telegram.' };
    }

    res.status(201).json({ otRequest: otRecord, telegram: telegramResult });
  });

  app.post('/api/hr/ot-requests/:id/decide', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const id = sanitizeStr(req.params.id, 80);
    const b = (req.body || {}) as Record<string, unknown>;
    const decision = b.decision === 'rejected' ? 'reject' : 'approve';
    const rejectedReason = sanitizeStr(b.rejectedReason, 240);
    const result = await decideOtInternal(id, decision, auth.email || 'Quản lý', rejectedReason);
    if (result.notFound) {
      res.status(404).json({ error: 'Không tìm thấy báo cáo OT.' });
      return;
    }
    if (result.alreadyProcessed) {
      res.status(409).json({ error: 'Báo cáo OT này đã được xử lý trước đó.' });
      return;
    }
    res.json({ otRequest: result.item });
  });

  app.get('/api/admin/telegram/status', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const shopInfo = await getAuthoritativeShopInfo();
    const creds = resolveTelegramCredentials(shopInfo);
    res.json({
      botTokenConfigured: Boolean(creds.botToken),
      tokenSource: creds.tokenSource,
      chatIdConfigured: Boolean(creds.chatId),
      webhookSecretConfigured: Boolean(creds.webhookSecret),
      webhookUrl: `${resolvePublicStoreUrl()}/api/telegram/webhook`,
    });
  });

  app.post('/api/admin/telegram/register-webhook', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const shopInfo = await getAuthoritativeShopInfo();
    const result = await registerTelegramWebhook(shopInfo);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  // 9. Role KPI Auto-Scoring & Quarterly Competency Review
  app.post('/api/hr/kpi/evaluate', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'staff');
    if (!auth) return;
    const b = req.body as Record<string, unknown>;
    const employeeId = sanitizeStr(b.employeeId, 128);
    const employeeEmail = sanitizeStr(b.employeeEmail, 160).toLowerCase();
    const callerEmail = (auth.email || '').toLowerCase();
    const isManagerOrOwner = auth.roleTitle === 'owner' || auth.roleTitle === 'manager';
    const month = sanitizeStr(b.month, 10) || new Date().toISOString().slice(0, 7);
    const st = loadState();
    const emp = isManagerOrOwner
      ? st.employees.find((e) => employeeId && e.id === employeeId) ||
        st.employees.find((e) => employeeEmail && e.email.toLowerCase() === employeeEmail) ||
        st.employees.find((e) => callerEmail && e.email.toLowerCase() === callerEmail)
      : st.employees.find((e) => callerEmail && e.email.toLowerCase() === callerEmail) ||
        st.employees.find((e) => employeeId && e.id === employeeId);
    if (!emp) {
      res.status(404).json({ error: 'Không tìm thấy nhân viên. Vui lòng tải lại danh sách nhân sự.' });
      return;
    }
    const roleRaw = sanitizeStr(b.role, 20);
    const role = (['warehouse', 'cskh', 'manager'].includes(roleRaw)
      ? roleRaw
      : emp.kpiRole) as KpiRoleType;

    const ordersPacked = Math.round(clampNum(b.ordersPacked, 0, 0, 50_000));
    const packingErrorRatePct = clampNum(b.packingErrorRatePct, 0, 0, 100);
    const avgSlaMinutes = clampNum(b.avgSlaMinutes, 10, 1, 1440);
    const csatScore = clampNum(b.csatScore, 8.5, 0, 10);
    const resolvedTickets = Math.round(clampNum(b.resolvedTickets, 0, 0, 50_000));
    const monthlyRevenue = Math.round(clampNum(b.monthlyRevenue, 0, 0, 5_000_000_000));
    const revenueTarget = Math.round(clampNum(b.revenueTarget, 120_000_000, 1_000_000, 5_000_000_000));
    const shrinkagePct = clampNum(b.shrinkagePct, 0.3, 0, 100);
    const baseBonusPool = Math.round(clampNum(b.baseBonusPool, 1_500_000, 0, 50_000_000));

    const scored = computeRoleKpiScore(role, {
      ordersPacked,
      packingErrorRatePct,
      avgSlaMinutes,
      csatScore,
      resolvedTickets,
      monthlyRevenue,
      revenueTarget,
      shrinkagePct,
      baseBonusPool,
    });

    const initialStatus: 'pending' | 'approved' = isManagerOrOwner && b.autoApprove === true ? 'approved' : 'pending';
    const record: RoleKpiEvaluation = {
      id: `kpi-${month}-${emp.id}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      employeeEmail: emp.email,
      month,
      role,
      ordersPacked: role === 'warehouse' ? ordersPacked : undefined,
      packingErrorRatePct: role === 'warehouse' ? packingErrorRatePct : undefined,
      avgSlaMinutes: role === 'cskh' ? avgSlaMinutes : undefined,
      csatScore: role === 'cskh' ? csatScore : undefined,
      resolvedTickets: role === 'cskh' ? resolvedTickets : undefined,
      monthlyRevenue: role === 'manager' ? monthlyRevenue : undefined,
      revenueTarget: role === 'manager' ? revenueTarget : undefined,
      shrinkagePct: role === 'manager' ? shrinkagePct : undefined,
      score: scored.score,
      grade: scored.grade,
      bonusAmount: scored.bonusAmount,
      note: sanitizeStr(b.note, 200),
      status: initialStatus,
      evaluatedAt: new Date().toISOString(),
    };

    st.roleKpis = [record, ...st.roleKpis.filter((k) => k.id !== record.id)].slice(0, 500);
    await saveState(st, 'roleKpis');

    if (initialStatus === 'pending') {
      try {
        const shopInfo = await getAuthoritativeShopInfo();
        const roleLabel = role === 'warehouse' ? 'Kho vận' : role === 'cskh' ? 'CSKH' : 'Quản lý';
        const payload = buildKpiApprovalTelegramPayload({
          id: record.id,
          staffName: record.employeeName,
          dateOrMonth: `Tháng ${record.month}`,
          shiftOrRoleLabel: `KPI ${roleLabel}`,
          summaryLine: `Điểm ${record.score}/100 (Hạng ${record.grade}) · Thưởng dự kiến +${Math.round(record.bonusAmount).toLocaleString('vi-VN')}đ`,
          note: record.note,
          brandName: shopInfo.brandName || 'SỢI STORE',
        });
        const sent = await sendTelegramApprovalMessage(payload.text, payload.replyMarkup, shopInfo);
        if (sent.sent) {
          record.telegramChatId = sent.chatId;
          record.telegramMessageId = sent.messageId;
          await saveState(st, 'roleKpis', false);
        }
      } catch {
        // non-blocking telegram notify
      }
    }

    res.status(201).json({ kpi: record });
  });

  app.post('/api/hr/kpi/:id/decide', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const id = sanitizeStr(req.params.id, 120);
    const b = (req.body || {}) as Record<string, unknown>;
    const decision = b.decision === 'rejected' ? 'reject' : 'approve';
    const rejectedReason = sanitizeStr(b.rejectedReason, 200);
    const result = await decideRoleKpiInternal(id, decision, auth.email || 'Quản lý', rejectedReason);
    if (result.notFound) {
      res.status(404).json({ error: 'Không tìm thấy đánh giá KPI.' });
      return;
    }
    if (result.alreadyProcessed) {
      res.status(409).json({ error: 'KPI này đã được xử lý trước đó.' });
      return;
    }
    res.json({ kpi: result.item });
  });

  app.post('/api/hr/reviews', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const b = req.body as Record<string, unknown>;
    const employeeId = sanitizeStr(b.employeeId, 128);
    const employeeEmail = sanitizeStr(b.employeeEmail, 160).toLowerCase();
    const quarter = sanitizeStr(b.quarter, 16) || `${new Date().getFullYear()}-Q1`;
    const st = loadState();
    const emp =
      st.employees.find((e) => employeeId && e.id === employeeId) ||
      st.employees.find((e) => employeeEmail && e.email.toLowerCase() === employeeEmail);
    if (!emp) {
      res.status(404).json({ error: 'Không tìm thấy nhân viên. Vui lòng tải lại danh sách nhân sự.' });
      return;
    }

    const empKpis = st.roleKpis.filter((k) => k.employeeId === emp.id);
    const defaultKpiAvg =
      empKpis.length > 0
        ? Math.round(empKpis.reduce((s, k) => s + k.score, 0) / empKpis.length)
        : 80;
    const kpiAvgScore = Math.round(clampNum(b.kpiAvgScore, defaultKpiAvg, 0, 100));
    const disciplineScore = Math.round(clampNum(b.disciplineScore, 88, 0, 100));
    const teamworkScore = Math.round(clampNum(b.teamworkScore, 88, 0, 100));
    const overallScore = Math.round(kpiAvgScore * 0.5 + disciplineScore * 0.25 + teamworkScore * 0.25);
    const promoteNow = Boolean(b.promoteNow);

    const existingReviews = st.quarterlyReviews.filter((r) => r.employeeId === emp.id);
    const prog = computeSalaryProgression(
      [{ overallScore } as QuarterlyReviewRecord, ...existingReviews],
      emp.gradeLevel,
    );
    const recommendedGrade = prog.eligibleForPromotion && prog.nextStep ? prog.nextStep.level : emp.gradeLevel;

    if (promoteNow && emp.gradeLevel < 5) {
      emp.gradeLevel = emp.gradeLevel + 1;
    }

    const record: QuarterlyReviewRecord = {
      id: `qrev-${crypto.randomBytes(4).toString('hex')}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      quarter,
      kpiAvgScore,
      disciplineScore,
      teamworkScore,
      overallScore,
      currentGrade: emp.gradeLevel,
      recommendedGrade,
      promoted: promoteNow,
      strengths: sanitizeStr(b.strengths, 240) || 'Hoàn thành tốt mục tiêu ca trực.',
      nextGoals: sanitizeStr(b.nextGoals, 240) || 'Duy trì KPI ≥ 85 điểm để tăng bậc.',
      reviewerName: auth.email || 'Quản lý',
      createdAt: new Date().toISOString(),
    };
    st.quarterlyReviews = [record, ...st.quarterlyReviews].slice(0, 500);
    await saveState(st, 'quarterlyReviews');
    res.status(201).json({ review: record, employee: emp });
  });

  // 10. Internal Notice Board (Pin Policy / Monthly Goal / Spot Bonus + Staff Ack)
  app.post('/api/hr/notices', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const b = req.body as Record<string, unknown>;
    const title = sanitizeStr(b.title, 120);
    const content = sanitizeStr(b.content, 800);
    if (!title || !content) {
      res.status(400).json({ error: 'Vui lòng nhập tiêu đề và nội dung thông báo.' });
      return;
    }
    const catRaw = sanitizeStr(b.category, 20);
    const category = (['policy', 'monthly_goal', 'spot_bonus', 'ops'].includes(catRaw)
      ? catRaw
      : 'policy') as NoticeCategory;

    const st = loadState();
    const notice: InternalNoticeRecord = {
      id: `not-${crypto.randomBytes(4).toString('hex')}`,
      title,
      content,
      category,
      pinned: Boolean(b.pinned),
      monthlyTargetRevenue: b.monthlyTargetRevenue
        ? Math.round(clampNum(b.monthlyTargetRevenue, 0, 0, 5_000_000_000))
        : undefined,
      spotBonusRule: sanitizeStr(b.spotBonusRule, 160) || undefined,
      authorName: auth.email || 'Ban Quản Lý',
      createdAt: new Date().toISOString(),
      acknowledgedEmails: [],
    };
    st.notices = [notice, ...st.notices].slice(0, 200);
    await saveState(st, 'notices');
    res.status(201).json({ notice });
  });

  const updateNoticeRecord = async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const id = sanitizeStr(req.params.id, 80);
    const b = (req.body || {}) as Record<string, unknown>;
    const st = loadState();
    const n = st.notices.find((item) => item.id === id);
    if (!n) {
      res.status(404).json({ error: 'Không tìm thấy thông báo.' });
      return;
    }
    if (typeof b.title === 'string') {
      const nextTitle = sanitizeStr(b.title, 120);
      if (!nextTitle) {
        res.status(400).json({ error: 'Tiêu đề thông báo không được để trống.' });
        return;
      }
      n.title = nextTitle;
    }
    if (typeof b.content === 'string') {
      const nextContent = sanitizeStr(b.content, 800);
      if (!nextContent) {
        res.status(400).json({ error: 'Nội dung thông báo không được để trống.' });
        return;
      }
      n.content = nextContent;
    }
    if (typeof b.category === 'string') {
      const catRaw = sanitizeStr(b.category, 20);
      if (['policy', 'monthly_goal', 'spot_bonus', 'ops'].includes(catRaw)) {
        n.category = catRaw as NoticeCategory;
      }
    }
    if (typeof b.pinned === 'boolean') n.pinned = b.pinned;
    if ('spotBonusRule' in b) {
      n.spotBonusRule = typeof b.spotBonusRule === 'string' ? sanitizeStr(b.spotBonusRule, 160) || undefined : undefined;
    }
    if ('monthlyTargetRevenue' in b) {
      const targetNum = Number(b.monthlyTargetRevenue);
      n.monthlyTargetRevenue =
        n.category === 'monthly_goal' && Number.isFinite(targetNum) && targetNum > 0
          ? Math.round(clampNum(targetNum, 0, 0, 5_000_000_000))
          : undefined;
    } else if (n.category !== 'monthly_goal') {
      n.monthlyTargetRevenue = undefined;
    }
    await saveState(st, 'notices');
    res.json({ ok: true, notice: n });
  };

  const deleteNoticeRecord = async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const id = sanitizeStr(req.params.id, 80);
    const st = loadState();
    const exists = st.notices.some((item) => item.id === id);
    if (!exists) {
      res.status(404).json({ error: 'Không tìm thấy thông báo.' });
      return;
    }
    st.notices = st.notices.filter((item) => item.id !== id);
    await saveState(st, 'notices');
    res.json({ ok: true, id });
  };

  app.patch('/api/hr/notices/:id', updateNoticeRecord);
  app.put('/api/admin/announcements/:id', updateNoticeRecord);
  app.delete('/api/hr/notices/:id', deleteNoticeRecord);
  app.delete('/api/admin/announcements/:id', deleteNoticeRecord);

  app.post('/api/hr/notices/:id/ack', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'staff');
    if (!auth) return;
    const id = sanitizeStr(req.params.id, 80);
    const st = loadState();
    const n = st.notices.find((item) => item.id === id);
    if (!n) {
      res.status(404).json({ error: 'Không tìm thấy thông báo.' });
      return;
    }
    const email = (auth.email || 'staff@soistudio.vn').toLowerCase();
    if (!n.acknowledgedEmails.includes(email)) {
      n.acknowledgedEmails.push(email);
      await saveState(st, 'noticesAck');
    }
    res.json({ notice: n });
  });

  // 11. Active Device Sessions & Instant Remote Logout
  app.post('/api/hr/sessions/heartbeat', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'staff');
    if (!auth) return;
    const b = req.body as Record<string, unknown>;
    const deviceId = sanitizeStr(req.headers['x-admin-device-id'] || b.deviceId, 120);
    if (!deviceId) {
      res.status(400).json({ error: 'Thiếu mã phiên thiết bị.' });
      return;
    }
    const st = loadState();
    const existing = st.sessions.find((s) => s.deviceId === deviceId);
    if (existing?.revoked) {
      res.status(401).json({ error: 'Phiên thiết bị đã bị đăng xuất từ xa.', revoked: true });
      return;
    }
    const uaInfo = parseUserAgentDeviceInfo(
      sanitizeStr(req.headers['user-agent'] || b.userAgent, 300),
    );
    const ip = sanitizeStr(
      req.headers['x-forwarded-for']?.toString().split(',')[0] || req.socket.remoteAddress || 'unknown',
      64,
    );
    const nowIso = new Date().toISOString();
    const roleTitle = auth.roleTitle || 'owner';
    const nextSession: AdminDeviceSession = {
      deviceId,
      uid: auth.uid || existing?.uid,
      email: auth.email || existing?.email || 'admin-gate',
      displayName: sanitizeStr(b.displayName, 80) || existing?.displayName || auth.email || 'Quản trị viên',
      roleTitle,
      browser: uaInfo.browser,
      os: uaInfo.os,
      deviceType: uaInfo.deviceType,
      ip,
      createdAt: existing?.createdAt || nowIso,
      lastActiveAt: nowIso,
      revoked: false,
    };
    st.sessions = [
      nextSession,
      ...st.sessions.filter((s) => s.deviceId !== deviceId),
    ].slice(0, 120);
    await saveState(st, 'sessions', false);
    res.json({ session: nextSession });
  });

  app.post('/api/hr/sessions/:deviceId/revoke', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'staff');
    if (!auth) return;
    const targetDeviceId = sanitizeStr(req.params.deviceId, 120);
    const st = loadState();
    const target = st.sessions.find((s) => s.deviceId === targetDeviceId);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy phiên thiết bị.' });
      return;
    }
    const callerEmail = (auth.email || '').toLowerCase();
    if (
      auth.roleTitle === 'staff' &&
      callerEmail !== 'admin-gate' &&
      target.email.toLowerCase() !== callerEmail
    ) {
      res.status(403).json({ error: 'Nhân viên chỉ được đăng xuất từ xa thiết bị của chính mình.' });
      return;
    }
    if (auth.roleTitle === 'manager' && target.roleTitle === 'owner') {
      res.status(403).json({ error: 'Quản lý không thể đăng xuất từ xa thiết bị của Chủ sở hữu.' });
      return;
    }

    target.revoked = true;
    target.revokedAt = new Date().toISOString();
    target.revokedBy = auth.email || 'admin';
    await saveState(st, 'sessionRevoked', false);

    broadcast({
      type: 'admin:session_revoked',
      payload: {
        deviceId: target.deviceId,
        email: target.email,
        revokedBy: target.revokedBy,
      },
      timestamp: Date.now(),
    });
    res.json({ ok: true, revokedDeviceId: target.deviceId });
  });

  app.post('/api/hr/sessions/revoke-others', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const currentDeviceId = sanitizeStr(
      req.headers['x-admin-device-id'] || (req.body as Record<string, unknown>).currentDeviceId,
      120,
    );
    const st = loadState();
    const nowIso = new Date().toISOString();
    const revokedIds: string[] = [];
    for (const s of st.sessions) {
      if (auth.roleTitle === 'manager' && s.roleTitle === 'owner') continue;
      if (s.deviceId !== currentDeviceId && !s.revoked) {
        s.revoked = true;
        s.revokedAt = nowIso;
        s.revokedBy = auth.email || 'admin';
        revokedIds.push(s.deviceId);
      }
    }
    await saveState(st, 'sessionsRevokeOthers', false);
    for (const devId of revokedIds) {
      broadcast({
        type: 'admin:session_revoked',
        payload: { deviceId: devId, revokedBy: auth.email || 'admin' },
        timestamp: Date.now(),
      });
    }
    res.json({ ok: true, revokedCount: revokedIds.length });
  });

  // Cloud hydration endpoint: Manager or Owner restores persisted employee list from Firestore after a fresh publish
  app.post('/api/hr/employees/sync-from-cloud', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const callerRole = auth.roleTitle || 'owner';
    const b = req.body as { employees?: unknown };
    if (!Array.isArray(b.employees) || b.employees.length > 100) {
      res.status(400).json({ error: 'Danh sách nhân viên đồng bộ không hợp lệ.' });
      return;
    }
    const st = loadState();
    const existingByEmail = new Map(
      st.employees.map((e) => [e.email.trim().toLowerCase(), e]),
    );
    const nextList: EmployeeCompProfile[] = [];
    const seenEmails = new Set<string>();
    for (const item of b.employees) {
      if (!item || typeof item !== 'object') continue;
      const raw = item as Partial<EmployeeCompProfile>;
      const cleanEmail = sanitizeStr(raw.email, 160).toLowerCase();
      if (!cleanEmail || cleanEmail === bootstrapEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) continue;
      if (seenEmails.has(cleanEmail)) continue;
      seenEmails.add(cleanEmail);
      const prev = existingByEmail.get(cleanEmail);
      let roleTitle: 'owner' | 'manager' | 'staff' =
        raw.roleTitle === 'owner' || raw.roleTitle === 'manager' || raw.roleTitle === 'staff'
          ? raw.roleTitle
          : 'staff';
      if (callerRole !== 'owner' && roleTitle !== 'staff') {
        roleTitle = prev?.roleTitle || roleTitle;
      }
      const position: EmployeeCompProfile['position'] =
        raw.position === 'cashier' ||
        raw.position === 'packer' ||
        raw.position === 'support' ||
        raw.position === 'manager'
          ? raw.position
          : 'cashier';
      const kpiRole: KpiRoleType =
        raw.kpiRole === 'warehouse' || raw.kpiRole === 'cskh' || raw.kpiRole === 'manager'
          ? raw.kpiRole
          : 'warehouse';
      const cleanedSections = sanitizeAllowedSections(raw.allowedSections);
      nextList.push({
        id: sanitizeStr(raw.id, 128) || prev?.id || `emp-${crypto.createHash('sha1').update(cleanEmail).digest('hex').slice(0, 10)}`,
        email: cleanEmail,
        uid: sanitizeStr(raw.uid || prev?.uid || '', 128) || undefined,
        lastLinkedAt: sanitizeStr(raw.lastLinkedAt || prev?.lastLinkedAt || '', 40) || undefined,
        fullName: sanitizeStr(raw.fullName, 80) || cleanEmail.split('@')[0],
        position,
        kpiRole,
        roleTitle,
        allowedSections:
          cleanedSections && cleanedSections.length > 0
            ? Array.from(new Set([...cleanedSections, 'hr']))
            : ['hr'],
        baseMonthlySalary: Math.round(clampNum(raw.baseMonthlySalary, 8_000_000, 0, 100_000_000)),
        hourlyRate: Math.round(clampNum(raw.hourlyRate, 40_000, 0, 1_000_000)),
        mealAllowancePerDay: Math.round(clampNum(raw.mealAllowancePerDay, 35_000, 0, 500_000)),
        overtimeMultiplier: clampNum(raw.overtimeMultiplier, 1.5, 1, 5),
        latePenaltyPerMinute: Math.round(clampNum(raw.latePenaltyPerMinute, 2_000, 0, 100_000)),
        salesCommissionPct: clampNum(raw.salesCommissionPct, 1, 0, 30),
        gradeLevel: Math.round(clampNum(raw.gradeLevel, 1, 1, 5)),
        active: raw.active !== false,
      });
    }
    if (nextList.length > 0) {
      if (callerRole !== 'owner') {
        for (const prevEmp of st.employees) {
          const emailLower = prevEmp.email.trim().toLowerCase();
          if ((prevEmp.roleTitle === 'owner' || prevEmp.roleTitle === 'manager') && !seenEmails.has(emailLower)) {
            nextList.push(prevEmp);
          }
        }
      }
      st.employees = nextList;
      await saveState(st, 'employees', false);
    }
    res.json({ ok: true, count: st.employees.length, employees: st.employees });
  });

  // Cloud export & hydration for operational HR workforce sections (config, shifts, attendance, advances, KPIs, reviews, payslips, notices, requests)
  app.get('/api/hr/workforce/cloud-export', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const st = loadState();
    res.json({
      config: st.config,
      shifts: st.shifts,
      attendance: st.attendance,
      advances: st.advances,
      roleKpis: st.roleKpis,
      quarterlyReviews: st.quarterlyReviews,
      payslips: st.payslips,
      notices: st.notices,
      leaveSwapRequests: st.leaveSwapRequests,
      otRequests: st.otRequests,
      updatedAt: st.updatedAt,
    });
  });

  app.post('/api/hr/workforce/sync-from-cloud', async (req: Request, res: Response) => {
    const auth = await requireAdmin(req, res, 'manager');
    if (!auth) return;
    const rawBody = (req.body || {}) as Record<string, unknown>;
    const sectionsBag =
      rawBody.sections && typeof rawBody.sections === 'object'
        ? (rawBody.sections as Record<string, { config?: Record<string, unknown>; items?: unknown[] }>)
        : null;
    const body = rawBody as Partial<HrWorkforceState>;
    const st = loadState();

    const incomingConfig =
      (sectionsBag?.config?.config && typeof sectionsBag.config.config === 'object'
        ? sectionsBag.config.config
        : body.config && typeof body.config === 'object'
          ? body.config
          : null);

    if (incomingConfig) {
      const sanitizedCloud = sanitizeHrWorkforceState({
        ...st,
        config: { ...st.config, ...incomingConfig },
      });
      st.config = sanitizedCloud.config;
    }

    for (const section of HR_WORKFORCE_LIST_SECTIONS) {
      const incoming = sectionsBag
        ? sectionsBag[section]?.items
        : body[section];
      if (!Array.isArray(incoming)) continue;
      if (section === 'shifts') {
        st.shifts = mergeHrWorkforceSectionItems(incoming as ShiftAssignment[], st.shifts, 2000);
      } else if (section === 'attendance') {
        st.attendance = mergeHrWorkforceSectionItems(incoming as AttendanceRecord[], st.attendance, 2000);
      } else if (section === 'advances') {
        st.advances = mergeHrWorkforceSectionItems(incoming as SalaryAdvanceRecord[], st.advances, 500);
      } else if (section === 'roleKpis') {
        st.roleKpis = mergeHrWorkforceSectionItems(incoming as RoleKpiEvaluation[], st.roleKpis, 500);
      } else if (section === 'quarterlyReviews') {
        st.quarterlyReviews = mergeHrWorkforceSectionItems(incoming as QuarterlyReviewRecord[], st.quarterlyReviews, 500);
      } else if (section === 'payslips') {
        st.payslips = mergeHrWorkforceSectionItems(incoming as PayslipRecord[], st.payslips, 1000);
      } else if (section === 'notices') {
        st.notices = mergeHrWorkforceSectionItems(incoming as InternalNoticeRecord[], st.notices, 200);
      } else if (section === 'leaveSwapRequests') {
        st.leaveSwapRequests = mergeHrWorkforceSectionItems(incoming as LeaveSwapRequest[], st.leaveSwapRequests, 500);
      } else if (section === 'otRequests') {
        st.otRequests = mergeHrWorkforceSectionItems(incoming as OtRequestRecord[], st.otRequests, 1000);
      }
    }

    await saveState(st, 'workforceCloudHydrate', false);
    res.json({
      ok: true,
      state: st,
      config: st.config,
      shifts: st.shifts,
      attendance: st.attendance,
      advances: st.advances,
      roleKpis: st.roleKpis,
      quarterlyReviews: st.quarterlyReviews,
      payslips: st.payslips,
      notices: st.notices,
      leaveSwapRequests: st.leaveSwapRequests,
      otRequests: st.otRequests,
      updatedAt: st.updatedAt,
    });
  });

  async function decideOtInternal(
    id: string,
    decision: 'approve' | 'reject',
    actorLabel: string,
    rejectedReason?: string,
  ): Promise<HrDecisionResult<OtRequestRecord>> {
    const st = loadState();
    const target = st.otRequests.find((r) => r.id === id);
    if (!target) return { ok: false, notFound: true, toastText: 'Không tìm thấy báo cáo OT.' };
    if (target.status !== 'pending') {
      return {
        ok: false,
        alreadyProcessed: true,
        currentStatus: target.status,
        item: target,
        toastText: target.status === 'approved' ? 'Báo cáo OT này đã được duyệt trước đó.' : 'Báo cáo OT này đã bị từ chối trước đó.',
      };
    }
    const nowIso = new Date().toISOString();
    const hhmm = formatVietnamTimeHHmm(nowIso);
    const payText = `${Math.round(target.estimatedPay || 0).toLocaleString('vi-VN')}đ`;
    target.status = decision === 'approve' ? 'approved' : 'rejected';
    target.approvedBy = actorLabel;
    target.approvedAt = nowIso;
    target.updatedAt = nowIso;
    target.rejectedReason = decision === 'reject' ? (rejectedReason || 'Không duyệt') : undefined;
    await saveState(st, 'otDecision');

    const shopInfo = await getAuthoritativeShopInfo();
    const baseText = buildOtTelegramMessageText(target, shopInfo.brandName || 'SỢI STORE');
    const footer =
      decision === 'approve'
        ? `✅ ĐÃ DUYỆT bởi ${actorLabel} lúc ${hhmm} (+${payText})`
        : `❌ KHÔNG DUYỆT bởi ${actorLabel} lúc ${hhmm}${target.rejectedReason ? ` (${target.rejectedReason})` : ''}`;

    if (target.telegramChatId && target.telegramMessageId) {
      void editTelegramMessageText(target.telegramChatId, target.telegramMessageId, `${baseText}\n\n${footer}`, shopInfo);
    }

    const resolveEmpEmail = (params: { employeeId?: string; employeeName?: string; employeeEmail?: string }): string | null => {
      if (params.employeeEmail && params.employeeEmail.includes('@')) return params.employeeEmail.trim().toLowerCase();
      const stateNow = loadState();
      const byId = params.employeeId
        ? stateNow.employees.find((e) => e.id === params.employeeId)
        : undefined;
      if (byId?.email) return byId.email.trim().toLowerCase();
      const cleanName = (params.employeeName || '').trim().toLowerCase();
      if (cleanName) {
        const byName = stateNow.employees.find((e) => e.fullName.trim().toLowerCase() === cleanName);
        if (byName?.email) return byName.email.trim().toLowerCase();
      }
      return null;
    };

    const targetEmail = resolveEmpEmail({
      employeeId: target.employeeId,
      employeeName: target.employeeName,
      employeeEmail: target.employeeEmail,
    });
    if (targetEmail) {
      void sendHrDecisionEmail({
        to: targetEmail,
        employeeName: target.employeeName,
        requestKind: 'ot',
        decision: decision === 'approve' ? 'approved' : 'rejected',
        detailLines: [
          `Ngày tăng ca: ${target.date}`,
          `Khung giờ: ${target.startTime} – ${target.endTime} (${target.hours} giờ)`,
          `Mức tính OT: ${(target.ratePerHour || DEFAULT_OT_HOURLY_RATE).toLocaleString('vi-VN')}₫/giờ · Dự kiến ${payText}`,
          target.workDescription ? `Nội dung công việc: ${target.workDescription}` : '',
        ],
        approverName: actorLabel,
        decidedAtVn: formatVietnamTimestamp(nowIso),
        note: target.rejectedReason,
        shopInfo,
      }).catch((err) => {
        console.error('[HR Email] Failed to send OT decision email:', err instanceof Error ? err.message : err);
      });
    }

    return {
      ok: true,
      item: target,
      toastText: decision === 'approve' ? `✅ Đã duyệt OT (+${payText})` : '❌ Đã từ chối báo cáo OT',
      telegramFooter: footer,
      telegramChatId: target.telegramChatId,
      telegramMessageId: target.telegramMessageId,
      telegramBaseText: baseText,
    };
  }

  async function decideLeaveSwapInternal(
    id: string,
    decision: 'approve' | 'reject',
    actorLabel: string,
  ): Promise<HrDecisionResult<LeaveSwapRequest>> {
    const st = loadState();
    const target = st.leaveSwapRequests.find((r) => r.id === id);
    if (!target) return { ok: false, notFound: true, toastText: 'Không tìm thấy đơn nghỉ phép / đổi ca.' };
    if (target.status !== 'pending') {
      return {
        ok: false,
        alreadyProcessed: true,
        currentStatus: target.status,
        item: target,
        toastText: target.status === 'approved' ? 'Đơn này đã được duyệt trước đó.' : 'Đơn này đã bị từ chối trước đó.',
      };
    }
    const nowIso = new Date().toISOString();
    const hhmm = formatVietnamTimeHHmm(nowIso);
    target.status = decision === 'approve' ? 'approved' : 'rejected';
    target.reviewedBy = actorLabel;
    target.reviewedAt = nowIso;
    if (decision === 'approve') {
      st.shifts = applyApprovedLeaveOrSwapToShifts(st.shifts, target);
    }
    await saveState(st, 'leaveSwapDecision');

    const shopInfo = await getAuthoritativeShopInfo();
    const shiftLabel = SHIFT_LABELS[target.shift] || target.shift;
    const baseText = buildLeaveSwapApprovalTelegramPayload({
      id: target.id,
      requesterName: target.requesterName,
      type: target.type,
      date: target.date,
      shiftLabel,
      targetEmployeeName: target.targetEmployeeName,
      reason: target.reason,
      brandName: shopInfo.brandName || 'SỢI STORE',
    }).text;
    const footer =
      decision === 'approve'
        ? `✅ ĐÃ DUYỆT NGHỈ/ĐỔI CA bởi ${actorLabel} lúc ${hhmm}`
        : `❌ KHÔNG DUYỆT bởi ${actorLabel} lúc ${hhmm}`;

    if (target.telegramChatId && target.telegramMessageId) {
      void editTelegramMessageText(target.telegramChatId, target.telegramMessageId, `${baseText}\n\n${footer}`, shopInfo);
    }

    const empRec = st.employees.find(
      (e) => e.id === target.requesterId || e.fullName.trim().toLowerCase() === target.requesterName.trim().toLowerCase(),
    );
    const requesterEmail = target.requesterEmail || empRec?.email || '';
    if (requesterEmail) {
      void sendHrDecisionEmail({
        to: requesterEmail,
        employeeName: target.requesterName,
        requestKind: 'leave_swap',
        decision: decision === 'approve' ? 'approved' : 'rejected',
        detailLines: [
          `Hình thức: ${target.type === 'swap' ? 'Đổi ca' : 'Nghỉ phép'}`,
          `Ngày áp dụng: ${target.date} · ${shiftLabel}`,
          target.targetEmployeeName ? `Đổi với nhân sự: ${target.targetEmployeeName}` : '',
          target.reason ? `Lý do: ${target.reason}` : '',
        ],
        approverName: actorLabel,
        decidedAtVn: formatVietnamTimestamp(nowIso),
        shopInfo,
      }).catch((err) => {
        console.error('[HR Email] Failed to send leave/swap decision email:', err instanceof Error ? err.message : err);
      });
    }

    return {
      ok: true,
      item: target,
      toastText: decision === 'approve' ? '✅ Đã duyệt nghỉ/đổi ca' : '❌ Đã từ chối đơn nghỉ/đổi ca',
      telegramFooter: footer,
      telegramChatId: target.telegramChatId,
      telegramMessageId: target.telegramMessageId,
      telegramBaseText: baseText,
    };
  }

  async function decideAdvanceInternal(
    id: string,
    decision: 'approve' | 'reject',
    actorLabel: string,
    rejectedReason?: string,
  ): Promise<HrDecisionResult<SalaryAdvanceRecord>> {
    const st = loadState();
    const target = st.advances.find((a) => a.id === id);
    if (!target) return { ok: false, notFound: true, toastText: 'Không tìm thấy yêu cầu tạm ứng lương.' };
    const currentStatus = target.status || 'approved';
    if (currentStatus !== 'pending') {
      return {
        ok: false,
        alreadyProcessed: true,
        currentStatus,
        item: target,
        toastText: currentStatus === 'approved' ? 'Yêu cầu tạm ứng này đã được duyệt trước đó.' : 'Yêu cầu tạm ứng này đã bị từ chối trước đó.',
      };
    }
    const nowIso = new Date().toISOString();
    const hhmm = formatVietnamTimeHHmm(nowIso);
    const amtText = `${Math.round(target.amount || 0).toLocaleString('vi-VN')}đ`;
    target.status = decision === 'approve' ? 'approved' : 'rejected';
    target.approvedBy = actorLabel;
    target.approvedAt = nowIso;
    target.rejectedReason = decision === 'reject' ? (rejectedReason || 'Không duyệt') : undefined;
    await saveState(st, 'advances');

    const shopInfo = await getAuthoritativeShopInfo();
    const baseText = buildAdvanceApprovalTelegramPayload({
      id: target.id,
      employeeName: target.employeeName,
      month: target.month,
      amount: target.amount,
      reason: target.reason,
      brandName: shopInfo.brandName || 'SỢI STORE',
    }).text;
    const footer =
      decision === 'approve'
        ? `✅ ĐÃ DUYỆT TẠM ỨNG (${amtText}) bởi ${actorLabel} lúc ${hhmm} · Đã tự động trừ vào bảng lương ${target.month}`
        : `❌ TỪ CHỐI TẠM ỨNG bởi ${actorLabel} lúc ${hhmm}`;

    if (target.telegramChatId && target.telegramMessageId) {
      void editTelegramMessageText(target.telegramChatId, target.telegramMessageId, `${baseText}\n\n${footer}`, shopInfo);
    }

    const empRec = st.employees.find(
      (e) => e.id === target.employeeId || e.fullName.trim().toLowerCase() === target.employeeName.trim().toLowerCase(),
    );
    if (empRec?.email) {
      void sendHrDecisionEmail({
        to: empRec.email,
        employeeName: target.employeeName,
        requestKind: 'advance',
        decision: decision === 'approve' ? 'approved' : 'rejected',
        detailLines: [
          `Kỳ lương: ${target.month}`,
          `Số tiền tạm ứng: ${amtText}`,
          target.reason ? `Lý do: ${target.reason}` : '',
        ],
        approverName: actorLabel,
        decidedAtVn: formatVietnamTimestamp(nowIso),
        note: target.rejectedReason,
        shopInfo,
      }).catch((err) => {
        console.error('[HR Email] Failed to send advance decision email:', err instanceof Error ? err.message : err);
      });
    }

    return {
      ok: true,
      item: target,
      toastText: decision === 'approve' ? `✅ Đã duyệt ứng ${amtText}` : '❌ Đã từ chối tạm ứng',
      telegramFooter: footer,
      telegramChatId: target.telegramChatId,
      telegramMessageId: target.telegramMessageId,
      telegramBaseText: baseText,
    };
  }

  async function decideRoleKpiInternal(
    id: string,
    decision: 'approve' | 'reject',
    actorLabel: string,
    rejectedReason?: string,
  ): Promise<HrDecisionResult<RoleKpiEvaluation>> {
    const st = loadState();
    const target = st.roleKpis.find((k) => k.id === id);
    if (!target) return { ok: false, notFound: true, toastText: 'Không tìm thấy đánh giá KPI.' };
    const currentStatus = target.status || 'approved';
    if (currentStatus !== 'pending') {
      return {
        ok: false,
        alreadyProcessed: true,
        currentStatus,
        item: target,
        toastText: currentStatus === 'approved' ? 'KPI này đã được duyệt trước đó.' : 'KPI này đã bị từ chối trước đó.',
      };
    }
    const nowIso = new Date().toISOString();
    const hhmm = formatVietnamTimeHHmm(nowIso);
    target.status = decision === 'approve' ? 'approved' : 'rejected';
    target.approvedBy = actorLabel;
    target.approvedAt = nowIso;
    target.rejectedReason = decision === 'reject' ? (rejectedReason || 'Không duyệt') : undefined;
    await saveState(st, 'roleKpis');

    const shopInfo = await getAuthoritativeShopInfo();
    const roleLabel = target.role === 'warehouse' ? 'Kho vận' : target.role === 'cskh' ? 'CSKH' : 'Quản lý';
    const baseText = buildKpiApprovalTelegramPayload({
      id: target.id,
      staffName: target.employeeName,
      dateOrMonth: `Tháng ${target.month}`,
      shiftOrRoleLabel: `KPI ${roleLabel}`,
      summaryLine: `Điểm ${target.score}/100 (Hạng ${target.grade}) · Thưởng +${Math.round(target.bonusAmount).toLocaleString('vi-VN')}đ`,
      note: target.note,
      brandName: shopInfo.brandName || 'SỢI STORE',
    }).text;
    const footer =
      decision === 'approve'
        ? `✅ ĐÃ DUYỆT KPI bởi ${actorLabel} lúc ${hhmm}`
        : `❌ KHÔNG DUYỆT KPI bởi ${actorLabel} lúc ${hhmm}`;

    if (target.telegramChatId && target.telegramMessageId) {
      void editTelegramMessageText(target.telegramChatId, target.telegramMessageId, `${baseText}\n\n${footer}`, shopInfo);
    }

    const empRec = st.employees.find(
      (e) => e.id === target.employeeId || e.fullName.trim().toLowerCase() === target.employeeName.trim().toLowerCase(),
    );
    if (empRec?.email) {
      void sendHrDecisionEmail({
        to: empRec.email,
        employeeName: target.employeeName,
        requestKind: 'role_kpi',
        decision: decision === 'approve' ? 'approved' : 'rejected',
        detailLines: [
          `Kỳ đánh giá: Tháng ${target.month} · Vai trò ${roleLabel}`,
          `Điểm KPI: ${target.score}/100 (Hạng ${target.grade})`,
          `Thưởng dự kiến: +${Math.round(target.bonusAmount || 0).toLocaleString('vi-VN')}₫`,
          target.note ? `Nhận xét: ${target.note}` : '',
        ],
        approverName: actorLabel,
        decidedAtVn: formatVietnamTimestamp(nowIso),
        note: target.rejectedReason,
        shopInfo,
      }).catch((err) => {
        console.error('[HR Email] Failed to send role KPI decision email:', err instanceof Error ? err.message : err);
      });
    }

    return {
      ok: true,
      item: target,
      toastText: decision === 'approve' ? '✅ Đã duyệt KPI' : '❌ Đã từ chối KPI',
      telegramFooter: footer,
      telegramChatId: target.telegramChatId,
      telegramMessageId: target.telegramMessageId,
      telegramBaseText: baseText,
    };
  }

  activeHrApprovalBridge = {
    decideOt: decideOtInternal,
    decideLeaveSwap: decideLeaveSwapInternal,
    decideAdvance: decideAdvanceInternal,
    decideRoleKpi: decideRoleKpiInternal,
    findEmployeeEmail: (params) => {
      if (params.employeeEmail && params.employeeEmail.includes('@')) {
        return params.employeeEmail.trim().toLowerCase();
      }
      const st = loadState();
      if (params.employeeId) {
        const byId = st.employees.find((e) => e.id === params.employeeId);
        if (byId?.email) return byId.email.trim().toLowerCase();
      }
      const cleanName = (params.employeeName || '').trim().toLowerCase();
      if (cleanName) {
        const byName = st.employees.find((e) => e.fullName.trim().toLowerCase() === cleanName);
        if (byName?.email) return byName.email.trim().toLowerCase();
      }
      return null;
    },
    getPendingSnapshot: () => {
      const st = filterHrStateToRealEmployees(loadState());
      return {
        otRequests: st.otRequests.filter((r) => r.status === 'pending'),
        leaveSwapRequests: st.leaveSwapRequests.filter((r) => r.status === 'pending'),
        advances: st.advances.filter((a) => a.status === 'pending'),
        roleKpis: st.roleKpis.filter((k) => k.status === 'pending'),
      };
    },
    getDailySnapshot: (dateYmd: string) => {
      const st = filterHrStateToRealEmployees(loadState());
      return {
        attendanceRecords: st.attendance.filter((a) => a.date === dateYmd),
        otRequests: st.otRequests.filter((r) => r.date === dateYmd),
        activeEmployees: st.employees
          .filter((e) => e.active !== false)
          .map((e) => ({ id: e.id, email: e.email, fullName: e.fullName, active: e.active })),
      };
    },
    getRangeSnapshot: (startYmd: string, endYmd: string) => {
      const st = filterHrStateToRealEmployees(loadState());
      return {
        attendanceRecords: st.attendance.filter((a) => a.date >= startYmd && a.date <= endYmd),
        otRequests: st.otRequests.filter((r) => r.date >= startYmd && r.date <= endYmd),
        activeEmployees: st.employees
          .filter((e) => e.active !== false)
          .map((e) => ({ id: e.id, email: e.email, fullName: e.fullName, active: e.active })),
      };
    },
    cleanupDemoHr: async () => {
      const before = loadState();
      const cleaned = filterHrStateToRealEmployees(before);
      const keptEmpIds = new Set(cleaned.employees.map((e) => e.id));
      const deletedEmployees = before.employees.filter((e) => !keptEmpIds.has(e.id));
      const result: HrDemoCleanupResult = {
        employeesDeleted: deletedEmployees.length,
        deletedEmployeeNames: deletedEmployees.map((e) => e.fullName || e.email || e.id),
        attendanceDeleted: Math.max(0, before.attendance.length - cleaned.attendance.length),
        shiftsDeleted: Math.max(0, before.shifts.length - cleaned.shifts.length),
        leaveSwapDeleted: Math.max(0, before.leaveSwapRequests.length - cleaned.leaveSwapRequests.length),
        otDeleted: Math.max(0, before.otRequests.length - cleaned.otRequests.length),
        advancesDeleted: Math.max(0, before.advances.length - cleaned.advances.length),
        roleKpisDeleted: Math.max(0, before.roleKpis.length - cleaned.roleKpis.length),
        quarterlyReviewsDeleted: Math.max(0, before.quarterlyReviews.length - cleaned.quarterlyReviews.length),
        payslipsDeleted: Math.max(0, before.payslips.length - cleaned.payslips.length),
        noticesDeleted: Math.max(0, before.notices.length - cleaned.notices.length),
        totalDeleted: 0,
      };
      result.totalDeleted =
        result.employeesDeleted +
        result.attendanceDeleted +
        result.shiftsDeleted +
        result.leaveSwapDeleted +
        result.otDeleted +
        result.advancesDeleted +
        result.roleKpisDeleted +
        result.quarterlyReviewsDeleted +
        result.payslipsDeleted +
        result.noticesDeleted;

      if (result.totalDeleted > 0) {
        await saveState(cleaned, 'init', true);
      }
      return result;
    },
  };

  return {
    isDeviceSessionRevoked,
    lookupActiveEmployeeByEmail,
    isEmployeeEmailLocked,
    upsertHydratedEmployee,
  };
}
