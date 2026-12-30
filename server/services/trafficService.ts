import fs from 'fs';
import path from 'path';
import { FieldValue } from 'firebase-admin/firestore';
import {
  getRecentVietnamDateYmds,
  getVietnamDateYmd,
  normalizeTrafficSource,
  type DailyTrafficReport,
  type DailyTrafficSnapshot,
  type TrafficSourceCounts,
  type TrafficSourceKey,
} from '../../src/utils/analytics';
import { env } from '../config/env';
import {
  getAdminFirestore,
  getStorageHealth,
  recordFirestoreRuntimeError,
} from '../repositories/firestoreRepository';

const LOCAL_TRAFFIC_FILE = path.resolve(env.dataDir, 'daily-traffic.json');

function emptySources(): TrafficSourceCounts {
  return {
    tiktok: 0,
    facebook: 0,
    google: 0,
    kol: 0,
    direct: 0,
  };
}

function emptyTrafficSnapshot(dateYmd: string): DailyTrafficSnapshot {
  return {
    dateYmd,
    total: 0,
    totalViews: 0,
    sources: emptySources(),
  };
}

function toSafeCount(val: unknown): number {
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
}

function parseFirestoreTrafficDoc(dateYmd: string, raw: Record<string, unknown>): DailyTrafficSnapshot {
  const nested =
    raw.sources && typeof raw.sources === 'object'
      ? (raw.sources as Record<string, unknown>)
      : {};

  // Combine nested sources.<channel> and legacy flat fields written by earlier versions
  const sources: TrafficSourceCounts = {
    tiktok: toSafeCount(nested.tiktok) + (nested.tiktok === undefined ? toSafeCount(raw.tiktok) : 0),
    facebook: toSafeCount(nested.facebook) + (nested.facebook === undefined ? toSafeCount(raw.facebook) : 0),
    google: toSafeCount(nested.google) + (nested.google === undefined ? toSafeCount(raw.google) : 0),
    kol:
      toSafeCount(nested.kol) +
      (nested.kol === undefined ? toSafeCount(raw.kol_utm) + toSafeCount(raw.kol) : 0),
    direct: toSafeCount(nested.direct) + (nested.direct === undefined ? toSafeCount(raw.direct) : 0),
  };

  const sumSources = sources.tiktok + sources.facebook + sources.google + sources.kol + sources.direct;
  const total = Math.max(toSafeCount(raw.total), toSafeCount(raw.totalViews), sumSources);

  const updatedRaw = raw.updatedAt as { toDate?: () => Date } | string | undefined;
  let updatedAt: string | undefined;
  if (updatedRaw && typeof updatedRaw === 'object' && typeof updatedRaw.toDate === 'function') {
    updatedAt = updatedRaw.toDate().toISOString();
  } else if (typeof updatedRaw === 'string') {
    updatedAt = updatedRaw;
  }

  return {
    dateYmd,
    total,
    totalViews: total,
    sources,
    ...(updatedAt ? { updatedAt } : {}),
  };
}

let localTrafficCache: Record<string, DailyTrafficSnapshot> | null = null;

function readLocalTrafficMap(): Record<string, DailyTrafficSnapshot> {
  if (localTrafficCache) return localTrafficCache;
  try {
    if (fs.existsSync(LOCAL_TRAFFIC_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_TRAFFIC_FILE, 'utf8')) as Record<
        string,
        Record<string, unknown>
      >;
      if (parsed && typeof parsed === 'object') {
        const clean: Record<string, DailyTrafficSnapshot> = {};
        for (const [key, val] of Object.entries(parsed)) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !val || typeof val !== 'object') continue;
          clean[key] = parseFirestoreTrafficDoc(key, val);
        }
        localTrafficCache = clean;
        return localTrafficCache;
      }
    }
  } catch {
    localTrafficCache = {};
  }
  localTrafficCache = localTrafficCache || {};
  return localTrafficCache;
}

