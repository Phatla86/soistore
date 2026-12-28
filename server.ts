import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import nodemailer from 'nodemailer';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  recordAffiliateConversionInDisk,
  registerStoreExtensions,
  resolvePersonalVoucherFromDisk,
  syncAffiliateOrderStatusInDisk,
} from './serverExtensions';
import { registerSuite100 } from './serverSuite100';
import { registerHrWorkforce, type AdminCheckResult } from './serverHrWorkforce';
import {
  calculateOrderTotals,
  computeComboDiscount,
  computePhoneLookupHash,
  evaluateVoucher,
  generateOrderCode,
  isSafeImageUrl,
  maskCustomerName,
  maskPhoneTail,
  normalizePhoneForLookup,
  summarizeOrderItems,
} from './src/utils/commerce';
import { assessCodRisk } from './src/utils/crm';
import {
  parseCassoWebhookPayload,
  parseSepayWebhookPayload,
  verifyCassoSecureTokenHeader,
  verifySepayAuthorizationHeader,
} from './src/utils/bank2Webhook';
import {
  buildPayosCreatePaymentSignature,
  formatPayosDescription,
  generatePayosNumericOrderCode,
  getPayosCredentialsFromEnv,
  resolvePublicOrigin,
  verifyPayosWebhookSignature,
  type PayosCredentials,
} from './src/utils/payos';
import {
  calculateCarrierShippingQuote,
  generateWaybillCode,
  normalizeCarrier,
} from './src/utils/shipping';
import {
  deleteCollectionDoc,
  ensureHydratedFromFirestore,
  getCollectionDoc,
  getServerStateDoc,
  getStorageHealth,
  isFirestoreConnected,
  registerFirestoreHydrator,
  setCollectionDoc,
  setServerStateDoc,
  syncCollectionDocs,
} from './serverFirestoreStore';
import {
  buildBrandedOrderEmailHtml,
  computeNextSimulatedCarrierCheckpoint,
  formatSafeFromHeader,
  resolveActiveEmailProvider,
  resolvePublicStoreUrl,
  resolveResendFromEmail,
  type BrandedEmailItem,
  type EmailProviderId,
} from './src/utils/growthAutomation';
import {
  injectRoutePwaAndThemeHtml,
} from './src/utils/pwaAndTheme';
import {
  sanitizeAttributionField,
} from './src/utils/attribution';
import {
  DEFAULT_SHOP_INFO,
  buildVietQrImageUrl,
  mergeShopInfo,
  normalizeAccountNumber,
  normalizeBankCode,
} from './src/utils/shopInfo';
import type {
  CustomerNotificationEvent,
  CustomerNotificationLog,
  LoyaltyTier,
  NotificationChannel,
  Order,
  OrderAttribution,
  PublicOrderLookupItem,
  RealtimeEvent,
  RestockAlert,
  ReturnRequest,
  ShippingCarrier,
  ShopInfo,
  SizeOption,
  UniformPrintPosition,
  UniformRequest,
  Voucher,
} from './src/types';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Use env secret when supplied, otherwise ephemeral cryptographically random key in memory
const PAYMENT_SECRET = process.env.PAYMENT_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_GATE_SECRET = process.env.ADMIN_GATE_SECRET || PAYMENT_SECRET;
const BOOTSTRAP_ADMIN_EMAIL = (process.env.BOOTSTRAP_ADMIN_EMAIL || 'phatla1456@gmail.com').trim().toLowerCase();
const passcodeDir = path.resolve(process.cwd(), 'data');
const passcodeFilePath = path.resolve(passcodeDir, 'admin-passcode.json');
const guestOrdersFilePath = path.resolve(passcodeDir, 'guest-orders.json');
const uniformRequestsFilePath = path.resolve(passcodeDir, 'uniform-requests.json');
const returnRequestsFilePath = path.resolve(passcodeDir, 'return-requests.json');
const restockAlertsFilePath = path.resolve(passcodeDir, 'restock-alerts.json');
const customerNotificationsFilePath = path.resolve(passcodeDir, 'customer-notifications.json');
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');

interface StoredPasscodeRecord {
  salt: string;
  hash: string;
  updatedAt: number;
  updatedByEmail: string;
}

interface AdminGatePayload {
  kind: 'admin_gate';
  iat: number;
  exp: number;
}

const MAX_PASSCODE_ATTEMPTS = 5;
const PASSCODE_LOCKOUT_MS = 10 * 60 * 1000;
const ADMIN_GATE_TTL_MS = 8 * 60 * 60 * 1000;
const passcodeAttempts = new Map<string, { count: number; lockedUntil: number }>();
let passcodeRevokedBefore = 0;

interface FirebaseClientCfg {
  apiKey?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

function readFirebaseConfig(): FirebaseClientCfg {
  const candidates = [
    firebaseConfigPath,
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (!fs.existsSync(cfgPath)) continue;
      const raw = fs.readFileSync(cfgPath, 'utf8');
      return JSON.parse(raw) as FirebaseClientCfg;
    } catch {
      // try next candidate
    }
  }
  return {};
}

function readFirebaseApiKey(): string {
  const cfg = readFirebaseConfig();
  return typeof cfg.apiKey === 'string' ? cfg.apiKey : '';
}

let cachedShopInfo: { value: ShopInfo; expiresAt: number } | null = null;
const SHOP_INFO_CACHE_TTL_MS = 30_000;

function invalidateShopInfoCache(nextOverride?: Partial<ShopInfo>): ShopInfo | null {
  if (nextOverride && typeof nextOverride === 'object') {
    const merged = mergeShopInfo({
      ...(cachedShopInfo?.value || DEFAULT_SHOP_INFO),
      ...nextOverride,
    });
    cachedShopInfo = { value: merged, expiresAt: Date.now() + SHOP_INFO_CACHE_TTL_MS };
    return merged;
  }
  cachedShopInfo = null;
  return null;
}

function parseFirestoreField(val: Record<string, unknown> | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  return undefined;
}

async function getAuthoritativeShopInfo(forceRefresh = false): Promise<ShopInfo> {
  if (!forceRefresh && cachedShopInfo && cachedShopInfo.expiresAt > Date.now()) {
    return cachedShopInfo.value;
  }

  // 1. Prefer Cloud Firestore Admin SDK directly when connected
  if (isFirestoreConnected()) {
    try {
      const adminDoc = await getCollectionDoc<Partial<ShopInfo>>('settings', 'shop');
      if (adminDoc && typeof adminDoc === 'object') {
        const merged = mergeShopInfo(adminDoc);
        cachedShopInfo = { value: merged, expiresAt: Date.now() + SHOP_INFO_CACHE_TTL_MS };
        return merged;
      }
    } catch {
      // fall through to REST lookup
    }
  }

  // 2. Fallback to Firestore REST API (works even without Admin SDK IAM on public read settings/shop)
  const cfg = readFirebaseConfig();
  const projectId = typeof cfg.projectId === 'string' ? cfg.projectId.trim() : '';
  const dbId = typeof cfg.firestoreDatabaseId === 'string' && cfg.firestoreDatabaseId.trim()
    ? cfg.firestoreDatabaseId.trim()
    : 'ai-studio-e96c9445-480e-40aa-a2d9-a490ff3bbde7';
  if (!projectId) return cachedShopInfo?.value || { ...DEFAULT_SHOP_INFO };
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/settings/shop`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const resp = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
    if (resp.ok) {
      const json = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
      if (json.fields) {
        const raw: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(json.fields)) {
          raw[k] = parseFirestoreField(v);
        }
        const merged = mergeShopInfo(raw as Partial<ShopInfo>);
        cachedShopInfo = { value: merged, expiresAt: Date.now() + SHOP_INFO_CACHE_TTL_MS };
        return merged;
      }
    }
  } catch {
    // Graceful fallback to defaults when unreachable or doc missing
  }
  const fallback = cachedShopInfo?.value || { ...DEFAULT_SHOP_INFO };
  cachedShopInfo = { value: fallback, expiresAt: Date.now() + 8000 };
  return fallback;
}

function readStoredPasscodeFromFile(): StoredPasscodeRecord | null {
  try {
    if (!fs.existsSync(passcodeFilePath)) return null;
    const raw = fs.readFileSync(passcodeFilePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredPasscodeRecord>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
        updatedByEmail: typeof parsed.updatedByEmail === 'string' ? parsed.updatedByEmail : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

let cachedPasscodeRecord: StoredPasscodeRecord | null = readStoredPasscodeFromFile();

function readStoredPasscode(): StoredPasscodeRecord | null {
  return cachedPasscodeRecord;
}

async function persistStoredPasscodeRecord(record: StoredPasscodeRecord): Promise<void> {
  cachedPasscodeRecord = record;
  passcodeRevokedBefore = record.updatedAt;
  if (isFirestoreConnected()) {
    await setCollectionDoc('adminConfig', 'passcode', {
      salt: record.salt,
      hash: record.hash,
      updatedAt: record.updatedAt,
      updatedByEmail: record.updatedByEmail,
    });
    return;
  }
  fs.mkdirSync(passcodeDir, { recursive: true });
  fs.writeFileSync(passcodeFilePath, JSON.stringify(record, null, 2), { mode: 0o600 });
}

function writeStoredPasscode(passcode: string, updatedByEmail: string): StoredPasscodeRecord {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  const record: StoredPasscodeRecord = {
    salt,
    hash,
    updatedAt: Date.now(),
    updatedByEmail,
  };
  void persistStoredPasscodeRecord(record);
  return record;
}

function getPasscodeSource(): 'env' | 'custom' | 'none' {
  if (process.env.ADMIN_PORTAL_PASSCODE && process.env.ADMIN_PORTAL_PASSCODE.trim().length >= 6) {
    return 'env';
  }
  return readStoredPasscode() ? 'custom' : 'none';
}

function verifyPasscodeCandidate(candidate: string): boolean {
  const clean = candidate.trim();
  if (!clean) return false;
  const source = getPasscodeSource();
  if (source === 'env') {
    const expected = (process.env.ADMIN_PORTAL_PASSCODE || '').trim();
    const a = crypto.createHash('sha256').update(clean).digest();
    const b = crypto.createHash('sha256').update(expected).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (source === 'custom') {
    const rec = readStoredPasscode();
    if (!rec) return false;
    const derived = crypto.scryptSync(clean, rec.salt, 64);
    const stored = Buffer.from(rec.hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  }
  return false;
}

function signAdminGateToken(): { token: string; expiresAt: number } {
  const iat = Date.now();
  const exp = iat + ADMIN_GATE_TTL_MS;
  const payload: AdminGatePayload = { kind: 'admin_gate', iat, exp };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_GATE_SECRET).update(encoded).digest('base64url');
  return { token: `${encoded}.${sig}`, expiresAt: exp };
}

function verifyAdminGateToken(token: unknown): boolean {
  if (typeof token !== 'string' || !token.includes('.')) return false;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return false;
  const expected = crypto.createHmac('sha256', ADMIN_GATE_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return false;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<AdminGatePayload>;
    if (payload.kind !== 'admin_gate') return false;
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return false;
    if (typeof payload.iat !== 'number' || payload.iat < passcodeRevokedBefore) return false;
    return true;
  } catch {
    return false;
  }
}

async function verifyOwnerFirebaseToken(authHeader: unknown): Promise<{ ok: boolean; email?: string; error?: string }> {
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return { ok: false, error: 'Thiếu xác thực Google Chủ sở hữu.' };
  }
  const idToken = authHeader.slice(7).trim();
  const apiKey = readFirebaseApiKey();
  if (!idToken || !apiKey) {
    return { ok: false, error: 'Không thể xác minh phiên đăng nhập Firebase.' };
  }
  try {
    const resp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    if (!resp.ok) {
      return { ok: false, error: 'Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn.' };
    }
    const data = (await resp.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.email || !u.emailVerified || u.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL) {
      return { ok: false, error: 'Chỉ Chủ sở hữu hệ thống mới được phép thiết lập/đổi mật khẩu cổng quản lý.' };
    }
    return { ok: true, email: u.email.toLowerCase() };
  } catch {
    return { ok: false, error: 'Lỗi kết nối xác thực Firebase.' };
  }
}

let isDeviceSessionRevokedFn: (deviceId: string) => boolean = () => false;
let isEmployeeEmailLockedFn: (email: string) => boolean = () => false;
let upsertHydratedEmployeeFn: (emp: Record<string, unknown>, uid?: string) => void = () => {};
let lookupActiveEmployeeByEmailFn: (
  email: string,
  uid?: string,
) => { roleTitle: 'owner' | 'manager' | 'staff'; allowedSections: string[] } | null = () => null;

function parseFirestoreHrEmployeeDoc(docJson: { fields?: Record<string, Record<string, unknown>> }): {
  id: string;
  email: string;
  fullName: string;
  kpiRole: 'warehouse' | 'cskh' | 'manager';
  position: 'cashier' | 'packer' | 'support' | 'manager';
  roleTitle: 'owner' | 'manager' | 'staff';
  allowedSections: string[];
  uid?: string;
  lastLinkedAt?: string;
  baseMonthlySalary: number;
  hourlyRate: number;
  mealAllowancePerDay: number;
  overtimeMultiplier: number;
  latePenaltyPerMinute: number;
  salesCommissionPct: number;
  gradeLevel: number;
  active: boolean;
} | null {
  const f = docJson.fields;
  if (!f) return null;
  const getStr = (k: string) => (typeof f[k]?.stringValue === 'string' ? (f[k].stringValue as string) : '');
  const getNum = (k: string, fallback: number) => {
    const v = f[k]?.integerValue ?? f[k]?.doubleValue;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const email = getStr('email').trim().toLowerCase();
  const id = getStr('id').trim();
  if (!email || !id) return null;
  const roleRaw = getStr('roleTitle');
  const roleTitle: 'owner' | 'manager' | 'staff' =
    roleRaw === 'owner' || roleRaw === 'manager' || roleRaw === 'staff' ? roleRaw : 'staff';
  const posRaw = getStr('position');
  const position: 'cashier' | 'packer' | 'support' | 'manager' =
    posRaw === 'cashier' || posRaw === 'packer' || posRaw === 'support' || posRaw === 'manager'
      ? posRaw
      : 'cashier';
  const kpiRaw = getStr('kpiRole');
  const kpiRole: 'warehouse' | 'cskh' | 'manager' =
    kpiRaw === 'warehouse' || kpiRaw === 'cskh' || kpiRaw === 'manager' ? kpiRaw : 'warehouse';
  const arr = (f.allowedSections?.arrayValue as { values?: Array<{ stringValue?: string }> } | undefined)?.values;
  const allowedSections = Array.isArray(arr)
    ? arr.map((v) => (typeof v?.stringValue === 'string' ? v.stringValue : '')).filter(Boolean)
    : ['hr'];
  const activeVal = typeof f.active?.booleanValue === 'boolean' ? f.active.booleanValue : true;
  return {
    id,
    email,
    fullName: getStr('fullName') || email.split('@')[0],
    kpiRole,
    position,
    roleTitle,
    allowedSections,
    uid: getStr('uid') || undefined,
    lastLinkedAt: getStr('lastLinkedAt') || undefined,
    baseMonthlySalary: getNum('baseMonthlySalary', 8_000_000),
    hourlyRate: getNum('hourlyRate', 40_000),
    mealAllowancePerDay: getNum('mealAllowancePerDay', 35_000),
    overtimeMultiplier: getNum('overtimeMultiplier', 1.5),
    latePenaltyPerMinute: getNum('latePenaltyPerMinute', 2_000),
    salesCommissionPct: getNum('salesCommissionPct', 1),
    gradeLevel: getNum('gradeLevel', 1),
    active: activeVal,
  };
}

async function verifyAdminRequest(
  authHeader: unknown,
  adminGateHeader: unknown,
  deviceIdHeader?: unknown,
): Promise<AdminCheckResult> {
  if (typeof deviceIdHeader === 'string' && deviceIdHeader.trim() && isDeviceSessionRevokedFn(deviceIdHeader.trim())) {
    return { ok: false, revoked: true, error: 'Phiên thiết bị này đã bị đăng xuất từ xa.' };
  }
  // Always verify signed-in user's Bearer ID token FIRST so staff/manager roles are never elevated by the shared passcode gate token.
  const hasBearer = typeof authHeader === 'string' && authHeader.startsWith('Bearer ');
  const gateConfigured = getPasscodeSource() !== 'none';
  if (!hasBearer) {
    if (gateConfigured && verifyAdminGateToken(adminGateHeader)) {
      return { ok: true, email: 'admin-gate', roleTitle: 'owner' };
    }
    return { ok: false, error: 'Yêu cầu xác thực quản trị viên.' };
  }
  const idToken = (authHeader as string).slice(7).trim();
  const cfg = readFirebaseConfig();
  const apiKey = typeof cfg.apiKey === 'string' ? cfg.apiKey : '';
  if (!idToken || !apiKey) {
    return { ok: false, error: 'Không thể xác minh phiên đăng nhập.' };
  }
  try {
    const resp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    if (!resp.ok) return { ok: false, error: 'Phiên đăng nhập không hợp lệ.' };
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.email || !u.emailVerified || !u.localId) {
      return { ok: false, error: 'Tài khoản chưa được xác minh.' };
    }
    const emailLower = u.email.toLowerCase();
    if (emailLower === BOOTSTRAP_ADMIN_EMAIL) {
      return { ok: true, email: emailLower, uid: u.localId, roleTitle: 'owner' };
    }
    const projectId = typeof cfg.projectId === 'string' ? cfg.projectId.trim() : '';
    const dbId = typeof cfg.firestoreDatabaseId === 'string' && cfg.firestoreDatabaseId.trim()
      ? cfg.firestoreDatabaseId.trim()
      : 'ai-studio-e96c9445-480e-40aa-a2d9-a490ff3bbde7';

    // Check cloud-persisted /hrEmployees/{sha256(email)} FIRST so accounts & locks survive every publish
    if (projectId) {
      try {
        const emailHash = crypto.createHash('sha256').update(emailLower).digest('hex');
        const hrDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/hrEmployees/${emailHash}`;
        const hrDocResp = await fetch(hrDocUrl, { headers: { Authorization: `Bearer ${idToken}` } });
        if (hrDocResp.ok) {
          const hrJson = (await hrDocResp.json().catch(() => ({}))) as { fields?: Record<string, Record<string, unknown>> };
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
              roleTitle: parsedHr.roleTitle,
              allowedSections: parsedHr.roleTitle === 'owner' ? null : parsedHr.allowedSections,
            };
          }
        }
      } catch {
        // non-fatal: fall through to local HR state and /admins/{uid}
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
      const adminResp = await fetch(adminUrl, { headers: { Authorization: `Bearer ${idToken}` } });
      if (adminResp.ok) {
        const docJson = (await adminResp.json().catch(() => ({}))) as {
          fields?: {
            roleTitle?: { stringValue?: string };
            allowedSections?: { arrayValue?: { values?: Array<{ stringValue?: string }> } };
          };
        };
        const r = docJson.fields?.roleTitle?.stringValue;
        const roleTitle: 'owner' | 'manager' | 'staff' =
          r === 'owner' || r === 'manager' || r === 'staff' ? r : 'staff';
        const rawSections = docJson.fields?.allowedSections?.arrayValue?.values;
        const allowedSections =
          roleTitle === 'owner'
            ? null
            : Array.isArray(rawSections)
              ? rawSections.map((v) => v?.stringValue || '').filter(Boolean)
              : null;
        return {
          ok: true,
          email: emailLower,
          uid: u.localId,
          roleTitle,
          allowedSections: allowedSections && allowedSections.length > 0 ? allowedSections : null,
        };
      }
    }
    // Also recognize active staff/managers configured by email in HR & Permissions
    const hrMatch = lookupActiveEmployeeByEmailFn(emailLower, u.localId);
    if (hrMatch) {
      return {
        ok: true,
        email: emailLower,
        uid: u.localId,
        roleTitle: hrMatch.roleTitle,
        allowedSections: hrMatch.roleTitle === 'owner' ? null : hrMatch.allowedSections,
      };
    }
    return { ok: false, error: 'Tài khoản không có quyền quản trị.' };
  } catch {
    return { ok: false, error: 'Lỗi xác thực quyền quản trị.' };
  }
}

function isSafeExternalAlertWebhook(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '0.0.0.0' ||
      h === '::1' ||
      h.startsWith('169.254.') ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function dispatchShopAlert(
  shopInfo: ShopInfo,
  kind: 'new_order' | 'payment_paid' | 'return_request' | 'daily_digest' | 'cod_risk' | 'low_stock' | 'test',
  title: string,
  lines: string[],
): Promise<{ sentTelegram: boolean; sentWebhook: boolean; reason?: string }> {
  if (!shopInfo.enableOrderAlerts && kind !== 'test' && kind !== 'daily_digest') {
    return { sentTelegram: false, sentWebhook: false, reason: 'alerts_disabled' };
  }
  if (kind === 'new_order' && !shopInfo.alertOnNewOrder) {
    return { sentTelegram: false, sentWebhook: false, reason: 'new_order_alert_disabled' };
  }
  if (kind === 'payment_paid' && !shopInfo.alertOnPaymentConfirmed) {
    return { sentTelegram: false, sentWebhook: false, reason: 'payment_alert_disabled' };
  }
  if (kind === 'return_request' && !shopInfo.alertOnReturnRequest) {
    return { sentTelegram: false, sentWebhook: false, reason: 'return_alert_disabled' };
  }

  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (shopInfo.telegramChatId || process.env.TELEGRAM_CHAT_ID || '').trim();
  const webhookUrl = (process.env.SHOP_ALERT_WEBHOOK_URL || '').trim();
  const textBody = `[${shopInfo.brandName}] ${title}\n${lines.filter(Boolean).join('\n')}`;

  let sentTelegram = false;
  let sentWebhook = false;

  if (botToken && chatId) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: textBody,
        }),
        signal: controller.signal,
      });
      if (resp.ok) sentTelegram = true;
    } catch {
      // non-blocking telemetry failure
    } finally {
      clearTimeout(timer);
    }
  }

  if (webhookUrl && isSafeExternalAlertWebhook(webhookUrl)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: kind,
          brand: shopInfo.brandName,
          title,
          text: textBody,
          content: textBody,
          timestamp: new Date().toISOString(),
        }),
        signal: controller.signal,
      });
      if (resp.ok) sentWebhook = true;
    } catch {
      // non-blocking
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    sentTelegram,
    sentWebhook,
    ...(!sentTelegram && !sentWebhook
      ? { reason: !botToken && !webhookUrl ? 'missing_credentials' : 'delivery_failed' }
      : {}),
  };
}

