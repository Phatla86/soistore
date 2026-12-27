import test from 'node:test';
import assert from 'node:assert/strict';
import type { Product } from '../types';
import {
  computeProductOrderOptimizer,
  extractWishlistCodeFromSearch,
  matchesStorefrontVibe,
  resolveSharedWishlistProducts,
} from './essentialOps';

const mkProduct = (id: string, active = true): Product => ({
  id,
  sku: `SKU-${id}`,
  name: `Áo ${id}`,
  category: 'unisex',
  price: 280000,
  description: '',
  material: 'Cotton 280GSM',
  fit: 'Boxy',
  imageUrl: '',
  colors: [{ name: 'Đen', hex: '#111111' }],
  sizes: ['M', 'L'],
  stock: 10,
  ratingAvg: 4.9,
  ratingCount: 12,
  featured: false,
  active,
});

test('extractWishlistCodeFromSearch validates clean wishlist share codes', () => {
  assert.equal(extractWishlistCodeFromSearch('?wishlist=wl-ab12'), 'WL-AB12');
  assert.equal(extractWishlistCodeFromSearch('foo=1&wishlist=SOI_99'), 'SOI_99');
  assert.equal(extractWishlistCodeFromSearch('?wishlist=<script>'), '');
  assert.equal(extractWishlistCodeFromSearch('?aff=KOL1'), '');
});

test('resolveSharedWishlistProducts deduplicates and keeps only active products', () => {
  const prods = [mkProduct('p1', true), mkProduct('p2', false), mkProduct('p3', true)];
  const resolved = resolveSharedWishlistProducts(['p1', 'p2', 'p1', 'p3', 'missing'], prods);
  assert.deepEqual(
    resolved.map((p) => p.id),
    ['p1', 'p3'],
  );
});

test('computeProductOrderOptimizer computes combo, freeship gap, and next nudge', () => {
  const one = computeProductOrderOptimizer({
    unitPrice: 280000,
    qty: 1,
    maxQty: 10,
    freeShipThreshold: 400000,
    shippingFee: 30000,
    combo2DiscountPct: 5,
    combo3DiscountPct: 10,
  });
  assert.equal(one.qualifiesFreeShip, false);
  assert.equal(one.freeshipGap, 120000);
  assert.equal(one.nextTargetQty, 2);
  assert.equal(one.nextTargetExtraCost, 280000);
  assert.ok(one.nextTargetLabel?.includes('Freeship'));
  assert.ok(one.nextTargetSavings > 30000);

  const two = computeProductOrderOptimizer({
    unitPrice: 280000,
    qty: 2,
    maxQty: 10,
    freeShipThreshold: 400000,
    shippingFee: 30000,
    combo2DiscountPct: 5,
    combo3DiscountPct: 10,
  });
  assert.equal(two.qualifiesFreeShip, true);
  assert.equal(two.comboDiscount, 28000);
  assert.equal(two.nextTargetQty, 3);

  const capped = computeProductOrderOptimizer({
    unitPrice: 280000,
    qty: 1,
    maxQty: 1,
    freeShipThreshold: 400000,
    shippingFee: 30000,
    combo2DiscountPct: 5,
  });
  assert.equal(capped.nextTargetQty, null);
});

test('matchesStorefrontVibe filters tees by street, campus, cafe, babytee, and all', () => {
  const boxyStreet = { ...mkProduct('street'), fit: 'Boxy Unisex', category: 'unisex' as const };
  const regularMen = { ...mkProduct('men'), fit: 'Regular Fit', category: 'men' as const, material: 'Cotton 240GSM' };
  const babyWomen = { ...mkProduct('baby'), name: 'Baby Tee Ôm Nữ', fit: 'Baby Fit', category: 'women' as const, material: 'Cotton co giãn' };
  const cafePocket = { ...mkProduct('cafe'), name: 'Heavyweight Pocket Tee', featured: true, category: 'men' as const, fit: 'Relaxed' };

  assert.equal(matchesStorefrontVibe(boxyStreet, 'all'), true);
  assert.equal(matchesStorefrontVibe(boxyStreet, 'street'), true);
  assert.equal(matchesStorefrontVibe(babyWomen, 'street'), false);
  assert.equal(matchesStorefrontVibe(regularMen, 'campus'), true);
  assert.equal(matchesStorefrontVibe(cafePocket, 'cafe'), true);
  assert.equal(matchesStorefrontVibe(babyWomen, 'babytee'), true);
  assert.equal(matchesStorefrontVibe(regularMen, 'babytee'), false);
});
