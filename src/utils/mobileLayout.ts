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

export type StudioShelfTab = 'preorder' | 'ootd' | 'fit';

export interface StudioShelfTabItem {
  key: StudioShelfTab;
  label: string;
}

export function resolveStudioShelfTabs(counts: {
  dropCount: number;
  ootdCount: number;
  productCount: number;
}): StudioShelfTabItem[] {
  const tabs: StudioShelfTabItem[] = [];
  if (counts.dropCount > 0) {
    tabs.push({ key: 'preorder', label: 'Đợt Drop Sắp Ra' });
  }
  if (counts.ootdCount >= 2) {
    tabs.push({ key: 'ootd', label: 'Cộng đồng OOTD' });
  }
  if (counts.productCount > 0) {
    tabs.push({ key: 'fit', label: 'Chọn Fit & Đặt Nhóm' });
  }
  return tabs;
}

export function resolveActiveStudioShelfTab(
  current: StudioShelfTab,
  tabs: StudioShelfTabItem[],
): StudioShelfTab | null {
  if (tabs.length === 0) return null;
  return tabs.some((t) => t.key === current) ? current : tabs[0].key;
}

export const BACK_TO_TOP_SCROLL_THRESHOLD = 300;

export function shouldShowBackToTop(scrollY: number): boolean {
  return Number.isFinite(scrollY) && scrollY > BACK_TO_TOP_SCROLL_THRESHOLD;
}

