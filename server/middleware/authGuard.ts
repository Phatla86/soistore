import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import type { AuthVerificationResult, PasscodeAttemptState, StoredPasscodeRecord } from '../types';
import {
  getServerStateDoc,
  readFirebaseApiKey,
  readFirebaseConfig,
  registerFirestoreHydrator,
  setServerStateDoc,
} from '../repositories/firestoreRepository';

const PASSCODE_FILE_PATH = path.resolve(env.dataDir, 'admin-passcode.json');
const GATE_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const AUTH_FETCH_TIMEOUT_MS = 6_000;
export const MAX_PASSCODE_ATTEMPTS = 5;
export const PASSCODE_LOCKOUT_MS = 10 * 60 * 1000;

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = AUTH_FETCH_TIMEOUT_MS): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

let cachedPasscodeRecord: StoredPasscodeRecord | null | undefined;
export const passcodeAttempts = new Map<string, PasscodeAttemptState>();

export interface HydratedHrEmployeeInput {
  id: string;
  email: string;
  displayName: string;
  roleTitle: 'owner' | 'manager' | 'staff';
  allowedSections: string[];
  active: boolean;
  lockedReason?: string;
}

export interface ExtendedAdminVerification extends AuthVerificationResult {
  uid?: string;
  displayName?: string;
  roleTitle?: 'owner' | 'manager' | 'staff';
  allowedSections?: string[] | null;
  revoked?: boolean;
}

export function normalizePortalRole(raw: unknown): 'owner' | 'manager' | 'staff' {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val === 'owner' || val === 'admin' || val === 'superadmin') return 'owner';
  if (val === 'manager') return 'manager';
  return 'staff';
}

export function isFullAdminRole(auth: Pick<ExtendedAdminVerification, 'ok' | 'roleTitle'>): boolean {
  if (!auth.ok) return false;
  return normalizePortalRole(auth.roleTitle) === 'owner';
}

export function isManagerOrOwnerRole(auth: Pick<ExtendedAdminVerification, 'ok' | 'roleTitle'>): boolean {
  if (!auth.ok) return false;
  const role = normalizePortalRole(auth.roleTitle);
  return role === 'owner' || role === 'manager';
}

export function canPerformPrivilegedOperation(
  auth: ExtendedAdminVerification,
  operation: 'delete_order' | 'shop_settings' | 'edit_payroll' | 'delete_product',
): boolean {
  if (!auth.ok) return false;
  const role = normalizePortalRole(auth.roleTitle);
  if (role === 'owner') return true;
  if (role === 'staff') return false;
  if (operation === 'edit_payroll') return role === 'manager';
  if (operation === 'delete_order' || operation === 'shop_settings' || operation === 'delete_product') {
    return role === 'manager' && (auth.allowedSections === null || auth.allowedSections?.includes(operation === 'shop_settings' ? 'shop' : operation === 'delete_product' ? 'products' : 'orders') === true);
  }
  return false;
}

export function canOperateOrders(auth: ExtendedAdminVerification): boolean {
  if (!auth.ok) return false;
  const role = normalizePortalRole(auth.roleTitle);
  if (role === 'owner' || role === 'manager') return true;
  if (auth.allowedSections === null || auth.allowedSections === undefined) return true;
  return auth.allowedSections.includes('orders') || auth.allowedSections.includes('pos');
}

let deviceRevokedFn: (deviceId: string) => boolean = () => false;
let isEmployeeEmailLockedFn: (email: string) => boolean = () => false;
let upsertHydratedEmployeeFn: (emp: HydratedHrEmployeeInput, firebaseUid?: string) => void = () => {};
let lookupActiveEmployeeByEmailFn: (
  email: string,
  firebaseUid?: string,
) => { roleTitle: 'owner' | 'manager' | 'staff'; allowedSections: string[]; displayName: string } | null = () => null;

export function bindHrLifecycleHooks(hooks: {
  isDeviceSessionRevoked: (deviceId: string) => boolean;
  isEmployeeEmailLocked: (email: string) => boolean;
  upsertHydratedEmployee: (emp: HydratedHrEmployeeInput, firebaseUid?: string) => void;
  lookupActiveEmployeeByEmail: (
    email: string,
    firebaseUid?: string,
  ) => { roleTitle: 'owner' | 'manager' | 'staff'; allowedSections: string[]; displayName: string } | null;
}): void {
  deviceRevokedFn = hooks.isDeviceSessionRevoked;
  isEmployeeEmailLockedFn = hooks.isEmployeeEmailLocked;
  upsertHydratedEmployeeFn = hooks.upsertHydratedEmployee;
  lookupActiveEmployeeByEmailFn = hooks.lookupActiveEmployeeByEmail;
}

