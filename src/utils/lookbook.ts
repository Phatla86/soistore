import type { Category, Product, SizeOption } from '../types';
import { computeComboDiscount, type ShopPricingConfig } from './commerce';

export type LookbookImageKey = 'urban_minimal' | 'office_smart' | 'weekend_relax';

export interface LookbookHotspot {
  id: string;
  label: string;
  xPct: number;
  yPct: number;
  preferredCategory?: Category;
  preferredIndex: number;
  defaultColorHint: string;
  defaultSize: SizeOption;
  stylingNote: string;
}

export interface LookbookSet {
  id: string;
  title: string;
  subtitle: string;
  occasion: string;
  imageKey: LookbookImageKey;
  hotspots: LookbookHotspot[];
}

export interface ResolvedLookbookItem {
  hotspot: LookbookHotspot;
  product: Product;
  color: string;
  size: SizeOption;
}

export const LOOKBOOK_SETS: LookbookSet[] = [
  {
    id: 'look-urban',
    title: 'Urban Concrete',
    subtitle: 'Phom Boxy 280GSM phối quần tây ống đứng tối giản',
    occasion: 'Streetwear · Cuối tuần',
    imageKey: 'urban_minimal',
    hotspots: [
      {
        id: 'hs-urban-tee',
        label: 'Áo chính',
        xPct: 48,
        yPct: 28,
        preferredCategory: 'unisex',
        preferredIndex: 0,
        defaultColorHint: 'Đen',
        defaultSize: 'L',
        stylingNote: 'Cổ bo dày dặn đứng phom, dễ sơ vin hoặc thả ngoài',
      },
      {
        id: 'hs-urban-layer',
        label: 'Áo phối',
        xPct: 55,
        yPct: 62,
        preferredCategory: 'women',
        preferredIndex: 1,
        defaultColorHint: 'Xám',
        defaultSize: 'M',
        stylingNote: 'Combo 2 áo đổi màu mặc xoay vòng cả tuần',
      },
    ],
  },
  {
    id: 'look-office',
    title: 'Smart Studio',
    subtitle: 'Cotton chải kỹ trắng sữa phối cùng blazer công sở',
    occasion: 'Đi làm · Gặp đối tác',
    imageKey: 'office_smart',
    hotspots: [
      {
        id: 'hs-office-tee',
        label: 'Layer Blazer',
        xPct: 62,
        yPct: 29,
        preferredCategory: 'men',
        preferredIndex: 0,
        defaultColorHint: 'Trắng',
        defaultSize: 'L',
        stylingNote: 'Mặt vải mịn không xù lông, giữ cổ tròn gọn dưới ve áo blazer',
      },
      {
        id: 'hs-office-spare',
        label: 'Áo dự phòng',
        xPct: 44,
        yPct: 60,
        preferredCategory: 'unisex',
        preferredIndex: 2,
        defaultColorHint: 'Be',
        defaultSize: 'M',
        stylingNote: 'Ghép set 2 áo đi làm nhận ngay ưu đãi Combo',
      },
    ],
  },
  {
    id: 'look-weekend',
    title: 'Terrace Relax',
    subtitle: 'Tông Navy sâu kết hợp quần khaki ống rộng thoáng nhẹ',
    occasion: 'Du lịch · Cà phê sáng',
    imageKey: 'weekend_relax',
    hotspots: [
      {
        id: 'hs-weekend-tee',
        label: 'Áo Navy',
        xPct: 50,
        yPct: 27,
        preferredCategory: 'women',
        preferredIndex: 0,
        defaultColorHint: 'Xanh',
        defaultSize: 'M',
        stylingNote: 'Thấm hút mồ hôi tốt, giữ màu bền sau nhiều lần giặt',
      },
      {
        id: 'hs-weekend-pair',
        label: 'Áo cặp đôi',
        xPct: 60,
        yPct: 58,
        preferredCategory: 'unisex',
        preferredIndex: 1,
        defaultColorHint: 'Trắng',
        defaultSize: 'L',
        stylingNote: 'Phối cặp đôi hoặc mua kèm nhận chiết khấu Combo tự động',
      },
    ],
  },
];

export function resolveLookbookItems(
  look: LookbookSet,
  products: Product[],
): ResolvedLookbookItem[] {
  const active = products.filter((p) => p.active !== false && p.stock > 0);
  const pool = active.length > 0 ? active : products.filter((p) => p.active !== false);
  if (pool.length === 0) return [];

  const usedIds = new Set<string>();

  return look.hotspots.map((hotspot) => {
    const catMatches = hotspot.preferredCategory
      ? pool.filter((p) => p.category === hotspot.preferredCategory && !usedIds.has(p.id))
      : [];
    const fallbackUnused = pool.filter((p) => !usedIds.has(p.id));
    const candidates = catMatches.length > 0 ? catMatches : fallbackUnused.length > 0 ? fallbackUnused : pool;
    const product = candidates[hotspot.preferredIndex % candidates.length] || pool[0];
    usedIds.add(product.id);

    const hintLower = hotspot.defaultColorHint.toLowerCase();
    const matchedColor =
      product.colors.find((c) => c.name.toLowerCase().includes(hintLower))?.name ||
      product.colors[0]?.name ||
      'Mặc định';

    const matchedSize = product.sizes.includes(hotspot.defaultSize)
      ? hotspot.defaultSize
      : product.sizes[Math.min(1, Math.max(0, product.sizes.length - 1))] || 'M';

    return {
      hotspot,
      product,
      color: matchedColor,
      size: matchedSize,
    };
  });
}

export function calculateLookbookSetPricing(
  items: Array<{ product: Product }>,
  pricing?: ShopPricingConfig,
): {
  rawTotal: number;
  discount: number;
  finalTotal: number;
  label: string;
} {
  const lineItems = items.map((item) => ({ price: item.product.price, quantity: 1 }));
  const rawTotal = lineItems.reduce((sum, l) => sum + l.price, 0);
  const tier = computeComboDiscount(lineItems, pricing);
  return {
    rawTotal,
    discount: tier.discount,
    finalTotal: Math.max(0, rawTotal - tier.discount),
    label: tier.label,
  };
}
