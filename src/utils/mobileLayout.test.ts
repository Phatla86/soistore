import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countActiveShopFilters,
  formatMobileSummaryCount,
  resolveActiveStudioShelfTab,
  resolveStudioShelfTabs,
  shouldShowBackToTop,
} from './mobileLayout';

test('countActiveShopFilters counts non-default filters and sort', () => {
  assert.equal(
    countActiveShopFilters({
      fit: '',
      size: '',
      maxPrice: 0,
      gsmMin: 0,
      onSale: false,
      sortBy: 'featured',
    }),
    0,
  );

  assert.equal(
    countActiveShopFilters({
      fit: 'Boxy',
      size: 'L',
      maxPrice: 350000,
      gsmMin: 280,
      onSale: true,
      sortBy: 'price_asc',
    }),
    6,
  );

  assert.equal(
    countActiveShopFilters({
      fit: '',
      size: 'M',
      maxPrice: 0,
      gsmMin: 0,
      onSale: false,
      sortBy: 'featured',
    }),
    1,
  );
});

test('formatMobileSummaryCount formats item and quantity summary', () => {
  assert.equal(formatMobileSummaryCount(0, 0), '0 sản phẩm');
  assert.equal(formatMobileSummaryCount(2, 2), '2 mẫu áo');
  assert.equal(formatMobileSummaryCount(5, 2), '5 áo (2 mẫu)');
});

test('resolveStudioShelfTabs hides empty preorder and ootd tabs and returns empty when no products', () => {
  assert.deepEqual(resolveStudioShelfTabs({ dropCount: 0, ootdCount: 0, productCount: 0 }), []);
  assert.deepEqual(
    resolveStudioShelfTabs({ dropCount: 0, ootdCount: 1, productCount: 1 }).map((t) => t.key),
    ['fit'],
  );
  assert.deepEqual(
    resolveStudioShelfTabs({ dropCount: 0, ootdCount: 2, productCount: 2 }).map((t) => t.key),
    ['ootd', 'fit'],
  );
  assert.deepEqual(
    resolveStudioShelfTabs({ dropCount: 1, ootdCount: 2, productCount: 2 }).map((t) => t.key),
    ['preorder', 'ootd', 'fit'],
  );
});

test('resolveActiveStudioShelfTab falls back to first available tab or null', () => {
  assert.equal(resolveActiveStudioShelfTab('preorder', []), null);
  const noDrops = resolveStudioShelfTabs({ dropCount: 0, ootdCount: 2, productCount: 2 });
  assert.equal(resolveActiveStudioShelfTab('preorder', noDrops), 'ootd');
  assert.equal(resolveActiveStudioShelfTab('fit', noDrops), 'fit');
});

test('shouldShowBackToTop only shows after scrolling strictly past 300px', () => {
  assert.equal(shouldShowBackToTop(0), false);
  assert.equal(shouldShowBackToTop(300), false);
  assert.equal(shouldShowBackToTop(301), true);
  assert.equal(shouldShowBackToTop(800), true);
  assert.equal(shouldShowBackToTop(Number.NaN), false);
});