function writeLocalTrafficMap(map: Record<string, DailyTrafficSnapshot>): void {
  try {
    const keys = Object.keys(map).sort();
    if (keys.length > 90) {
      for (const oldKey of keys.slice(0, keys.length - 90)) {
        delete map[oldKey];
      }
    }
    fs.mkdirSync(env.dataDir, { recursive: true });
    fs.writeFileSync(LOCAL_TRAFFIC_FILE, JSON.stringify(map, null, 2), 'utf8');
  } catch {
    // Local fallback write failure is non-fatal
  }
}

function incrementLocalTraffic(dateYmd: string, source: TrafficSourceKey): DailyTrafficSnapshot {
  const map = readLocalTrafficMap();
  const current = map[dateYmd] || emptyTrafficSnapshot(dateYmd);
  current.total += 1;
  current.totalViews = current.total;
  current.sources[source] = (current.sources[source] || 0) + 1;
  current.updatedAt = new Date().toISOString();
  map[dateYmd] = current;
  writeLocalTrafficMap(map);
  return current;
}

export async function recordDailyTrafficPageview(
  rawSource: unknown,
  now: Date = new Date(),
): Promise<{ dateYmd: string; source: TrafficSourceKey; persistedTo: 'firestore' | 'local_fallback' }> {
  const dateYmd = getVietnamDateYmd(now);
  const source = normalizeTrafficSource(rawSource);
  const db = getAdminFirestore();

  if (db) {
    try {
      await db
        .collection('dailyTraffic')
        .doc(dateYmd)
        .set(
          {
            dateYmd,
            total: FieldValue.increment(1),
            totalViews: FieldValue.increment(1),
            sources: {
              [source]: FieldValue.increment(1),
            },
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      return { dateYmd, source, persistedTo: 'firestore' };
    } catch (err) {
      recordFirestoreRuntimeError(`Ghi dailyTraffic/${dateYmd}`, err);
    }
  }

  incrementLocalTraffic(dateYmd, source);
  return { dateYmd, source, persistedTo: 'local_fallback' };
}

export async function getDailyTrafficReport(requestedDateYmd?: string): Promise<DailyTrafficReport> {
  const dateYmd =
    requestedDateYmd && /^\d{4}-\d{2}-\d{2}$/.test(requestedDateYmd)
      ? requestedDateYmd
      : getVietnamDateYmd();
  const dateList = getRecentVietnamDateYmds(7, dateYmd);
  const db = getAdminFirestore();

  let storageMode: 'firestore' | 'local_fallback' = getStorageHealth().storageMode;
  let last7Days: DailyTrafficSnapshot[] = [];

  if (db) {
    try {
      const refs = dateList.map((d) => db.collection('dailyTraffic').doc(d));
      const snaps = await db.getAll(...refs);
      last7Days = dateList.map((d, idx) => {
        const snap = snaps[idx];
        if (!snap || !snap.exists) return emptyTrafficSnapshot(d);
        return parseFirestoreTrafficDoc(d, (snap.data() || {}) as Record<string, unknown>);
      });
      storageMode = 'firestore';
    } catch (err) {
      recordFirestoreRuntimeError(`Đọc dailyTraffic 7 ngày (${dateYmd})`, err);
    }
  }

  if (last7Days.length === 0) {
    const map = readLocalTrafficMap();
    last7Days = dateList.map((d) => map[d] || emptyTrafficSnapshot(d));
  }

  const today = last7Days[last7Days.length - 1] || emptyTrafficSnapshot(dateYmd);
  const totals7Days = last7Days.reduce(
    (acc, day) => {
      acc.total += day.total;
      acc.sources.tiktok += day.sources.tiktok;
      acc.sources.facebook += day.sources.facebook;
      acc.sources.google += day.sources.google;
      acc.sources.kol += day.sources.kol;
      acc.sources.direct += day.sources.direct;
      return acc;
    },
    { total: 0, sources: emptySources() },
  );

  return {
    ...today,
    today,
    last7Days,
    totals7Days,
    storageMode,
  };
}
