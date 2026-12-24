export interface ShopFilterSnapshot {
  fit: string;
  size: string;
  maxPrice: number;
  gsmMin: number;
  onSale: boolean;
  sortBy: 'featured' | 'price_asc' | 'price_desc' | 'rating';
}

export function countActiveShopFilters(filters: ShopFilterSnapshot): number {
  let count = 0;
  if (filters.fit) count += 1;
  if (filters.size) count += 1;
  if (filters.maxPrice > 0) count += 1;
  if (filters.gsmMin > 0) count += 1;
  if (filters.onSale) count += 1;
  if (filters.sortBy !== 'featured') count += 1;
  return count;
}

export function formatMobileSummaryCount(totalQty: number, itemCount: number): string {
  if (totalQty <= 0) return '0 sản phẩm';
  if (totalQty === itemCount) return `${itemCount} mẫu áo`;
  return `${totalQty} áo (${itemCount} mẫu)`;
}
