import type { Product, SizeOption } from '../types';
import type { PosReceiptRecord } from './features';

export const POS_OFFLINE_DB_NAME = 'soi_pos_offline_queue';
export const POS_OFFLINE_DB_VERSION = 1;
export const POS_OFFLINE_STORE_NAME = 'pending_orders';

export interface PosOfflineOrderItem {
  productId: string;
  name: string;
  sku: string;
  color: string;
  size: SizeOption;
  quantity: number;
  unitPrice: number;
}

export interface OfflinePosOrder {
  idempotencyKey: string;
  receiptCode: string;
  items: PosOfflineOrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  paymentMethod: 'cash' | 'vietqr' | 'card';
  customerPhone: string;
  note: string;
  cashierName: string;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

export function generatePosIdempotencyKey(): string {
  const randomPart =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `pos-idem-${randomPart}`.slice(0, 128);
}

export function buildLocalPosReceipt(order: OfflinePosOrder): PosReceiptRecord {
  return {
    id: order.idempotencyKey,
    receiptCode: order.receiptCode,
    items: order.items,
    subtotal: order.subtotal,
    discount: order.discount,
    total: order.total,
    paymentMethod: order.paymentMethod,
    customerPhone: order.customerPhone,
    note: order.note,
    cashierName: order.cashierName,
    createdAt: order.createdAt,
    idempotencyKey: order.idempotencyKey,
  };
}

export function normalizeScannedBarcode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('/')) {
    const urlSkuMatch = /[?&](?:sku|code|product)=([^&#]+)/i.exec(trimmed);
    if (urlSkuMatch?.[1]) {
      try {
        return decodeURIComponent(urlSkuMatch[1]).trim().toUpperCase();
      } catch {
        return urlSkuMatch[1].trim().toUpperCase();
      }
    }
    const parts = trimmed.split('/').filter(Boolean);
    const lastPart = parts[parts.length - 1] ?? '';
    return lastPart.trim().toUpperCase();
  }
  return trimmed.toUpperCase();
}

export function findProductByBarcodeOrSku(
  products: ReadonlyArray<Product>,
  rawCode: string,
): Product | null {
  const normalized = normalizeScannedBarcode(rawCode);
  if (!normalized) return null;

  const exactSku = products.find((p) => p.sku.trim().toUpperCase() === normalized);
  if (exactSku) return exactSku;

  const exactId = products.find((p) => p.id.trim().toUpperCase() === normalized);
  if (exactId) return exactId;

  const compact = normalized.replace(/[^A-Z0-9]/g, '');
  if (!compact) return null;

  const compactSku = products.find(
    (p) => p.sku.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') === compact,
  );
  if (compactSku) return compactSku;

  const prefixedMatch = /^SOI(\d{1,3})$/.exec(compact);
  if (prefixedMatch?.[1]) {
    const index = Number.parseInt(prefixedMatch[1], 10) - 1;
    if (index >= 0 && index < products.length) {
      return products[index] ?? null;
    }
  }

  return null;
}

export interface BarcodeKeyBufferState {
  buffer: string;
  lastKeyTime: number;
}

export function createBarcodeKeyBuffer(): BarcodeKeyBufferState {
  return { buffer: '', lastKeyTime: 0 };
}

export function consumeBarcodeKeyEvent(
  state: BarcodeKeyBufferState,
  key: string,
  nowMs: number,
  maxGapMs = 65,
  minLength = 4,
): { nextState: BarcodeKeyBufferState; scannedCode: string | null } {
  if (key === 'Enter') {
    const candidate = state.buffer.trim();
    const isRapid = nowMs - state.lastKeyTime <= maxGapMs * 2;
    if (candidate.length >= minLength && isRapid) {
      return {
        nextState: { buffer: '', lastKeyTime: 0 },
        scannedCode: candidate,
      };
    }
    return { nextState: { buffer: '', lastKeyTime: 0 }, scannedCode: null };
  }

  if (key.length !== 1) {
    return { nextState: state, scannedCode: null };
  }

  const gap = nowMs - state.lastKeyTime;
  const reset = state.lastKeyTime > 0 && gap > maxGapMs;
  const nextBuffer = (reset ? '' : state.buffer) + key;

  return {
    nextState: {
      buffer: nextBuffer.slice(-64),
      lastKeyTime: nowMs,
    },
    scannedCode: null,
  };
}

const memoryFallbackQueue = new Map<string, OfflinePosOrder>();

function hasIndexedDb(): boolean {
  return typeof globalThis.indexedDB !== 'undefined' && globalThis.indexedDB !== null;
}

function openOfflineQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(POS_OFFLINE_DB_NAME, POS_OFFLINE_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(POS_OFFLINE_STORE_NAME)) {
        db.createObjectStore(POS_OFFLINE_STORE_NAME, { keyPath: 'idempotencyKey' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open offline queue database.'));
  });
}

export async function enqueueOfflinePosOrder(order: OfflinePosOrder): Promise<void> {
  if (!hasIndexedDb()) {
    memoryFallbackQueue.set(order.idempotencyKey, { ...order });
    return;
  }
  const db = await openOfflineQueueDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(POS_OFFLINE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(POS_OFFLINE_STORE_NAME);
      store.put(order);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store offline POS order.'));
    });
  } finally {
    db.close();
  }
}

