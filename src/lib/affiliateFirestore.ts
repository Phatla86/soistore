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
  KOL_VERIFIER_ITERATIONS,
  buildKolCodeVerifierSalt,
  buildKolEmailVerifierSalt,
  isDemoAffiliateRecord,
  normalizeAffiliateCode,
  type AffiliatePayoutRequest,
  type AffiliateStat,
} from '../utils/features';
import { sanitizeKolMediaKitAsset, type KolMediaKitAsset } from '../utils/upgradeFeatures';

interface CloudAffiliateCredential {
  code: string;
  passwordHash: string;
  verifierHash?: string;
  emailVerifierHash?: string;
  sessionSecret?: string;
}

interface ServerCloudExportPayload {
  affiliates?: Record<string, AffiliateStat>;
  passwords?: Record<string, string>;
  verifiers?: Record<string, { verifierHash?: string; emailVerifierHash?: string }>;
  payoutRequests?: AffiliatePayoutRequest[];
  sessionSecret?: string;
  deletedCodes?: string[];
}

function clamp(n: unknown, fallback: number, min: number, max: number): number {
  const num = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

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

export async function computeKolVerifierHashClient(salt: string, password: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: KOL_VERIFIER_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  const digest = await crypto.subtle.digest('SHA-256', derivedBits);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function buildAffiliateFirestorePayload(aff: AffiliateStat) {
  const code = normalizeAffiliateCode(aff.code);
  const baseCommissionRatePct = clamp(
    aff.baseCommissionRatePct ?? aff.commissionRatePct,
    10,
    0,
    35,
  );
  const commissionRatePct = clamp(aff.commissionRatePct ?? baseCommissionRatePct, 10, 0, 35);
  const recentOrders = Array.isArray(aff.recentOrders)
    ? aff.recentOrders.slice(0, 50).map((item) => stripUndefinedDeep({ ...item }))
    : [];
  const orderLedger = Array.isArray(aff.orderLedger)
    ? aff.orderLedger.slice(0, 250).map((item) => stripUndefinedDeep({ ...item }))
    : recentOrders;
  const notifications = Array.isArray(aff.notifications)
    ? aff.notifications.slice(0, 30).map((item) => stripUndefinedDeep({ ...item }))
    : [];

  const mutable: Record<string, unknown> = {
    displayName: str(aff.displayName, 80) || code,
    contactPhone: str(aff.contactPhone, 30),
    email: str(aff.email, 160).toLowerCase(),
    bankInfo: str(aff.bankInfo, 160),
    baseCommissionRatePct,
    commissionRatePct,
    tierName: str(aff.tierName, 40) || 'Đồng',
    clicks: Math.max(0, Math.round(clamp(aff.clicks, 0, 0, 100_000_000))),
    orders: Math.max(0, Math.round(clamp(aff.orders, 0, 0, 10_000_000))),
    pendingOrders: Math.max(0, Math.round(clamp(aff.pendingOrders, 0, 0, 10_000_000))),
    cancelledOrders: Math.max(0, Math.round(clamp(aff.cancelledOrders, 0, 0, 10_000_000))),
    revenueTotal: Math.max(0, Math.round(clamp(aff.revenueTotal, 0, 0, 100_000_000_000))),
    commissionTotal: Math.max(0, Math.round(clamp(aff.commissionTotal, 0, 0, 50_000_000_000))),
    pendingCommissionTotal: Math.max(
      0,
      Math.round(clamp(aff.pendingCommissionTotal, 0, 0, 50_000_000_000)),
    ),
    holdingCommissionTotal: Math.max(
      0,
      Math.round(clamp(aff.holdingCommissionTotal, 0, 0, 50_000_000_000)),
    ),
    unlockedCommissionTotal: Math.max(
      0,
      Math.round(clamp(aff.unlockedCommissionTotal, 0, 0, 50_000_000_000)),
    ),
    commissionPaid: Math.max(0, Math.round(clamp(aff.commissionPaid, 0, 0, 50_000_000_000))),
    active: aff.active !== false,
    hasPassword: Boolean(aff.hasPassword),
    recentOrders,
    orderLedger,
    notifications,
    affiliateUpdatedAt: str(aff.updatedAt, 40) || new Date().toISOString(),
  };

  return {
    code,
    affiliateCreatedAt: str(aff.createdAt, 40) || new Date().toISOString(),
    mutable,
  };
}

function affiliateFromFirestoreDoc(data: Record<string, unknown>): AffiliateStat | null {
  const code = normalizeAffiliateCode(String(data.code || ''));
  if (!code || code.length < 3) return null;
  const createdAt =
    typeof data.affiliateCreatedAt === 'string' && data.affiliateCreatedAt
      ? data.affiliateCreatedAt
      : new Date().toISOString();
  const updatedAt =
    typeof data.affiliateUpdatedAt === 'string' && data.affiliateUpdatedAt
      ? data.affiliateUpdatedAt
      : createdAt;
  const recentOrders = Array.isArray(data.recentOrders)
    ? (data.recentOrders as AffiliateStat['recentOrders'])
    : [];
  const orderLedger = Array.isArray(data.orderLedger)
    ? (data.orderLedger as AffiliateStat['orderLedger'])
    : recentOrders;
  const notifications = Array.isArray(data.notifications)
    ? (data.notifications as AffiliateStat['notifications'])
    : [];

  return {
    code,
    displayName: typeof data.displayName === 'string' ? data.displayName : code,
    contactPhone: typeof data.contactPhone === 'string' ? data.contactPhone : '',
    email: typeof data.email === 'string' ? data.email : '',
    bankInfo: typeof data.bankInfo === 'string' ? data.bankInfo : '',
    baseCommissionRatePct: clamp(data.baseCommissionRatePct, 10, 0, 35),
    commissionRatePct: clamp(data.commissionRatePct, 10, 0, 35),
    tierName: typeof data.tierName === 'string' ? data.tierName : 'Đồng',
    clicks: clamp(data.clicks, 0, 0, 100_000_000),
    orders: clamp(data.orders, 0, 0, 10_000_000),
    pendingOrders: clamp(data.pendingOrders, 0, 0, 10_000_000),
    cancelledOrders: clamp(data.cancelledOrders, 0, 0, 10_000_000),
    revenueTotal: clamp(data.revenueTotal, 0, 0, 100_000_000_000),
    commissionTotal: clamp(data.commissionTotal, 0, 0, 50_000_000_000),
    pendingCommissionTotal: clamp(data.pendingCommissionTotal, 0, 0, 50_000_000_000),
    holdingCommissionTotal: clamp(data.holdingCommissionTotal, 0, 0, 50_000_000_000),
    unlockedCommissionTotal: clamp(data.unlockedCommissionTotal, 0, 0, 50_000_000_000),
    commissionPaid: clamp(data.commissionPaid, 0, 0, 50_000_000_000),
    active: data.active !== false,
    hasPassword: Boolean(data.hasPassword),
    recentOrders,
    orderLedger,
    notifications,
    createdAt,
    updatedAt,
  };
}

function buildPublicAuthDoc(aff: AffiliateStat, verifierHash: string) {
  const code = normalizeAffiliateCode(aff.code);
  const baseRate = clamp(aff.baseCommissionRatePct ?? aff.commissionRatePct, 10, 0, 35);
  return {
    verifierHash,
    code,
    displayName: str(aff.displayName, 80) || code,
    tierName: str(aff.tierName, 40) || 'Đồng',
    baseCommissionRatePct: baseRate,
    commissionRatePct: clamp(aff.commissionRatePct ?? baseRate, 10, 0, 35),
    clicks: Math.max(0, Math.round(clamp(aff.clicks, 0, 0, 100_000_000))),
    orders: Math.max(0, Math.round(clamp(aff.orders, 0, 0, 10_000_000))),
    pendingOrders: Math.max(0, Math.round(clamp(aff.pendingOrders, 0, 0, 10_000_000))),
    cancelledOrders: Math.max(0, Math.round(clamp(aff.cancelledOrders, 0, 0, 10_000_000))),
    revenueTotal: Math.max(0, Math.round(clamp(aff.revenueTotal, 0, 0, 100_000_000_000))),
    commissionTotal: Math.max(0, Math.round(clamp(aff.commissionTotal, 0, 0, 50_000_000_000))),
    pendingCommissionTotal: Math.max(
      0,
      Math.round(clamp(aff.pendingCommissionTotal, 0, 0, 50_000_000_000)),
    ),
    holdingCommissionTotal: Math.max(
      0,
      Math.round(clamp(aff.holdingCommissionTotal, 0, 0, 50_000_000_000)),
    ),
    unlockedCommissionTotal: Math.max(
      0,
      Math.round(clamp(aff.unlockedCommissionTotal, 0, 0, 50_000_000_000)),
    ),
    commissionPaid: Math.max(0, Math.round(clamp(aff.commissionPaid, 0, 0, 50_000_000_000))),
    active: aff.active !== false,
    updatedAt: serverTimestamp(),
  };
}

export async function listAffiliatesFromFirestore(): Promise<Record<string, AffiliateStat>> {
  try {
    const snap = await getDocs(query(collection(db, 'affiliates'), limit(200)));
    const result: Record<string, AffiliateStat> = {};
    snap.forEach((docSnap) => {
      const parsed = affiliateFromFirestoreDoc(docSnap.data() as Record<string, unknown>);
      if (parsed) result[parsed.code] = parsed;
    });
    return result;
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, 'affiliates');
    throw err;
  }
}

export async function listAffiliateCredentialsFromFirestore(): Promise<{
  credentials: Record<string, CloudAffiliateCredential>;
  sessionSecret?: string;
}> {
  try {
    const snap = await getDocs(query(collection(db, 'affiliateCredentials'), limit(200)));
    const credentials: Record<string, CloudAffiliateCredential> = {};
    let sessionSecret: string | undefined;
    snap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      const code = normalizeAffiliateCode(String(d.code || docSnap.id));
      if (!code) return;
      if (code === 'SESSION_KEY') {
        if (typeof d.sessionSecret === 'string' && d.sessionSecret.trim()) {
          sessionSecret = d.sessionSecret.trim();
        }
        return;
      }
      credentials[code] = {
        code,
        passwordHash: typeof d.passwordHash === 'string' ? d.passwordHash : '',
        verifierHash: typeof d.verifierHash === 'string' ? d.verifierHash : undefined,
        emailVerifierHash: typeof d.emailVerifierHash === 'string' ? d.emailVerifierHash : undefined,
      };
    });
    return { credentials, sessionSecret };
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, 'affiliateCredentials');
    throw err;
  }
}

