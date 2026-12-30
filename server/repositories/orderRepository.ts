import fs from 'fs';
import path from 'path';
import { Timestamp } from 'firebase-admin/firestore';
import type {
  CustomerNotificationLog,
  OrderEmailLog,
  RestockAlert,
  ReturnRequest,
  UniformRequest,
} from '../../src/types';
import { env } from '../config/env';
import type { GuestOrderRecord } from '../types';
import {
  getFirestoreOrderDoc,
  getServerStateDoc,
  registerFirestoreHydrator,
  setServerStateDoc,
  updateFirestoreOrderFields,
} from './firestoreRepository';

const GUEST_ORDERS_FILE = path.resolve(env.dataDir, 'guest-orders.json');
const UNIFORM_REQUESTS_FILE = path.resolve(env.dataDir, 'uniform-requests.json');
const RETURN_REQUESTS_FILE = path.resolve(env.dataDir, 'return-requests.json');
const RESTOCK_ALERTS_FILE = path.resolve(env.dataDir, 'restock-alerts.json');
const CUSTOMER_NOTIFICATIONS_FILE = path.resolve(env.dataDir, 'customer-notifications.json');
const ORDER_EMAIL_LOGS_FILE = path.resolve(env.dataDir, 'order-email-logs.json');

const FILE_STATE_DOC_MAP: Record<string, string> = {
  [GUEST_ORDERS_FILE]: 'guestOrders',
  [UNIFORM_REQUESTS_FILE]: 'uniformRequests',
  [RETURN_REQUESTS_FILE]: 'returnRequests',
  [RESTOCK_ALERTS_FILE]: 'restockAlerts',
  [CUSTOMER_NOTIFICATIONS_FILE]: 'customerNotifications',
};

function readLegacyJsonList<T>(filePath: string): T[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function persistStateList<T>(filePath: string, items: T[], maxItems = 500): void {
  const sliced = items.slice(0, maxItems);
  const stateDocId = FILE_STATE_DOC_MAP[filePath];
  if (stateDocId) {
    void setServerStateDoc(stateDocId, { items: sliced });
  }
}

function readLegacyEmailLogsMap(): Record<string, OrderEmailLog[]> {
  try {
    if (!fs.existsSync(ORDER_EMAIL_LOGS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(ORDER_EMAIL_LOGS_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, OrderEmailLog[]>)
      : {};
  } catch {
    return {};
  }
}

function persistEmailLogsMap(map: Record<string, OrderEmailLog[]>): void {
  void setServerStateDoc('orderEmailLogs', { byOrderId: map });
}

export const guestOrdersStore: GuestOrderRecord[] = readLegacyJsonList<GuestOrderRecord>(GUEST_ORDERS_FILE);
export const uniformRequestsStore: UniformRequest[] = readLegacyJsonList<UniformRequest>(UNIFORM_REQUESTS_FILE);
export const guestReturnRequestsStore: ReturnRequest[] = readLegacyJsonList<ReturnRequest>(RETURN_REQUESTS_FILE);
export const restockAlertsStore: RestockAlert[] = readLegacyJsonList<RestockAlert>(RESTOCK_ALERTS_FILE);
export const customerNotificationLogsStore: CustomerNotificationLog[] =
  readLegacyJsonList<CustomerNotificationLog>(CUSTOMER_NOTIFICATIONS_FILE);

const orderEmailLogsMap: Record<string, OrderEmailLog[]> = readLegacyEmailLogsMap();

export function saveGuestOrders(): void {
  persistStateList(GUEST_ORDERS_FILE, guestOrdersStore, 500);
}

export function saveUniformRequests(): void {
  persistStateList(UNIFORM_REQUESTS_FILE, uniformRequestsStore, 300);
}

export function saveReturnRequests(): void {
  persistStateList(RETURN_REQUESTS_FILE, guestReturnRequestsStore, 300);
}

export function saveRestockAlerts(): void {
  persistStateList(RESTOCK_ALERTS_FILE, restockAlertsStore, 500);
}

export function saveCustomerNotifications(): void {
  persistStateList(CUSTOMER_NOTIFICATIONS_FILE, customerNotificationLogsStore, 500);
}

export async function getOrderEmailLogs(orderId: string): Promise<OrderEmailLog[]> {
  if (!orderId) return [];

  const guestIdx = guestOrdersStore.findIndex((g) => g.order.id === orderId || g.order.orderCode === orderId);
  if (guestIdx !== -1 && Array.isArray(guestOrdersStore[guestIdx].order.emailLogs)) {
    return guestOrdersStore[guestIdx].order.emailLogs || [];
  }

  const fsOrder = await getFirestoreOrderDoc(orderId);
  if (fsOrder && Array.isArray(fsOrder.emailLogs) && fsOrder.emailLogs.length > 0) {
    orderEmailLogsMap[orderId] = fsOrder.emailLogs;
    return fsOrder.emailLogs;
  }

  return orderEmailLogsMap[orderId] || [];
}

export async function appendOrderEmailLog(
  orderId: string,
  entry: OrderEmailLog,
): Promise<OrderEmailLog[]> {
  const existing = await getOrderEmailLogs(orderId);
  const next = [entry, ...existing].slice(0, 30);

  if (orderId) {
    orderEmailLogsMap[orderId] = next;
    persistEmailLogsMap(orderEmailLogsMap);

    const guestIdx = guestOrdersStore.findIndex((g) => g.order.id === orderId || g.order.orderCode === orderId);
    if (guestIdx !== -1) {
      guestOrdersStore[guestIdx].order.emailLogs = next;
      guestOrdersStore[guestIdx].order.updatedAt = new Date().toISOString();
      saveGuestOrders();
    } else {
      await updateFirestoreOrderFields(orderId, {
        emailLogs: next,
        updatedAt: Timestamp.now(),
      });
    }
  }

  return next;
}

registerFirestoreHydrator('coreStores', async () => {
  const hydrateList = async <T>(docId: string, target: T[], maxItems: number): Promise<void> => {
    const remote = await getServerStateDoc<{ items?: T[] }>(docId);
    if (remote && Array.isArray(remote.items) && remote.items.length > 0) {
      target.splice(0, target.length, ...remote.items.slice(0, maxItems));
    } else if (target.length > 0) {
      await setServerStateDoc(docId, { items: target.slice(0, maxItems) });
    }
  };

  await Promise.all([
    hydrateList('guestOrders', guestOrdersStore, 500),
    hydrateList('uniformRequests', uniformRequestsStore, 300),
    hydrateList('returnRequests', guestReturnRequestsStore, 300),
    hydrateList('restockAlerts', restockAlertsStore, 500),
    hydrateList('customerNotifications', customerNotificationLogsStore, 500),
    (async () => {
      const remote = await getServerStateDoc<{ byOrderId?: Record<string, OrderEmailLog[]> }>('orderEmailLogs');
      if (remote?.byOrderId && typeof remote.byOrderId === 'object') {
        Object.assign(orderEmailLogsMap, remote.byOrderId);
      }
    })(),
  ]);
});
