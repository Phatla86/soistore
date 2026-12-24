import test from 'node:test';
import assert from 'node:assert/strict';
import { countActiveShopFilters, formatMobileSummaryCount } from './mobileLayout';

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