export async function listAffiliatePayoutsFromFirestore(): Promise<AffiliatePayoutRequest[]> {
  try {
    const snap = await getDocs(query(collection(db, 'affiliatePayouts'), limit(300)));
    const list: AffiliatePayoutRequest[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      const id = str(d.id || docSnap.id, 128);
      const affiliateCode = normalizeAffiliateCode(String(d.affiliateCode || ''));
      if (!id || !affiliateCode) return;
      const status = d.status === 'paid' || d.status === 'rejected' ? d.status : 'pending';
      list.push({
        id,
        affiliateCode,
        displayName: str(d.displayName, 80) || affiliateCode,
        amount: Math.max(1000, Math.round(clamp(d.amount, 50000, 1000, 500_000_000))),
        bankInfo: str(d.bankInfo, 160),
        note: str(d.note, 200),
        status,
        createdAt: str(d.createdAtIso, 40) || new Date().toISOString(),
        processedAt: typeof d.processedAtIso === 'string' && d.processedAtIso ? d.processedAtIso : undefined,
      });
    });
    return list;
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, 'affiliatePayouts');
    throw err;
  }
}

export async function upsertAffiliateBundleToFirestore(
  aff: AffiliateStat,
  creds?: {
    passwordHash?: string;
    verifierHash?: string;
    emailVerifierHash?: string;
    plaintextPassword?: string;
  },
): Promise<void> {
  const { code, affiliateCreatedAt, mutable } = buildAffiliateFirestorePayload(aff);
  if (!code || code.length < 3) return;

  const affRef = doc(db, 'affiliates', code);
  try {
    const snap = await getDoc(affRef);
    if (snap.exists()) {
      await updateDoc(affRef, {
        ...mutable,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(affRef, {
        code,
        ...mutable,
        affiliateCreatedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, `affiliates/${code}`);
    throw err;
  }

  let verifierHash = str(creds?.verifierHash, 64);
  let emailVerifierHash = str(creds?.emailVerifierHash, 64);
  const cleanEmail = str(aff.email, 160).toLowerCase();

  if (creds?.plaintextPassword) {
    verifierHash = await computeKolVerifierHashClient(
      buildKolCodeVerifierSalt(code),
      creds.plaintextPassword,
    );
    if (cleanEmail) {
      emailVerifierHash = await computeKolVerifierHashClient(
        buildKolEmailVerifierSalt(cleanEmail),
        creds.plaintextPassword,
      );
    }
  }

  const passwordHash = str(creds?.passwordHash, 200);
  if (passwordHash || verifierHash || emailVerifierHash) {
    const credRef = doc(db, 'affiliateCredentials', code);
    const credPayload: Record<string, unknown> = {
      code,
      passwordHash,
      updatedAt: serverTimestamp(),
    };
    if (verifierHash) credPayload.verifierHash = verifierHash;
    if (emailVerifierHash) credPayload.emailVerifierHash = emailVerifierHash;
    try {
      await setDoc(credRef, credPayload, { merge: true });
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `affiliateCredentials/${code}`);
      throw err;
    }
  }

  if (verifierHash && /^[a-f0-9]{64}$/.test(verifierHash)) {
    try {
      await setDoc(doc(db, 'affiliatePublicAuth', verifierHash), buildPublicAuthDoc(aff, verifierHash));
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `affiliatePublicAuth/${verifierHash}`);
    }
  }
  if (
    emailVerifierHash &&
    emailVerifierHash !== verifierHash &&
    /^[a-f0-9]{64}$/.test(emailVerifierHash)
  ) {
    try {
      await setDoc(
        doc(db, 'affiliatePublicAuth', emailVerifierHash),
        buildPublicAuthDoc(aff, emailVerifierHash),
      );
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `affiliatePublicAuth/${emailVerifierHash}`);
    }
  }
}

export async function upsertAffiliatePayoutToFirestore(
  payout: AffiliatePayoutRequest,
): Promise<void> {
  const id = str(payout.id, 128);
  const affiliateCode = normalizeAffiliateCode(payout.affiliateCode);
  if (!id || !affiliateCode) return;

  const ref = doc(db, 'affiliatePayouts', id);
  const status = payout.status === 'paid' || payout.status === 'rejected' ? payout.status : 'pending';
  const mutable: Record<string, unknown> = {
    displayName: str(payout.displayName, 80) || affiliateCode,
    bankInfo: str(payout.bankInfo, 160),
    note: str(payout.note, 200),
    status,
    updatedAt: serverTimestamp(),
  };
  if (payout.processedAt) {
    mutable.processedAtIso = str(payout.processedAt, 40);
  }

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, mutable);
    } else {
      await setDoc(ref, {
        id,
        affiliateCode,
        amount: Math.max(1000, Math.round(clamp(payout.amount, 50000, 1000, 500_000_000))),
        ...mutable,
        createdAtIso: str(payout.createdAt, 40) || new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, `affiliatePayouts/${id}`);
    throw err;
  }
}

