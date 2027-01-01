import assert from 'node:assert/strict';
import test from 'node:test';
import type { Product } from '../types';
import {
  clearMemoryOfflinePosQueueForTests,
  consumeBarcodeKeyEvent,
  countOfflinePosOrders,
  createBarcodeKeyBuffer,
  enqueueOfflinePosOrder,
  findProductByBarcodeOrSku,
  generatePosIdempotencyKey,
  listOfflinePosOrders,
  normalizeScannedBarcode,
  removeOfflinePosOrder,
  updateOfflinePosOrderError,
  type OfflinePosOrder,
} from './posOfflineQueue';

const sampleProducts: Product[] = [
  {
    id: 'prod-1',
    name: 'Heavyweight Boxy Tee',
    sku: 'SOI-001',
    category: 'unisex',
    price: 390000,
    stock: 20,
    colors: [{ name: 'Đen', hex: '#141413' }],
    sizes: ['M', 'L'],
    material: 'Cotton 280GSM',
    fit: 'Boxy',
    imageUrl: '',
    description: '',
    ratingAvg: 5,
    ratingCount: 1,
    featured: true,
    active: true,
  },
  {
    id: 'prod-2',
    name: 'Essential Tee 250GSM',
    sku: 'SOI-002',
    category: 'unisex',
    price: 290000,
    stock: 15,
    colors: [{ name: 'Trắng', hex: '#FFFFFF' }],
    sizes: ['S', 'M'],
    material: 'Cotton 250GSM',
    fit: 'Regular',
    imageUrl: '',
    description: '',
    ratingAvg: 5,
    ratingCount: 1,
    featured: false,
    active: true,
  },
];

test('normalizeScannedBarcode extracts SKU from plain codes and URLs', () => {
  assert.equal(normalizeScannedBarcode(' soi-001 '), 'SOI-001');
  assert.equal(normalizeScannedBarcode('https://soistore.id.vn/?sku=soi-002&src=qr'), 'SOI-002');
  assert.equal(normalizeScannedBarcode('https://soistore.id.vn/p/SOI-001'), 'SOI-001');
});

test('findProductByBarcodeOrSku resolves exact, compact, and positional SOI codes', () => {
  assert.equal(findProductByBarcodeOrSku(sampleProducts, 'SOI-001')?.id, 'prod-1');
  assert.equal(findProductByBarcodeOrSku(sampleProducts, 'soi002')?.id, 'prod-2');
  assert.equal(findProductByBarcodeOrSku(sampleProducts, 'prod-1')?.id, 'prod-1');
  assert.equal(findProductByBarcodeOrSku(sampleProducts, 'UNKNOWN-999'), null);
});

test('consumeBarcodeKeyEvent captures rapid USB scanner bursts ending in Enter', () => {
  let state = createBarcodeKeyBuffer();
  const code = 'SOI-001';
  let t = 1000;
  for (const ch of code) {
    const res = consumeBarcodeKeyEvent(state, ch, t);
    state = res.nextState;
    assert.equal(res.scannedCode, null);
    t += 15;
  }
  const done = consumeBarcodeKeyEvent(state, 'Enter', t);
  assert.equal(done.scannedCode, 'SOI-001');
});

test('consumeBarcodeKeyEvent ignores slow human typing', () => {
  let state = createBarcodeKeyBuffer();
  let t = 1000;
  for (const ch of 'SOI-001') {
    const res = consumeBarcodeKeyEvent(state, ch, t);
    state = res.nextState;
    t += 200;
  }
  const done = consumeBarcodeKeyEvent(state, 'Enter', t);
  assert.equal(done.scannedCode, null);
});

test('offline queue memory fallback supports enqueue, list, error update, count, remove', async () => {
  clearMemoryOfflinePosQueueForTests();
  const key = generatePosIdempotencyKey();
  assert.ok(key.startsWith('pos-idem-'));

  const order: OfflinePosOrder = {
    idempotencyKey: key,
    receiptCode: 'POS-OFF01',
    items: [
      {
        productId: 'prod-1',
        name: 'Heavyweight Boxy Tee',
        sku: 'SOI-001',
        color: 'Đen',
        size: 'M',
        quantity: 2,
        unitPrice: 390000,
      },
    ],
    subtotal: 780000,
    discount: 0,
    total: 780000,
    paymentMethod: 'cash',
    customerPhone: '0901234567',
    note: '',
    cashierName: 'Thu ngân',
    createdAt: '2026-12-31T08:00:00.000Z',
    attempts: 0,
  };

  await enqueueOfflinePosOrder(order);
  assert.equal(await countOfflinePosOrders(), 1);
  await updateOfflinePosOrderError(key, 'Network down');
  const items = await listOfflinePosOrders();
  assert.equal(items.length, 1);
  assert.equal(items[0]?.attempts, 1);
  assert.equal(items[0]?.lastError, 'Network down');
  await removeOfflinePosOrder(key);
  assert.equal(await countOfflinePosOrders(), 0);
});
