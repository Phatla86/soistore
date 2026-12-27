import type { Order, Product } from '../types';
import { getOrderTimestampValue } from './commerce';

export interface UnifiedSlowStockItem {
  productId: string;
  product: Product;
  sku: string;
  name: string;
  stock: number;
  unitCost: number;
  capitalTied: number;
  soldInWindow: number;
  daysWithoutSale: number;
  daysCover: number;
  tier: 'fast' | 'steady' | 'slow';
  suggestedDiscountPct: number;
  recommendedAction: string;
}

export interface UnifiedSlowStockReport {
  items: UnifiedSlowStockItem[];
  slowItems: UnifiedSlowStockItem[];
  fastItems: UnifiedSlowStockItem[];
  totalStockUnits: number;
  totalCapitalTied: number;
  slowStockCapital: number;
  fastCount: number;
  slowCount: number;
  windowDays: number;
}

export interface UnifiedSlowStockOptions {
  nowMs?: number;
  windowDays?: number;
  minStockForSlow?: number;
  slowCoverThresholdDays?: number;
}

export function computeUnifiedSlowStock(
  products: Product[],
  orders: Order[],
  options: UnifiedSlowStockOptions = {},
): UnifiedSlowStockReport {
  const nowMs = options.nowMs ?? Date.now();
  const windowDays = Math.max(7, Math.min(180, Math.floor(options.windowDays ?? 30)));
  const minStockForSlow = Math.max(1, Math.floor(options.minStockForSlow ?? 5));
  const slowCoverThresholdDays = Math.max(windowDays, Math.floor(options.slowCoverThresholdDays ?? 45));
  const cutoffMs = nowMs - windowDays * 86_400_000;

  const soldInWindowByProduct = new Map<string, number>();
  const lastSaleMsByProduct = new Map<string, number>();

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    const ms = getOrderTimestampValue(order);
    const inWindow = ms === 0 || ms >= cutoffMs;
    for (const item of order.items || []) {
      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      if (!item.productId || qty <= 0) continue;
      if (inWindow) {
        soldInWindowByProduct.set(
          item.productId,
          (soldInWindowByProduct.get(item.productId) || 0) + qty,
        );
      }
      if (ms > 0) {
        const prev = lastSaleMsByProduct.get(item.productId) || 0;
        if (ms > prev) lastSaleMsByProduct.set(item.productId, ms);
      }
    }
  }

  let totalStockUnits = 0;
  let totalCapitalTied = 0;
  let slowStockCapital = 0;
  let fastCount = 0;
  let slowCount = 0;

  const items: UnifiedSlowStockItem[] = products
    .filter((p) => p.active !== false)
    .map((p) => {
      const stock = Math.max(0, Math.round(Number(p.stock) || 0));
      const unitCost =
        Number(p.costPrice) > 0
          ? Math.round(Number(p.costPrice))
          : Math.round(Math.max(0, Number(p.price) || 0) * 0.45);
      const capitalTied = stock * unitCost;
      const soldInWindow = soldInWindowByProduct.get(p.id) || 0;
      const dailyRate = soldInWindow / windowDays;
      const daysCover =
        soldInWindow > 0 ? Math.max(1, Math.round(stock / dailyRate)) : stock > 0 ? 999 : 0;

      const lastSaleMs = lastSaleMsByProduct.get(p.id) || 0;
      const daysWithoutSale =
        lastSaleMs > 0
          ? Math.max(0, Math.floor((nowMs - lastSaleMs) / 86_400_000))
          : windowDays + 15;

      let tier: 'fast' | 'steady' | 'slow' = 'steady';
      if (soldInWindow > 0 && daysCover <= 14) {
        tier = 'fast';
        fastCount += 1;
      } else if (
        stock >= minStockForSlow &&
        (soldInWindow === 0 || daysCover >= slowCoverThresholdDays)
      ) {
        tier = 'slow';
        slowCount += 1;
        slowStockCapital += capitalTied;
      }

      const suggestedDiscountPct =
        daysWithoutSale >= 60 || stock >= 25
          ? 25
          : daysWithoutSale >= 45 || stock >= 15
            ? 20
            : 15;

      const recommendedAction =
        tier !== 'slow'
          ? tier === 'fast'
            ? 'Ưu tiên nhập thêm lô sớm'
            : 'Tốc độ bán ổn định'
          : soldInWindow === 0
            ? `Xả Flash Sale -${suggestedDiscountPct}% hoặc ghép combo`
            : `Chạy ưu đãi -${suggestedDiscountPct}% & đẩy mã KOL`;

      totalStockUnits += stock;
      totalCapitalTied += capitalTied;

      return {
        productId: p.id,
        product: p,
        sku: p.sku,
        name: p.name,
        stock,
        unitCost,
        capitalTied,
        soldInWindow,
        daysWithoutSale,
        daysCover,
        tier,
        suggestedDiscountPct,
        recommendedAction,
      };
    })
    .sort((a, b) => {
      const rank = { slow: 0, fast: 1, steady: 2 };
      if (rank[a.tier] !== rank[b.tier]) return rank[a.tier] - rank[b.tier];
      return b.capitalTied - a.capitalTied;
    });

  const slowItems = items.filter((item) => item.tier === 'slow');
  const fastItems = items.filter((item) => item.tier === 'fast');

  return {
    items,
    slowItems,
    fastItems,
    totalStockUnits,
    totalCapitalTied,
    slowStockCapital,
    fastCount,
    slowCount,
    windowDays,
  };
}
