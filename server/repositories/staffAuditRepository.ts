import fs from 'fs';
import path from 'path';
import type { StaffAuditAction } from '../../src/types';
import { env } from '../config/env';
import {
  getCollectionDoc,
  getCollectionDocs,
  getServerStateDoc,
  isFirestoreConnected,
  registerFirestoreHydrator,
  setCollectionDoc,
  setServerStateDoc,
} from './firestoreRepository';

const STAFF_AUDIT_FILE = path.resolve(env.dataDir, 'staff-audit-actions.json');

export const staffAuditActionsStore: StaffAuditAction[] = [];

function loadFromDisk(): void {
  try {
    if (!fs.existsSync(STAFF_AUDIT_FILE)) return;
    const parsed = JSON.parse(fs.readFileSync(STAFF_AUDIT_FILE, 'utf8')) as unknown;
    if (Array.isArray(parsed)) {
      staffAuditActionsStore.splice(
        0,
        staffAuditActionsStore.length,
        ...(parsed as StaffAuditAction[]).slice(0, 500),
      );
    }
  } catch {
    // ignore malformed local cache
  }
}

loadFromDisk();

export async function saveStaffAuditActions(changedItem?: StaffAuditAction): Promise<void> {
  const jobs: Array<Promise<unknown>> = [
    setServerStateDoc('staffAuditActions', {
      items: staffAuditActionsStore.slice(0, 500),
      updatedAt: new Date().toISOString(),
    }),
  ];
  if (changedItem && isFirestoreConnected()) {
    jobs.push(
      setCollectionDoc(
        'staffAuditActions',
        changedItem.id,
        changedItem as unknown as Record<string, unknown>,
        true,
      ),
    );
  }
  await Promise.allSettled(jobs);
}

export async function findStaffAuditAction(id: string): Promise<StaffAuditAction | null> {
  const local = staffAuditActionsStore.find((a) => a.id === id);
  if (local) return local;
  if (isFirestoreConnected()) {
    const remote = await getCollectionDoc<StaffAuditAction>('staffAuditActions', id);
    if (remote && remote.id) {
      staffAuditActionsStore.unshift(remote);
      return remote;
    }
  }
  return null;
}

registerFirestoreHydrator('staffAuditActions', async () => {
  const byId = new Map<string, StaffAuditAction>();
  for (const item of staffAuditActionsStore) {
    if (item?.id) byId.set(item.id, item);
  }

  const stateDoc = await getServerStateDoc<{ items?: StaffAuditAction[] }>('staffAuditActions');
  if (Array.isArray(stateDoc?.items)) {
    for (const item of stateDoc.items) {
      if (item?.id) byId.set(item.id, item);
    }
  }

  const colDocs = await getCollectionDocs<StaffAuditAction>('staffAuditActions', 300);
  for (const entry of colDocs) {
    const item = entry.data;
    if (item?.id) byId.set(item.id, item);
  }

  const merged = Array.from(byId.values())
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
    .slice(0, 500);
  staffAuditActionsStore.splice(0, staffAuditActionsStore.length, ...merged);
});