export async function deleteAffiliateFromFirestore(
  code: string,
  knownVerifiers?: { verifierHash?: string; emailVerifierHash?: string } | null,
): Promise<void> {
  const cleanCode = normalizeAffiliateCode(code);
  if (!cleanCode) return;

  let vHash = knownVerifiers?.verifierHash;
  let evHash = knownVerifiers?.emailVerifierHash;

  if (!vHash || !evHash) {
    try {
      const credSnap = await getDoc(doc(db, 'affiliateCredentials', cleanCode));
      if (credSnap.exists()) {
        const d = credSnap.data() as Record<string, unknown>;
        vHash = vHash || (typeof d.verifierHash === 'string' ? d.verifierHash : undefined);
        evHash = evHash || (typeof d.emailVerifierHash === 'string' ? d.emailVerifierHash : undefined);
      }
    } catch {
      // non-fatal
    }
  }

  for (const hash of [vHash, evHash]) {
    if (hash && /^[a-f0-9]{64}$/.test(hash)) {
      await deleteDoc(doc(db, 'affiliatePublicAuth', hash)).catch(() => {});
    }
  }
  await deleteDoc(doc(db, 'affiliateCredentials', cleanCode)).catch(() => {});
  await deleteDoc(doc(db, 'affiliates', cleanCode)).catch(() => {});
}

