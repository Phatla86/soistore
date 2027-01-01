import type { Product, Voucher } from '../../src/types';
import {
  getAdminFirestore,
  getCollectionDoc,
  isFirestoreConnected,
  normalizeFirestoreData,
} from '../repositories/firestoreRepository';
import { resolvePersonalVoucher } from './affiliateService';

export interface CartPricingInputItem {
  productId?: string;
  price: number;
  costPrice?: number;
  quantity: number;
}

export interface AuthoritativePricingResult<T extends CartPricingInputItem> {
  ok: boolean;
  items: T[];
  error?: string;
}

/**
 * Resolves authoritative unit prices from Firestore `products` catalog whenever connected,
 * preventing client-side price tampering in checkout & payment session creation.
 */
export async function resolveAuthoritativeCartItems<T extends CartPricingInputItem>(
  items: T[],
): Promise<AuthoritativePricingResult<T>> {
  if (!isFirestoreConnected()) {
    return { ok: true, items };
  }

  const uniqueProductIds = Array.from(
    new Set(
      items
        .map((it) => (typeof it.productId === 'string' ? it.productId.trim() : ''))
        .filter((id) => id.length > 0 && id !== 'item'),
    ),
  );

  if (uniqueProductIds.length === 0) {
    return { ok: true, items };
  }

  const productMap = new Map<string, Product>();
  const fetches = await Promise.allSettled(
    uniqueProductIds.map(async (pid) => {
      const doc = await getCollectionDoc<Product>('products', pid);
      if (doc) productMap.set(pid, doc);
    }),
  );
  void fetches;

  const resolved: T[] = [];
  for (const item of items) {
    const pid = typeof item.productId === 'string' ? item.productId.trim() : '';
    const catalogProd = pid ? productMap.get(pid) : undefined;
    if (catalogProd) {
      if (catalogProd.active === false) {
        return {
          ok: false,
          items: [],
          error: `Sản phẩm "${catalogProd.name || pid}" hiện đã ngừng kinh doanh.`,
        };
      }
      const catalogPrice = Math.max(1000, Math.round(Number(catalogProd.price) || item.price));
      const catalogCost =
        typeof catalogProd.costPrice === 'number' && Number.isFinite(catalogProd.costPrice) && catalogProd.costPrice >= 0
          ? Math.round(catalogProd.costPrice)
          : item.costPrice;
      resolved.push({
        ...item,
        price: catalogPrice,
        ...(catalogCost !== undefined ? { costPrice: catalogCost } : {}),
      });
    } else {
      resolved.push(item);
    }
  }

  return { ok: true, items: resolved };
}

/**
 * Resolves a voucher strictly from authoritative server sources (personal redemptions
 * or Firestore `vouchers` collection). Never trusts client-fabricated discount values
 * when Firestore is connected.
 */
export async function resolveAuthoritativeVoucher(
  rawVoucher: Voucher | { code?: unknown } | null | undefined,
): Promise<Voucher | null> {
  if (!rawVoucher || typeof rawVoucher !== 'object') return null;
  const code = typeof rawVoucher.code === 'string' ? rawVoucher.code.trim().toUpperCase().slice(0, 40) : '';
  if (!code) return null;

  // 1. Authoritative server-issued personal / loyalty / birthday voucher
  const personal = resolvePersonalVoucher(code);
  if (personal) return personal;

  // 2. Authoritative Firestore `vouchers` catalog
  const db = getAdminFirestore();
  if (db && isFirestoreConnected()) {
    try {
      const byId = await getCollectionDoc<Voucher>('vouchers', code);
      if (byId && byId.code) return byId;

      const snap = await db.collection('vouchers').where('code', '==', code).limit(1).get();
      if (!snap.empty) {
        const docSnap = snap.docs[0];
        const data = normalizeFirestoreData<Voucher>(docSnap.data());
        return { ...data, id: data.id || docSnap.id };
      }
      // Firestore is connected and voucher code does not exist -> reject forged client voucher
      return null;
    } catch {
      return null;
    }
  }

  return null;
}