export function isDeviceSessionRevoked(deviceId: string): boolean {
  return deviceRevokedFn(deviceId);
}

registerFirestoreHydrator('adminPasscode', async () => {
  const remote = await getServerStateDoc<{ record?: StoredPasscodeRecord }>('adminPasscode');
  if (remote?.record && typeof remote.record.hash === 'string' && typeof remote.record.salt === 'string') {
    cachedPasscodeRecord = remote.record;
    return;
  }
  const disk = readStoredPasscodeFromDisk();
  if (disk) {
    cachedPasscodeRecord = disk;
    await setServerStateDoc('adminPasscode', { record: disk });
  }
});

function readStoredPasscodeFromDisk(): StoredPasscodeRecord | null {
  try {
    if (!fs.existsSync(PASSCODE_FILE_PATH)) return null;
    const raw = fs.readFileSync(PASSCODE_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredPasscodeRecord>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
        updatedByEmail: typeof parsed.updatedByEmail === 'string' ? parsed.updatedByEmail : env.bootstrapAdminEmail,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function readStoredPasscode(): StoredPasscodeRecord | null {
  if (cachedPasscodeRecord !== undefined) return cachedPasscodeRecord;
  cachedPasscodeRecord = readStoredPasscodeFromDisk();
  return cachedPasscodeRecord;
}

export function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

export async function persistStoredPasscodeRecord(record: StoredPasscodeRecord): Promise<void> {
  cachedPasscodeRecord = record;
  await setServerStateDoc('adminPasscode', { record });
}

export function writeStoredPasscode(passcode: string, updatedByEmail: string): StoredPasscodeRecord {
  const salt = crypto.randomBytes(16).toString('hex');
  const record: StoredPasscodeRecord = {
    salt,
    hash: hashPasscode(passcode, salt),
    updatedAt: Date.now(),
    updatedByEmail,
  };
  void persistStoredPasscodeRecord(record);
  return record;
}

export function getPasscodeSource(): 'env' | 'custom' | 'none' {
  if (env.adminPortalPasscode) return 'env';
  if (readStoredPasscode()) return 'custom';
  return 'none';
}

export function verifyPasscodeCandidate(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  const envPass = env.adminPortalPasscode;
  if (envPass) {
    const a = crypto.createHash('sha256').update(trimmed).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  const stored = readStoredPasscode();
  if (!stored) return false;
  const computed = Buffer.from(hashPasscode(trimmed, stored.salt), 'hex');
  const expected = Buffer.from(stored.hash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

export function signAdminGateToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + GATE_TOKEN_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ gate: 'admin', exp: expiresAt }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', env.adminGateSecret).update(`gate:${payload}`).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

export function verifyAdminGateToken(rawToken: unknown): boolean {
  if (typeof rawToken !== 'string' || !rawToken.includes('.')) return false;
  const [payload, sig] = rawToken.split('.');
  if (!payload || !sig) return false;
  const secrets = [env.adminGateSecret, env.paymentSecret].filter((v, idx, arr) => v && arr.indexOf(v) === idx);
  let matched = false;
  const sigBuf = Buffer.from(sig);
  for (const secret of secrets) {
    const expected = crypto.createHmac('sha256', secret).update(`gate:${payload}`).digest('base64url');
    const expBuf = Buffer.from(expected);
    if (sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf)) {
      matched = true;
      break;
    }
  }
  if (!matched) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { gate?: string; exp?: number };
    return parsed.gate === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function parseFirestoreHrEmployeeDoc(json: {
  fields?: Record<string, Record<string, unknown>>;
}): HydratedHrEmployeeInput | null {
  const f = json.fields;
  if (!f) return null;
  const email = typeof f.email?.stringValue === 'string' ? f.email.stringValue.trim().toLowerCase() : '';
  if (!email) return null;
  const id = typeof f.id?.stringValue === 'string' && f.id.stringValue ? f.id.stringValue : `emp-${email}`;
  const displayName =
    (typeof f.fullName?.stringValue === 'string' && f.fullName.stringValue) ||
    (typeof f.displayName?.stringValue === 'string' && f.displayName.stringValue) ||
    email;
  const roleTitle = normalizePortalRole(f.roleTitle?.stringValue);
  const rawSections = (f.allowedSections?.arrayValue as { values?: Array<{ stringValue?: string }> } | undefined)?.values;
  const allowedSections = Array.isArray(rawSections)
    ? rawSections.map((v) => v?.stringValue || '').filter(Boolean)
    : [];
  const active = typeof f.active?.booleanValue === 'boolean' ? f.active.booleanValue : true;
  const lockedReason = typeof f.lockedReason?.stringValue === 'string' ? f.lockedReason.stringValue : undefined;
  return { id, email, displayName, roleTitle, allowedSections, active, lockedReason };
}

export async function verifyOwnerFirebaseToken(authHeader: unknown): Promise<AuthVerificationResult> {
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return { ok: false, error: 'Thiếu token xác thực quản trị viên.' };
  }
  const idToken = authHeader.slice(7).trim();
  const apiKey = readFirebaseApiKey();
  if (!idToken || !apiKey) {
    return { ok: false, error: 'Không thể xác minh phiên đăng nhập Firebase.' };
  }
  try {
    const resp = await fetchWithTimeout(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    if (!resp.ok) return { ok: false, error: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.' };
    const data = (await resp.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean; localId?: string }>;
    };
    const user = data.users?.[0];
    const email = (user?.email || '').toLowerCase();
    if (!email || !user?.emailVerified || email !== env.bootstrapAdminEmail) {
      return { ok: false, error: 'Chỉ chủ cửa hàng (Owner) mới được quyền thực hiện thao tác này.' };
    }
    return { ok: true, email };
  } catch {
    return { ok: false, error: 'Lỗi kết nối dịch vụ xác thực Firebase.' };
  }
}

export interface CustomerAuthVerification {
  ok: boolean;
  uid?: string;
  email?: string;
  displayName?: string;
  idToken?: string;
  error?: string;
}

export async function verifyCustomerFirebaseToken(
  authHeader: unknown,
): Promise<CustomerAuthVerification> {
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return { ok: false, error: 'Vui lòng đăng nhập tài khoản để thực hiện thao tác này.' };
  }
  const idToken = authHeader.slice(7).trim();
  const apiKey = readFirebaseApiKey();
  if (!idToken || !apiKey) {
    return { ok: false, error: 'Không thể xác minh phiên đăng nhập Firebase.' };
  }
  try {
    const resp = await fetchWithTimeout(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!resp.ok) {
      return { ok: false, error: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.' };
    }
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; displayName?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.localId) {
      return { ok: false, error: 'Không xác định được tài khoản khách hàng.' };
    }
    const email = (u.email || '').trim().toLowerCase();
    return {
      ok: true,
      uid: u.localId,
      email,
      displayName: (u.displayName || '').trim() || email || 'Khách hàng',
      idToken,
    };
  } catch {
    return { ok: false, error: 'Lỗi kết nối dịch vụ xác thực Firebase.' };
  }
}

export async function verifyAdminRequest(
  authHeader: unknown,
  gateTokenHeader: unknown,
): Promise<ExtendedAdminVerification> {
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const idToken = authHeader.slice(7).trim();
    const cfg = readFirebaseConfig();
    const apiKey = typeof cfg.apiKey === 'string' ? cfg.apiKey : '';
    if (idToken && apiKey) {
      try {
        const resp = await fetchWithTimeout(
          `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
          },
        );
        if (resp.ok) {
          const data = (await resp.json()) as {
            users?: Array<{ localId?: string; email?: string; displayName?: string; emailVerified?: boolean }>;
          };
          const u = data.users?.[0];
          if (u?.email && u.emailVerified && u.localId) {
            const emailLower = u.email.toLowerCase();
            const fallbackName = (u.displayName || '').trim() || emailLower.split('@')[0];
            if (emailLower === env.bootstrapAdminEmail) {
              return {
                ok: true,
                email: emailLower,
                uid: u.localId,
                displayName: (u.displayName || '').trim() || 'Chủ shop',
                roleTitle: 'owner',
                allowedSections: null,
              };
            }

            const projectId = typeof cfg.projectId === 'string' ? cfg.projectId.trim() : '';
            const dbId =
              typeof cfg.firestoreDatabaseId === 'string' && cfg.firestoreDatabaseId.trim()
                ? cfg.firestoreDatabaseId.trim()
                : 'ai-studio-e96c9445-480e-40aa-a2d9-a490ff3bbde7';

            if (projectId) {
              try {
                const emailHash = crypto.createHash('sha256').update(emailLower).digest('hex');
                const hrDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/hrEmployees/${emailHash}`;
                const hrDocResp = await fetchWithTimeout(hrDocUrl, { headers: { Authorization: `Bearer ${idToken}` } });
                if (hrDocResp.ok) {
                  const hrJson = (await hrDocResp.json().catch(() => ({}))) as {
                    fields?: Record<string, Record<string, unknown>>;
                  };
                  const parsedHr = parseFirestoreHrEmployeeDoc(hrJson);
                  if (parsedHr && parsedHr.email === emailLower) {
                    upsertHydratedEmployeeFn(parsedHr, u.localId);
                    if (parsedHr.active === false) {
                      return {
                        ok: false,
                        revoked: true,
                        error: 'Tài khoản nhân viên đã bị tạm khóa đăng nhập cổng quản trị.',
                      };
                    }
                    return {
                      ok: true,
                      email: emailLower,
                      uid: u.localId,
                      displayName: parsedHr.displayName || fallbackName,
                      roleTitle: parsedHr.roleTitle,
                      allowedSections: parsedHr.roleTitle === 'owner' ? null : parsedHr.allowedSections,
                    };
                  }
                }
              } catch {
                // Fall through to local HR state and /admins/{uid}
              }
            }

            if (isEmployeeEmailLockedFn(emailLower)) {
              return {
                ok: false,
                revoked: true,
                error: 'Tài khoản nhân viên đã bị tạm khóa đăng nhập cổng quản trị.',
              };
            }

            if (projectId) {
              const adminUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/admins/${encodeURIComponent(u.localId)}`;
              const adminResp = await fetchWithTimeout(adminUrl, { headers: { Authorization: `Bearer ${idToken}` } });
              if (adminResp.ok) {
                const docJson = (await adminResp.json().catch(() => ({}))) as {
                  fields?: {
                    displayName?: { stringValue?: string };
                    roleTitle?: { stringValue?: string };
                    allowedSections?: { arrayValue?: { values?: Array<{ stringValue?: string }> } };
                  };
                };
                const roleTitle = normalizePortalRole(docJson.fields?.roleTitle?.stringValue);
                const hasSectionsField = Boolean(docJson.fields?.allowedSections?.arrayValue);
                const rawSections = docJson.fields?.allowedSections?.arrayValue?.values;
                const allowedSections =
                  roleTitle === 'owner'
                    ? null
                    : hasSectionsField
                      ? (Array.isArray(rawSections)
                          ? rawSections.map((v) => v?.stringValue || '').filter(Boolean)
                          : [])
                      : null;
                return {
                  ok: true,
                  email: emailLower,
                  uid: u.localId,
                  displayName: docJson.fields?.displayName?.stringValue || fallbackName,
                  roleTitle,
                  allowedSections,
                };
              }
            }

            const hrMatch = lookupActiveEmployeeByEmailFn(emailLower, u.localId);
            if (hrMatch) {
              const normalizedRole = normalizePortalRole(hrMatch.roleTitle);
              return {
                ok: true,
                email: emailLower,
                uid: u.localId,
                displayName: hrMatch.displayName || fallbackName,
                roleTitle: normalizedRole,
                allowedSections: normalizedRole === 'owner' ? null : hrMatch.allowedSections,
              };
            }
          }
        }
      } catch {
        // Fallback to gate token below
      }
    }
  }

  if (verifyAdminGateToken(gateTokenHeader)) {
    return {
      ok: true,
      email: 'admin-gate@soistore.id.vn',
      displayName: 'Chủ shop (Mã cổng)',
      roleTitle: 'owner',
      allowedSections: null,
    };
  }

  return { ok: false, error: 'Yêu cầu xác thực quản trị viên.' };
}

export function deviceRevocationMiddleware(req: Request, res: Response, next: NextFunction): void {
  const devId = typeof req.headers['x-admin-device-id'] === 'string' ? req.headers['x-admin-device-id'].trim() : '';
  if (devId && isDeviceSessionRevoked(devId)) {
    res.status(401).json({
      success: false,
      data: null,
      error: 'Phiên thiết bị đã bị đăng xuất từ xa.',
      revoked: true,
    });
    return;
  }
  next();
}