interface StoredGuestOrderRecord {
  order: Order;
  phoneHash: string;
  createdAtMs: number;
}

function readGuestOrders(): StoredGuestOrderRecord[] {
  try {
    if (!fs.existsSync(guestOrdersFilePath)) return [];
    const raw = fs.readFileSync(guestOrdersFilePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredGuestOrderRecord[]) : [];
  } catch {
    return [];
  }
}

function writeGuestOrders(list: StoredGuestOrderRecord[]): void {
  const trimmed = list.slice(0, 500);
  if (isFirestoreConnected()) {
    void setServerStateDoc('guestOrders', trimmed);
    const latest = trimmed[0];
    if (latest?.order?.id) {
      void setCollectionDoc(
        'orders',
        latest.order.id,
        {
          ...latest.order,
          isGuest: true,
          guestPhoneHash: latest.phoneHash,
        } as unknown as Record<string, unknown>,
        true,
      );
    }
    return;
  }
  fs.mkdirSync(passcodeDir, { recursive: true });
  fs.writeFileSync(guestOrdersFilePath, JSON.stringify(trimmed, null, 2), { mode: 0o600 });
}

function resolveStateKeyForFile(filePath: string): string | null {
  if (filePath === uniformRequestsFilePath) return 'uniformRequests';
  if (filePath === returnRequestsFilePath) return 'returnRequests';
  if (filePath === restockAlertsFilePath) return 'restockAlerts';
  if (filePath === customerNotificationsFilePath) return 'customerNotifications';
  return null;
}

function readJsonList<T>(filePath: string): T[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonList<T>(filePath: string, list: T[], maxItems = 500): void {
  const trimmed = list.slice(0, maxItems);
  const stateKey = resolveStateKeyForFile(filePath);
  if (stateKey && isFirestoreConnected()) {
    void setServerStateDoc(stateKey, trimmed);
    if (stateKey === 'returnRequests') {
      void syncCollectionDocs(
        'returnRequests',
        (trimmed as unknown as ReturnRequest[])
          .filter((r) => Boolean(r?.id))
          .map((r) => ({ id: r.id, data: r as unknown as Record<string, unknown> })),
      );
    }
    return;
  }
  fs.mkdirSync(passcodeDir, { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(trimmed, null, 2), { mode: 0o600 });
}

const guestOrdersStore: StoredGuestOrderRecord[] = readGuestOrders();
const uniformRequestsStore: UniformRequest[] = readJsonList<UniformRequest>(uniformRequestsFilePath);
const guestReturnRequestsStore: ReturnRequest[] = readJsonList<ReturnRequest>(returnRequestsFilePath);
const restockAlertsStore: RestockAlert[] = readJsonList<RestockAlert>(restockAlertsFilePath);
const customerNotificationsStore: CustomerNotificationLog[] = readJsonList<CustomerNotificationLog>(
  customerNotificationsFilePath,
);

registerFirestoreHydrator('coreServer', async () => {
  if (!isFirestoreConnected()) return;

  // 1. Hydrate adminConfig/passcode
  const remotePasscode = await getCollectionDoc<Partial<StoredPasscodeRecord>>('adminConfig', 'passcode');
  if (remotePasscode && typeof remotePasscode.salt === 'string' && typeof remotePasscode.hash === 'string') {
    cachedPasscodeRecord = {
      salt: remotePasscode.salt,
      hash: remotePasscode.hash,
      updatedAt: typeof remotePasscode.updatedAt === 'number' ? remotePasscode.updatedAt : Date.now(),
      updatedByEmail: typeof remotePasscode.updatedByEmail === 'string' ? remotePasscode.updatedByEmail : '',
    };
  } else if (cachedPasscodeRecord) {
    await setCollectionDoc('adminConfig', 'passcode', {
      salt: cachedPasscodeRecord.salt,
      hash: cachedPasscodeRecord.hash,
      updatedAt: cachedPasscodeRecord.updatedAt,
      updatedByEmail: cachedPasscodeRecord.updatedByEmail,
    });
  }

  // 2. Hydrate serverState collections (guestOrders, uniformRequests, returnRequests, restockAlerts, customerNotifications)
  const hydrateArray = async <T>(key: string, target: T[], maxItems: number) => {
    const remote = await getServerStateDoc<T[]>(key);
    if (Array.isArray(remote)) {
      target.splice(0, target.length, ...remote.slice(0, maxItems));
    } else if (target.length > 0) {
      await setServerStateDoc(key, target.slice(0, maxItems));
    }
  };

  await Promise.all([
    hydrateArray<StoredGuestOrderRecord>('guestOrders', guestOrdersStore, 500),
    hydrateArray<UniformRequest>('uniformRequests', uniformRequestsStore, 300),
    hydrateArray<ReturnRequest>('returnRequests', guestReturnRequestsStore, 300),
    hydrateArray<RestockAlert>('restockAlerts', restockAlertsStore, 500),
    hydrateArray<CustomerNotificationLog>('customerNotifications', customerNotificationsStore, 400),
  ]);

  // Warm authoritative shopInfo/theme in RAM for instant Zero-FOUC HTML injection
  await getAuthoritativeShopInfo(true);
});

async function lookupFirestoreOrderIndexByCode(orderCode: string): Promise<{
  orderId: string;
  orderCode: string;
  userId: string;
  phoneHash: string;
  maskedName: string;
  itemSummary: string;
  status: string;
} | null> {
  const cfg = readFirebaseConfig();
  const projectId = typeof cfg.projectId === 'string' ? cfg.projectId.trim() : '';
  const dbId = typeof cfg.firestoreDatabaseId === 'string' && cfg.firestoreDatabaseId.trim()
    ? cfg.firestoreDatabaseId.trim()
    : 'ai-studio-e96c9445-480e-40aa-a2d9-a490ff3bbde7';
  if (!projectId || !orderCode) return null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/orderCodeIndex/${encodeURIComponent(orderCode)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
    if (!resp.ok) return null;
    const json = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
    if (!json.fields) return null;
    return {
      orderId: String(parseFirestoreField(json.fields.orderId) || ''),
      orderCode: String(parseFirestoreField(json.fields.orderCode) || orderCode),
      userId: String(parseFirestoreField(json.fields.userId) || ''),
      phoneHash: String(parseFirestoreField(json.fields.phoneHash) || ''),
      maskedName: String(parseFirestoreField(json.fields.maskedName) || 'Khách hàng'),
      itemSummary: String(parseFirestoreField(json.fields.itemSummary) || ''),
      status: String(parseFirestoreField(json.fields.status) || ''),
    };
  } catch {
    return null;
  }
}

function toZaloPhone(rawPhone: string): string {
  const norm = normalizePhoneForLookup(rawPhone);
  if (norm.startsWith('0') && norm.length >= 10) {
    return `84${norm.slice(1)}`;
  }
  return norm;
}

function getServerEmailConfig() {
  return resolveActiveEmailProvider({
    gmailUser: process.env.GMAIL_USER,
    gmailAppPassword: process.env.GMAIL_APP_PASSWORD,
    resendApiKey: process.env.RESEND_API_KEY,
    resendFromEmail: process.env.RESEND_FROM_EMAIL,
    emailFrom: process.env.EMAIL_FROM,
    notifyFromEmail: process.env.NOTIFY_FROM_EMAIL,
  });
}

async function sendEmailViaGmailSmtp(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  brandName?: string;
}): Promise<{
  ok: boolean;
  provider: 'gmail';
  providerLabel: 'Gmail SMTP';
  fromEmail: string;
  messageId?: string;
  error?: string;
}> {
  const user = (process.env.GMAIL_USER || '').trim();
  const rawPass = (process.env.GMAIL_APP_PASSWORD || '').trim();
  const pass = rawPass.replace(/\s+/g, '');
  const safeTo = params.to.replace(/[\r\n]/g, '').trim();
  const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();
  const fromHeader = formatSafeFromHeader(params.brandName || 'SỢI STORE', user);

  if (!user || !pass) {
    return {
      ok: false,
      provider: 'gmail',
      providerLabel: 'Gmail SMTP',
      fromEmail: user,
      error: 'Chưa cấu hình đầy đủ GMAIL_USER và GMAIL_APP_PASSWORD trên máy chủ.',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user,
        pass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
    const info = await transporter.sendMail({
      from: fromHeader,
      to: safeTo,
      subject: safeSubject,
      text: params.text,
      html: params.html,
    });
    return {
      ok: true,
      provider: 'gmail',
      providerLabel: 'Gmail SMTP',
      fromEmail: user,
      messageId: typeof info.messageId === 'string' ? info.messageId : '',
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Lỗi kết nối Gmail SMTP';
    let safeMsg = rawMsg;
    if (rawPass) safeMsg = safeMsg.split(rawPass).join('[REDACTED]');
    if (pass) safeMsg = safeMsg.split(pass).join('[REDACTED]');
    console.warn(`[Gmail SMTP] Gửi email tới ${safeTo} thất bại (from=${user}): ${safeMsg}`);
    return {
      ok: false,
      provider: 'gmail',
      providerLabel: 'Gmail SMTP',
      fromEmail: user,
      error: `Gmail SMTP báo lỗi: ${safeMsg}`,
    };
  }
}

async function sendEmailViaResend(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  brandName?: string;
  fromEmail: string;
  fromFallbackReason: string;
}): Promise<{
  ok: boolean;
  provider: 'resend';
  providerLabel: string;
  fromEmail: string;
  fromFallbackReason: string;
  messageId?: string;
  error?: string;
}> {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const safeTo = params.to.replace(/[\r\n]/g, '').trim();
  const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();
  const fromHeader = formatSafeFromHeader(params.brandName || 'SỢI STORE', params.fromEmail);

  if (!resendKey) {
    return {
      ok: false,
      provider: 'resend',
      providerLabel: 'Resend',
      fromEmail: params.fromEmail,
      fromFallbackReason: params.fromFallbackReason,
      error: 'Chưa cấu hình RESEND_API_KEY trên máy chủ.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: fromHeader,
        to: [safeTo],
        subject: safeSubject,
        text: params.text,
        html: params.html,
      }),
      signal: controller.signal,
    });
    const resendBody = (await resp.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      name?: string;
      error?: string;
    };
    if (!resp.ok) {
      const detail = resendBody.message || resendBody.error || resendBody.name || `HTTP ${resp.status}`;
      const errText = `Resend (${resp.status}): ${detail}`;
      console.warn(`[Resend] Gửi email tới ${safeTo} thất bại (from=${params.fromEmail}): ${errText}`);
      return {
        ok: false,
        provider: 'resend',
        providerLabel: 'Resend',
        fromEmail: params.fromEmail,
        fromFallbackReason: params.fromFallbackReason,
        error: errText,
      };
    }
    return {
      ok: true,
      provider: 'resend',
      providerLabel: 'Resend',
      fromEmail: params.fromEmail,
      fromFallbackReason: params.fromFallbackReason,
      messageId: resendBody.id || '',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Timeout/Network error';
    const errText = `Lỗi kết nối Resend: ${msg}`;
    console.warn(`[Resend] Exception khi gửi tới ${safeTo}: ${errText}`);
    return {
      ok: false,
      provider: 'resend',
      providerLabel: 'Resend',
      fromEmail: params.fromEmail,
      fromFallbackReason: params.fromFallbackReason,
      error: errText,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  brandName?: string;
}): Promise<{
  ok: boolean;
  provider: EmailProviderId;
  providerLabel: string;
  fromEmail: string;
  fromFallbackReason: string;
  messageId?: string;
  error?: string;
}> {
  const cfg = getServerEmailConfig();
  const safeTo = params.to.replace(/[\r\n]/g, '').trim();
  const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();

  if (cfg.emailProvider === 'resend') {
    const resendRes = await sendEmailViaResend({
      to: safeTo,
      subject: safeSubject,
      text: params.text,
      html: params.html,
      brandName: params.brandName,
      fromEmail: cfg.fromEmail,
      fromFallbackReason: cfg.fromFallbackReason,
    });
    if (resendRes.ok) {
      return resendRes;
    }

    // Automatic failover to Gmail SMTP if configured alongside Resend
    if (cfg.gmailConfigured) {
      const gmailRes = await sendEmailViaGmailSmtp({
        to: safeTo,
        subject: safeSubject,
        text: params.text,
        html: params.html,
        brandName: params.brandName,
      });
      if (gmailRes.ok) {
        return {
          ...gmailRes,
          providerLabel: 'Gmail SMTP (dự phòng sau Resend)',
          fromFallbackReason: resendRes.error || '',
        };
      }
      return {
        ok: false,
        provider: 'resend',
        providerLabel: 'Resend & Gmail SMTP',
        fromEmail: resendRes.fromEmail,
        fromFallbackReason: resendRes.fromFallbackReason,
        error: `${resendRes.error || 'Resend thất bại'} | Dự phòng Gmail SMTP thất bại: ${gmailRes.error || 'Lỗi không xác định'}`,
      };
    }

    return resendRes;
  }

  if (cfg.emailProvider === 'gmail') {
    const gmailRes = await sendEmailViaGmailSmtp({
      to: safeTo,
      subject: safeSubject,
      text: params.text,
      html: params.html,
      brandName: params.brandName,
    });
    if (gmailRes.ok) {
      return {
        ...gmailRes,
        fromFallbackReason: '',
      };
    }

    if (cfg.resendConfigured) {
      const resolvedResend = resolveResendFromEmail(process.env.RESEND_FROM_EMAIL, [
        process.env.EMAIL_FROM,
        process.env.NOTIFY_FROM_EMAIL,
      ]);
      const resendRes = await sendEmailViaResend({
        to: safeTo,
        subject: safeSubject,
        text: params.text,
        html: params.html,
        brandName: params.brandName,
        fromEmail: resolvedResend.email,
        fromFallbackReason: resolvedResend.reason || '',
      });
      if (resendRes.ok) {
        return {
          ...resendRes,
          providerLabel: 'Resend (dự phòng sau Gmail SMTP)',
          fromFallbackReason: gmailRes.error || resendRes.fromFallbackReason,
        };
      }
      return {
        ok: false,
        provider: 'gmail',
        providerLabel: 'Gmail SMTP & Resend',
        fromEmail: gmailRes.fromEmail,
        fromFallbackReason: resolvedResend.reason || '',
        error: `${gmailRes.error || 'Gmail SMTP thất bại'} | Dự phòng Resend thất bại: ${resendRes.error || 'Lỗi không xác định'}`,
      };
    }

    return {
      ...gmailRes,
      fromFallbackReason: '',
    };
  }

  return {
    ok: false,
    provider: 'none',
    providerLabel: 'Chưa cấu hình',
    fromEmail: cfg.fromEmail,
    fromFallbackReason: cfg.fromFallbackReason,
    error: 'Chưa cấu hình RESEND_API_KEY hoặc Gmail SMTP (GMAIL_USER & GMAIL_APP_PASSWORD) trên máy chủ.',
  };
}

async function dispatchCustomerNotification(params: {
  shopInfo: ShopInfo;
  event: CustomerNotificationEvent;
  channel?: NotificationChannel;
  recipientPhone?: string;
  recipientEmail?: string;
  recipientName?: string;
  orderCode?: string;
  waybillCode?: string;
  productName?: string;
  shippingAddress?: string;
  paymentMethodLabel?: string;
  total?: number;
  items?: BrandedEmailItem[];
  subject: string;
  message: string;
  html?: string;
}): Promise<CustomerNotificationLog> {
  const phone = normalizePhoneForLookup(params.recipientPhone || '');
  const email = (params.recipientEmail || '').trim();
  const preferredChannel: NotificationChannel =
    params.channel ||
    (params.shopInfo.notifyViaEmail && params.shopInfo.notifyViaZaloZns
      ? 'both'
      : params.shopInfo.notifyViaZaloZns
        ? 'zalo_zns'
        : 'email');

  let sentLive = false;
  let emailErrorMessage = '';
  const emailConfig = getServerEmailConfig();
  let usedFromEmail = emailConfig.fromEmail;

  // 1. Live Zalo ZNS (if token & phone exist and channel enables it)
  const znsToken = (process.env.ZALO_ZNS_ACCESS_TOKEN || '').trim();
  const znsTemplateId =
    params.event === 'back_in_stock'
      ? (process.env.ZALO_ZNS_TEMPLATE_RESTOCK_ID || process.env.ZALO_ZNS_TEMPLATE_ORDER_ID || '').trim()
      : (process.env.ZALO_ZNS_TEMPLATE_ORDER_ID || '').trim();

  if (
    znsToken &&
    znsTemplateId &&
    phone.length >= 9 &&
    (preferredChannel === 'zalo_zns' || preferredChannel === 'both') &&
    params.shopInfo.notifyViaZaloZns
  ) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch('https://business.openapi.zing.vn/message/template', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          access_token: znsToken,
        },
        body: JSON.stringify({
          phone: toZaloPhone(phone),
          template_id: znsTemplateId,
          template_data: {
            customer_name: params.recipientName || 'Quý khách',
            order_code: params.orderCode || '',
            waybill_code: params.waybillCode || '',
            product_name: params.productName || '',
            message: params.message.slice(0, 200),
          },
          tracking_id: `${params.event}_${Date.now()}`,
        }),
        signal: controller.signal,
      });
      if (resp.ok) sentLive = true;
    } catch {
      // non-blocking
    } finally {
      clearTimeout(timer);
    }
  }

  // 2. Live Transactional Email via Gmail SMTP (priority) or Resend (fallback)
  if (
    emailConfig.emailConfigured &&
    email &&
    email !== 'guest@soistudio.vn' &&
    email !== 'guest@soistore.vn' &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    (preferredChannel === 'email' || preferredChannel === 'both') &&
    params.shopInfo.notifyViaEmail
  ) {
    const htmlBody =
      params.html ||
      buildBrandedOrderEmailHtml({
        shopInfo: params.shopInfo,
        subject: params.subject,
        recipientName: params.recipientName,
        orderCode: params.orderCode,
        waybillCode: params.waybillCode,
        shippingAddress: params.shippingAddress,
        paymentMethodLabel: params.paymentMethodLabel,
        total: params.total,
        items: params.items,
        message: params.message,
        appUrl: resolvePublicStoreUrl(process.env.APP_URL),
      });
    const emailResult = await sendTransactionalEmail({
      to: email,
      subject: params.subject,
      text: `${params.message}\n\n${params.shopInfo.brandName || 'SỢI STORE'} · Hotline: ${params.shopInfo.hotline}`,
      html: htmlBody,
      brandName: params.shopInfo.brandName || 'SỢI STORE',
    });
    if (emailResult.fromEmail) usedFromEmail = emailResult.fromEmail;
    if (emailResult.ok) {
      sentLive = true;
    } else if (emailResult.error) {
      emailErrorMessage = emailResult.error;
    }
  }

  // 3. Optional Custom Customer Notify Webhook
  const notifyWebhook = (process.env.CUSTOMER_NOTIFY_WEBHOOK_URL || '').trim();
  if (notifyWebhook && isSafeExternalAlertWebhook(notifyWebhook)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(notifyWebhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: params.event,
          channel: preferredChannel,
          recipientPhone: phone,
          recipientEmail: email,
          recipientName: params.recipientName || 'Khách hàng',
          orderCode: params.orderCode || '',
          waybillCode: params.waybillCode || '',
          productName: params.productName || '',
          subject: params.subject,
          message: params.message,
        }),
        signal: controller.signal,
      });
      if (resp.ok) sentLive = true;
    } catch {
      // non-blocking
    } finally {
      clearTimeout(timer);
    }
  }

  const entry: CustomerNotificationLog = {
    id: `cnot-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    event: params.event,
    channel: preferredChannel,
    recipientPhone: phone || params.recipientPhone || '',
    recipientEmail: email,
    recipientName: (params.recipientName || 'Khách hàng').slice(0, 80),
    ...(params.orderCode ? { orderCode: params.orderCode } : {}),
    ...(params.waybillCode ? { waybillCode: params.waybillCode } : {}),
    ...(params.productName ? { productName: params.productName } : {}),
    subject: params.subject.slice(0, 140),
    message: params.message.slice(0, 500),
    deliveryMode: sentLive ? 'live' : 'recorded',
    status: sentLive ? 'sent' : emailErrorMessage ? 'failed' : 'recorded',
    ...(usedFromEmail ? { fromEmail: usedFromEmail } : {}),
    ...(emailErrorMessage ? { errorMessage: emailErrorMessage.slice(0, 260) } : {}),
    createdAt: new Date().toISOString(),
  };

  customerNotificationsStore.unshift(entry);
  writeJsonList(customerNotificationsFilePath, customerNotificationsStore, 400);
  return entry;
}

function getBank2AutoConfig(): {
  sepayConfigured: boolean;
  cassoConfigured: boolean;
  provider: 'sepay' | 'casso' | null;
} {
  const sepayConfigured = Boolean((process.env.SEPAY_WEBHOOK_TOKEN || '').trim());
  const cassoConfigured = Boolean((process.env.CASSO_WEBHOOK_TOKEN || '').trim());
  return {
    sepayConfigured,
    cassoConfigured,
    provider: sepayConfigured ? 'sepay' : cassoConfigured ? 'casso' : null,
  };
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface SessionPayload {
  paymentRef: string;
  subtotal: number;
  discount: number;
  shippingFee: number;
  giftFee?: number;
  total: number;
  paymentMethod: 'vietqr' | 'bank2' | 'card';
  expiresAt: number;
}

interface ServerPaymentRecord {
  paymentRef: string;
  orderCode: string;
  payosOrderCode?: number;
  paymentMethod: 'vietqr' | 'bank2' | 'card';
  provider: 'payos' | 'sepay' | 'casso' | 'manual';
  expectedAmount: number;
  status: 'pending' | 'paid' | 'cancelled' | 'expired';
  paidAmount?: number;
  paidAt?: string;
  transactionRef?: string;
  checkoutUrl?: string | null;
  createdAtMs: number;
  expiresAtMs: number;
}

const paymentRecords = new Map<string, ServerPaymentRecord>();
const payosOrderIndex = new Map<number, string>();

function pruneExpiredPayments() {
  if (paymentRecords.size <= 500) return;
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [ref, rec] of paymentRecords.entries()) {
    if (rec.createdAtMs < cutoff) {
      paymentRecords.delete(ref);
      if (rec.payosOrderCode) payosOrderIndex.delete(rec.payosOrderCode);
    }
  }
}

async function queryPayosPaymentRequestStatus(
  payosOrderCode: number,
  creds: PayosCredentials,
): Promise<{
  ok: boolean;
  status?: string;
  amount?: number;
  amountPaid?: number;
  reference?: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const resp = await fetch(`https://api-merchant.payos.vn/v2/payment-requests/${encodeURIComponent(String(payosOrderCode))}`, {
      method: 'GET',
      headers: {
        'x-client-id': creds.clientId,
        'x-api-key': creds.apiKey,
      },
      signal: controller.signal,
    });
    const json = (await resp.json().catch(() => ({}))) as {
      code?: string;
      data?: {
        status?: string;
        amount?: number;
        amountPaid?: number;
        transactions?: Array<{ reference?: string }>;
      };
    };
    if (!resp.ok || json.code !== '00' || !json.data) {
      return { ok: false };
    }
    const txRef = Array.isArray(json.data.transactions) && json.data.transactions[0]?.reference
      ? String(json.data.transactions[0].reference)
      : String(payosOrderCode);
    return {
      ok: true,
      status: typeof json.data.status === 'string' ? json.data.status.toUpperCase() : 'PENDING',
      amount: typeof json.data.amount === 'number' ? json.data.amount : undefined,
      amountPaid: typeof json.data.amountPaid === 'number' ? json.data.amountPaid : undefined,
      reference: txRef,
    };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

