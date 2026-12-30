import fs from 'fs';
import path from 'path';
import {
  deleteCollectionDoc,
  ensureHydratedFromFirestore,
  getAdminFirestore,
  getCollectionDoc,
  getCollectionDocs,
  getServerStateDoc,
  getStorageHealth,
  initFirestoreStorage,
  isFirestoreConnected,
  normalizeFirestoreData,
  recordFirestoreRuntimeError,
  registerFirestoreHydrator,
  setCollectionDoc,
  setServerStateDoc,
  sha256Hex,
  stripUndefinedDeep,
  syncCollectionDocs,
  toFirestoreTimestamp,
  type ServerStorageHealth,
  type ServerStorageMode,
} from '../../serverFirestoreStore';
import { DEFAULT_SHOP_INFO, mergeShopInfo } from '../../src/utils/shopInfo';
import type { Order, ShopInfo } from '../../src/types';
import type { FirebaseClientConfig } from '../types';
import { env } from '../config/env';

export {
  deleteCollectionDoc,
  ensureHydratedFromFirestore,
  getAdminFirestore,
  getCollectionDoc,
  getCollectionDocs,
  getServerStateDoc,
  getStorageHealth,
  initFirestoreStorage,
  isFirestoreConnected,
  normalizeFirestoreData,
  recordFirestoreRuntimeError,
  registerFirestoreHydrator,
  setCollectionDoc,
  setServerStateDoc,
  sha256Hex,
  stripUndefinedDeep,
  syncCollectionDocs,
  toFirestoreTimestamp,
  type ServerStorageHealth,
  type ServerStorageMode,
};

let cachedShopInfo: { value: ShopInfo; expiresAt: number } | null = null;
const SHOP_INFO_CACHE_TTL_MS = 30_000;

export function readFirebaseConfig(): FirebaseClientConfig {
  const candidates = [
    env.firebaseConfigPath,
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (!fs.existsSync(cfgPath)) continue;
      const raw = fs.readFileSync(cfgPath, 'utf8');
      return JSON.parse(raw) as FirebaseClientConfig;
    } catch {
      continue;
    }
  }
  return {};
}

export function readFirebaseApiKey(): string {
  const cfg = readFirebaseConfig();
  return typeof cfg.apiKey === 'string' ? cfg.apiKey : '';
}

export function parseFirestoreField(val: Record<string, unknown> | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  return undefined;
}

export function invalidateShopInfoCache(nextOverride?: Partial<ShopInfo>): ShopInfo | null {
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

export async function getAuthoritativeShopInfo(forceRefresh = false): Promise<ShopInfo> {
  if (!forceRefresh && cachedShopInfo && cachedShopInfo.expiresAt > Date.now()) {
    return cachedShopInfo.value;
  }

  if (isFirestoreConnected()) {
    try {
      const adminDoc = await getCollectionDoc<Partial<ShopInfo>>('settings', 'shop');
      if (adminDoc && typeof adminDoc === 'object') {
        const merged = mergeShopInfo(adminDoc);
        cachedShopInfo = { value: merged, expiresAt: Date.now() + SHOP_INFO_CACHE_TTL_MS };
        return merged;
      }
    } catch {
      // Fallback to REST lookup
    }
  }

  const cfg = readFirebaseConfig();
  const projectId = typeof cfg.projectId === 'string' ? cfg.projectId.trim() : '';
  const dbId =
    typeof cfg.firestoreDatabaseId === 'string' && cfg.firestoreDatabaseId.trim()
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
    // Graceful fallback when Firestore REST endpoint is unreachable
  }

  const fallback = cachedShopInfo?.value || { ...DEFAULT_SHOP_INFO };
  cachedShopInfo = { value: fallback, expiresAt: Date.now() + 8000 };
  return fallback;
}

