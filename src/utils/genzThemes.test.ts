import test from 'node:test';
import assert from 'node:assert/strict';
import type { Product } from '../types';
import {
  GENZ_THEMES,
  getGenZThemeById,
  getLowStockAlertLabel,
  getProductSizeStock,
  rankTopBestSellers,
} from './genzThemes';

const makeProd = (overrides: Partial<Product>): Product => ({
  id: 'p1',
  sku: 'TEE-1',
  name: 'Heavy Tee',
  category: 'unisex',
  price: 290000,
  description: '',
  material: 'Cotton 280GSM',
  fit: 'Boxy',
  imageUrl: '',
  colors: [{ name: 'Đen', hex: '#111' }],
  sizes: ['S', 'M', 'L'],
  stock: 20,
  ratingAvg: 4.5,
  ratingCount: 10,
  featured: false,
  active: true,
  ...overrides,
});

test('GENZ_THEMES exposes all 5 distinct Gen Z storefront themes and safe fallback', () => {
  assert.equal(GENZ_THEMES.length, 5);
  const ids = new Set(GENZ_THEMES.map((t) => t.id));
  assert.equal(ids.size, 5);
  assert.equal(getGenZThemeById('editorial').id, 'editorial');
  assert.equal(getGenZThemeById('unknown-theme').id, 'y2k');
});

test('rankTopBestSellers excludes inactive or out-of-stock products and sorts by score', () => {
  const list = [
    makeProd({ id: 'out', stock: 0, featured: true, ratingAvg: 5, ratingCount: 100 }),
    makeProd({ id: 'inactive', active: false, featured: true, ratingAvg: 5, ratingCount: 100 }),
    makeProd({ id: 'low', ratingAvg: 4.0, ratingCount: 2 }),
    makeProd({ id: 'top', featured: true, ratingAvg: 4.9, ratingCount: 50 }),
  ];
  const ranked = rankTopBestSellers(list, 5);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 'top');
  assert.equal(ranked[1].id, 'low');
});

test('getProductSizeStock sums matching color variants for a size and falls back safely', () => {
  const prod = makeProd({
    stock: 15,
    variantStock: { 'Đen__M': 3, 'Trắng__M': 4, 'Đen__L': 0 },
  });
  assert.equal(getProductSizeStock(prod, 'M'), 7);
  assert.equal(getProductSizeStock(prod, 'L'), 0);
  assert.equal(getProductSizeStock(prod, 'S'), 15);
});

test('getLowStockAlertLabel only flags positive low stock at or below threshold', () => {
  assert.equal(getLowStockAlertLabel(0), null);
  assert.equal(getLowStockAlertLabel(12), null);
  assert.equal(getLowStockAlertLabel(3), 'Còn 3 áo');
});