function signPaymentSession(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', PAYMENT_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyPaymentSession(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', PAYMENT_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (typeof parsed.expiresAt !== 'number' || parsed.expiresAt < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function generatePaymentRef(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return `SOI-PAY-${out}`;
}

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const uploadsDir = path.resolve(process.cwd(), 'uploads');

function detectImageExtension(buffer: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

async function startServer() {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const app = express();
  app.use(
    '/uploads',
    express.static(uploadsDir, {
      fallthrough: true,
      maxAge: '7d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    }),
  );
  app.use('/uploads', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).end();
  });
  app.use('/api/uploads', express.json({ limit: '6mb' }));
  app.use('/api/ai/visual-search', express.json({ limit: '6mb' }));
  app.use(express.json({ limit: '256kb' }));

  // Ensure Cloud Firestore is probed and all backend stores hydrated before any API route runs
  app.use('/api', async (_req, _res, next) => {
    try {
      await ensureHydratedFromFirestore();
    } catch {
      // storage fallback already logged inside serverFirestoreStore
    }
    next();
  });

  // Never let CDN/browser cache PWA manifests or the Service Worker script
  app.use((req, res, next) => {
    if (
      req.path === '/sw.js' ||
      req.path === '/manifest.json' ||
      req.path === '/manifest-admin.json' ||
      req.path === '/manifest-staff.json' ||
      req.path === '/manifest-kol.json'
    ) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });

  // Public storage & email health diagnostic (no secrets exposed)
  app.get('/api/system/storage-health', async (_req, res) => {
    await ensureHydratedFromFirestore();
    const health = getStorageHealth();
    const emailCfg = getServerEmailConfig();
    const shopInfo = await getAuthoritativeShopInfo();
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json({
      storageMode: health.storageMode,
      firestoreConnected: health.firestoreConnected,
      projectId: health.projectId,
      databaseId: health.databaseId,
      resendConfigured: emailCfg.resendConfigured,
      resendFrom: emailCfg.fromHeader,
      resendFromEmail: emailCfg.fromEmail,
      emailConfigured: emailCfg.emailConfigured,
      emailProvider: emailCfg.emailProvider,
      activeTheme: shopInfo.defaultTheme || 'y2k',
      brandName: shopInfo.brandName || 'SỢI STORE',
      lastError: health.lastError,
    });
  });

  // Immediate server RAM cache refresh whenever Admin updates settings/shop (Zero-FOUC guarantee)
  app.post('/api/system/refresh-theme-cache', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Chỉ quản trị viên mới được phép làm mới bộ nhớ đệm theme.' });
      return;
    }
    const body = (req.body || {}) as { shopInfo?: Partial<ShopInfo> };
    let refreshed: ShopInfo;
    if (body.shopInfo && typeof body.shopInfo === 'object') {
      refreshed = invalidateShopInfoCache(body.shopInfo) || (await getAuthoritativeShopInfo(true));
    } else {
      invalidateShopInfoCache();
      refreshed = await getAuthoritativeShopInfo(true);
    }
    res.json({
      ok: true,
      activeTheme: refreshed.defaultTheme || 'y2k',
      brandName: refreshed.brandName || 'SỢI STORE',
      allowCustomerThemeSwitch: refreshed.allowCustomerThemeSwitch !== false,
    });
  });

  // Lightweight sliding-window IP rate limiter for sensitive & costly API routes
  const createRateLimiter = (windowMs: number, maxRequests: number, label: string) => {
    const hits = new Map<string, number[]>();
    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const forwarded = req.headers['x-forwarded-for'];
      const rawIp =
        (typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim() : '') ||
        req.socket.remoteAddress ||
        'unknown';
      const now = Date.now();
      const windowStart = now - windowMs;
      const recent = (hits.get(rawIp) || []).filter((ts) => ts > windowStart);
      if (recent.length >= maxRequests) {
        res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
        res.status(429).json({
          error: `Quá nhiều yêu cầu (${label}). Vui lòng thử lại sau ít phút.`,
        });
        return;
      }
      recent.push(now);
      hits.set(rawIp, recent);
      if (hits.size > 2000) {
        for (const [k, v] of hits.entries()) {
          if (v.every((ts) => ts <= windowStart)) hits.delete(k);
        }
      }
      next();
    };
  };

  const orderRateLimiter = createRateLimiter(60_000, 20, 'tạo đơn / thanh toán');
  const notifyRateLimiter = createRateLimiter(60_000, 15, 'gửi thông báo / email');
  const aiRateLimiter = createRateLimiter(60_000, 15, 'trợ lý AI');
  const passcodeRateLimiter = createRateLimiter(5 * 60_000, 10, 'xác thực quản trị');

  app.use('/api/orders/guest', orderRateLimiter);
  app.use('/api/payments/create-session', orderRateLimiter);
  app.use('/api/payments/confirm', orderRateLimiter);
  app.use('/api/uniform-requests', orderRateLimiter);
  app.use('/api/return-requests', orderRateLimiter);
  app.use('/api/notifications', notifyRateLimiter);
  app.use('/api/ai', aiRateLimiter);
  app.use('/api/admin/passcode/verify', passcodeRateLimiter);

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const clients = new Set<WebSocket>();
  const clientMeta = new WeakMap<WebSocket, { roomId?: string; isAdminSocket?: boolean; name?: string }>();
  interface ServerChatMsg {
    id: string;
    roomId: string;
    senderRole: 'customer' | 'admin';
    senderName: string;
    text: string;
    timestamp: number;
  }
  const chatRooms = new Map<string, ServerChatMsg[]>();

  function buildThreadSummaries() {
    return Array.from(chatRooms.entries())
      .map(([roomId, msgs]) => {
        const last = msgs[msgs.length - 1];
        const customerMsg = msgs.find((m) => m.senderRole === 'customer');
        return {
          roomId,
          customerName: customerMsg?.senderName || 'Khách hàng',
          lastMessage: last?.text || '',
          lastTimestamp: last?.timestamp || 0,
          unreadCount: msgs.filter((m) => m.senderRole === 'customer').length,
        };
      })
      .sort((a, b) => b.lastTimestamp - a.lastTimestamp)
      .slice(0, 40);
  }

  function broadcast(event: RealtimeEvent) {
    const serialized = JSON.stringify(event);
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }

  function emitToRoomAndAdmins(roomId: string, event: RealtimeEvent) {
    const serialized = JSON.stringify(event);
    for (const ws of clients) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const meta = clientMeta.get(ws);
      if (meta?.isAdminSocket || meta?.roomId === roomId) {
        ws.send(serialized);
      }
    }
  }

  function emitThreadsToAdmins() {
    const payload = JSON.stringify({
      type: 'chat:threads',
      payload: { threads: buildThreadSummaries() },
      timestamp: Date.now(),
    } satisfies RealtimeEvent);
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN && clientMeta.get(ws)?.isAdminSocket) {
        ws.send(payload);
      }
    }
  }

  wss.on('connection', (ws) => {
    clients.add(ws);
    clientMeta.set(ws, {});
    ws.send(
      JSON.stringify({
        type: 'connected',
        payload: { activeClients: clients.size },
        timestamp: Date.now(),
      } satisfies RealtimeEvent),
    );
    broadcast({
      type: 'presence',
      payload: { activeClients: clients.size },
      timestamp: Date.now(),
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as Partial<RealtimeEvent>;
        if (!msg.type || !msg.payload || typeof msg.payload !== 'object') return;

        if (msg.type === 'chat:join') {
          const rawRoom = typeof msg.payload.roomId === 'string' ? msg.payload.roomId.trim() : '';
          const validRoom = /^[a-zA-Z0-9_-]{3,80}$/.test(rawRoom) ? rawRoom : '';
          const isAdminSocket = msg.payload.role === 'admin';
          const name = typeof msg.payload.name === 'string' ? msg.payload.name.slice(0, 60) : 'Khách hàng';
          clientMeta.set(ws, { roomId: validRoom || undefined, isAdminSocket, name });

          if (isAdminSocket) {
            ws.send(
              JSON.stringify({
                type: 'chat:threads',
                payload: { threads: buildThreadSummaries() },
                timestamp: Date.now(),
              } satisfies RealtimeEvent),
            );
          }
          if (validRoom) {
            ws.send(
              JSON.stringify({
                type: 'chat:history',
                payload: { roomId: validRoom, messages: chatRooms.get(validRoom) || [] },
                timestamp: Date.now(),
              } satisfies RealtimeEvent),
            );
          }
          return;
        }

        if (msg.type === 'chat:send') {
          const rawRoom = typeof msg.payload.roomId === 'string' ? msg.payload.roomId.trim() : '';
          const text = typeof msg.payload.text === 'string' ? msg.payload.text.trim().slice(0, 500) : '';
          const senderRole = msg.payload.senderRole === 'admin' ? 'admin' : 'customer';
          const senderName = typeof msg.payload.senderName === 'string'
            ? msg.payload.senderName.trim().slice(0, 60) || (senderRole === 'admin' ? 'CSKH SỢI' : 'Khách hàng')
            : senderRole === 'admin' ? 'CSKH SỢI' : 'Khách hàng';
          const rawId = typeof msg.payload.id === 'string' ? msg.payload.id.trim() : '';
          const safeId = /^[a-zA-Z0-9_-]{6,64}$/.test(rawId)
            ? rawId
            : `msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
          if (!/^[a-zA-Z0-9_-]{3,80}$/.test(rawRoom) || !text) return;

          const entry: ServerChatMsg = {
            id: safeId,
            roomId: rawRoom,
            senderRole,
            senderName,
            text,
            timestamp: Date.now(),
          };
          const list = chatRooms.get(rawRoom) || [];
          if (!list.some((m) => m.id === entry.id)) {
            list.push(entry);
            if (list.length > 80) list.splice(0, list.length - 80);
            chatRooms.set(rawRoom, list);

            emitToRoomAndAdmins(rawRoom, {
              type: 'chat:message',
              payload: { message: entry },
              timestamp: Date.now(),
            });
            emitThreadsToAdmins();
          }
          return;
        }

        const allowed = new Set([
          'order:created',
          'order:status_changed',
          'product:updated',
          'review:created',
          'voucher:updated',
          'flashsale:updated',
          'shop:updated',
        ]);
        if (allowed.has(msg.type)) {
          if (msg.type === 'shop:updated') {
            cachedShopInfo = null;
          }
          broadcast({
            type: msg.type,
            payload: msg.payload,
            timestamp: Date.now(),
          });
        }
      } catch {
        // Ignore malformed client messages
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      broadcast({
        type: 'presence',
        payload: { activeClients: clients.size },
        timestamp: Date.now(),
      });
    });
  });

  app.use('/api', (req, res, next) => {
    const devId = typeof req.headers['x-admin-device-id'] === 'string' ? req.headers['x-admin-device-id'].trim() : '';
    if (devId && isDeviceSessionRevokedFn(devId)) {
      res.status(401).json({ error: 'Phiên thiết bị đã bị đăng xuất từ xa.', revoked: true });
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeClients: clients.size, timestamp: Date.now() });
  });

  // ─── Admin Portal Separate Passcode Gate ───
  app.get('/api/admin/passcode/status', (req, res) => {
    const source = getPasscodeSource();
    const configured = source !== 'none';
    const token = req.headers['x-admin-gate-token'];
    const unlocked = configured ? verifyAdminGateToken(token) : false;
    res.json({ configured, source, unlocked });
  });

  app.post('/api/admin/passcode/verify', (req, res) => {
    const source = getPasscodeSource();
    if (source === 'none') {
      res.status(409).json({ error: 'Chưa thiết lập mật khẩu riêng cho cổng quản lý.' });
      return;
    }
    const ip = (req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const now = Date.now();
    const state = passcodeAttempts.get(ip);
    if (state && state.lockedUntil > now) {
      const minutesLeft = Math.max(1, Math.ceil((state.lockedUntil - now) / 60000));
      res.status(429).json({ error: `Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ${minutesLeft} phút.` });
      return;
    }

    const body = req.body as { passcode?: unknown };
    const candidate = typeof body.passcode === 'string' ? body.passcode : '';
    if (!verifyPasscodeCandidate(candidate)) {
      const nextCount = (state && state.lockedUntil <= now ? 0 : state?.count || 0) + 1;
      if (nextCount >= MAX_PASSCODE_ATTEMPTS) {
        passcodeAttempts.set(ip, { count: nextCount, lockedUntil: now + PASSCODE_LOCKOUT_MS });
        res.status(429).json({ error: 'Nhập sai 5 lần liên tiếp. Cổng quản lý tạm khóa 10 phút để bảo mật.' });
      } else {
        passcodeAttempts.set(ip, { count: nextCount, lockedUntil: 0 });
        res.status(401).json({ error: `Mật khẩu không chính xác. Còn ${MAX_PASSCODE_ATTEMPTS - nextCount} lần thử.` });
      }
      return;
    }

    passcodeAttempts.delete(ip);
    const { token, expiresAt } = signAdminGateToken();
    res.json({ ok: true, gateToken: token, expiresAt });
  });

  app.post('/api/admin/passcode/set', async (req, res) => {
    const ownerCheck = await verifyOwnerFirebaseToken(req.headers.authorization);
    if (!ownerCheck.ok || !ownerCheck.email) {
      res.status(403).json({ error: ownerCheck.error || 'Không có quyền thực hiện.' });
      return;
    }
    const source = getPasscodeSource();
    if (source === 'env') {
      res.status(400).json({ error: 'Mật khẩu hiện đang quản lý qua biến môi trường ADMIN_PORTAL_PASSCODE.' });
      return;
    }
    const body = req.body as { currentPasscode?: unknown; newPasscode?: unknown };
    const newPasscode = typeof body.newPasscode === 'string' ? body.newPasscode.trim() : '';
    if (newPasscode.length < 6 || newPasscode.length > 64) {
      res.status(400).json({ error: 'Mật khẩu cổng quản lý phải từ 6 đến 64 ký tự.' });
      return;
    }
    if (source === 'custom') {
      const currentPasscode = typeof body.currentPasscode === 'string' ? body.currentPasscode : '';
      const hasValidSession = verifyAdminGateToken(req.headers['x-admin-gate-token']);
      if (!hasValidSession && !verifyPasscodeCandidate(currentPasscode)) {
        res.status(401).json({ error: 'Vui lòng nhập đúng mật khẩu hiện tại hoặc mở khóa phiên quản trị trước khi đổi.' });
        return;
      }
    }
    const rec = writeStoredPasscode(newPasscode, ownerCheck.email);
    const { token, expiresAt } = signAdminGateToken();
    res.json({
      ok: true,
      gateToken: token,
      expiresAt,
      backup: {
        salt: rec.salt,
        hash: rec.hash,
        updatedAtMs: rec.updatedAt,
        updatedByEmail: rec.updatedByEmail,
      },
    });
  });

  app.post('/api/admin/passcode/restore', async (req, res) => {
    const ownerCheck = await verifyOwnerFirebaseToken(req.headers.authorization);
    if (!ownerCheck.ok || !ownerCheck.email) {
      res.status(403).json({ error: ownerCheck.error || 'Không có quyền thực hiện.' });
      return;
    }
    const source = getPasscodeSource();
    if (source !== 'none') {
      res.json({ ok: true, restored: false, source });
      return;
    }
    const body = req.body as {
      salt?: unknown;
      hash?: unknown;
      updatedAtMs?: unknown;
      updatedByEmail?: unknown;
    };
    const salt = typeof body.salt === 'string' ? body.salt.trim() : '';
    const hash = typeof body.hash === 'string' ? body.hash.trim() : '';
    const updatedAtMs = Number(body.updatedAtMs);
    const updatedByEmail = typeof body.updatedByEmail === 'string' ? body.updatedByEmail.trim() : ownerCheck.email;
    if (!/^[a-fA-F0-9]{16,64}$/.test(salt) || !/^[a-fA-F0-9]{64,200}$/.test(hash)) {
      res.status(400).json({ error: 'Dữ liệu khôi phục mật khẩu cổng quản trị không hợp lệ.' });
      return;
    }
    const record: StoredPasscodeRecord = {
      salt,
      hash,
      updatedAt: Number.isFinite(updatedAtMs) && updatedAtMs > 0 ? updatedAtMs : Date.now(),
      updatedByEmail: updatedByEmail || ownerCheck.email,
    };
    await persistStoredPasscodeRecord(record);
    const { token, expiresAt } = signAdminGateToken();
    res.json({ ok: true, restored: true, gateToken: token, expiresAt });
  });

  app.get('/api/media/config', (_req, res) => {
    const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim().replace(/^["']|["']$/g, '');
    const uploadPreset = (process.env.CLOUDINARY_UPLOAD_PRESET || '').trim().replace(/^["']|["']$/g, '');
    const validCloudName = /^[a-zA-Z0-9_-]{2,80}$/.test(cloudName);
    const cloudinaryEnabled = Boolean(validCloudName && uploadPreset.length > 0);
    res.json({
      cloudinaryEnabled,
      cloudName: cloudinaryEnabled ? cloudName : null,
      uploadPreset: cloudinaryEnabled ? uploadPreset : null,
    });
  });

  app.get('/api/media/drive-proxy', async (req, res) => {
    const fileId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!/^[a-zA-Z0-9_-]{10,120}$/.test(fileId)) {
      res.status(400).json({ error: 'Mã ảnh Google Drive không hợp lệ.' });
      return;
    }
    const candidates = [
      `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w1600`,
      `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1600`,
    ];
    for (const targetUrl of candidates) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const upstream = await fetch(targetUrl, {
          signal: controller.signal,
          redirect: 'follow',
          headers: { Accept: 'image/*' },
        });
        const rawCt = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        const allowedRasterTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
        if (upstream.ok && allowedRasterTypes.has(rawCt)) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.length > 0 && buf.length <= 10 * 1024 * 1024) {
            res.setHeader('Content-Type', rawCt === 'image/jpg' ? 'image/jpeg' : rawCt);
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            res.send(buf);
            return;
          }
        }
      } catch {
        // try next candidate
      } finally {
        clearTimeout(timer);
      }
    }
    res.status(404).json({ error: 'Không thể tải ảnh từ Google Drive.' });
  });

  const uploadRateMap = new Map<string, number[]>();
  const UPLOAD_RATE_WINDOW_MS = 10 * 60 * 1000;
  const UPLOAD_RATE_MAX = 25;

  app.post('/api/uploads', (req, res) => {
    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.socket.remoteAddress) || 'unknown';
    const nowMs = Date.now();
    const recent = (uploadRateMap.get(clientIp) || []).filter((ts) => nowMs - ts < UPLOAD_RATE_WINDOW_MS);
    if (recent.length >= UPLOAD_RATE_MAX) {
      res.status(429).json({ error: 'Bạn tải ảnh quá nhanh. Vui lòng thử lại sau vài phút.' });
      return;
    }
    recent.push(nowMs);
    uploadRateMap.set(clientIp, recent);
    if (uploadRateMap.size > 2000) {
      for (const [k, list] of uploadRateMap) {
        if (list.every((ts) => nowMs - ts >= UPLOAD_RATE_WINDOW_MS)) uploadRateMap.delete(k);
      }
    }

    const body = req.body as { dataUrl?: unknown };
    if (typeof body.dataUrl !== 'string') {
      res.status(400).json({ error: 'Thiếu dữ liệu ảnh tải lên.' });
      return;
    }

    const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl.trim());
    if (!match) {
      res.status(400).json({ error: 'Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.' });
      return;
    }

    let buffer: Buffer;
    try {
      buffer = Buffer.from(match[2], 'base64');
    } catch {
      res.status(400).json({ error: 'Dữ liệu ảnh không hợp lệ.' });
      return;
    }

    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'Dung lượng ảnh tối đa là 4MB.' });
      return;
    }

    const ext = detectImageExtension(buffer);
    if (!ext) {
      res.status(400).json({ error: 'Tệp tải lên không phải ảnh JPG, PNG hoặc WebP hợp lệ.' });
      return;
    }

    const filename = `tee-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const targetPath = path.resolve(uploadsDir, filename);
    if (!targetPath.startsWith(uploadsDir + path.sep)) {
      res.status(400).json({ error: 'Đường dẫn lưu tệp không hợp lệ.' });
      return;
    }

    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({ url: `/uploads/${filename}`, size: buffer.length });
  });

  app.get('/api/payments/payos-config', (req, res) => {
    const configured = Boolean(getPayosCredentialsFromEnv());
    const bank2Auto = getBank2AutoConfig();
    const telegramConfigured = Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim());
    const customWebhookConfigured = Boolean((process.env.SHOP_ALERT_WEBHOOK_URL || '').trim());
    const ghnConfigured = Boolean((process.env.GHN_API_TOKEN || '').trim());
    const ghtkConfigured = Boolean((process.env.GHTK_API_TOKEN || '').trim());
    const vtpConfigured = Boolean((process.env.VTP_API_TOKEN || '').trim());
    const zaloZnsConfigured = Boolean((process.env.ZALO_ZNS_ACCESS_TOKEN || '').trim());
    const emailCfg = getServerEmailConfig();
    const emailNotifyConfigured = emailCfg.emailConfigured;
    const customerWebhookConfigured = Boolean((process.env.CUSTOMER_NOTIFY_WEBHOOK_URL || '').trim());
    const origin = resolvePublicOrigin(
      process.env.APP_URL,
      req.headers.host,
      req.headers['x-forwarded-proto'],
    );
    res.json({
      configured,
      webhookPath: '/api/payments/payos-webhook',
      webhookUrl: `${origin}/api/payments/payos-webhook`,
      sepayConfigured: bank2Auto.sepayConfigured,
      cassoConfigured: bank2Auto.cassoConfigured,
      sepayWebhookUrl: `${origin}/api/payments/sepay-webhook`,
      cassoWebhookUrl: `${origin}/api/payments/casso-webhook`,
      telegramConfigured,
      customWebhookConfigured,
      ghnConfigured,
      ghtkConfigured,
      vtpConfigured,
      zaloZnsConfigured,
      emailConfigured: emailNotifyConfigured,
      emailNotifyConfigured,
      emailProvider: emailCfg.emailProvider,
      gmailConfigured: emailCfg.gmailConfigured,
      resendConfigured: emailCfg.resendConfigured,
      customerWebhookConfigured,
      resolvedFromEmail: emailCfg.fromEmail,
      fromEmailFallbackReason: emailCfg.fromFallbackReason,
    });
  });

  app.post('/api/shipping/quote', async (req, res) => {
    const body = req.body as {
      subtotal?: unknown;
      carrier?: unknown;
      province?: unknown;
      voucher?: Voucher | null;
    };
    const subtotal = Math.max(0, Number(body.subtotal || 0));
    const shopInfo = await getAuthoritativeShopInfo();
    const quote = calculateCarrierShippingQuote({
      subtotal,
      carrier: normalizeCarrier(body.carrier || shopInfo.defaultCarrier),
      province: typeof body.province === 'string' ? body.province : 'HCM',
      baseShippingFee: shopInfo.shippingFee,
      freeShipThreshold: shopInfo.freeShipThreshold,
      voucher: body.voucher || null,
    });
    res.json(quote);
  });

  app.post('/api/shipping/create-waybill', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền tạo vận đơn.' });
      return;
    }
    const body = req.body as {
      orderId?: unknown;
      orderCode?: unknown;
      carrier?: unknown;
      province?: unknown;
      customerName?: unknown;
      customerPhone?: unknown;
      customerEmail?: unknown;
      shippingAddress?: unknown;
      codAmount?: unknown;
      subtotal?: unknown;
    };
    const shopInfo = await getAuthoritativeShopInfo();
    const orderCode = typeof body.orderCode === 'string' ? body.orderCode.trim().slice(0, 32) : generateOrderCode();
    const carrier = normalizeCarrier(body.carrier || shopInfo.defaultCarrier);
    const provinceText = typeof body.province === 'string' && body.province.trim() ? body.province.trim().slice(0, 80) : 'HCM';
    const recipientName = typeof body.customerName === 'string' && body.customerName.trim() ? body.customerName.trim().slice(0, 80) : 'Khách hàng';
    const recipientPhone = typeof body.customerPhone === 'string' && body.customerPhone.trim() ? body.customerPhone.trim().slice(0, 20) : '';
    const shippingAddress = typeof body.shippingAddress === 'string' ? body.shippingAddress.trim().slice(0, 240) : '';
    const codAmount = Math.max(0, Math.round(Number(body.codAmount || 0)));
    const subtotal = Math.max(0, Math.round(Number(body.subtotal || codAmount || 0)));

    const tariffQuote = calculateCarrierShippingQuote({
      subtotal,
      carrier,
      province: provinceText,
      baseShippingFee: shopInfo.shippingFee,
      freeShipThreshold: shopInfo.freeShipThreshold,
    });

    let waybillCode = generateWaybillCode(carrier, orderCode);
    let actualShippingFee = tariffQuote.shippingFee;
    let mode: 'live' | 'simulated' = 'simulated';
    let simulatedWarning = `Chế độ mô phỏng (${carrier.toUpperCase()} chưa cấu hình API token — đã tạo mã vận đơn mẫu).`;

    // Attempt live carrier API when server-side token is configured
    const ghnToken = (process.env.GHN_API_TOKEN || '').trim();
    const ghnShopId = (process.env.GHN_SHOP_ID || '').trim();
    const ghtkToken = (process.env.GHTK_API_TOKEN || '').trim();
    const vtpToken = (process.env.VTP_API_TOKEN || '').trim();

    if (carrier === 'ghn' && ghnToken && ghnShopId) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const ghnResp = await fetch('https://online-gateway.ghn.vn/shiip/public-api/v2/shipping-order/create', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Token: ghnToken,
            ShopId: ghnShopId,
          },
          body: JSON.stringify({
            payment_type_id: codAmount > 0 ? 2 : 1,
            note: `Đơn ${orderCode} - ${shopInfo.brandName}`,
            required_note: 'CHOXEMHANGKHONGTHU',
            client_order_code: orderCode,
            to_name: recipientName,
            to_phone: normalizePhoneForLookup(recipientPhone) || recipientPhone,
            to_address: shippingAddress || provinceText,
            cod_amount: codAmount,
            weight: 450,
            length: 30,
            width: 24,
            height: 6,
            service_type_id: 2,
          }),
          signal: controller.signal,
        });
        const ghnJson = (await ghnResp.json().catch(() => ({}))) as {
          code?: number;
          data?: { order_code?: string; total_fee?: number };
        };
        if (ghnResp.ok && ghnJson.data?.order_code) {
          waybillCode = String(ghnJson.data.order_code).trim();
          if (typeof ghnJson.data.total_fee === 'number' && ghnJson.data.total_fee >= 0) {
            actualShippingFee = Math.round(ghnJson.data.total_fee);
          }
          mode = 'live';
          simulatedWarning = '';
        } else {
          simulatedWarning = 'Chế độ mô phỏng (GHN API chưa đủ thông tin quận/phường chuẩn, đã tạo mã mẫu).';
        }
      } catch {
        simulatedWarning = 'Chế độ mô phỏng (không kết nối được GHN API, đã tạo mã mẫu).';
      } finally {
        clearTimeout(timer);
      }
    } else if (carrier === 'ghtk' && ghtkToken) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const ghtkResp = await fetch('https://services.giaohangtietkiem.vn/services/shipment/order', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Token: ghtkToken,
          },
          body: JSON.stringify({
            products: [{ name: `Đơn áo thun ${orderCode}`, weight: 0.45, quantity: 1 }],
            order: {
              id: orderCode,
              pick_name: shopInfo.brandName || 'SỢI STORE',
              pick_address: shopInfo.address || 'TP. Hồ Chí Minh',
              pick_province: 'TP. Hồ Chí Minh',
              pick_district: 'Quận 1',
              pick_tel: normalizePhoneForLookup(shopInfo.hotline || '') || '0901234567',
              tel: normalizePhoneForLookup(recipientPhone) || recipientPhone,
              name: recipientName,
              address: shippingAddress || provinceText,
              province: provinceText,
              district: 'Quận 1',
              hamlet: 'Khác',
              is_freeship: codAmount > 0 ? '0' : '1',
              pick_money: codAmount,
              value: Math.max(100000, subtotal),
            },
          }),
          signal: controller.signal,
        });
        const ghtkJson = (await ghtkResp.json().catch(() => ({}))) as {
          success?: boolean;
          order?: { label?: string; fee?: number };
        };
        if (ghtkResp.ok && ghtkJson.success && ghtkJson.order?.label) {
          waybillCode = String(ghtkJson.order.label).trim();
          if (typeof ghtkJson.order.fee === 'number' && ghtkJson.order.fee >= 0) {
            actualShippingFee = Math.round(ghtkJson.order.fee);
          }
          mode = 'live';
          simulatedWarning = '';
        } else {
          simulatedWarning = 'Chế độ mô phỏng (GHTK API cần đủ địa chỉ xã/phường, đã tạo mã mẫu).';
        }
      } catch {
        simulatedWarning = 'Chế độ mô phỏng (không kết nối được GHTK API, đã tạo mã mẫu).';
      } finally {
        clearTimeout(timer);
      }
    } else if (carrier === 'vtp' && vtpToken) {
      simulatedWarning = 'Chế độ mô phỏng (Viettel Post đã nhận token, sử dụng mã vận đơn chuẩn hóa theo bảng cước).';
    }

    const trackingNote =
      mode === 'live'
        ? `[${carrier.toUpperCase()} ${waybillCode}] Đã đẩy vận đơn thực tế — Chờ shipper lấy hàng`
        : `[${carrier.toUpperCase()} ${waybillCode}] Đã đẩy vận đơn (Chế độ mô phỏng) — Chờ lấy hàng`;

    let guestEmail = '';
    let guestPhone = '';
    let guestName = '';
    if (typeof body.orderId === 'string') {
      const idx = guestOrdersStore.findIndex((g) => g.order.id === body.orderId);
      if (idx !== -1) {
        guestOrdersStore[idx].order.shippingCarrier = carrier;
        guestOrdersStore[idx].order.waybillCode = waybillCode;
        guestOrdersStore[idx].order.shippingFee = actualShippingFee;
        guestOrdersStore[idx].order.status = 'shipping';
        guestOrdersStore[idx].order.trackingNote = trackingNote;
        guestOrdersStore[idx].order.updatedAt = new Date().toISOString();
        guestEmail = guestOrdersStore[idx].order.customerEmail || '';
        guestPhone = guestOrdersStore[idx].order.customerPhone || '';
        guestName = guestOrdersStore[idx].order.customerName || '';
        writeGuestOrders(guestOrdersStore);
        broadcast({ type: 'order:status_changed', payload: { orderCode, status: 'shipping' }, timestamp: Date.now() });
      }
    }

    if (shopInfo.enableAutoCustomerNotify) {
      const notifyPhone = recipientPhone || guestPhone;
      const notifyEmail = typeof body.customerEmail === 'string' && body.customerEmail.trim()
        ? body.customerEmail.trim().slice(0, 160)
        : guestEmail;
      const notifyName = recipientName || guestName || 'Quý khách';
      if (notifyPhone || (notifyEmail && notifyEmail !== 'guest@soistudio.vn' && notifyEmail !== 'guest@soistore.vn')) {
        void dispatchCustomerNotification({
          shopInfo,
          event: 'shipping_waybill',
          recipientPhone: notifyPhone,
          recipientEmail: notifyEmail,
          recipientName: notifyName,
          orderCode,
          waybillCode,
          subject: `[${shopInfo.brandName}] Đơn ${orderCode} đã lên vận đơn ${waybillCode}`,
          message: `Đơn ${orderCode} của ${notifyName} đã bàn giao ${carrier.toUpperCase()} với mã vận đơn ${waybillCode}.`,
        });
      }
    }

    res.json({
      ok: true,
      carrier,
      waybillCode,
      shippingFee: actualShippingFee,
      status: 'shipping',
      trackingNote,
      mode,
      simulatedWarning,
    });
  });

  app.post('/api/shipping/sync-status', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền đồng bộ vận đơn.' });
      return;
    }
    const body = req.body as {
      orderId?: unknown;
      orderCode?: unknown;
      carrier?: unknown;
      waybillCode?: unknown;
      currentTrackingNote?: unknown;
    };
    const carrier = normalizeCarrier(body.carrier);
    const waybillCode = typeof body.waybillCode === 'string' ? body.waybillCode.trim().slice(0, 48) : '';
    const orderCode = typeof body.orderCode === 'string' ? body.orderCode.trim().slice(0, 32) : '';
    const currentTrackingNote = typeof body.currentTrackingNote === 'string' ? body.currentTrackingNote.slice(0, 240) : '';
    if (!waybillCode) {
      res.status(400).json({ error: 'Đơn hàng chưa có mã vận đơn để đồng bộ.' });
      return;
    }

    let mode: 'live' | 'simulated' = 'simulated';
    let carrierStatusCode = '';
    let trackingNote = '';
    let nextStatus: 'shipping' | 'delivered' = 'shipping';

    const ghnToken = (process.env.GHN_API_TOKEN || '').trim();
    const ghtkToken = (process.env.GHTK_API_TOKEN || '').trim();
    const isSimulatedCode = /^(GHN|GHTK|VTP|STD)-/i.test(waybillCode);

    if (carrier === 'ghn' && ghnToken && !isSimulatedCode) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const resp = await fetch('https://online-gateway.ghn.vn/shiip/public-api/v2/shipping-order/detail', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Token: ghnToken },
          body: JSON.stringify({ order_code: waybillCode }),
          signal: controller.signal,
        });
        const json = (await resp.json().catch(() => ({}))) as { data?: { status?: string } };
        if (resp.ok && json.data?.status) {
          mode = 'live';
          carrierStatusCode = String(json.data.status);
          nextStatus = carrierStatusCode === 'delivered' ? 'delivered' : 'shipping';
          trackingNote = `[GHN ${waybillCode}] Trạng thái thực tế: ${carrierStatusCode}`;
        }
      } catch {
        // fallback to simulated progression below
      } finally {
        clearTimeout(timer);
      }
    } else if (carrier === 'ghtk' && ghtkToken && !isSimulatedCode) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const resp = await fetch(`https://services.giaohangtietkiem.vn/services/shipment/v2/${encodeURIComponent(waybillCode)}`, {
          method: 'GET',
          headers: { Token: ghtkToken },
          signal: controller.signal,
        });
        const json = (await resp.json().catch(() => ({}))) as { order?: { status?: number; status_text?: string } };
        if (resp.ok && json.order?.status_text) {
          mode = 'live';
          carrierStatusCode = String(json.order.status ?? '');
          nextStatus = json.order.status === 5 || json.order.status === 6 ? 'delivered' : 'shipping';
          trackingNote = `[GHTK ${waybillCode}] ${json.order.status_text}`;
        }
      } catch {
        // fallback to simulated progression below
      } finally {
        clearTimeout(timer);
      }
    }

    if (!trackingNote) {
      const cp = computeNextSimulatedCarrierCheckpoint(carrier, waybillCode, currentTrackingNote);
      carrierStatusCode = cp.carrierStatusCode;
      trackingNote = cp.label;
      nextStatus = cp.orderStatus;
    }

    if (typeof body.orderId === 'string') {
      const idx = guestOrdersStore.findIndex((g) => g.order.id === body.orderId);
      if (idx !== -1) {
        guestOrdersStore[idx].order.trackingNote = trackingNote;
        if (guestOrdersStore[idx].order.status !== 'cancelled') {
          guestOrdersStore[idx].order.status = nextStatus;
        }
        guestOrdersStore[idx].order.updatedAt = new Date().toISOString();
        writeGuestOrders(guestOrdersStore);
        broadcast({ type: 'order:status_changed', payload: { orderCode, status: nextStatus }, timestamp: Date.now() });
      }
    }

    res.json({
      ok: true,
      mode,
      carrierStatusCode,
      trackingNote,
      nextStatus,
    });
  });

  app.post('/api/notifications/order', async (req, res) => {
    const body = req.body as {
      kind?: unknown;
      orderCode?: unknown;
      customerName?: unknown;
      customerPhone?: unknown;
      total?: unknown;
      paymentMethod?: unknown;
      carrier?: unknown;
      attributionLabel?: unknown;
      reason?: unknown;
    };
    const shopInfo = await getAuthoritativeShopInfo();
    const kind =
      body.kind === 'payment_paid'
        ? 'payment_paid'
        : body.kind === 'return_request'
          ? 'return_request'
          : 'new_order';
    const orderCode = typeof body.orderCode === 'string' ? body.orderCode.slice(0, 32) : '';
    const customerName = typeof body.customerName === 'string' ? body.customerName.slice(0, 80) : 'Khách hàng';
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.slice(0, 20) : '';
    const total = Number(body.total || 0);
    const title =
      kind === 'return_request'
        ? `Yêu cầu đổi/trả mới: ${orderCode}`
        : kind === 'payment_paid'
          ? `Đã nhận chuyển khoản: ${orderCode}`
          : `Đơn hàng mới: ${orderCode}`;
    const lines = [
      `Khách: ${customerName} (${customerPhone})`,
      total > 0 ? `Giá trị: ${Math.round(total).toLocaleString('vi-VN')}đ` : '',
      typeof body.paymentMethod === 'string' ? `Thanh toán: ${body.paymentMethod.toUpperCase()}` : '',
      typeof body.carrier === 'string' && body.carrier ? `Vận chuyển: ${body.carrier.toUpperCase()}` : '',
      typeof body.attributionLabel === 'string' && body.attributionLabel ? `Nguồn: ${body.attributionLabel}` : '',
      typeof body.reason === 'string' && body.reason ? `Lý do: ${body.reason.slice(0, 160)}` : '',
    ];
    const result = await dispatchShopAlert(shopInfo, kind, title, lines);
    res.json({ ok: true, ...result });
  });

  app.post('/api/notifications/test', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Chỉ quản trị viên mới được phép gửi tin nhắn thử.' });
      return;
    }
    const body = req.body as { telegramChatId?: unknown };
    const shopInfo = await getAuthoritativeShopInfo();
    const overrideInfo: ShopInfo = {
      ...shopInfo,
      ...(typeof body.telegramChatId === 'string' ? { telegramChatId: body.telegramChatId.trim().slice(0, 64) } : {}),
    };
    const result = await dispatchShopAlert(
      overrideInfo,
      'test',
      'Kiểm tra kết nối thông báo đơn hàng thành công',
      [`Gửi bởi: ${adminCheck.email}`, `Thời gian: ${new Date().toLocaleString('vi-VN')}`],
    );
    res.json({ ok: true, ...result });
  });

  app.post('/api/notifications/test-email', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Chỉ quản trị viên mới được phép gửi email thử.' });
      return;
    }
    const body = req.body as { toEmail?: unknown };
    const shopInfo = await getAuthoritativeShopInfo();
    const toEmail = (
      typeof body.toEmail === 'string' && body.toEmail.trim()
        ? body.toEmail.trim()
        : adminCheck.email && adminCheck.email.includes('@')
          ? adminCheck.email
          : shopInfo.email || ''
    ).slice(0, 160);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      res.status(400).json({ error: 'Vui lòng nhập địa chỉ email người nhận hợp lệ.' });
      return;
    }

    const emailCfg = getServerEmailConfig();
    if (!emailCfg.emailConfigured) {
      res.status(400).json({
        ok: false,
        sent: false,
        provider: 'none',
        providerLabel: 'Chưa cấu hình',
        fromEmail: '',
        fromFallbackReason: '',
        toEmail,
        error: 'Chưa cấu hình Gmail SMTP (GMAIL_USER & GMAIL_APP_PASSWORD) hoặc RESEND_API_KEY trên máy chủ.',
      });
      return;
    }

    const brandLabel = (shopInfo.brandName || 'SỢI STORE').replace(/[\r\n<>"]/g, '');
    const subject = `[${brandLabel}] Kiểm tra gửi Email tự động (${emailCfg.providerLabel}) thành công`;
    const message = `Email thử nghiệm gửi lúc ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} bởi ${adminCheck.email || 'Admin'}.\nKênh gửi: ${emailCfg.providerLabel}\nĐịa chỉ gửi (From): ${emailCfg.fromEmail}.`;
    const html = buildBrandedOrderEmailHtml({
      shopInfo,
      subject,
      recipientName: adminCheck.email || 'Quản trị viên',
      orderCode: emailCfg.emailProvider === 'gmail' ? 'TEST-GMAIL' : 'TEST-RESEND',
      paymentMethodLabel: `Kiểm tra hệ thống Email (${emailCfg.providerLabel})`,
      total: 299000,
      items: [
        {
          name: 'Áo Thun Heavyweight 280GSM (Mẫu thử)',
          color: 'Đen Obsidian',
          size: 'L',
          quantity: 1,
          price: 299000,
        },
      ],
      message,
      appUrl: resolvePublicStoreUrl(process.env.APP_URL),
    });

    const result = await sendTransactionalEmail({
      to: toEmail,
      subject,
      text: message,
      html,
      brandName: brandLabel,
    });

    if (!result.ok) {
      res.status(502).json({
        ok: false,
        sent: false,
        provider: result.provider,
        providerLabel: result.providerLabel,
        fromEmail: result.fromEmail,
        fromFallbackReason: result.fromFallbackReason,
        toEmail,
        error: result.error || `Không thể gửi email qua ${result.providerLabel}.`,
      });
      return;
    }

    res.json({
      ok: true,
      sent: true,
      id: result.messageId || '',
      from: formatSafeFromHeader(brandLabel, result.fromEmail),
      provider: result.provider,
      providerLabel: result.providerLabel,
      fromEmail: result.fromEmail,
      fromFallbackReason: result.fromFallbackReason,
      toEmail,
      messageId: result.messageId || '',
      resendId: result.provider === 'resend' ? result.messageId || '' : '',
    });
  });

  app.post('/api/admin/test-email', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(401).json({
        ok: false,
        error: adminCheck.error || 'Chỉ quản trị viên mới được phép gửi email thử.',
      });
      return;
    }
    const body = (req.body || {}) as { to?: unknown; toEmail?: unknown };
    const shopInfo = await getAuthoritativeShopInfo();
    const candidate =
      (typeof body.to === 'string' && body.to.trim()) ||
      (typeof body.toEmail === 'string' && body.toEmail.trim()) ||
      (adminCheck.email && adminCheck.email.includes('@') ? adminCheck.email : '') ||
      shopInfo.email ||
      '';
    const toEmail = candidate.trim().slice(0, 160);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      res.status(400).json({ ok: false, error: 'Vui lòng nhập địa chỉ email người nhận hợp lệ.' });
      return;
    }

    const emailCfg = getServerEmailConfig();
    if (!emailCfg.emailConfigured) {
      res.status(400).json({
        ok: false,
        from: emailCfg.fromHeader,
        error: 'Chưa cấu hình RESEND_API_KEY hoặc Gmail SMTP trên máy chủ.',
      });
      return;
    }

    const brandLabel = (shopInfo.brandName || 'SỢI STORE').replace(/[\r\n<>"]/g, '');
    const subject = `[${brandLabel}] Kiểm tra gửi Email (${emailCfg.providerLabel}) — soistore.id.vn`;
    const message = `Email thử nghiệm gửi thành công lúc ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} bởi ${adminCheck.email || 'Admin'}.\nKênh gửi: ${emailCfg.providerLabel}\nNgười gửi: ${emailCfg.fromHeader}`;
    const html = buildBrandedOrderEmailHtml({
      shopInfo,
      subject,
      recipientName: adminCheck.email || 'Quản trị viên',
      orderCode: 'TEST-SOI',
      paymentMethodLabel: `Kiểm tra hệ thống Email (${emailCfg.providerLabel})`,
      total: 299000,
      items: [
        {
          name: 'Áo Thun Heavyweight 280GSM (Mẫu thử)',
          color: 'Đen Obsidian',
          size: 'L',
          quantity: 1,
          price: 299000,
        },
      ],
      message,
      appUrl: resolvePublicStoreUrl(process.env.APP_URL),
    });

    const result = await sendTransactionalEmail({
      to: toEmail,
      subject,
      text: message,
      html,
      brandName: brandLabel,
    });

    const fromFormatted = formatSafeFromHeader(brandLabel, result.fromEmail || emailCfg.fromEmail);
    if (!result.ok) {
      res.status(502).json({
        ok: false,
        id: '',
        from: fromFormatted,
        provider: result.provider,
        providerLabel: result.providerLabel,
        to: toEmail,
        error: result.error || `Không thể gửi email qua ${result.providerLabel}.`,
      });
      return;
    }

    res.json({
      ok: true,
      id: result.messageId || '',
      from: fromFormatted,
      provider: result.provider,
      providerLabel: result.providerLabel,
      to: toEmail,
    });
  });

  app.post('/api/notifications/daily-digest', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Chỉ quản trị viên mới được phép gửi báo cáo.' });
      return;
    }
    const body = req.body as { title?: unknown; lines?: unknown; kind?: unknown };
    const shopInfo = await getAuthoritativeShopInfo();
    const kind =
      body.kind === 'cod_risk'
        ? 'cod_risk'
        : body.kind === 'low_stock'
          ? 'low_stock'
          : 'daily_digest';
    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 140)
        : `Báo cáo nhanh ngày ${new Date().toLocaleDateString('vi-VN')}`;
    const lines = Array.isArray(body.lines)
      ? body.lines
          .filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
          .slice(0, 20)
          .map((l) => l.trim().slice(0, 220))
      : [];
    const result = await dispatchShopAlert(shopInfo, kind, title, lines);
    res.json({ ok: true, ...result });
  });

  app.post('/api/payments/create-session', async (req, res) => {
    const body = req.body as {
      items?: Array<{ price?: unknown; quantity?: unknown }>;
      voucher?: Voucher | null;
      paymentMethod?: unknown;
      orderCode?: unknown;
      shippingCarrier?: unknown;
      shippingProvince?: unknown;
      giftWrap?: unknown;
      memberTier?: unknown;
      memberDiscountPct?: unknown;
      memberFreeship?: unknown;
    };

    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 20) {
      res.status(400).json({ error: 'Giỏ hàng không hợp lệ.' });
      return;
    }

    const sanitizedItems = body.items
      .map((item) => ({
        price: Number(item.price),
        quantity: Number(item.quantity),
      }))
      .filter((item) => Number.isFinite(item.price) && item.price >= 1000 && Number.isFinite(item.quantity) && item.quantity >= 1 && item.quantity <= 200);

    if (sanitizedItems.length === 0) {
      res.status(400).json({ error: 'Dữ liệu sản phẩm thanh toán không hợp lệ.' });
      return;
    }

    const shopInfo = await getAuthoritativeShopInfo();
    const paymentMethod =
      body.paymentMethod === 'card'
        ? 'card'
        : body.paymentMethod === 'bank2'
          ? 'bank2'
          : 'vietqr';
    if (paymentMethod === 'vietqr' && !shopInfo.enableVietQR) {
      res.status(400).json({ error: 'Phương thức chuyển khoản VietQR hiện đang tạm tắt.' });
      return;
    }
    if (paymentMethod === 'bank2' && !shopInfo.enableSecondaryBank) {
      res.status(400).json({ error: 'Cổng chuyển khoản tài khoản ngân hàng 2 hiện đang tạm tắt.' });
      return;
    }
    if (paymentMethod === 'card' && !shopInfo.enableCard) {
      res.status(400).json({ error: 'Phương thức thanh toán thẻ Online hiện đang tạm tắt.' });
      return;
    }

    const rawSubtotal = sanitizedItems.reduce((s, i) => s + i.price * i.quantity, 0);
    let validVoucher: Voucher | null = null;
    if (body.voucher && typeof body.voucher === 'object' && typeof body.voucher.code === 'string') {
      const diskPersonal = resolvePersonalVoucherFromDisk(passcodeDir, body.voucher.code);
      const candidateVoucher = diskPersonal || body.voucher;
      const check = evaluateVoucher(candidateVoucher, rawSubtotal, Date.now(), shopInfo.shippingFee);
      if (check.valid) validVoucher = candidateVoucher;
    }

    let shippingFeeOverride: number | undefined;
    if (shopInfo.enableCarrierShipping) {
      const quote = calculateCarrierShippingQuote({
        subtotal: rawSubtotal,
        carrier: normalizeCarrier(body.shippingCarrier || shopInfo.defaultCarrier),
        province: typeof body.shippingProvince === 'string' ? body.shippingProvince : 'HCM',
        baseShippingFee: shopInfo.shippingFee,
        freeShipThreshold: shopInfo.freeShipThreshold,
        voucher: validVoucher,
      });
      shippingFeeOverride = quote.rawFee;
    }

    const memberTierRaw = typeof body.memberTier === 'string' ? body.memberTier : undefined;
    const memberTier: LoyaltyTier | undefined =
      memberTierRaw === 'Bạc' || memberTierRaw === 'Vàng' || memberTierRaw === 'Kim cương' || memberTierRaw === 'Thành viên'
        ? memberTierRaw
        : undefined;
    const memberDiscountPct =
      typeof body.memberDiscountPct === 'number' && Number.isFinite(body.memberDiscountPct)
        ? Math.min(8, Math.max(0, body.memberDiscountPct))
        : 0;
    const memberFreeship = body.memberFreeship === true;

    const pricing = {
      shippingFee: shopInfo.shippingFee,
      ...(shippingFeeOverride !== undefined ? { shippingFeeOverride } : {}),
      freeShipThreshold: shopInfo.freeShipThreshold,
      combo2DiscountPct: shopInfo.combo2DiscountPct,
      combo3DiscountPct: shopInfo.combo3DiscountPct,
      wholesale5DiscountPct: shopInfo.wholesale5DiscountPct,
      wholesale10DiscountPct: shopInfo.wholesale10DiscountPct,
      wholesale20DiscountPct: shopInfo.wholesale20DiscountPct,
      ...(memberTier ? { memberTier } : {}),
      memberDiscountPct,
      memberFreeship,
      giftWrap: body.giftWrap === true,
    };

    const totals = calculateOrderTotals(sanitizedItems, validVoucher, Date.now(), pricing);
    const paymentRef = generatePaymentRef();
    const expiresAtMs = Date.now() + 15 * 60 * 1000;
    const orderCode = typeof body.orderCode === 'string' && /^[A-Z0-9-]+$/.test(body.orderCode)
      ? body.orderCode.slice(0, 24)
      : paymentRef;

    const sessionToken = signPaymentSession({
      paymentRef,
      subtotal: totals.subtotal,
      discount: totals.discount,
      shippingFee: totals.shippingFee,
      giftFee: totals.giftFee,
      total: totals.total,
      paymentMethod,
      expiresAt: expiresAtMs,
    });

    pruneExpiredPayments();
    const payosCreds = getPayosCredentialsFromEnv();

    if (payosCreds && paymentMethod !== 'bank2') {
      const payosOrderCode = generatePayosNumericOrderCode();
      const description = formatPayosDescription(orderCode, shopInfo.transferPrefix || 'SOI');
      const origin = resolvePublicOrigin(
        process.env.APP_URL,
        req.headers.host,
        req.headers['x-forwarded-proto'],
      );
      const returnUrl = `${origin}/?payosStatus=paid&orderCode=${encodeURIComponent(orderCode)}`;
      const cancelUrl = `${origin}/?payosStatus=cancelled&orderCode=${encodeURIComponent(orderCode)}`;
      const amountVnd = Math.max(1000, Math.round(totals.total));
      const signature = buildPayosCreatePaymentSignature(
        {
          orderCode: payosOrderCode,
          amount: amountVnd,
          description,
          cancelUrl,
          returnUrl,
        },
        payosCreds.checksumKey,
      );

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        const payosResp = await fetch('https://api-merchant.payos.vn/v2/payment-requests', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-client-id': payosCreds.clientId,
            'x-api-key': payosCreds.apiKey,
          },
          body: JSON.stringify({
            orderCode: payosOrderCode,
            amount: amountVnd,
            description,
            cancelUrl,
            returnUrl,
            expiredAt: Math.floor(expiresAtMs / 1000),
            signature,
          }),
          signal: controller.signal,
        });
        const payosJson = (await payosResp.json().catch(() => ({}))) as {
          code?: string;
          desc?: string;
          data?: {
            bin?: string;
            accountNumber?: string;
            accountName?: string;
            amount?: number;
            description?: string;
            orderCode?: number;
            paymentLinkId?: string;
            checkoutUrl?: string;
            qrCode?: string;
          };
        };

        if (!payosResp.ok || payosJson.code !== '00' || !payosJson.data?.qrCode) {
          res.status(502).json({
            error: `Không thể tạo mã thanh toán PayOS (${payosJson.desc || payosJson.code || payosResp.status}). Vui lòng kiểm tra khóa PayOS trong Settings > Secrets.`,
          });
          return;
        }

        paymentRecords.set(paymentRef, {
          paymentRef,
          orderCode,
          payosOrderCode,
          paymentMethod,
          provider: 'payos',
          expectedAmount: amountVnd,
          status: 'pending',
          checkoutUrl: payosJson.data.checkoutUrl || null,
          createdAtMs: Date.now(),
          expiresAtMs,
        });
        payosOrderIndex.set(payosOrderCode, paymentRef);

        res.json({
          paymentRef,
          sessionToken,
          provider: 'payos',
          payosConfigured: true,
          payosOrderCode,
          checkoutUrl: payosJson.data.checkoutUrl || null,
          subtotal: totals.subtotal,
          comboDiscount: totals.comboDiscount,
          wholesaleDiscount: totals.wholesaleDiscount,
          discount: totals.discount,
          shippingFee: totals.shippingFee,
          giftFee: totals.giftFee,
          total: amountVnd,
          qrPayload: payosJson.data.qrCode,
          vietQrImageUrl: null,
          paymentNote:
            'Quét mã QR bằng app ngân hàng để thanh toán. Hệ thống tự động đối soát qua PayOS và xác nhận đơn ngay sau vài giây — bạn không cần bấm xác nhận tay.',
          bankInfo: {
            bankName: shopInfo.bankName || `Ngân hàng liên kết PayOS (${payosJson.data.bin || 'VietQR'})`,
            bankCode: payosJson.data.bin || shopInfo.bankCode,
            accountNumber: payosJson.data.accountNumber || shopInfo.accountNumber,
            accountName: payosJson.data.accountName || shopInfo.accountName,
            transferContent: payosJson.data.description || description,
          },
          expiresAt: new Date(expiresAtMs).toISOString(),
        });
        return;
      } catch {
        res.status(502).json({
          error: 'Kết nối tới cổng thanh toán PayOS bị gián đoạn. Vui lòng thử lại sau vài giây.',
        });
        return;
      } finally {
        clearTimeout(timer);
      }
    }

    const isBank2 = paymentMethod === 'bank2';
    const prefix = isBank2 ? shopInfo.secondaryTransferPrefix || 'SOI2' : shopInfo.transferPrefix || 'SOI';
    const transferContent = `${prefix} ${orderCode}`;
    const bankCodeClean = isBank2
      ? normalizeBankCode(shopInfo.secondaryBankCode) || 'MB'
      : normalizeBankCode(shopInfo.bankCode) || 'VCB';
    const accClean = isBank2
      ? normalizeAccountNumber(shopInfo.secondaryAccountNumber) || '88886868999'
      : normalizeAccountNumber(shopInfo.accountNumber) || '1042888999';
    const rawAccountNumber = isBank2 ? shopInfo.secondaryAccountNumber : shopInfo.accountNumber;
    const rawAccountName = isBank2 ? shopInfo.secondaryAccountName : shopInfo.accountName;
    const rawBankName = isBank2 ? shopInfo.secondaryBankName : shopInfo.bankName;
    const useLiveQr = isBank2
      ? shopInfo.secondaryUseLiveVietQR
      : shopInfo.useLiveVietQR && paymentMethod === 'vietqr';
    const noteText = isBank2
      ? shopInfo.secondaryPaymentNote || shopInfo.paymentNote
      : shopInfo.paymentNote;

    const qrPayload = `VIETQR|${bankCodeClean}|${accClean}|${shopInfo.brandName.toUpperCase()}|${totals.total}|${transferContent}`;
    const vietQrImageUrl = useLiveQr
      ? buildVietQrImageUrl({
          bankCode: bankCodeClean,
          accountNumber: rawAccountNumber,
          accountName: rawAccountName,
          amount: totals.total,
          transferContent,
        })
      : null;

    const bank2Auto = isBank2 ? getBank2AutoConfig() : { sepayConfigured: false, cassoConfigured: false, provider: null };
    const sessionProvider: ServerPaymentRecord['provider'] =
      isBank2 && bank2Auto.provider ? bank2Auto.provider : 'manual';

    paymentRecords.set(paymentRef, {
      paymentRef,
      orderCode,
      paymentMethod,
      provider: sessionProvider,
      expectedAmount: totals.total,
      status: 'pending',
      createdAtMs: Date.now(),
      expiresAtMs,
    });

    res.json({
      paymentRef,
      sessionToken,
      provider: sessionProvider,
      payosConfigured: Boolean(payosCreds),
      bank2AutoConfigured: Boolean(bank2Auto.provider),
      checkoutUrl: null,
      subtotal: totals.subtotal,
      comboDiscount: totals.comboDiscount,
      wholesaleDiscount: totals.wholesaleDiscount,
      discount: totals.discount,
      giftFee: totals.giftFee,
      shippingFee: totals.shippingFee,
      total: totals.total,
      qrPayload,
      vietQrImageUrl,
      paymentNote:
        sessionProvider === 'sepay' || sessionProvider === 'casso'
          ? `Quét mã QR Ngân hàng 2. Hệ thống tự động đối soát qua ${sessionProvider.toUpperCase()} ngay khi tiền về.`
          : noteText,
      bankInfo: {
        bankName: rawBankName,
        bankCode: bankCodeClean,
        accountNumber: rawAccountNumber,
        accountName: rawAccountName,
        transferContent,
      },
      expiresAt: new Date(expiresAtMs).toISOString(),
    });
  });

  app.post('/api/payments/payos-webhook', async (req, res) => {
    const payosCreds = getPayosCredentialsFromEnv();
    if (!payosCreds) {
      res.status(503).json({ error: -1, message: 'PayOS chưa được cấu hình trên máy chủ.', data: null });
      return;
    }

    const verification = verifyPayosWebhookSignature(req.body, payosCreds.checksumKey);
    if (!verification.valid || !verification.data) {
      res.status(400).json({ error: -1, message: 'Chữ ký PayOS Webhook không hợp lệ.', data: null });
      return;
    }

    const body = req.body as { code?: string; success?: boolean };
    const orderCodeNum = Number(verification.data.orderCode);
    const amountNum = Number(verification.data.amount);
    const dataCode = typeof verification.data.code === 'string' ? verification.data.code : body.code;
    const isSuccess = body.code === '00' || body.success === true || dataCode === '00';

    if (isSuccess && Number.isSafeInteger(orderCodeNum)) {
      const paymentRef = payosOrderIndex.get(orderCodeNum);
      if (paymentRef) {
        const record = paymentRecords.get(paymentRef);
        if (record && Number.isFinite(amountNum) && amountNum >= record.expectedAmount && record.status !== 'paid') {
          record.status = 'paid';
          record.paidAmount = amountNum;
          record.paidAt = new Date().toISOString();
          record.transactionRef =
            typeof verification.data.reference === 'string' && verification.data.reference.trim()
              ? verification.data.reference.trim()
              : String(orderCodeNum);

          broadcast({
            type: 'payment:status',
            payload: {
              paymentRef: record.paymentRef,
              payosOrderCode: orderCodeNum,
              status: 'paid',
              paidAt: record.paidAt,
              paidAmount: record.paidAmount,
              transactionRef: record.transactionRef,
            },
            timestamp: Date.now(),
          });

          const shopInfo = await getAuthoritativeShopInfo();
          void dispatchShopAlert(shopInfo, 'payment_paid', `PayOS đã nhận ${amountNum.toLocaleString('vi-VN')}đ`, [
            `Mã đơn: ${record.orderCode}`,
            `Mã GD: ${record.transactionRef}`,
          ]);
        }
      }
    }

    res.json({ error: 0, message: 'Ok', data: null });
  });

  const markBank2TransferMatched = async (
    match: {
      provider: 'sepay' | 'casso';
      transactionId: string;
      amount: number;
      matchedOrderCode: string | null;
      matchedPaymentRef: string | null;
    },
  ): Promise<boolean> => {
    for (const rec of paymentRecords.values()) {
      if (rec.status === 'paid') continue;
      const refMatches = Boolean(match.matchedPaymentRef && rec.paymentRef === match.matchedPaymentRef);
      const orderMatches = Boolean(match.matchedOrderCode && rec.orderCode.toUpperCase() === match.matchedOrderCode.toUpperCase());
      if ((refMatches || orderMatches) && match.amount >= rec.expectedAmount) {
        rec.status = 'paid';
        rec.paidAmount = match.amount;
        rec.paidAt = new Date().toISOString();
        rec.transactionRef = match.transactionId;
        broadcast({
          type: 'payment:status',
          payload: {
            paymentRef: rec.paymentRef,
            status: 'paid',
            provider: match.provider,
            paidAt: rec.paidAt,
            paidAmount: rec.paidAmount,
            transactionRef: rec.transactionRef,
          },
          timestamp: Date.now(),
        });
        const shopInfo = await getAuthoritativeShopInfo();
        void dispatchShopAlert(
          shopInfo,
          'payment_paid',
          `${match.provider.toUpperCase()} tự động xác nhận Ngân hàng 2: ${match.amount.toLocaleString('vi-VN')}đ`,
          [`Mã đơn: ${rec.orderCode}`, `Mã GD: ${rec.transactionRef}`],
        );
        return true;
      }
    }
    return false;
  };

  app.post('/api/payments/sepay-webhook', async (req, res) => {
    const token = (process.env.SEPAY_WEBHOOK_TOKEN || '').trim();
    if (!token) {
      res.status(503).json({ success: false, message: 'Chưa cấu hình SEPAY_WEBHOOK_TOKEN.' });
      return;
    }
    if (!verifySepayAuthorizationHeader(req.headers.authorization, token)) {
      res.status(401).json({ success: false, message: 'Sai khóa xác thực SePay.' });
      return;
    }
    const parsed = parseSepayWebhookPayload(req.body);
    if (!parsed) {
      res.json({ success: true, matched: false });
      return;
    }
    const matched = await markBank2TransferMatched(parsed);
    res.json({ success: true, matched });
  });

  app.post('/api/payments/casso-webhook', async (req, res) => {
    const token = (process.env.CASSO_WEBHOOK_TOKEN || '').trim();
    if (!token) {
      res.status(503).json({ error: 1, message: 'Chưa cấu hình CASSO_WEBHOOK_TOKEN.' });
      return;
    }
    if (!verifyCassoSecureTokenHeader(req.headers['secure-token'], token)) {
      res.status(401).json({ error: 1, message: 'Sai secure-token Casso.' });
      return;
    }
    const rows = parseCassoWebhookPayload(req.body);
    let matchedCount = 0;
    for (const row of rows) {
      if (await markBank2TransferMatched(row)) matchedCount += 1;
    }
    res.json({ error: 0, message: 'Ok', matchedCount });
  });

  app.get('/api/payments/status/:paymentRef', async (req, res) => {
    const token = typeof req.query.sessionToken === 'string' ? req.query.sessionToken : '';
    const verified = verifyPaymentSession(token);
    if (!verified || verified.paymentRef !== req.params.paymentRef) {
      res.status(401).json({ error: 'Phiên thanh toán không hợp lệ hoặc đã hết hạn.' });
      return;
    }

    const record = paymentRecords.get(verified.paymentRef);
    if (!record) {
      res.json({ status: 'pending', verified: false, paymentRef: verified.paymentRef, provider: 'manual' });
      return;
    }

    if (record.status === 'paid') {
      res.json({
        status: 'paid',
        verified: true,
        paymentRef: record.paymentRef,
        provider: record.provider,
        paidAt: record.paidAt,
        transactionRef: record.transactionRef || record.paymentRef,
      });
      return;
    }

    if (record.provider === 'payos' && record.payosOrderCode) {
      const payosCreds = getPayosCredentialsFromEnv();
      if (payosCreds) {
        const live = await queryPayosPaymentRequestStatus(record.payosOrderCode, payosCreds);
        const receivedAmount = live.amountPaid ?? live.amount ?? 0;
        if (live.ok && live.status === 'PAID' && receivedAmount >= record.expectedAmount) {
          record.status = 'paid';
          record.paidAmount = receivedAmount;
          record.paidAt = new Date().toISOString();
          record.transactionRef = live.reference || String(record.payosOrderCode);
          broadcast({
            type: 'payment:status',
            payload: {
              paymentRef: record.paymentRef,
              payosOrderCode: record.payosOrderCode,
              status: 'paid',
              paidAt: record.paidAt,
              paidAmount: record.paidAmount,
              transactionRef: record.transactionRef,
            },
            timestamp: Date.now(),
          });
          res.json({
            status: 'paid',
            verified: true,
            paymentRef: record.paymentRef,
            provider: 'payos',
            paidAt: record.paidAt,
            transactionRef: record.transactionRef,
          });
          return;
        }
        if (live.ok && (live.status === 'CANCELLED' || live.status === 'EXPIRED')) {
          record.status = live.status.toLowerCase() as 'cancelled' | 'expired';
          res.json({
            status: record.status,
            verified: false,
            paymentRef: record.paymentRef,
            provider: 'payos',
          });
          return;
        }
      }
    }

    res.json({
      status: record.status,
      verified: false,
      paymentRef: record.paymentRef,
      provider: record.provider,
    });
  });

  app.post('/api/payments/confirm', async (req, res) => {
    const body = req.body as { sessionToken?: unknown };
    if (typeof body.sessionToken !== 'string' || !body.sessionToken.includes('.')) {
      res.status(400).json({ error: 'Thiếu mã phiên thanh toán.' });
      return;
    }

    const verified = verifyPaymentSession(body.sessionToken);
    if (!verified) {
      res.status(400).json({ error: 'Phiên thanh toán không hợp lệ hoặc đã hết hạn.' });
      return;
    }

    const record = paymentRecords.get(verified.paymentRef);
    if (record && (record.provider === 'payos' || record.provider === 'sepay' || record.provider === 'casso')) {
      if (record.provider === 'payos' && record.status !== 'paid' && record.payosOrderCode) {
        const payosCreds = getPayosCredentialsFromEnv();
        if (payosCreds) {
          const live = await queryPayosPaymentRequestStatus(record.payosOrderCode, payosCreds);
          const receivedAmount = live.amountPaid ?? live.amount ?? 0;
          if (live.ok && live.status === 'PAID' && receivedAmount >= record.expectedAmount) {
            record.status = 'paid';
            record.paidAmount = receivedAmount;
            record.paidAt = new Date().toISOString();
            record.transactionRef = live.reference || String(record.payosOrderCode);
          }
        }
      }

      if (record.status !== 'paid') {
        res.status(402).json({
          error: `Hệ thống ${record.provider.toUpperCase()} chưa ghi nhận tiền chuyển khoản cho đơn này. Vui lòng đợi 3–5 giây sau khi chuyển hoặc quét lại mã QR.`,
        });
        return;
      }

      res.json({
        verified: true,
        provider: record.provider,
        paymentRef: verified.paymentRef,
        transactionRef: record.transactionRef || verified.paymentRef,
        total: verified.total,
        paymentMethod: verified.paymentMethod,
        paidAt: record.paidAt || new Date().toISOString(),
      });
      return;
    }

    res.json({
      verified: true,
      provider: 'manual',
      paymentRef: verified.paymentRef,
      total: verified.total,
      paymentMethod: verified.paymentMethod,
      paidAt: new Date().toISOString(),
    });
  });

  // ─── Guest Checkout & Lookup Endpoints ───
  app.post('/api/orders/guest', async (req, res) => {
    const body = req.body as {
      customerName?: unknown;
      customerPhone?: unknown;
      shippingAddress?: unknown;
      shippingProvince?: unknown;
      shippingDistrict?: unknown;
      shippingCarrier?: unknown;
      note?: unknown;
      items?: Array<{
        productId?: unknown;
        name?: unknown;
        price?: unknown;
        costPrice?: unknown;
        imageUrl?: unknown;
        size?: unknown;
        color?: unknown;
        quantity?: unknown;
      }>;
      customerEmail?: unknown;
      voucher?: Voucher | null;
      referralCode?: unknown;
      paymentMethod?: unknown;
      paymentRef?: unknown;
      sessionToken?: unknown;
      orderCode?: unknown;
      giftWrap?: unknown;
      giftMessage?: unknown;
      memberTier?: unknown;
      memberDiscountPct?: unknown;
      memberFreeship?: unknown;
      attribution?: Partial<OrderAttribution> | null;
    };

    const customerName = typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 80) : '';
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.replace(/\s+/g, '').slice(0, 20) : '';
    const customerEmail =
      typeof body.customerEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.customerEmail.trim())
        ? body.customerEmail.trim().slice(0, 160)
        : 'guest@soistudio.vn';
    const shippingAddress = typeof body.shippingAddress === 'string' ? body.shippingAddress.trim().slice(0, 280) : '';
    if (customerName.length < 2 || !/^(0|\+84)[0-9]{8,10}$/.test(customerPhone) || shippingAddress.length < 5) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ họ tên, số điện thoại và địa chỉ hợp lệ.' });
      return;
    }
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 20) {
      res.status(400).json({ error: 'Giỏ hàng không hợp lệ.' });
      return;
    }

    const items = body.items
      .map((i) => ({
        productId: String(i.productId || 'item').slice(0, 64),
        name: String(i.name || 'Áo thun').slice(0, 120),
        price: Math.max(1000, Math.round(Number(i.price || 0))),
        ...(typeof i.costPrice === 'number' && Number.isFinite(i.costPrice) && i.costPrice >= 0
          ? { costPrice: Math.round(i.costPrice) }
          : {}),
        imageUrl: String(i.imageUrl || '/uploads/placeholder.jpg').slice(0, 500),
        size: (['S', 'M', 'L', 'XL', 'XXL'].includes(String(i.size)) ? String(i.size) : 'M') as 'S' | 'M' | 'L' | 'XL' | 'XXL',
        color: String(i.color || 'Mặc định').slice(0, 40),
        quantity: Math.min(200, Math.max(1, Math.floor(Number(i.quantity || 1)))),
      }))
      .filter((i) => Number.isFinite(i.price) && Number.isFinite(i.quantity));
    if (items.length === 0) {
      res.status(400).json({ error: 'Không có sản phẩm hợp lệ trong đơn hàng.' });
      return;
    }

    const shopInfo = await getAuthoritativeShopInfo();
    const paymentMethod =
      body.paymentMethod === 'vietqr' || body.paymentMethod === 'bank2' || body.paymentMethod === 'card'
        ? body.paymentMethod
        : 'cod';
    const carrier: ShippingCarrier = normalizeCarrier(body.shippingCarrier || shopInfo.defaultCarrier);
    const shippingProvince = typeof body.shippingProvince === 'string' ? body.shippingProvince.trim().slice(0, 80) : 'TP. Hồ Chí Minh';
    const shippingDistrict = typeof body.shippingDistrict === 'string' ? body.shippingDistrict.trim().slice(0, 80) : '';

    const rawSubtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
    let validVoucher: Voucher | null = null;
    if (body.voucher && typeof body.voucher === 'object' && typeof body.voucher.code === 'string') {
      const diskPersonal = resolvePersonalVoucherFromDisk(passcodeDir, body.voucher.code);
      const candidateVoucher = diskPersonal || body.voucher;
      const check = evaluateVoucher(candidateVoucher, rawSubtotal, Date.now(), shopInfo.shippingFee);
      if (check.valid) validVoucher = candidateVoucher;
    }

    let shippingFeeOverride: number | undefined;
    let carrierEta = '';
    if (shopInfo.enableCarrierShipping) {
      const quote = calculateCarrierShippingQuote({
        subtotal: rawSubtotal,
        carrier,
        province: shippingProvince,
        baseShippingFee: shopInfo.shippingFee,
        freeShipThreshold: shopInfo.freeShipThreshold,
        voucher: validVoucher,
      });
      shippingFeeOverride = quote.rawFee;
      carrierEta = quote.etaText;
    }

    const giftWrap = body.giftWrap === true;
    const giftMessage = typeof body.giftMessage === 'string' ? body.giftMessage.trim().slice(0, 200) : '';
    const memberTierRaw = typeof body.memberTier === 'string' ? body.memberTier : undefined;
    const memberTier: LoyaltyTier | undefined =
      memberTierRaw === 'Bạc' || memberTierRaw === 'Vàng' || memberTierRaw === 'Kim cương' || memberTierRaw === 'Thành viên'
        ? memberTierRaw
        : undefined;
    const memberDiscountPct =
      typeof body.memberDiscountPct === 'number' && Number.isFinite(body.memberDiscountPct)
        ? Math.min(8, Math.max(0, body.memberDiscountPct))
        : 0;
    const memberFreeship = body.memberFreeship === true;

    const totals = calculateOrderTotals(items, validVoucher, Date.now(), {
      shippingFee: shopInfo.shippingFee,
      ...(shippingFeeOverride !== undefined ? { shippingFeeOverride } : {}),
      freeShipThreshold: shopInfo.freeShipThreshold,
      combo2DiscountPct: shopInfo.combo2DiscountPct,
      combo3DiscountPct: shopInfo.combo3DiscountPct,
      wholesale5DiscountPct: shopInfo.wholesale5DiscountPct,
      wholesale10DiscountPct: shopInfo.wholesale10DiscountPct,
      wholesale20DiscountPct: shopInfo.wholesale20DiscountPct,
      ...(memberTier ? { memberTier } : {}),
      memberDiscountPct,
      memberFreeship,
      giftWrap,
    });

    let verifiedPaymentRef = '';
    if (paymentMethod !== 'cod') {
      const sessionCandidate = typeof body.sessionToken === 'string' ? body.sessionToken.trim() : '';
      const sessionVerified = sessionCandidate ? verifyPaymentSession(sessionCandidate) : null;
      if (!sessionVerified || !sessionVerified.paymentRef) {
        res.status(402).json({ error: 'Thiếu xác thực thanh toán trực tuyến cho đơn khách vãng lai.' });
        return;
      }
      const payRecord = paymentRecords.get(sessionVerified.paymentRef);
      if (
        payRecord &&
        (payRecord.provider === 'payos' || payRecord.provider === 'sepay' || payRecord.provider === 'casso') &&
        payRecord.status !== 'paid'
      ) {
        res.status(402).json({ error: 'Hệ thống chưa ghi nhận tiền chuyển khoản cho phiên thanh toán này.' });
        return;
      }
      verifiedPaymentRef = sessionVerified.paymentRef;
    }

    const orderCode =
      typeof body.orderCode === 'string' && /^SOI-[A-Z0-9]{4,16}$/.test(body.orderCode.trim().toUpperCase())
        ? body.orderCode.trim().toUpperCase()
        : generateOrderCode();
    const orderId = `guest-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const waybillCode = shopInfo.enableCarrierShipping ? generateWaybillCode(carrier, orderCode) : '';
    const attribution: OrderAttribution | undefined =
      body.attribution && typeof body.attribution === 'object'
        ? {
            utmSource: sanitizeAttributionField(body.attribution.utmSource) || 'direct',
            utmMedium: sanitizeAttributionField(body.attribution.utmMedium) || 'none',
            utmCampaign: sanitizeAttributionField(body.attribution.utmCampaign, 80),
            referrer: sanitizeAttributionField(body.attribution.referrer),
          }
        : undefined;

    const nowIso = new Date().toISOString();
    const order: Order = {
      id: orderId,
      orderCode,
      userId: `guest_${orderCode}`,
      customerName,
      customerEmail,
      customerPhone,
      shippingAddress: shippingDistrict ? `${shippingAddress} (${shippingDistrict}, ${shippingProvince})` : `${shippingAddress} (${shippingProvince})`,
      note: typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '',
      items,
      subtotal: totals.subtotal,
      comboDiscount: totals.comboDiscount,
      wholesaleDiscount: totals.wholesaleDiscount,
      ...(memberTier ? { memberTier } : {}),
      ...(totals.memberDiscount > 0 ? { memberDiscount: totals.memberDiscount } : {}),
      discount: totals.discount,
      shippingFee: totals.shippingFee,
      total: totals.total,
      voucherCode: validVoucher && !totals.voucherError ? validVoucher.code : '',
      ...(typeof body.referralCode === 'string' && body.referralCode.trim()
        ? { referralCode: body.referralCode.trim().toUpperCase().slice(0, 32) }
        : {}),
      paymentMethod,
      paymentStatus: paymentMethod === 'cod' ? 'unpaid' : 'paid',
      paymentRef: verifiedPaymentRef,
      status: 'pending',
      trackingNote:
        paymentMethod === 'cod'
          ? `Đơn khách vãng lai (COD)${waybillCode ? ` · Mã vận đơn ${waybillCode}` : ''}`
          : `Đã xác nhận thanh toán trực tuyến${waybillCode ? ` · Mã vận đơn ${waybillCode}` : ''}`,
      isGuest: true,
      shippingCarrier: carrier,
      shippingProvince,
      shippingDistrict,
      waybillCode,
      ...(giftWrap ? { giftWrap: true, giftFee: totals.giftFee, ...(giftMessage ? { giftMessage } : {}) } : {}),
      ...(attribution ? { attribution } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const phoneHash = await computePhoneLookupHash(customerPhone);
    guestOrdersStore.unshift({
      order,
      phoneHash,
      createdAtMs: Date.now(),
    });
    writeGuestOrders(guestOrdersStore);

    if (order.referralCode) {
      recordAffiliateConversionInDisk(passcodeDir, (event) => broadcast(event as RealtimeEvent), {
        code: order.referralCode,
        orderCode: order.orderCode,
        orderTotal: order.total,
        status: order.status,
        paymentStatus: order.paymentStatus,
        customerPhone: order.customerPhone,
        customerEmail: order.customerEmail,
        createdAt: typeof order.createdAt === 'string' ? order.createdAt : undefined,
      });
    }

    broadcast({
      type: 'order:created',
      payload: { orderCode: order.orderCode, total: order.total, isGuest: true },
      timestamp: Date.now(),
    });

    void dispatchShopAlert(shopInfo, 'new_order', `Đơn khách vãng lai mới: ${order.orderCode}`, [
      `Khách: ${order.customerName} (${order.customerPhone})`,
      `Giá trị: ${order.total.toLocaleString('vi-VN')}đ · ${paymentMethod.toUpperCase()}`,
      `Vận chuyển: ${carrier.toUpperCase()}${waybillCode ? ` (${waybillCode})` : ''}${carrierEta ? ` · ${carrierEta}` : ''}`,
      attribution?.utmSource ? `Nguồn: ${attribution.utmSource}${attribution.utmCampaign ? ` / ${attribution.utmCampaign}` : ''}` : '',
    ]);

    if (shopInfo.enableAutoCustomerNotify) {
      void dispatchCustomerNotification({
        shopInfo,
        event: 'order_confirmed',
        recipientPhone: order.customerPhone,
        recipientEmail: order.customerEmail,
        recipientName: order.customerName,
        orderCode: order.orderCode,
        waybillCode: order.waybillCode,
        shippingAddress: order.shippingAddress,
        paymentMethodLabel: paymentMethod === 'cod' ? 'Thanh toán khi nhận hàng (COD)' : paymentMethod.toUpperCase(),
        total: order.total,
        items: order.items.map((it) => ({
          name: it.name,
          color: it.color,
          size: it.size,
          quantity: it.quantity,
          price: it.price,
        })),
        subject: `[${shopInfo.brandName || 'SỢI STORE'}] Xác nhận đơn hàng ${order.orderCode}`,
        message: `Cảm ơn ${order.customerName} đã đặt đơn ${order.orderCode} (${order.total.toLocaleString('vi-VN')}đ).${order.waybillCode ? ` Mã vận đơn ${carrier.toUpperCase()}: ${order.waybillCode}.` : ' Shop đang chuẩn bị gói hàng và sẽ gửi mã vận đơn sớm nhất.'}`,
      });
    }

    res.status(201).json({ order });
  });

  // ─── COD Risk Check (No PII exposed publicly; returns aggregate flag only) ───
  app.post('/api/orders/cod-risk-check', (req, res) => {
    const body = req.body as { customerPhone?: unknown; paymentMethod?: unknown };
    const phone = typeof body.customerPhone === 'string' ? body.customerPhone : '';
    const pm = body.paymentMethod === 'vietqr' || body.paymentMethod === 'bank2' || body.paymentMethod === 'card'
      ? body.paymentMethod
      : 'cod';
    const assessment = assessCodRisk(
      guestOrdersStore.map((g) => g.order),
      phone,
      pm,
    );
    res.json({
      level: assessment.level,
      openCodOrdersCount: assessment.openCodOrdersCount,
      cancelledOrders: assessment.cancelledOrders,
      requiresConfirmation: assessment.requiresConfirmation,
      reasons: assessment.reasons.map((r) => r.replace(/SOI-[A-Z0-9]+/g, 'đơn trước')),
    });
  });

  // ─── Group / Uniform & Custom Print Studio API ───
  app.post('/api/uniform-requests', async (req, res) => {
    const body = req.body as {
      requestType?: unknown;
      productId?: unknown;
      productName?: unknown;
      color?: unknown;
      printPosition?: unknown;
      customText?: unknown;
      customTextColor?: unknown;
      customPrintScale?: unknown;
      sizeBreakdown?: Partial<Record<SizeOption, unknown>>;
      unitPrice?: unknown;
      logoUrl?: unknown;
      customerName?: unknown;
      customerPhone?: unknown;
      customerEmail?: unknown;
      organizationName?: unknown;
      note?: unknown;
    };

    const requestType = body.requestType === 'custom_print' ? 'custom_print' : 'uniform';
    const customerName = typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 80) : '';
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.replace(/\s+/g, '').slice(0, 20) : '';
    const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim().slice(0, 160) : '';
    const organizationName = typeof body.organizationName === 'string' ? body.organizationName.trim().slice(0, 120) : '';

    if (customerName.length < 2 || !/^(0|\+84)[0-9]{8,10}$/.test(customerPhone)) {
      res.status(400).json({ error: 'Vui lòng nhập họ tên và số điện thoại liên hệ hợp lệ.' });
      return;
    }

    const sizes: SizeOption[] = ['S', 'M', 'L', 'XL', 'XXL'];
    const breakdown: Record<SizeOption, number> = { S: 0, M: 0, L: 0, XL: 0, XXL: 0 };
    let totalQty = 0;
    for (const sz of sizes) {
      const n = Math.min(500, Math.max(0, Math.floor(Number(body.sizeBreakdown?.[sz] || 0))));
      breakdown[sz] = n;
      totalQty += n;
    }
    const minQty = requestType === 'custom_print' ? 1 : 5;
    if (totalQty < minQty) {
      res.status(400).json({
        error:
          requestType === 'custom_print'
            ? 'Vui lòng chọn ít nhất 1 áo cho thiết kế in riêng.'
            : 'Đơn đặt đồng phục / giá sỉ yêu cầu tối thiểu 5 áo.',
      });
      return;
    }

    const rawLogoUrl = typeof body.logoUrl === 'string' ? body.logoUrl.trim() : '';
    if (rawLogoUrl && !isSafeImageUrl(rawLogoUrl)) {
      res.status(400).json({ error: 'Đường dẫn ảnh logo không hợp lệ.' });
      return;
    }

    const customText = typeof body.customText === 'string' ? body.customText.trim().slice(0, 80) : '';
    const customTextColor = typeof body.customTextColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(body.customTextColor.trim())
      ? body.customTextColor.trim()
      : '#141413';
    const customPrintScale = typeof body.customPrintScale === 'number' && Number.isFinite(body.customPrintScale)
      ? Math.min(180, Math.max(40, Math.round(body.customPrintScale)))
      : 100;

    if (requestType === 'custom_print' && !customText && !rawLogoUrl) {
      res.status(400).json({ error: 'Vui lòng nhập dòng chữ in hoặc tải lên hình ảnh thiết kế.' });
      return;
    }

    const shopInfo = await getAuthoritativeShopInfo();
    const baseUnitPrice = Math.max(100000, Math.min(5000000, Math.round(Number(body.unitPrice || 320000))));
    const tier = computeComboDiscount([{ price: baseUnitPrice, quantity: totalQty }], shopInfo);
    const estimatedUnitPrice = Math.round(baseUnitPrice * (1 - tier.discountPct / 100));
    const estimatedTotal = Math.max(0, baseUnitPrice * totalQty - tier.discount);
    const printPosition: UniformPrintPosition =
      body.printPosition === 'back' || body.printPosition === 'both' ? body.printPosition : 'front';

    const nowIso = new Date().toISOString();
    const prefix = requestType === 'custom_print' ? 'IN' : 'DP';
    const item: UniformRequest = {
      id: `uni-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      requestCode: `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      requestType,
      productId: typeof body.productId === 'string' ? body.productId.slice(0, 64) : 'custom',
      productName: typeof body.productName === 'string' && body.productName.trim()
        ? body.productName.trim().slice(0, 120)
        : requestType === 'custom_print'
          ? 'Áo thiết kế in riêng SỢI Studio'
          : 'Áo thun đồng phục SỢI Studio',
      color: typeof body.color === 'string' && body.color.trim() ? body.color.trim().slice(0, 40) : 'Đen / Trắng',
      printPosition,
      ...(customText ? { customText } : {}),
      ...(requestType === 'custom_print' ? { customTextColor, customPrintScale } : {}),
      sizeBreakdown: breakdown,
      totalQty,
      estimatedUnitPrice,
      estimatedDiscountPct: tier.discountPct,
      estimatedTotal,
      ...(rawLogoUrl ? { logoUrl: rawLogoUrl } : {}),
      customerName,
      customerPhone,
      customerEmail,
      organizationName,
      note: typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '',
      status: 'pending',
      adminNote: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    uniformRequestsStore.unshift(item);
    writeJsonList(uniformRequestsFilePath, uniformRequestsStore, 300);

    broadcast({
      type: 'uniform:created',
      payload: { requestCode: item.requestCode, productName: item.productName, totalQty, requestType },
      timestamp: Date.now(),
    });

    void dispatchShopAlert(
      shopInfo,
      'new_order',
      requestType === 'custom_print'
        ? `Yêu cầu áo thiết kế in riêng mới: ${item.requestCode}`
        : `Yêu cầu đặt đồng phục / sỉ mới: ${item.requestCode}`,
      [
        `Khách/Đơn vị: ${customerName}${organizationName ? ` (${organizationName})` : ''} · ${customerPhone}`,
        `Mẫu áo: ${item.productName} (${item.color}) · SL: ${totalQty} áo`,
        customText ? `Chữ in: "${customText}"` : '',
        `Ước tính: ${estimatedTotal.toLocaleString('vi-VN')}đ${tier.discountPct > 0 ? ` (Giảm ${tier.discountPct}%)` : ''}`,
      ],
    );

    res.status(201).json({ request: item });
  });

  // ─── Guest & Self-Service Return / Size Exchange (RMA) API ───
  app.post('/api/return-requests', async (req, res) => {
    const body = req.body as {
      orderCode?: unknown;
      customerPhone?: unknown;
      customerName?: unknown;
      type?: unknown;
      reason?: unknown;
      requestedSize?: unknown;
      itemSummary?: unknown;
      imageUrl?: unknown;
    };

    const orderCode = typeof body.orderCode === 'string' ? body.orderCode.trim().toUpperCase().slice(0, 32) : '';
    const phoneNorm = normalizePhoneForLookup(typeof body.customerPhone === 'string' ? body.customerPhone : '');
    const rmaType = body.type === 'return' ? 'return' : 'exchange';
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    const requestedSize = typeof body.requestedSize === 'string' ? body.requestedSize.trim().slice(0, 16) : '';
    const rawImageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';

    if (!orderCode || phoneNorm.length < 8) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ mã đơn hàng và số điện thoại đặt hàng để xác minh.' });
      return;
    }
    if (reason.length < 5) {
      res.status(400).json({ error: 'Vui lòng mô tả lý do đổi size / trả hàng (tối thiểu 5 ký tự).' });
      return;
    }
    if (rawImageUrl && !isSafeImageUrl(rawImageUrl)) {
      res.status(400).json({ error: 'Đường dẫn ảnh minh họa không hợp lệ.' });
      return;
    }

    const guestMatch = guestOrdersStore.find(
      ({ order }) =>
        order.orderCode.trim().toUpperCase() === orderCode &&
        normalizePhoneForLookup(order.customerPhone) === phoneNorm,
    );

    let verifiedOrderId = guestMatch?.order.id || '';
    let verifiedUserId = guestMatch?.order.userId || `guest_${orderCode}`;
    let verifiedName = guestMatch?.order.customerName || '';
    let verifiedItemSummary = guestMatch ? summarizeOrderItems(guestMatch.order.items) : '';
    let verifiedStatus = guestMatch?.order.status || '';

    if (!guestMatch) {
      const idxDoc = await lookupFirestoreOrderIndexByCode(orderCode);
      const inputPhoneHash = await computePhoneLookupHash(phoneNorm);
      if (!idxDoc || !idxDoc.phoneHash || idxDoc.phoneHash !== inputPhoneHash) {
        res.status(404).json({
          error: 'Không tìm thấy đơn hàng khớp với mã đơn và số điện thoại đã nhập.',
        });
        return;
      }
      verifiedOrderId = idxDoc.orderId || orderCode;
      verifiedUserId = idxDoc.userId || `guest_${orderCode}`;
      verifiedName =
        typeof body.customerName === 'string' && body.customerName.trim().length >= 2
          ? body.customerName.trim().slice(0, 80)
          : idxDoc.maskedName;
      verifiedItemSummary = idxDoc.itemSummary;
      verifiedStatus = idxDoc.status;
    }

    if (verifiedStatus === 'cancelled') {
      res.status(400).json({ error: 'Đơn hàng đã hủy không thể gửi yêu cầu đổi trả.' });
      return;
    }

    const existingPending = guestReturnRequestsStore.find(
      (r) => r.orderCode.toUpperCase() === orderCode && r.status === 'pending',
    );
    if (existingPending) {
      res.status(409).json({
        error: `Đơn ${orderCode} đang có yêu cầu đổi/trả chờ duyệt. Shop sẽ liên hệ xử lý sớm nhất.`,
      });
      return;
    }

    const itemSummary =
      typeof body.itemSummary === 'string' && body.itemSummary.trim()
        ? body.itemSummary.trim().slice(0, 200)
        : verifiedItemSummary.slice(0, 200);

    const nowIso = new Date().toISOString();
    const record: ReturnRequest = {
      id: `rma-guest-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      orderId: verifiedOrderId,
      orderCode,
      userId: verifiedUserId,
      customerName: verifiedName || 'Khách hàng',
      customerPhone: phoneNorm,
      type: rmaType,
      reason,
      ...(rmaType === 'exchange' && requestedSize ? { requestedSize } : {}),
      ...(itemSummary ? { itemSummary } : {}),
      ...(rawImageUrl ? { imageUrl: rawImageUrl } : {}),
      isGuest: true,
      status: 'pending',
      adminNote: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    guestReturnRequestsStore.unshift(record);
    writeJsonList(returnRequestsFilePath, guestReturnRequestsStore, 300);

    broadcast({
      type: 'rma:created',
      payload: {
        requestId: record.id,
        orderCode: record.orderCode,
        type: record.type,
        customerName: record.customerName,
      },
      timestamp: Date.now(),
    });

    const shopInfo = await getAuthoritativeShopInfo();
    void dispatchShopAlert(shopInfo, 'return_request', `Yêu cầu đổi/trả mới: ${record.orderCode}`, [
      `Khách: ${record.customerName} (${record.customerPhone})`,
      `Loại: ${record.type === 'exchange' ? `Đổi size ${record.requestedSize || ''}` : 'Trả hàng / Hoàn tiền'}`,
      `Lý do: ${record.reason}`,
    ]);

    res.status(201).json({ request: record });
  });

  app.get('/api/return-requests/lookup', (req, res) => {
    const orderCode = typeof req.query.orderCode === 'string' ? req.query.orderCode.trim().toUpperCase() : '';
    const phoneNorm = normalizePhoneForLookup(typeof req.query.phone === 'string' ? req.query.phone : '');
    if (!orderCode || phoneNorm.length < 8) {
      res.json({ items: [] });
      return;
    }
    const items = guestReturnRequestsStore
      .filter(
        (r) =>
          r.orderCode.trim().toUpperCase() === orderCode &&
          normalizePhoneForLookup(r.customerPhone) === phoneNorm,
      )
      .map((r) => ({
        id: r.id,
        orderCode: r.orderCode,
        type: r.type,
        requestedSize: r.requestedSize,
        status: r.status,
        adminNote: r.adminNote,
        createdAt: r.createdAt,
      }));
    res.json({ items });
  });

  app.get('/api/return-requests', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền truy cập.' });
      return;
    }
    res.json({ items: guestReturnRequestsStore });
  });

  app.patch('/api/return-requests/:id', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền cập nhật yêu cầu đổi trả.' });
      return;
    }
    const idx = guestReturnRequestsStore.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy yêu cầu đổi/trả.' });
      return;
    }
    const body = req.body as { status?: unknown; adminNote?: unknown };
    if (
      body.status === 'pending' ||
      body.status === 'approved' ||
      body.status === 'rejected' ||
      body.status === 'completed'
    ) {
      guestReturnRequestsStore[idx].status = body.status;
    }
    if (typeof body.adminNote === 'string') {
      guestReturnRequestsStore[idx].adminNote = body.adminNote.trim().slice(0, 300);
    }
    guestReturnRequestsStore[idx].updatedAt = new Date().toISOString();
    writeJsonList(returnRequestsFilePath, guestReturnRequestsStore, 300);
    broadcast({
      type: 'rma:updated',
      payload: {
        requestId: guestReturnRequestsStore[idx].id,
        orderCode: guestReturnRequestsStore[idx].orderCode,
        status: guestReturnRequestsStore[idx].status,
      },
      timestamp: Date.now(),
    });
    res.json({ ok: true, request: guestReturnRequestsStore[idx] });
  });

  app.get('/api/uniform-requests', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền truy cập.' });
      return;
    }
    res.json({ items: uniformRequestsStore });
  });

  app.patch('/api/uniform-requests/:id', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền cập nhật.' });
      return;
    }
    const idx = uniformRequestsStore.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy yêu cầu đồng phục.' });
      return;
    }
    const body = req.body as { status?: unknown; adminNote?: unknown };
    if (
      body.status === 'pending' ||
      body.status === 'quoted' ||
      body.status === 'approved' ||
      body.status === 'completed' ||
      body.status === 'cancelled'
    ) {
      uniformRequestsStore[idx].status = body.status;
    }
    if (typeof body.adminNote === 'string') {
      uniformRequestsStore[idx].adminNote = body.adminNote.trim().slice(0, 300);
    }
    uniformRequestsStore[idx].updatedAt = new Date().toISOString();
    writeJsonList(uniformRequestsFilePath, uniformRequestsStore, 300);
    res.json({ ok: true, request: uniformRequestsStore[idx] });
  });

  // ─── Back-in-Stock Restock Alerts API ───
  app.post('/api/restock-alerts', (req, res) => {
    const body = req.body as {
      productId?: unknown;
      productName?: unknown;
      color?: unknown;
      size?: unknown;
      customerPhone?: unknown;
      customerEmail?: unknown;
      channel?: unknown;
    };
    const productId = typeof body.productId === 'string' ? body.productId.trim().slice(0, 64) : '';
    const productName = typeof body.productName === 'string' ? body.productName.trim().slice(0, 120) : '';
    const color = typeof body.color === 'string' ? body.color.trim().slice(0, 40) : 'Mặc định';
    const size = (['S', 'M', 'L', 'XL', 'XXL'].includes(String(body.size)) ? String(body.size) : 'M') as SizeOption;
    const rawPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim().slice(0, 30) : '';
    const customerPhone = normalizePhoneForLookup(rawPhone);
    const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim().slice(0, 160) : '';

    if (!productId || !productName) {
      res.status(400).json({ error: 'Thiếu thông tin sản phẩm cần nhắc có hàng.' });
      return;
    }
    const hasPhone = /^0[0-9]{8,10}$/.test(customerPhone);
    const hasEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail);
    if (!hasPhone && !hasEmail) {
      res.status(400).json({ error: 'Vui lòng nhập SĐT hoặc Email hợp lệ để nhận thông báo khi hàng về.' });
      return;
    }

    const channel: NotificationChannel =
      hasPhone && hasEmail
        ? 'both'
        : hasPhone
          ? 'zalo_zns'
          : 'email';

    const existing = restockAlertsStore.find(
      (a) =>
        a.status === 'waiting' &&
        a.productId === productId &&
        a.color === color &&
        a.size === size &&
        ((hasPhone && normalizePhoneForLookup(a.customerPhone) === customerPhone) ||
          (hasEmail && a.customerEmail.toLowerCase() === customerEmail.toLowerCase())),
    );
    if (existing) {
      res.status(200).json({ alert: existing, duplicate: true });
      return;
    }

    const alert: RestockAlert = {
      id: `rst-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      productId,
      productName,
      color,
      size,
      customerPhone: hasPhone ? customerPhone : '',
      customerEmail: hasEmail ? customerEmail : '',
      channel,
      status: 'waiting',
      createdAt: new Date().toISOString(),
    };
    restockAlertsStore.unshift(alert);
    writeJsonList(restockAlertsFilePath, restockAlertsStore, 500);
    broadcast({
      type: 'restock:updated',
      payload: {
        alertId: alert.id,
        productId: alert.productId,
        productName: alert.productName,
        color: alert.color,
        size: alert.size,
      },
      timestamp: Date.now(),
    });
    res.status(201).json({ alert });
  });

  app.get('/api/restock-alerts', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền truy cập.' });
      return;
    }
    res.json({ items: restockAlertsStore });
  });

  app.post('/api/restock-alerts/notify', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền gửi thông báo.' });
      return;
    }
    const body = req.body as {
      alertId?: unknown;
      productId?: unknown;
      color?: unknown;
      size?: unknown;
      force?: unknown;
      variants?: Array<{ color?: unknown; size?: unknown }>;
    };
    const shopInfo = await getAuthoritativeShopInfo();
    const force = body.force === true;
    const variantSet = Array.isArray(body.variants)
      ? new Set(
          body.variants
            .filter((v) => v && typeof v.color === 'string' && typeof v.size === 'string')
            .map((v) => `${String(v.color).trim()}__${String(v.size).trim()}`),
        )
      : null;

    const targets = restockAlertsStore.filter((a) => {
      if (typeof body.alertId === 'string' && body.alertId) {
        return a.id === body.alertId && (force || a.status === 'waiting');
      }
      if (a.status !== 'waiting') return false;
      if (typeof body.productId === 'string' && body.productId && a.productId !== body.productId) return false;
      if (variantSet && variantSet.size > 0) {
        return variantSet.has(`${a.color.trim()}__${a.size.trim()}`);
      }
      if (typeof body.color === 'string' && body.color && a.color !== body.color) return false;
      if (typeof body.size === 'string' && body.size && a.size !== body.size) return false;
      return true;
    });

    const logs: CustomerNotificationLog[] = [];
    const nowIso = new Date().toISOString();
    let liveSentCount = 0;
    let recordedCount = 0;

    for (const target of targets) {
      target.status = 'notified';
      target.notifiedAt = nowIso;
      const log = await dispatchCustomerNotification({
        shopInfo,
        event: 'back_in_stock',
        channel: target.channel,
        recipientPhone: target.customerPhone,
        recipientEmail: target.customerEmail,
        recipientName: 'Khách quan tâm',
        productName: `${target.productName} (${target.color} · ${target.size})`,
        subject: `[${shopInfo.brandName}] Đã có hàng lại: ${target.productName}`,
        message: `Tin vui! Mẫu ${target.productName} màu ${target.color} size ${target.size} bạn đang chờ đã nhập kho trở lại. Đặt ngay trước khi hết size nhé!`,
      });
      if (log.deliveryMode === 'live') liveSentCount += 1;
      else recordedCount += 1;
      logs.push(log);
      broadcast({
        type: 'restock:notified',
        payload: {
          alertId: target.id,
          productId: target.productId,
          productName: target.productName,
          color: target.color,
          size: target.size,
          customerPhone: target.customerPhone,
          customerEmail: target.customerEmail,
        },
        timestamp: Date.now(),
      });
    }
    if (targets.length > 0) {
      writeJsonList(restockAlertsFilePath, restockAlertsStore, 500);
    }
    res.json({
      ok: true,
      notifiedCount: targets.length,
      liveSentCount,
      recordedCount,
      logs,
    });
  });

  app.delete('/api/restock-alerts/:alertId', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền xóa đăng ký nhắc hàng.' });
      return;
    }
    const idx = restockAlertsStore.findIndex((a) => a.id === req.params.alertId);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy đăng ký nhắc hàng.' });
      return;
    }
    const [removed] = restockAlertsStore.splice(idx, 1);
    writeJsonList(restockAlertsFilePath, restockAlertsStore, 500);
    res.json({ ok: true, deletedId: removed.id });
  });

  // ─── Customer Auto-Notifications API (Zalo ZNS / Email) ───
  app.get('/api/notifications/customer', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền truy cập.' });
      return;
    }
    const emailCfg = getServerEmailConfig();
    res.json({
      items: customerNotificationsStore,
      config: {
        zaloZnsConfigured: Boolean((process.env.ZALO_ZNS_ACCESS_TOKEN || '').trim()),
        emailConfigured: emailCfg.emailConfigured,
        emailProvider: emailCfg.emailProvider,
        resolvedFromEmail: emailCfg.fromEmail,
        webhookConfigured: Boolean((process.env.CUSTOMER_NOTIFY_WEBHOOK_URL || '').trim()),
      },
    });
  });

  app.post('/api/notifications/customer', async (req, res) => {
    const body = req.body as {
      event?: unknown;
      channel?: unknown;
      recipientPhone?: unknown;
      recipientEmail?: unknown;
      recipientName?: unknown;
      orderCode?: unknown;
      waybillCode?: unknown;
      productName?: unknown;
      shippingAddress?: unknown;
      paymentMethodLabel?: unknown;
      items?: unknown;
      total?: unknown;
    };
    const event: CustomerNotificationEvent =
      body.event === 'shipping_waybill' || body.event === 'order_delivered' || body.event === 'back_in_stock'
        ? body.event
        : 'order_confirmed';

    if (event !== 'order_confirmed') {
      const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!adminCheck.ok) {
        res.status(403).json({ error: adminCheck.error || 'Chỉ quản trị viên mới gửi thông báo vận đơn/giao hàng.' });
        return;
      }
    }

    const shopInfo = await getAuthoritativeShopInfo();
    if (!shopInfo.enableAutoCustomerNotify && event === 'order_confirmed') {
      res.json({ ok: true, skipped: true });
      return;
    }

    const orderCode = typeof body.orderCode === 'string' ? body.orderCode.slice(0, 32) : '';
    const waybillCode = typeof body.waybillCode === 'string' ? body.waybillCode.slice(0, 48) : '';
    const recipientName = typeof body.recipientName === 'string' ? body.recipientName.slice(0, 80) : 'Quý khách';
    const recipientPhone = typeof body.recipientPhone === 'string' ? body.recipientPhone.slice(0, 20) : '';
    const recipientEmail = typeof body.recipientEmail === 'string' ? body.recipientEmail.slice(0, 160) : '';
    const shippingAddress = typeof body.shippingAddress === 'string' ? body.shippingAddress.slice(0, 280) : '';
    const paymentMethodLabel = typeof body.paymentMethodLabel === 'string' ? body.paymentMethodLabel.slice(0, 80) : '';
    const total = Number(body.total || 0);
    const parsedItems: BrandedEmailItem[] = Array.isArray(body.items)
      ? body.items.slice(0, 20).map((raw) => {
          const it = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
          return {
            name: typeof it.name === 'string' ? it.name.slice(0, 120) : 'Sản phẩm',
            color: typeof it.color === 'string' ? it.color.slice(0, 40) : '',
            size: typeof it.size === 'string' ? it.size.slice(0, 10) : '',
            quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
            price: Math.max(0, Math.round(Number(it.price) || 0)),
          };
        })
      : [];

    let subject = `[${shopInfo.brandName || 'SỢI STORE'}] Cập nhật đơn hàng ${orderCode}`;
    let message = `Đơn hàng ${orderCode} của ${recipientName} đã được cập nhật.`;
    if (event === 'order_confirmed') {
      subject = `[${shopInfo.brandName || 'SỢI STORE'}] Xác nhận đơn hàng ${orderCode}`;
      message = `Cảm ơn ${recipientName} đã đặt đơn ${orderCode}${total > 0 ? ` (${Math.round(total).toLocaleString('vi-VN')}đ)` : ''}. Shop đang chuẩn bị gói hàng và sẽ gửi mã vận đơn sớm nhất.`;
    } else if (event === 'shipping_waybill') {
      subject = `[${shopInfo.brandName || 'SỢI STORE'}] Đơn ${orderCode} đang giao · Vận đơn ${waybillCode}`;
      message = `Đơn ${orderCode} của ${recipientName} đã bàn giao vận chuyển${waybillCode ? ` với mã vận đơn ${waybillCode}` : ''}. Vui lòng chú ý điện thoại khi shipper liên hệ.`;
    } else if (event === 'order_delivered') {
      subject = `[${shopInfo.brandName || 'SỢI STORE'}] Giao hàng thành công đơn ${orderCode}`;
      message = `Đơn ${orderCode} đã giao thành công tới ${recipientName}. Cảm ơn bạn đã tin chọn ${shopInfo.brandName || 'SỢI STORE'} — hỗ trợ đổi size ${shopInfo.returnDays} ngày!`;
    }

    const log = await dispatchCustomerNotification({
      shopInfo,
      event,
      channel:
        body.channel === 'email' || body.channel === 'zalo_zns' || body.channel === 'both'
          ? body.channel
          : undefined,
      recipientPhone,
      recipientEmail,
      recipientName,
      orderCode,
      waybillCode,
      productName: typeof body.productName === 'string' ? body.productName.slice(0, 120) : undefined,
      shippingAddress: shippingAddress || undefined,
      paymentMethodLabel: paymentMethodLabel || undefined,
      total: total > 0 ? total : undefined,
      items: parsedItems.length > 0 ? parsedItems : undefined,
      subject,
      message,
    });
    res.json({ ok: true, log });
  });

  app.get('/api/orders/guest-lookup', async (req, res) => {
    const codeNorm = typeof req.query.orderCode === 'string' ? req.query.orderCode.trim().toUpperCase() : '';
    const phoneNorm = typeof req.query.phone === 'string' ? normalizePhoneForLookup(req.query.phone) : '';
    if (!codeNorm && phoneNorm.length < 8) {
      res.json({ items: [] });
      return;
    }
    const targetHash = phoneNorm.length >= 8 ? await computePhoneLookupHash(phoneNorm) : '';
    const items: PublicOrderLookupItem[] = guestOrdersStore
      .filter(({ order, phoneHash }) => {
        const orderCodeUpper = order.orderCode.trim().toUpperCase();
        const matchesCode =
          !codeNorm || orderCodeUpper === codeNorm || (codeNorm.length >= 4 && orderCodeUpper.endsWith(codeNorm));
        const matchesPhone = !targetHash || phoneHash === targetHash;
        return matchesCode && matchesPhone;
      })
      .slice(0, 20)
      .map(({ order, phoneHash, createdAtMs }) => ({
        orderId: order.id,
        orderCode: order.orderCode,
        userId: order.userId,
        phoneHash,
        maskedName: maskCustomerName(order.customerName),
        maskedPhone: maskPhoneTail(order.customerPhone),
        itemSummary: summarizeOrderItems(order.items),
        total: order.total,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        status: order.status,
        trackingNote: order.trackingNote,
        shippingCarrier: order.shippingCarrier,
        waybillCode: order.waybillCode,
        ...(order.packingProofUrl ? { packingProofUrl: order.packingProofUrl } : {}),
        ...(order.packingProofAt ? { packingProofAt: order.packingProofAt } : {}),
        ...(order.packedBy ? { packedBy: order.packedBy } : {}),
        createdAtMs,
      }));
    res.json({ items });
  });

  app.post('/api/orders/guest-self-service', (req, res) => {
    const body = req.body as {
      orderCode?: unknown;
      customerPhone?: unknown;
      action?: unknown;
      shippingAddress?: unknown;
      note?: unknown;
      cancelReason?: unknown;
    };
    const orderCode = typeof body.orderCode === 'string' ? body.orderCode.trim().toUpperCase() : '';
    const phoneNorm = typeof body.customerPhone === 'string' ? normalizePhoneForLookup(body.customerPhone) : '';
    const action = body.action === 'cancel' || body.action === 'update_shipping' ? body.action : '';

    if (!orderCode || phoneNorm.length < 8 || !action) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ mã đơn và số điện thoại đặt hàng (tối thiểu 8 số).' });
      return;
    }

    const record = guestOrdersStore.find(
      ({ order }) => order.orderCode.trim().toUpperCase() === orderCode,
    );
    if (!record) {
      res.status(404).json({
        notInGuestStore: true,
        error: 'Không tìm thấy đơn khách vãng lai khớp với mã đơn này.',
      });
      return;
    }

    if (normalizePhoneForLookup(record.order.customerPhone) !== phoneNorm) {
      res.status(403).json({ error: 'Số điện thoại xác minh không khớp với đơn hàng.' });
      return;
    }

    if (record.order.status !== 'pending') {
      res.status(400).json({
        error: 'Đơn hàng đã được xác nhận hoặc đang vận chuyển nên không thể tự chỉnh sửa. Vui lòng nhắn chat hỗ trợ.',
      });
      return;
    }

    const nowIso = new Date().toISOString();

    if (action === 'update_shipping') {
      const nextAddress = typeof body.shippingAddress === 'string' ? body.shippingAddress.trim().slice(0, 260) : '';
      if (nextAddress.length < 8) {
        res.status(400).json({ error: 'Vui lòng nhập địa chỉ nhận hàng đầy đủ (ít nhất 8 ký tự).' });
        return;
      }
      record.order.shippingAddress = nextAddress;
      if (typeof body.note === 'string') {
        record.order.note = body.note.trim().slice(0, 240);
      }
      record.order.trackingNote = 'Khách đã cập nhật địa chỉ giao hàng trước khi xác nhận';
      record.order.updatedAt = nowIso;
      writeGuestOrders(guestOrdersStore);
      broadcast({
        type: 'order:status_changed',
        payload: { orderCode: record.order.orderCode, status: record.order.status },
        timestamp: Date.now(),
      });
      res.json({ ok: true, status: record.order.status, trackingNote: record.order.trackingNote });
      return;
    }

    if (record.order.paymentStatus === 'paid') {
      res.status(400).json({
        error: 'Đơn đã thanh toán trước không thể tự hủy online. Vui lòng liên hệ shop để hủy và hoàn tiền ngay.',
      });
      return;
    }

    const reason = typeof body.cancelReason === 'string' ? body.cancelReason.trim().slice(0, 140) : '';
    record.order.status = 'cancelled';
    record.order.trackingNote = reason
      ? `Khách tự hủy đơn (${reason})`
      : 'Khách tự hủy đơn khi đang chờ xác nhận';
    record.order.updatedAt = nowIso;
    writeGuestOrders(guestOrdersStore);
    syncAffiliateOrderStatusInDisk(passcodeDir, (event) => broadcast(event as RealtimeEvent), {
      orderCode: record.order.orderCode,
      referralCode: record.order.referralCode,
      orderTotal: record.order.total,
      status: 'cancelled',
      paymentStatus: record.order.paymentStatus,
      customerPhone: record.order.customerPhone,
      customerEmail: record.order.customerEmail,
      createdAt: typeof record.order.createdAt === 'string' ? record.order.createdAt : undefined,
    });
    broadcast({
      type: 'order:status_changed',
      payload: { orderCode: record.order.orderCode, status: 'cancelled' },
      timestamp: Date.now(),
    });
    res.json({ ok: true, status: 'cancelled', trackingNote: record.order.trackingNote });
  });

  app.get('/api/admin/guest-orders', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền truy cập.' });
      return;
    }
    res.json({ orders: guestOrdersStore.map((g) => g.order) });
  });

  app.patch('/api/admin/guest-orders/:orderId', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền cập nhật đơn hàng.' });
      return;
    }
    const idx = guestOrdersStore.findIndex((g) => g.order.id === req.params.orderId);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy đơn khách vãng lai.' });
      return;
    }
    const body = req.body as {
      status?: unknown;
      paymentStatus?: unknown;
      trackingNote?: unknown;
      waybillCode?: unknown;
      shippingCarrier?: unknown;
      packingProofUrl?: unknown;
      packingProofAt?: unknown;
      packedBy?: unknown;
      inventoryApplied?: unknown;
    };
    const target = guestOrdersStore[idx].order;
    const prevStatus = target.status;
    if (
      body.status === 'pending' ||
      body.status === 'confirmed' ||
      body.status === 'shipping' ||
      body.status === 'delivered' ||
      body.status === 'cancelled'
    ) {
      target.status = body.status;
    }
    if (body.paymentStatus === 'unpaid' || body.paymentStatus === 'paid' || body.paymentStatus === 'refunded') {
      target.paymentStatus = body.paymentStatus;
    }
    if (typeof body.inventoryApplied === 'boolean') {
      target.inventoryApplied = body.inventoryApplied;
    }
    if (typeof body.trackingNote === 'string') {
      target.trackingNote = body.trackingNote.slice(0, 200);
    }
    if (typeof body.waybillCode === 'string') {
      target.waybillCode = body.waybillCode.slice(0, 48);
    }
    if (body.shippingCarrier) {
      target.shippingCarrier = normalizeCarrier(body.shippingCarrier);
    }
    if (typeof body.packingProofUrl === 'string' && isSafeImageUrl(body.packingProofUrl)) {
      target.packingProofUrl = body.packingProofUrl.trim().slice(0, 500);
      target.packingProofAt =
        typeof body.packingProofAt === 'string' && body.packingProofAt.trim()
          ? body.packingProofAt.trim().slice(0, 40)
          : new Date().toISOString();
      if (typeof body.packedBy === 'string' && body.packedBy.trim()) {
        target.packedBy = body.packedBy.trim().slice(0, 80);
      }
    }
    const updatedIso = new Date().toISOString();
    target.updatedAt = updatedIso;
    writeGuestOrders(guestOrdersStore);
    if (isFirestoreConnected() && target.id) {
      void setCollectionDoc(
        'orders',
        target.id,
        {
          ...target,
          isGuest: true,
          guestPhoneHash: guestOrdersStore[idx].phoneHash,
        } as unknown as Record<string, unknown>,
        true,
      );
    }

    // Automatically email customer on meaningful order status transitions
    if (target.status !== prevStatus && target.customerEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target.customerEmail)) {
      const statusMessages: Record<string, { subject: string; message: string; event: CustomerNotificationEvent }> = {
        confirmed: {
          event: 'order_confirmed',
          subject: `Đơn hàng ${target.orderCode} đã được xác nhận`,
          message: `Đơn hàng ${target.orderCode} của bạn đã được SỢI STORE xác nhận và đang chuẩn bị đóng gói.`,
        },
        shipping: {
          event: 'shipping_waybill',
          subject: `Đơn hàng ${target.orderCode} đang trên đường giao`,
          message: `Đơn hàng ${target.orderCode} đã bàn giao đơn vị vận chuyển${target.waybillCode ? ` (mã vận đơn: ${target.waybillCode})` : ''}. Bạn nhớ chú ý điện thoại nhận hàng nhé!`,
        },
        delivered: {
          event: 'order_delivered',
          subject: `Đơn hàng ${target.orderCode} đã giao thành công`,
          message: `Cảm ơn bạn đã mua sắm tại SỢI STORE! Đơn ${target.orderCode} đã giao thành công. Shop hỗ trợ đổi size trong 30 ngày nếu cần.`,
        },
        cancelled: {
          event: 'order_confirmed',
          subject: `Cập nhật hủy đơn hàng ${target.orderCode}`,
          message: `Đơn hàng ${target.orderCode} đã được cập nhật trạng thái hủy${target.trackingNote ? `: ${target.trackingNote}` : ''}. Liên hệ hotline nếu bạn cần hỗ trợ đặt lại.`,
        },
      };
      const meta = statusMessages[target.status];
      if (meta) {
        void getAuthoritativeShopInfo().then((shopInfo) =>
          dispatchCustomerNotification({
            shopInfo,
            event: meta.event,
            recipientPhone: target.customerPhone,
            recipientEmail: target.customerEmail,
            recipientName: target.customerName,
            orderCode: target.orderCode,
            waybillCode: target.waybillCode,
            shippingAddress: target.shippingAddress,
            total: target.total,
            items: (target.items || []).map((it) => ({
              name: it.name,
              color: it.color,
              size: it.size,
              quantity: it.quantity,
              price: it.price,
            })),
            subject: `[${shopInfo.brandName || 'SỢI STORE'}] ${meta.subject}`,
            message: meta.message,
          }),
        );
      }
    }

    syncAffiliateOrderStatusInDisk(passcodeDir, (event) => broadcast(event as RealtimeEvent), {
      orderCode: target.orderCode,
      referralCode: target.referralCode,
      orderTotal: target.total,
      status: target.status,
      paymentStatus: target.paymentStatus,
      customerPhone: target.customerPhone,
      customerEmail: target.customerEmail,
      deliveredAt: target.status === 'delivered' ? updatedIso : undefined,
      createdAt: typeof target.createdAt === 'string' ? target.createdAt : undefined,
    });
    broadcast({
      type: 'order:status_changed',
      payload: { orderCode: target.orderCode, status: target.status },
      timestamp: Date.now(),
    });
    res.json({ ok: true, order: target });
  });

  app.delete('/api/admin/guest-orders/:orderId', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ error: adminCheck.error || 'Không có quyền xóa đơn hàng.' });
      return;
    }
    const idx = guestOrdersStore.findIndex((g) => g.order.id === req.params.orderId);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy đơn khách vãng lai.' });
      return;
    }
    const [removed] = guestOrdersStore.splice(idx, 1);
    writeGuestOrders(guestOrdersStore);
    if (isFirestoreConnected() && removed.order.id) {
      void deleteCollectionDoc('orders', removed.order.id);
    }
    syncAffiliateOrderStatusInDisk(passcodeDir, (event) => broadcast(event as RealtimeEvent), {
      orderCode: removed.order.orderCode,
      referralCode: removed.order.referralCode,
      orderTotal: removed.order.total,
      status: 'cancelled',
      paymentStatus: 'refunded',
      createdAt: typeof removed.order.createdAt === 'string' ? removed.order.createdAt : undefined,
    });
    broadcast({
      type: 'order:deleted',
      payload: { orderId: removed.order.id, orderCode: removed.order.orderCode, isGuest: true },
      timestamp: Date.now(),
    });
    res.json({ ok: true, deletedId: removed.order.id, orderCode: removed.order.orderCode });
  });

  // ─── AI Virtual Try-On & Fit Analysis (Gemini Helium Multimodal) ───
  app.post('/api/ai/try-on', async (req, res) => {
    const body = req.body as {
      imageDataUrl?: unknown;
      productName?: unknown;
      fit?: unknown;
      material?: unknown;
      color?: unknown;
      size?: unknown;
      heightCm?: unknown;
      weightKg?: unknown;
    };
    if (typeof body.imageDataUrl !== 'string') {
      res.status(400).json({ error: 'Vui lòng tải lên ảnh chân dung/nửa thân trên.' });
      return;
    }
    const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.imageDataUrl.trim());
    if (!match) {
      res.status(400).json({ error: 'Định dạng ảnh không hợp lệ (hỗ trợ JPG, PNG, WebP).' });
      return;
    }
    const rawMime = match[1].toLowerCase() === 'jpg' ? 'image/jpeg' : `image/${match[1].toLowerCase()}`;
    const base64Data = match[2];
    if (base64Data.length > 6_000_000) {
      res.status(400).json({ error: 'Ảnh vượt quá kích thước cho phép (tối đa ~4MB).' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Chưa cấu hình khóa API Gemini trong Settings > Secrets.' });
      return;
    }

    const productName = typeof body.productName === 'string' ? body.productName.trim().slice(0, 120) : 'Áo thun SỢI Studio';
    const fit = typeof body.fit === 'string' ? body.fit.trim().slice(0, 80) : 'Boxy Unisex';
    const material = typeof body.material === 'string' ? body.material.trim().slice(0, 120) : 'Cotton 280GSM';
    const color = typeof body.color === 'string' ? body.color.trim().slice(0, 40) : 'Đen';
    const size = typeof body.size === 'string' ? body.size.trim().slice(0, 10) : 'M';
    const heightCm = Number(body.heightCm || 168);
    const weightKg = Number(body.weightKg || 60);

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          {
            type: 'image',
            mime_type: rawMime,
            data: base64Data,
          },
          {
            type: 'text',
            text: `Khách đang thử áo: ${productName} | Màu: ${color} | Phom: ${fit} | Chất liệu: ${material} | Size đang ướm: ${size} | Thông số tham khảo: ${heightCm}cm, ${weightKg}kg. Hãy quan sát ảnh vóc dáng/vai/nước da của người mặc để tư vấn size chuẩn nhất, độ hợp màu và 3 gợi ý phối đồ cụ thể.`,
          },
        ],
        system_instruction:
          'Bạn là chuyên gia tư vấn thử đồ & stylist của SỢI Studio. Trả lời bằng JSON tiếng Việt súc tích, thân thiện, thực tế.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              recommendedSize: { type: 'string' },
              fitVerdict: { type: 'string' },
              shoulderAnalysis: { type: 'string' },
              colorMatchScore: { type: 'number' },
              colorMatchNote: { type: 'string' },
              stylingTips: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['recommendedSize', 'fitVerdict', 'shoulderAnalysis', 'colorMatchScore', 'colorMatchNote', 'stylingTips'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'AI chưa phân tích được ảnh lúc này.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi phân tích thử áo AI.';
      res.status(502).json({ error: msg });
    }
  });

  // ─── Server-side AI Routes (Gemini Helium via Interactions API) ───
  app.post('/api/ai/stylist', async (req, res) => {
    const body = req.body as {
      productName?: unknown;
      category?: unknown;
      material?: unknown;
      fit?: unknown;
      color?: unknown;
      occasion?: unknown;
    };
    const productName = typeof body.productName === 'string' ? body.productName.trim().slice(0, 120) : '';
    if (!productName) {
      res.status(400).json({ error: 'Thiếu thông tin sản phẩm để tư vấn phối đồ.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Chưa cấu hình khóa API Gemini trong Settings > Secrets.' });
      return;
    }
    const prompt = [
      `Sản phẩm: ${productName}`,
      `Danh mục: ${typeof body.category === 'string' ? body.category : 'unisex'}`,
      `Chất liệu: ${typeof body.material === 'string' ? body.material : 'Cotton 280GSM'}`,
      `Phom: ${typeof body.fit === 'string' ? body.fit : 'Boxy'}`,
      `Màu đang chọn: ${typeof body.color === 'string' ? body.color : 'Trung tính'}`,
      `Dịp mặc mong muốn: ${typeof body.occasion === 'string' && body.occasion.trim() ? body.occasion.trim().slice(0, 120) : 'Đi học, đi làm, dạo phố'}`,
      'Hãy gợi ý 3 cách phối đồ thực tế, ngắn gọn, hiện đại bằng tiếng Việt.',
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: 'Bạn là stylist thời trang tối giản của SỢI Studio. Trả lời đúng JSON tiếng Việt ngắn gọn, thiết thực.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              outfits: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    items: { type: 'string' },
                    tip: { type: 'string' },
                  },
                  required: ['title', 'items', 'tip'],
                },
              },
              colorPairing: { type: 'string' },
            },
            required: ['summary', 'outfits', 'colorPairing'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Không nhận được gợi ý từ AI.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi dịch vụ AI stylist.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/ai/support-bot', async (req, res) => {
    const body = req.body as { message?: unknown; catalogSummary?: unknown; voucherSummary?: unknown };
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 400) : '';
    if (!message) {
      res.status(400).json({ error: 'Vui lòng nhập câu hỏi.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Trợ lý AI chưa sẵn sàng. Bạn có thể chuyển sang chat trực tiếp với nhân viên.' });
      return;
    }
    const catalog = typeof body.catalogSummary === 'string' ? body.catalogSummary.slice(0, 1200) : '';
    const vouchers = typeof body.voucherSummary === 'string' ? body.voucherSummary.slice(0, 500) : '';

    const shopInfo = await getAuthoritativeShopInfo();
    const enabledPayments = [
      shopInfo.enableVietQR ? `VietQR (${shopInfo.bankName})` : null,
      shopInfo.enableSecondaryBank ? `Chuyển khoản 2 (${shopInfo.secondaryBankName})` : null,
      shopInfo.enableCard ? 'Thẻ Online' : null,
      shopInfo.enableCOD ? 'COD' : null,
    ].filter(Boolean).join('/') || 'COD';
    const dynamicInstruction = `Bạn là trợ lý CSKH 24/7 của shop áo thun ${shopInfo.brandName}. Chính sách: freeship đơn từ ${shopInfo.freeShipThreshold.toLocaleString('vi-VN')}₫ (phí chuẩn ${shopInfo.shippingFee.toLocaleString('vi-VN')}₫), combo 2 áo giảm ${shopInfo.combo2DiscountPct}%, combo 3+ áo giảm ${shopInfo.combo3DiscountPct}%, đổi size miễn phí ${shopInfo.returnDays} ngày, thanh toán ${enabledPayments}. Liên hệ: hotline ${shopInfo.hotline || 'liên hệ trực tiếp'}, địa chỉ ${shopInfo.address || 'Việt Nam'}, giờ mở cửa ${shopInfo.workingHours || '08:30-21:30'}. Bảng size tham khảo: S (45-54kg), M (55-64kg), L (65-74kg), XL (75-85kg), XXL (86-98kg). Trả lời lịch sự, súc tích 2-4 câu bằng tiếng Việt. Nếu khách hỏi khiếu nại đơn cụ thể, set suggestHandoff=true.`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Câu hỏi khách: ${message}\n\nSản phẩm hiện có: ${catalog}\nVoucher đang bật: ${vouchers}`,
        system_instruction: dynamicInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              suggestHandoff: { type: 'boolean' },
            },
            required: ['reply', 'suggestHandoff'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'AI chưa phản hồi được lúc này.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối trợ lý AI.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/ai/product-copy', async (req, res) => {
    const body = req.body as {
      name?: unknown;
      category?: unknown;
      material?: unknown;
      fit?: unknown;
      price?: unknown;
    };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
    if (!name) {
      res.status(400).json({ error: 'Vui lòng nhập tên sản phẩm trước khi tạo nội dung.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Chưa cấu hình khóa API Gemini trong Settings > Secrets.' });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Tên áo: ${name}\nDanh mục: ${body.category || 'unisex'}\nChất liệu: ${body.material || 'Cotton'}\nPhom: ${body.fit || 'Boxy'}\nGiá bán: ${body.price || ''} VNĐ`,
        system_instruction:
          'Bạn là chuyên gia content thời trang tối giản cho SỢI Studio. Hãy viết nội dung tiếng Việt tự nhiên, không phóng đại: mô tả sản phẩm chuẩn SEO (2-3 câu), caption Facebook, caption TikTok ngắn cuốn hút và chuỗi hashtag Instagram.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              description: { type: 'string' },
              facebookCaption: { type: 'string' },
              tiktokCaption: { type: 'string' },
              hashtags: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['description', 'facebookCaption', 'tiktokCaption', 'hashtags'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'AI không trả về nội dung.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi tạo nội dung sản phẩm.';
      res.status(502).json({ error: msg });
    }
  });

  registerStoreExtensions({
    app,
    ai,
    dataDir: path.resolve(process.cwd(), 'data'),
    broadcast: (event) => broadcast(event as RealtimeEvent),
    verifyAdminRequest,
    getShopInfo: getAuthoritativeShopInfo,
    notifyShopAlert: async (kind, title, lines) => {
      const shopInfo = await getAuthoritativeShopInfo();
      await dispatchShopAlert(shopInfo, kind, title, lines);
    },
    dispatchAbandonedEmail: async (payload) => {
      const shopInfo = await getAuthoritativeShopInfo();
      const entry = await dispatchCustomerNotification({
        shopInfo: { ...shopInfo, notifyViaEmail: true },
        event: 'abandoned_cart',
        channel: 'email',
        recipientPhone: payload.recipientPhone,
        recipientEmail: payload.recipientEmail,
        recipientName: payload.recipientName,
        subject: payload.subject,
        message: payload.message,
      });
      return { deliveryMode: entry.deliveryMode };
    },
    getGuestOrders: () =>
      guestOrdersStore.map((g) => ({
        orderCode: g.order.orderCode,
        referralCode: g.order.referralCode,
        orderTotal: g.order.total,
        status: g.order.status,
        paymentStatus: g.order.paymentStatus,
        customerPhone: g.order.customerPhone,
        customerEmail: g.order.customerEmail,
        deliveredAt:
          g.order.status === 'delivered' && typeof g.order.updatedAt === 'string' ? g.order.updatedAt : undefined,
        createdAt: typeof g.order.createdAt === 'string' ? g.order.createdAt : undefined,
      })),
  });

  registerSuite100({
    app,
    dataDir: path.resolve(process.cwd(), 'data'),
    broadcast: (event) => broadcast(event as RealtimeEvent),
    verifyAdminRequest,
  });

  const hrReg = registerHrWorkforce({
    app,
    dataDir: path.resolve(process.cwd(), 'data'),
    broadcast: (event) => broadcast(event as RealtimeEvent),
    verifyAdminRequest,
    bootstrapAdminEmail: BOOTSTRAP_ADMIN_EMAIL,
  });
  isDeviceSessionRevokedFn = hrReg.isDeviceSessionRevoked;
  isEmployeeEmailLockedFn = hrReg.isEmployeeEmailLocked;
  upsertHydratedEmployeeFn = hrReg.upsertHydratedEmployee;
  lookupActiveEmployeeByEmailFn = hrReg.lookupActiveEmployeeByEmail;

  const renderRouteInjectedHtml = async (rawHtml: string, pathname: string): Promise<string> => {
    try {
      await ensureHydratedFromFirestore();
    } catch {
      // non-blocking
    }
    const shopInfo = await getAuthoritativeShopInfo();
    return injectRoutePwaAndThemeHtml(rawHtml, {
      pathname,
      activeTheme: shopInfo.defaultTheme || 'y2k',
      brandSettings: {
        brandName: shopInfo.brandName,
        defaultTheme: shopInfo.defaultTheme,
        allowCustomerThemeSwitch: shopInfo.allowCustomerThemeSwitch,
      },
    });
  };

  if (IS_PROD) {
    const distDir = path.resolve(__dirname);
    const prodIndexPath = path.join(distDir, 'index.html');
    const cachedProdHtmlTemplate = fs.existsSync(prodIndexPath) ? fs.readFileSync(prodIndexPath, 'utf8') : '';

    app.use((req, res, next) => {
      if (req.path === '/server.mjs' || req.path === '/server.mjs.map') {
        res.status(404).end();
        return;
      }
      next();
    });

    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (
            normalized.endsWith('/sw.js') ||
            /\/manifest(-[a-z]+)?\.json$/i.test(normalized) ||
            normalized.endsWith('/index.html')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            return;
          }
          if (normalized.includes('/assets/') && !normalized.includes('/assets/branding/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            return;
          }
          res.setHeader('Cache-Control', 'public, max-age=86400');
        },
      }),
    );

    app.get('*', async (req, res) => {
      const cleanPath = (req.originalUrl || req.path || '/').split('?')[0].split('#')[0] || '/';
      if (cleanPath.startsWith('/api/') || cleanPath.startsWith('/uploads/')) {
        res.status(404).json({ error: 'Không tìm thấy endpoint.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      const template = cachedProdHtmlTemplate || fs.readFileSync(prodIndexPath, 'utf8');
      const html = await renderRouteInjectedHtml(template, cleanPath);
      res.status(200).send(html);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    const devIndexPath = path.resolve(process.cwd(), 'index.html');
    app.use('*', async (req, res, next) => {
      const cleanPath = (req.originalUrl || '/').split('?')[0].split('#')[0] || '/';
      if (
        req.method !== 'GET' ||
        cleanPath.startsWith('/api/') ||
        cleanPath.startsWith('/uploads/') ||
        cleanPath === '/ws' ||
        /\.[a-zA-Z0-9]{1,8}$/.test(cleanPath)
      ) {
        next();
        return;
      }
      try {
        const rawTemplate = fs.readFileSync(devIndexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const injected = await renderRouteInjectedHtml(transformed, cleanPath);
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.status(200).send(injected);
      } catch (err) {
        if (err instanceof Error) vite.ssrFixStacktrace(err);
        next(err);
      }
    });
  }

  // Kick off background Cloud Firestore hydration + activeTheme RAM warmup immediately on boot
  void ensureHydratedFromFirestore().then(() => getAuthoritativeShopInfo(true));

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SỢI Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