export async function lookupFirestoreOrderIndexByCode(orderCode: string): Promise<{
  orderId: string;
  orderCode: string;
  userId: string;
  phoneHash: string;
  maskedName: string;
  itemSummary: string;
  status: string;
  paymentStatus: string;
  trackingNote: string;
} | null> {
  const normalizedCode = orderCode.trim().toUpperCase();
  if (!normalizedCode) return null;

  if (isFirestoreConnected()) {
    try {
      const adminDoc = await getCollectionDoc<Record<string, unknown>>('orderCodeIndex', normalizedCode);
      if (adminDoc && typeof adminDoc === 'object') {
        return {
          orderId: String(adminDoc.orderId || ''),
          orderCode: String(adminDoc.orderCode || normalizedCode),
          userId: String(adminDoc.userId || ''),
          phoneHash: String(adminDoc.phoneHash || ''),
          maskedName: String(adminDoc.maskedName || 'Khách hàng'),
          itemSummary: String(adminDoc.itemSummary || ''),
          status: String(adminDoc.status || ''),
          paymentStatus: String(adminDoc.paymentStatus || ''),
          trackingNote: String(adminDoc.trackingNote || ''),
        };
      }
    } catch {
      // Fallback to REST lookup
    }
  }

  const cfg = readFirebaseConfig();
  const projectId = typeof cfg.projectId === 'string' ? cfg.projectId.trim() : '';
  const dbId =
    typeof cfg.firestoreDatabaseId === 'string' && cfg.firestoreDatabaseId.trim()
      ? cfg.firestoreDatabaseId.trim()
      : 'ai-studio-e96c9445-480e-40aa-a2d9-a490ff3bbde7';
  if (!projectId) return null;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/orderCodeIndex/${encodeURIComponent(normalizedCode)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
    if (!resp.ok) return null;
    const json = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
    if (!json.fields) return null;
    return {
      orderId: String(parseFirestoreField(json.fields.orderId) || ''),
      orderCode: String(parseFirestoreField(json.fields.orderCode) || normalizedCode),
      userId: String(parseFirestoreField(json.fields.userId) || ''),
      phoneHash: String(parseFirestoreField(json.fields.phoneHash) || ''),
      maskedName: String(parseFirestoreField(json.fields.maskedName) || 'Khách hàng'),
      itemSummary: String(parseFirestoreField(json.fields.itemSummary) || ''),
      status: String(parseFirestoreField(json.fields.status) || ''),
      paymentStatus: String(parseFirestoreField(json.fields.paymentStatus) || ''),
      trackingNote: String(parseFirestoreField(json.fields.trackingNote) || ''),
    };
  } catch {
    return null;
  }
}

export async function getFirestoreOrderDoc(orderId: string): Promise<Order | null> {
  if (!orderId || !isFirestoreConnected()) return null;
  return getCollectionDoc<Order>('orders', orderId);
}

export async function getFirestoreOrderByCode(orderCode: string): Promise<Order | null> {
  const normalizedCode = orderCode.trim().toUpperCase();
  const db = getAdminFirestore();
  if (!normalizedCode || !db || !isFirestoreConnected()) return null;
  try {
    const snap = await db
      .collection('orders')
      .where('orderCode', '==', normalizedCode)
      .limit(1)
      .get();
    if (!snap.empty) {
      const docSnap = snap.docs[0];
      const data = normalizeFirestoreData<Order>(docSnap.data());
      return { ...data, id: data.id || docSnap.id };
    }
    const idx = await getCollectionDoc<{ orderId?: string }>('orderCodeIndex', normalizedCode);
    if (idx?.orderId) {
      return getFirestoreOrderDoc(idx.orderId);
    }
    return null;
  } catch (err) {
    recordFirestoreRuntimeError(`Tìm orders theo mã ${normalizedCode}`, err);
    return null;
  }
}

export async function getFirestoreOrderViaRestWithToken(
  orderId: string,
  idToken: string,
): Promise<{
  id: string;
  orderCode: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  status: string;
  paymentStatus: string;
  trackingNote: string;
  total: number;
  referralCode?: string;
} | null> {
  const cleanId = orderId.trim();
  const cleanToken = idToken.trim();
  if (!cleanId || !cleanToken) return null;

  const cfg = readFirebaseConfig();
  const projectId = typeof cfg.projectId === 'string' ? cfg.projectId.trim() : '';
  const dbId =
    typeof cfg.firestoreDatabaseId === 'string' && cfg.firestoreDatabaseId.trim()
      ? cfg.firestoreDatabaseId.trim()
      : 'ai-studio-e96c9445-480e-40aa-a2d9-a490ff3bbde7';
  if (!projectId) return null;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/orders/${encodeURIComponent(cleanId)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${cleanToken}` },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!resp.ok) return null;
    const json = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
    if (!json.fields) return null;
    const f = json.fields;
    return {
      id: String(parseFirestoreField(f.id) || cleanId),
      orderCode: String(parseFirestoreField(f.orderCode) || cleanId),
      userId: String(parseFirestoreField(f.userId) || ''),
      customerName: String(parseFirestoreField(f.customerName) || 'Khách hàng'),
      customerPhone: String(parseFirestoreField(f.customerPhone) || ''),
      customerEmail: String(parseFirestoreField(f.customerEmail) || ''),
      status: String(parseFirestoreField(f.status) || ''),
      paymentStatus: String(parseFirestoreField(f.paymentStatus) || 'unpaid'),
      trackingNote: String(parseFirestoreField(f.trackingNote) || ''),
      total: Number(parseFirestoreField(f.total) || 0),
      ...(parseFirestoreField(f.referralCode)
        ? { referralCode: String(parseFirestoreField(f.referralCode)) }
        : {}),
    };
  } catch {
    return null;
  }
}

export async function updateFirestoreOrderFields(
  orderId: string,
  fields: Record<string, unknown>,
): Promise<boolean> {
  if (!orderId || !isFirestoreConnected()) return false;
  return setCollectionDoc('orders', orderId, fields, true);
}