export async function listOfflinePosOrders(): Promise<OfflinePosOrder[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryFallbackQueue.values()).sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
  }
  const db = await openOfflineQueueDb();
  try {
    const items = await new Promise<OfflinePosOrder[]>((resolve, reject) => {
      const tx = db.transaction(POS_OFFLINE_STORE_NAME, 'readonly');
      const store = tx.objectStore(POS_OFFLINE_STORE_NAME);
      const request = store.getAll();
      request.onsuccess = () => resolve((request.result as OfflinePosOrder[]) ?? []);
      request.onerror = () => reject(request.error ?? new Error('Failed to read offline POS orders.'));
    });
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } finally {
    db.close();
  }
}

export async function removeOfflinePosOrder(idempotencyKey: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryFallbackQueue.delete(idempotencyKey);
    return;
  }
  const db = await openOfflineQueueDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(POS_OFFLINE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(POS_OFFLINE_STORE_NAME);
      store.delete(idempotencyKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to remove offline POS order.'));
    });
  } finally {
    db.close();
  }
}

export async function updateOfflinePosOrderError(
  idempotencyKey: string,
  errorMessage: string,
): Promise<void> {
  if (!hasIndexedDb()) {
    const existing = memoryFallbackQueue.get(idempotencyKey);
    if (existing) {
      memoryFallbackQueue.set(idempotencyKey, {
        ...existing,
        attempts: existing.attempts + 1,
        lastError: errorMessage,
      });
    }
    return;
  }
  const db = await openOfflineQueueDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(POS_OFFLINE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(POS_OFFLINE_STORE_NAME);
      const getReq = store.get(idempotencyKey);
      getReq.onsuccess = () => {
        const existing = getReq.result as OfflinePosOrder | undefined;
        if (existing) {
          store.put({
            ...existing,
            attempts: existing.attempts + 1,
            lastError: errorMessage,
          });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to update offline POS order.'));
    });
  } finally {
    db.close();
  }
}

export async function countOfflinePosOrders(): Promise<number> {
  if (!hasIndexedDb()) {
    return memoryFallbackQueue.size;
  }
  const db = await openOfflineQueueDb();
  try {
    return await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(POS_OFFLINE_STORE_NAME, 'readonly');
      const store = tx.objectStore(POS_OFFLINE_STORE_NAME);
      const request = store.count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Failed to count offline POS orders.'));
    });
  } finally {
    db.close();
  }
}

export function clearMemoryOfflinePosQueueForTests(): void {
  memoryFallbackQueue.clear();
}
