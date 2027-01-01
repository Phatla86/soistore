import type { Product } from '../types';
import { computeComboDiscount, localizeComboLabel } from './commerce';
import type { AppLanguage } from './localeDetection';

export function extractWishlistCodeFromSearch(search: string): string {
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
    const raw = (params.get('wishlist') || '').trim().toUpperCase();
    if (!raw || !/^[A-Z0-9_-]{3,32}$/.test(raw)) return '';
    return raw;
  } catch {
    return '';
  }
}

export function resolveSharedWishlistProducts(
  productIds: string[],
  products: Product[],
): Product[] {
  if (!Array.isArray(productIds) || productIds.length === 0) return [];
  const byId = new Map(products.filter((p) => p.active).map((p) => [p.id, p]));
  const seen = new Set<string>();
  const resolved: Product[] = [];
  for (const id of productIds) {
    const clean = String(id || '').trim();
    if (!clean || seen.has(clean)) continue;
    const prod = byId.get(clean);
    if (prod) {
      seen.add(clean);
      resolved.push(prod);
    }
  }
  return resolved;
}

export interface ProductOrderOptimizerInput {
  unitPrice: number;
  qty: number;
  maxQty: number;
  freeShipThreshold: number;
  shippingFee: number;
  combo2DiscountPct?: number;
  combo3DiscountPct?: number;
  wholesale5DiscountPct?: number;
  wholesale10DiscountPct?: number;
  wholesale20DiscountPct?: number;
  lang?: AppLanguage;
}

export interface ProductOrderOptimizerResult {
  rawSubtotal: number;
  comboDiscount: number;
  comboLabel: string;
  subtotalAfterCombo: number;
  qualifiesFreeShip: boolean;
  freeshipGap: number;
  nextTargetQty: number | null;
  nextTargetLabel: string | null;
  nextTargetExtraCost: number;
  nextTargetSavings: number;
}

export function computeProductOrderOptimizer(
  input: ProductOrderOptimizerInput,
): ProductOrderOptimizerResult {
  const lang: AppLanguage = input.lang === 'en' ? 'en' : 'vi';
  const unitPrice = Math.max(0, Math.round(Number(input.unitPrice) || 0));
  const qty = Math.max(1, Math.floor(Number(input.qty) || 1));
  const maxQty = Math.max(1, Math.floor(Number(input.maxQty) || 1));
  const freeShipThreshold = Math.max(0, Math.round(Number(input.freeShipThreshold) || 0));
  const pricing = {
    combo2DiscountPct: input.combo2DiscountPct,
    combo3DiscountPct: input.combo3DiscountPct,
    wholesale5DiscountPct: input.wholesale5DiscountPct,
    wholesale10DiscountPct: input.wholesale10DiscountPct,
    wholesale20DiscountPct: input.wholesale20DiscountPct,
  };

  const rawSubtotal = unitPrice * qty;
  const combo = computeComboDiscount([{ price: unitPrice, quantity: qty }], pricing);
  const subtotalAfterCombo = Math.max(0, rawSubtotal - combo.discount);
  const qualifiesFreeShip = freeShipThreshold <= 0 || rawSubtotal >= freeShipThreshold;
  const freeshipGap = qualifiesFreeShip ? 0 : Math.max(0, freeShipThreshold - rawSubtotal);

  // Suggest the next realistic quantity milestone (2 -> 3 -> 5 -> 10) within stock cap
  const milestones = [2, 3, 5, 10];
  let nextTargetQty: number | null = null;
  let nextTargetLabel: string | null = null;
  let nextTargetSavings = 0;

  for (const m of milestones) {
    if (m <= qty || m > maxQty) continue;
    const futureCombo = computeComboDiscount([{ price: unitPrice, quantity: m }], pricing);
    const futureWillFreeShip = freeShipThreshold > 0 && !qualifiesFreeShip && unitPrice * m >= freeShipThreshold;
    if (futureCombo.discount > combo.discount || futureWillFreeShip) {
      nextTargetQty = m;
      const parts: string[] = [];
      if (futureCombo.label) parts.push(localizeComboLabel(futureCombo.label, lang));
      if (futureWillFreeShip) parts.push(lang === 'en' ? 'Free Shipping' : 'Freeship');
      nextTargetLabel = parts.join(' + ');
      nextTargetSavings =
        futureCombo.discount + (futureWillFreeShip ? Math.max(0, Math.round(input.shippingFee || 0)) : 0);
      break;
    }
  }

  const nextTargetExtraCost = nextTargetQty
    ? Math.max(0, nextTargetQty - qty) * unitPrice
    : 0;

  return {
    rawSubtotal,
    comboDiscount: combo.discount,
    comboLabel: localizeComboLabel(combo.label, lang),
    subtotalAfterCombo,
    qualifiesFreeShip,
    freeshipGap,
    nextTargetQty,
    nextTargetLabel,
    nextTargetExtraCost,
    nextTargetSavings,
  };
}

export type StorefrontVibeId = 'all' | 'street' | 'campus' | 'cafe' | 'babytee';

export const STOREFRONT_VIBES: Array<{
  id: StorefrontVibeId;
  label: string;
  caption: string;
}> = [
  { id: 'all', label: 'Tất cả Drop', caption: 'Full 250–280GSM' },
  { id: 'street', label: 'Skate / Street', caption: 'Boxy · Oversize' },
  { id: 'campus', label: 'Đi học / Daily', caption: 'Unisex tối giản' },
  { id: 'cafe', label: 'Cafe cuối tuần', caption: 'Heavyweight sạch' },
  { id: 'babytee', label: 'Baby Tee / Nữ', caption: 'Ôm phom tôn dáng' },
];

export function matchesStorefrontVibe(product: Product, vibe: StorefrontVibeId): boolean {
  if (vibe === 'all') return true;
  const text = `${product.name} ${product.fit} ${product.material} ${product.description}`.toLowerCase();
  if (vibe === 'street') {
    return (
      text.includes('boxy') ||
      text.includes('oversize') ||
      text.includes('280') ||
      text.includes('heavy') ||
      product.category === 'unisex'
    );
  }
  if (vibe === 'campus') {
    return (
      text.includes('regular') ||
      text.includes('relaxed') ||
      text.includes('cơ bản') ||
      text.includes('unisex') ||
      product.category === 'men'
    );
  }
  if (vibe === 'cafe') {
    return (
      text.includes('pocket') ||
      text.includes('heavy') ||
      text.includes('wash') ||
      text.includes('supima') ||
      product.featured
    );
  }
  if (vibe === 'babytee') {
    return product.category === 'women' || text.includes('baby') || text.includes('ôm');
  }
  return true;
}

