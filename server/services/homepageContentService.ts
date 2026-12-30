import fs from 'fs';
import path from 'path';
import {
  cloneHomepageContent,
  DEFAULT_HOMEPAGE_CONTENT,
  sanitizeHomepageContent,
  type HomepageContentConfig,
} from '../../src/utils/homepageContent';
import { env } from '../config/env';
import {
  getAdminFirestore,
  getStorageHealth,
  readFirebaseConfig,
  recordFirestoreRuntimeError,
} from '../repositories/firestoreRepository';

const LOCAL_HOMEPAGE_FILE = path.resolve(env.dataDir, 'homepage-content.json');
const CACHE_TTL_MS = 60_000;
const COLLECTION_NAME = 'siteConfig';
const DOC_ID = 'homepage';

let cachedEntry: {
  content: HomepageContentConfig;
  storageMode: 'firestore' | 'local_fallback';
  expiresAt: number;
} | null = null;

export function invalidateHomepageContentCache(): void {
  cachedEntry = null;
}

function decodeFirestoreRestValue(val: Record<string, unknown> | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val && val.arrayValue && typeof val.arrayValue === 'object') {
    const arr = (val.arrayValue as { values?: Array<Record<string, unknown>> }).values;
    return Array.isArray(arr) ? arr.map((item) => decodeFirestoreRestValue(item)) : [];
  }
  if ('mapValue' in val && val.mapValue && typeof val.mapValue === 'object') {
    const fields = (val.mapValue as { fields?: Record<string, Record<string, unknown>> }).fields;
    if (!fields || typeof fields !== 'object') return {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return undefined;
}

async function fetchHomepageContentViaRest(): Promise<HomepageContentConfig | null> {
  const cfg = readFirebaseConfig();
  const projectId = typeof cfg.projectId === 'string' ? cfg.projectId.trim() : '';
  const dbId =
    typeof cfg.firestoreDatabaseId === 'string' && cfg.firestoreDatabaseId.trim()
      ? cfg.firestoreDatabaseId.trim()
      : 'ai-studio-e96c9445-480e-40aa-a2d9-a490ff3bbde7';
  if (!projectId) return null;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/${COLLECTION_NAME}/${DOC_ID}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!resp.ok) return null;
    const json = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
    if (!json.fields || typeof json.fields !== 'object') return null;
    const decoded: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(json.fields)) {
      decoded[k] = decodeFirestoreRestValue(v);
    }
    return sanitizeHomepageContent(decoded);
  } catch {
    return null;
  }
}

function readLocalHomepageContent(): HomepageContentConfig | null {
  try {
    if (!fs.existsSync(LOCAL_HOMEPAGE_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(LOCAL_HOMEPAGE_FILE, 'utf8')) as unknown;
    return sanitizeHomepageContent(raw);
  } catch {
    return null;
  }
}

function writeLocalHomepageContent(config: HomepageContentConfig): void {
  try {
    fs.mkdirSync(env.dataDir, { recursive: true });
    fs.writeFileSync(LOCAL_HOMEPAGE_FILE, JSON.stringify(config, null, 2), 'utf8');
  } catch {
    // Local fallback write failure is non-fatal
  }
}

export async function getHomepageContent(
  forceRefresh = false,
): Promise<{ content: HomepageContentConfig; storageMode: 'firestore' | 'local_fallback' }> {
  if (!forceRefresh && cachedEntry && cachedEntry.expiresAt > Date.now()) {
    return {
      content: cloneHomepageContent(cachedEntry.content),
      storageMode: cachedEntry.storageMode,
    };
  }

  const db = getAdminFirestore();
  if (db) {
    try {
      const snap = await db.collection(COLLECTION_NAME).doc(DOC_ID).get();
      if (snap.exists) {
        const sanitized = sanitizeHomepageContent(snap.data());
        cachedEntry = {
          content: sanitized,
          storageMode: 'firestore',
          expiresAt: Date.now() + CACHE_TTL_MS,
        };
        return { content: cloneHomepageContent(sanitized), storageMode: 'firestore' };
      }
      const fallback = readLocalHomepageContent() || cloneHomepageContent(DEFAULT_HOMEPAGE_CONTENT);
      cachedEntry = {
        content: fallback,
        storageMode: 'firestore',
        expiresAt: Date.now() + CACHE_TTL_MS,
      };
      return { content: cloneHomepageContent(fallback), storageMode: 'firestore' };
    } catch (err) {
      recordFirestoreRuntimeError(`Đọc ${COLLECTION_NAME}/${DOC_ID}`, err);
    }
  }

  const local = readLocalHomepageContent();
  const restDoc = await fetchHomepageContentViaRest();
  if (restDoc) {
    // Prefer local save when it is strictly newer than REST doc (e.g. Starter Tier without Admin write).
    const localMs = local?.updatedAt ? Date.parse(local.updatedAt) : 0;
    const restMs = restDoc.updatedAt ? Date.parse(restDoc.updatedAt) : 0;
    const chosen = local && Number.isFinite(localMs) && localMs > (Number.isFinite(restMs) ? restMs : 0)
      ? local
      : restDoc;
    const chosenMode: 'firestore' | 'local_fallback' = chosen === restDoc ? 'firestore' : 'local_fallback';
    cachedEntry = {
      content: chosen,
      storageMode: chosenMode,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };
    return { content: cloneHomepageContent(chosen), storageMode: chosenMode };
  }

  const resolvedLocal = local || cloneHomepageContent(DEFAULT_HOMEPAGE_CONTENT);
  const mode = getStorageHealth().storageMode;
  cachedEntry = {
    content: resolvedLocal,
    storageMode: mode,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  return { content: cloneHomepageContent(resolvedLocal), storageMode: mode };
}

export async function saveHomepageContent(
  rawInput: unknown,
  actorEmail: string,
): Promise<{ content: HomepageContentConfig; storageMode: 'firestore' | 'local_fallback' }> {
  const sanitized = sanitizeHomepageContent(rawInput);
  const savedRecord: HomepageContentConfig = {
    ...sanitized,
    updatedAt: new Date().toISOString(),
    updatedBy: actorEmail.trim().slice(0, 160),
  };

  let storageMode: 'firestore' | 'local_fallback' = 'local_fallback';
  const db = getAdminFirestore();

  if (db) {
    try {
      await db.collection(COLLECTION_NAME).doc(DOC_ID).set(savedRecord, { merge: false });
      storageMode = 'firestore';
    } catch (err) {
      recordFirestoreRuntimeError(`Ghi ${COLLECTION_NAME}/${DOC_ID}`, err);
    }
  }

  writeLocalHomepageContent(savedRecord);
  invalidateHomepageContentCache();

  return { content: cloneHomepageContent(savedRecord), storageMode };
}