export async function syncAffiliatesCloudBridge(params: {
  headers: Record<string, string>;
  canAccessKol: boolean;
  pushAllLocal?: boolean;
}): Promise<{
  syncedCount: number;
  payoutsCount: number;
  affiliates: Record<string, AffiliateStat>;
  payoutRequests: AffiliatePayoutRequest[];
}> {
  const { headers, canAccessKol, pushAllLocal = false } = params;
  if (!canAccessKol) {
    return { syncedCount: 0, payoutsCount: 0, affiliates: {}, payoutRequests: [] };
  }

  const [cloudAffiliates, cloudCredsResult, cloudPayouts, exportResp] = await Promise.all([
    listAffiliatesFromFirestore(),
    listAffiliateCredentialsFromFirestore(),
    listAffiliatePayoutsFromFirestore(),
    fetch('/api/features/affiliates/cloud-export', { headers }),
  ]);

  const localPayload: ServerCloudExportPayload = exportResp.ok
    ? ((await exportResp.json().catch(() => ({}))) as ServerCloudExportPayload)
    : {};

  const localAffiliates = localPayload.affiliates || {};
  const localPasswords = localPayload.passwords || {};
  const localVerifiers = localPayload.verifiers || {};
  const localPayouts = Array.isArray(localPayload.payoutRequests) ? localPayload.payoutRequests : [];
  const deletedCodes = Array.isArray(localPayload.deletedCodes) ? localPayload.deletedCodes : [];

  // Delete explicitly deleted codes from Firestore first
  for (const delCode of deletedCodes) {
    if (cloudAffiliates[delCode] || cloudCredsResult.credentials[delCode]) {
      await deleteAffiliateFromFirestore(delCode, cloudCredsResult.credentials[delCode]);
      delete cloudAffiliates[delCode];
      delete cloudCredsResult.credentials[delCode];
    }
  }

  // Backup or adopt shared KOL sessionSecret
  if (localPayload.sessionSecret && !cloudCredsResult.sessionSecret) {
    await setDoc(doc(db, 'affiliateCredentials', 'SESSION_KEY'), {
      code: 'SESSION_KEY',
      passwordHash: '',
      sessionSecret: localPayload.sessionSecret.slice(0, 128),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  // Hydrate server from merged cloud + local state
  const hydrateResp = await fetch('/api/features/affiliates/sync-from-cloud', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({
      affiliates: cloudAffiliates,
      credentials: cloudCredsResult.credentials,
      payoutRequests: cloudPayouts,
      sessionSecret: cloudCredsResult.sessionSecret || localPayload.sessionSecret,
      deletedCodes,
    }),
  });

  if (!hydrateResp.ok) {
    throw new Error('Không thể đồng bộ dữ liệu KOL từ cloud vào máy chủ.');
  }

  const hydrated = (await hydrateResp.json()) as {
    affiliates: Record<string, AffiliateStat>;
    payoutRequests: AffiliatePayoutRequest[];
    passwords?: Record<string, string>;
    verifiers?: Record<string, { verifierHash?: string; emailVerifierHash?: string }>;
  };

  const mergedAffiliates = hydrated.affiliates || {};
  const mergedPayouts = Array.isArray(hydrated.payoutRequests) ? hydrated.payoutRequests : [];
  const mergedPasswords = hydrated.passwords || localPasswords;
  const mergedVerifiers = hydrated.verifiers || localVerifiers;

  // Push any local-only or newer affiliate records/credentials back to Firestore
  const hasRealCloud = Object.values(cloudAffiliates).some((a) => !isDemoAffiliateRecord(a));
  for (const [code, aff] of Object.entries(mergedAffiliates)) {
    const cloudAff = cloudAffiliates[code];
    const cloudCred = cloudCredsResult.credentials[code];
    const localPw = mergedPasswords[code] || '';
    const localVer = mergedVerifiers[code] || {};

    if (
      isDemoAffiliateRecord(aff) &&
      !aff.hasPassword &&
      !localPw &&
      !cloudAff &&
      hasRealCloud
    ) {
      continue;
    }

    const affNeedsPush =
      pushAllLocal ||
      !cloudAff ||
      (Date.parse(aff.updatedAt || '') || 0) > (Date.parse(cloudAff.updatedAt || '') || 0) ||
      (aff.clicks || 0) > (cloudAff.clicks || 0) ||
      (aff.orders || 0) !== (cloudAff.orders || 0) ||
      (aff.commissionPaid || 0) !== (cloudAff.commissionPaid || 0) ||
      Boolean(localPw && !cloudCred?.passwordHash) ||
      Boolean(localVer.verifierHash && cloudCred?.verifierHash !== localVer.verifierHash) ||
      Boolean(localVer.emailVerifierHash && cloudCred?.emailVerifierHash !== localVer.emailVerifierHash);

    if (affNeedsPush) {
      await upsertAffiliateBundleToFirestore(aff, {
        passwordHash: localPw || cloudCred?.passwordHash,
        verifierHash: localVer.verifierHash || cloudCred?.verifierHash,
        emailVerifierHash: localVer.emailVerifierHash || cloudCred?.emailVerifierHash,
      });
    }
  }

  // Push any local-only or updated payouts back to Firestore
  const cloudPayoutMap = new Map(cloudPayouts.map((p) => [p.id, p]));
  for (const payout of mergedPayouts) {
    const cp = cloudPayoutMap.get(payout.id);
    if (pushAllLocal || !cp || cp.status !== payout.status) {
      await upsertAffiliatePayoutToFirestore(payout);
    }
  }

  return {
    syncedCount: Object.keys(mergedAffiliates).length,
    payoutsCount: mergedPayouts.length,
    affiliates: mergedAffiliates,
    payoutRequests: mergedPayouts,
  };
}

export async function listKolMediaKitFromFirestore(): Promise<KolMediaKitAsset[]> {
  try {
    const snap = await getDocs(query(collection(db, 'kolMediaKit'), limit(100)));
    const items: KolMediaKitAsset[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      const clean = sanitizeKolMediaKitAsset(
        {
          id: str(d.id, 64) || docSnap.id,
          title: str(d.title, 120),
          mediaType: (str(d.mediaType, 16) as KolMediaKitAsset['mediaType']) || 'image',
          mediaUrl: str(d.mediaUrl, 500),
          productCode: str(d.productCode, 40),
          captionTemplate: str(d.captionTemplate, 1200),
          hashtags: str(d.hashtags, 240),
          updatedAt: str(d.updatedAtIso, 40) || new Date().toISOString(),
        },
        docSnap.id,
      );
      if (clean) items.push(clean);
    });
    return items;
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, 'kolMediaKit');
    return [];
  }
}

