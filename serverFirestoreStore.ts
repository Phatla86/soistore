import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { applicationDefault, cert, getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { logger } from './server/middleware/logger';

export type ServerStorageMode = 'firestore' | 'local_fallback';

export interface ServerStorageHealth {
  storageMode: ServerStorageMode;
  firestoreConnected: boolean;
  projectId: string;
  databaseId: string;
  lastError: string | null;
}

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function readAppletFirebaseConfig(): FirebaseAppletConfig {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (!fs.existsSync(cfgPath)) continue;
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseAppletConfig;
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // try next candidate
    }
  }
  return {};
}

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Lỗi kết nối Cloud Firestore');
  return raw
    .replace(/private_key["']?\s*[:=]\s*["']?[^"'\s]+/gi, 'private_key:[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

/**
 * Strips `undefined` values deeply so Firestore Admin SDK never throws on
 * optional fields while preserving Date / Timestamp / primitives / arrays.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (value instanceof Date || value instanceof Timestamp) return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Converts Firestore Timestamp fields into ISO strings when hydrating JSON-shaped
 * server models into memory.
 */
export function normalizeFirestoreData<T>(value: unknown): T {
  if (value === null || value === undefined) return value as T;
  if (value instanceof Timestamp) {
    return value.toDate().toISOString() as unknown as T;
  }
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    try {
      return ((value as { toDate: () => Date }).toDate()).toISOString() as unknown as T;
    } catch {
      // fall through
    }
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeFirestoreData(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = normalizeFirestoreData(v);
    }
    return out as T;
  }
  return value as T;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function toFirestoreTimestamp(raw: unknown): Timestamp {
  if (raw instanceof Timestamp) return raw;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Timestamp.fromMillis(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return Timestamp.fromMillis(ms);
  }
  return Timestamp.now();
}

const appletCfg = readAppletFirebaseConfig();
const resolvedProjectId =
  (typeof appletCfg.projectId === 'string' && appletCfg.projectId.trim()) ||
  (process.env.GOOGLE_CLOUD_PROJECT || '').trim() ||
  'handy-presence-0drm3';

const rawDbId = typeof appletCfg.firestoreDatabaseId === 'string' ? appletCfg.firestoreDatabaseId.trim() : '';
const resolvedDatabaseId = rawDbId && rawDbId !== '(default)' ? rawDbId : '(default)';

let adminApp: App | null = null;
let firestoreDb: Firestore | null = null;
let firestoreConnected = false;
let storageMode: ServerStorageMode = 'local_fallback';
let lastError: string | null = null;
let initPromise: Promise<ServerStorageHealth> | null = null;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} quá thời gian chờ (${timeoutMs}ms)`));
    }, timeoutMs);
    promise
      .then((val) => {
        if (timer) clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      });
  });
}

function initAdminAppOnce(): Firestore {
  if (firestoreDb) return firestoreDb;

  if (getApps().length > 0) {
    adminApp = getApp();
  } else {
    const rawServiceAccount = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
    if (rawServiceAccount) {
      const parsed = JSON.parse(rawServiceAccount) as Record<string, unknown>;
      adminApp = initializeApp({
        credential: cert(parsed),
        projectId: resolvedProjectId,
      });
    } else {
      adminApp = initializeApp({
        credential: applicationDefault(),
        projectId: resolvedProjectId,
      });
    }
  }

  firestoreDb =
    resolvedDatabaseId && resolvedDatabaseId !== '(default)'
      ? getFirestore(adminApp, resolvedDatabaseId)
      : getFirestore(adminApp);

  try {
    firestoreDb.settings({ ignoreUndefinedProperties: true });
  } catch {
    // settings() may only be called once per Firestore instance
  }

  return firestoreDb;
}

export async function initFirestoreStorage(): Promise<ServerStorageHealth> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const db = initAdminAppOnce();
      const probeRef = db.collection('serverState').doc('_health');
      const probePayload = {
        status: 'ok',
        projectId: resolvedProjectId,
        databaseId: resolvedDatabaseId,
        runtime: process.env.K_SERVICE ? 'cloud-run' : 'local',
        checkedAt: new Date().toISOString(),
        checkedAtMs: Date.now(),
      };
      await withTimeout(probeRef.set(probePayload, { merge: true }), 6000, 'Ghi kiểm tra serverState/_health');
      const snap = await withTimeout(probeRef.get(), 6000, 'Đọc kiểm tra serverState/_health');
      if (!snap.exists) {
        throw new Error('Không đọc lại được document serverState/_health sau khi ghi.');
      }
      firestoreConnected = true;
      storageMode = 'firestore';
      lastError = null;
      logger.info('firestore', 'Kết nối Cloud Firestore thành công', {
        projectId: resolvedProjectId,
        databaseId: resolvedDatabaseId,
      });
    } catch (err) {
      firestoreConnected = false;
      storageMode = 'local_fallback';
      lastError = sanitizeErrorMessage(err);
      console.warn(
        `[Cloud Firestore] Không thể kết nối — tạm dùng lưu cục bộ data/*.json (project=${resolvedProjectId}, db=${resolvedDatabaseId}): ${lastError}`,
      );
    }
    return getStorageHealth();
  })();

  return initPromise;
}

export function getStorageHealth(): ServerStorageHealth {
  return {
    storageMode,
    firestoreConnected,
    projectId: resolvedProjectId,
    databaseId: resolvedDatabaseId,
    lastError,
  };
}

export function isFirestoreConnected(): boolean {
  return firestoreConnected && firestoreDb !== null;
}

export function getAdminFirestore(): Firestore | null {
  return firestoreConnected ? firestoreDb : null;
}

export function recordFirestoreRuntimeError(context: string, err: unknown): void {
  const msg = `${context}: ${sanitizeErrorMessage(err)}`;
  lastError = msg;
  console.error(`[Cloud Firestore] ${msg}`);
}

export async function getServerStateDoc<T>(key: string): Promise<T | null> {
  const db = getAdminFirestore();
  if (!db) return null;
  try {
    const snap = await db.collection('serverState').doc(key).get();
    if (!snap.exists) return null;
    const raw = snap.data();
    if (!raw) return null;
    if ('payload' in raw && raw.payload !== undefined) {
      return normalizeFirestoreData<T>(raw.payload);
    }
    return normalizeFirestoreData<T>(raw);
  } catch (err) {
    recordFirestoreRuntimeError(`Đọc serverState/${key}`, err);
    return null;
  }
}

export async function setServerStateDoc<T>(key: string, payload: T): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db) return false;
  try {
    const clean = stripUndefinedDeep(payload);
    await db
      .collection('serverState')
      .doc(key)
      .set(
        {
          key,
          payload: clean,
          updatedAt: Timestamp.now(),
          updatedAtIso: new Date().toISOString(),
        },
        { merge: false },
      );
    return true;
  } catch (err) {
    recordFirestoreRuntimeError(`Ghi serverState/${key}`, err);
    return false;
  }
}

export async function getCollectionDoc<T>(collectionName: string, docId: string): Promise<T | null> {
  const db = getAdminFirestore();
  if (!db || !docId) return null;
  try {
    const snap = await db.collection(collectionName).doc(docId).get();
    if (!snap.exists) return null;
    return normalizeFirestoreData<T>(snap.data());
  } catch (err) {
    recordFirestoreRuntimeError(`Đọc ${collectionName}/${docId}`, err);
    return null;
  }
}

export async function setCollectionDoc(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  merge = false,
): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db || !docId) return false;
  try {
    await db.collection(collectionName).doc(docId).set(stripUndefinedDeep(data), { merge });
    return true;
  } catch (err) {
    recordFirestoreRuntimeError(`Ghi ${collectionName}/${docId}`, err);
    return false;
  }
}

export async function deleteCollectionDoc(collectionName: string, docId: string): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db || !docId) return false;
  try {
    await db.collection(collectionName).doc(docId).delete();
    return true;
  } catch (err) {
    recordFirestoreRuntimeError(`Xóa ${collectionName}/${docId}`, err);
    return false;
  }
}

export async function getCollectionDocs<T>(
  collectionName: string,
  maxDocs = 1000,
): Promise<Array<{ id: string; data: T }>> {
  const db = getAdminFirestore();
  if (!db) return [];
  try {
    const snap = await db.collection(collectionName).limit(maxDocs).get();
    return snap.docs.map((d) => ({
      id: d.id,
      data: normalizeFirestoreData<T>(d.data()),
    }));
  } catch (err) {
    recordFirestoreRuntimeError(`Đọc collection ${collectionName}`, err);
    return [];
  }
}

export async function syncCollectionDocs(
  collectionName: string,
  entries: Array<{ id: string; data: Record<string, unknown> }>,
  options?: { pruneRemoved?: boolean },
): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db) return false;
  try {
    const colRef = db.collection(collectionName);
    const desiredIds = new Set(entries.map((e) => e.id).filter(Boolean));
    const ops: Array<{ type: 'set' | 'delete'; id: string; data?: Record<string, unknown> }> = [];

    for (const entry of entries) {
      if (!entry.id) continue;
      ops.push({ type: 'set', id: entry.id, data: stripUndefinedDeep(entry.data) });
    }

    if (options?.pruneRemoved) {
      const existingSnap = await colRef.select().get();
      for (const docSnap of existingSnap.docs) {
        if (!desiredIds.has(docSnap.id)) {
          ops.push({ type: 'delete', id: docSnap.id });
        }
      }
    }

    // Firestore writeBatch supports up to 500 ops per commit; use 400 safely
    for (let i = 0; i < ops.length; i += 400) {
      const chunk = ops.slice(i, i + 400);
      const batch = db.batch();
      for (const op of chunk) {
        if (op.type === 'set' && op.data) {
          batch.set(colRef.doc(op.id), op.data, { merge: false });
        } else if (op.type === 'delete') {
          batch.delete(colRef.doc(op.id));
        }
      }
      await batch.commit();
    }
    return true;
  } catch (err) {
    recordFirestoreRuntimeError(`Đồng bộ collection ${collectionName}`, err);
    return false;
  }
}

// ─── Unified Hydration Registry ───
interface RegisteredHydrator {
  name: string;
  fn: () => Promise<void>;
  done: boolean;
}

const registeredHydrators: RegisteredHydrator[] = [];
let hydrationInFlight: Promise<void> | null = null;

export function registerFirestoreHydrator(name: string, fn: () => Promise<void>): void {
  if (registeredHydrators.some((h) => h.name === name)) return;
  registeredHydrators.push({ name, fn, done: false });
}

/**
 * Guarantees Cloud Firestore is probed and every registered backend store
 * (server, HR workforce, extensions/KOL, Suite 100) has finished hydrating
 * before any API route handles a read or write.
 */
export async function ensureHydratedFromFirestore(): Promise<void> {
  if (registeredHydrators.every((h) => h.done) && initPromise !== null) {
    await initPromise;
    return;
  }
  if (hydrationInFlight) {
    await hydrationInFlight;
    if (registeredHydrators.every((h) => h.done)) return;
  }

  hydrationInFlight = (async () => {
    await initFirestoreStorage();
    for (const h of registeredHydrators) {
      if (h.done) continue;
      try {
        await h.fn();
      } catch (err) {
        recordFirestoreRuntimeError(`Hydrate ${h.name}`, err);
      } finally {
        h.done = true;
      }
    }
  })();

  try {
    await hydrationInFlight;
  } finally {
    hydrationInFlight = null;
  }
}