export async function upsertKolMediaKitToFirestore(asset: KolMediaKitAsset): Promise<void> {
  const clean = sanitizeKolMediaKitAsset(asset);
  if (!clean) return;
  try {
    await setDoc(doc(db, 'kolMediaKit', clean.id), {
      id: clean.id,
      title: clean.title,
      mediaType: clean.mediaType,
      mediaUrl: clean.mediaUrl,
      ...(clean.productCode ? { productCode: clean.productCode } : {}),
      captionTemplate: clean.captionTemplate,
      hashtags: clean.hashtags,
      updatedAtIso: clean.updatedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, `kolMediaKit/${clean.id}`);
  }
}

export async function deleteKolMediaKitFromFirestore(id: string): Promise<void> {
  const cleanId = str(id, 64);
  if (!cleanId) return;
  await deleteDoc(doc(db, 'kolMediaKit', cleanId)).catch(() => {});
}

export async function syncKolMediaKitCloudBridge(params: {
  headers: Record<string, string>;
}): Promise<KolMediaKitAsset[]> {
  const cloudItems = await listKolMediaKitFromFirestore();
  const resp = await fetch('/api/features/kol-media-kit/sync-from-cloud', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...params.headers },
    body: JSON.stringify({ items: cloudItems }),
  });
  if (!resp.ok) return cloudItems;
  const data = (await resp.json().catch(() => ({}))) as { items?: KolMediaKitAsset[] };
  const merged = Array.isArray(data.items) ? data.items : [];
  const cloudMap = new Map(cloudItems.map((x) => [x.id, x]));
  for (const item of merged) {
    const prev = cloudMap.get(item.id);
    if (!prev || (Date.parse(item.updatedAt) || 0) > (Date.parse(prev.updatedAt) || 0)) {
      await upsertKolMediaKitToFirestore(item);
    }
  }
  return merged;
}

