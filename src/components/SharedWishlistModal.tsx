import { useEffect, useMemo, useState } from 'react';
import { Heart, Loader2, ShoppingBag, Tag, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import { formatVND, getVariantStock } from '../utils/commerce';
import { resolveSharedWishlistProducts } from '../utils/essentialOps';
import type { SizeOption } from '../types';
import { BodyPortal } from './BodyPortal';
import { ProductImage } from './ProductImage';

interface SharedWishlistModalProps {
  code: string;
  onClose: () => void;
  onOpenProduct: (productId: string) => void;
}

interface SharedWishlistResponse {
  wishlist?: {
    id: string;
    code: string;
    ownerName: string;
    productIds: string[];
    createdAt: string;
  };
  error?: string;
}

export function SharedWishlistModal({ code, onClose, onOpenProduct }: SharedWishlistModalProps) {
  const { language, t } = useI18n();
  const isEn = language === 'en';
  const { products, wishlistIds, toggleWishlist, addToCart, notify } = useApp();
  const [loading, setLoading] = useState(false);
  const [ownerName, setOwnerName] = useState(isEn ? 'A Friend' : 'Bạn bè');
  const [productIds, setProductIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [pickedSizes, setPickedSizes] = useState<Record<string, SizeOption>>({});
  const [addingAll, setAddingAll] = useState(false);

  useEffect(() => {
    if (!code) return;
    let active = true;
    setLoading(true);
    setError('');
    void fetch(`/api/suite/wishlist/${encodeURIComponent(code)}`)
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as SharedWishlistResponse;
        if (!active) return;
        if (!r.ok || !j.wishlist) {
          setError(
            j.error ||
              (isEn
                ? 'Shared wishlist not found.'
                : 'Không tìm thấy danh sách yêu thích được chia sẻ.'),
          );
          setProductIds([]);
          return;
        }
        setOwnerName(j.wishlist.ownerName || (isEn ? 'A Friend' : 'Bạn bè'));
        setProductIds(Array.isArray(j.wishlist.productIds) ? j.wishlist.productIds : []);
      })
      .catch(() => {
        if (active) {
          setError(
            isEn
              ? 'Could not load shared wishlist right now.'
              : 'Không thể tải danh sách Wishlist lúc này.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code, isEn]);

  useEffect(() => {
    if (!code) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [code, onClose]);

  const resolvedProducts = useMemo(
    () => resolveSharedWishlistProducts(productIds, products),
    [productIds, products],
  );

  if (!code) return null;

  const handleAddSingle = async (productId: string) => {
    const prod = resolvedProducts.find((p) => p.id === productId);
    if (!prod) return;
    const color = prod.colors[0]?.name || 'Mặc định';
    const size = pickedSizes[prod.id] || prod.sizes[1] || prod.sizes[0] || 'M';
    if (getVariantStock(prod, color, size) <= 0) {
      notify(
        isEn
          ? `Size ${size} for ${prod.name} is currently out of stock.`
          : `Size ${size} mẫu ${prod.name} hiện tạm hết hàng.`,
        'error',
      );
      return;
    }
    await addToCart(prod, size, color, 1, prod.colors[0]?.imageUrl || prod.imageUrl);
  };

  const handleAddAllToCart = async () => {
    if (resolvedProducts.length === 0) return;
    setAddingAll(true);
    let added = 0;
    try {
      for (const prod of resolvedProducts) {
        const color = prod.colors[0]?.name || 'Mặc định';
        const size = pickedSizes[prod.id] || prod.sizes[1] || prod.sizes[0] || 'M';
        if (getVariantStock(prod, color, size) <= 0) continue;
        await addToCart(prod, size, color, 1, prod.colors[0]?.imageUrl || prod.imageUrl);
        added += 1;
      }
      if (added > 0) {
        notify(isEn ? 'Added to bag.' : 'Đã thêm vào giỏ hàng.', 'success', 2000);
        onClose();
      } else {
        notify(
          isEn
            ? 'Selected sizes are currently out of stock. Please pick another size.'
            : 'Các size đang chọn hiện đã hết hàng, vui lòng đổi size khác.',
          'info',
        );
      }
    } finally {
      setAddingAll(false);
    }
  };

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-label={isEn ? 'Shared Wishlist' : 'Wishlist được chia sẻ'}
        onClick={onClose}
      >
        <div
          className="soi-modal-in flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E3DDD2] bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#E4E4E0] px-5 py-4 dark:border-zinc-800">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400">
                <Heart className="h-4 w-4 fill-rose-500" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-[#141413] dark:text-zinc-50">
                  {isEn ? `${ownerName}'s Wishlist` : `Wishlist của ${ownerName}`}
                </h2>
                <p className="font-mono text-[11px] text-[#52525B] dark:text-zinc-400">
                  {isEn ? `Share code: ${code}` : `Mã chia sẻ: ${code}`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close shared wishlist' : 'Đóng Wishlist chia sẻ'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E4E4E0] text-[#52525B] hover:bg-[#F7F7F5] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {loading || (productIds.length > 0 && products.length === 0) ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#52525B] dark:text-zinc-400">
                <Loader2 className="h-4 w-4 animate-spin text-[#1D4ED8] dark:text-blue-400" />
                {isEn ? 'Loading items...' : 'Đang tải danh sách sản phẩm...'}
              </div>
            ) : error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-center text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            ) : resolvedProducts.length === 0 ? (
              <div className="rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-6 text-center text-xs text-[#52525B] dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-400">
                {isEn
                  ? 'No active products are currently in this wishlist.'
                  : 'Danh sách này hiện chưa có sản phẩm đang mở bán.'}
              </div>
            ) : (
              <div className="space-y-3">
                {resolvedProducts.map((prod) => {
                  const chosenSize = pickedSizes[prod.id] || prod.sizes[1] || prod.sizes[0] || 'M';
                  const color = prod.colors[0]?.name || 'Mặc định';
                  const inStock = getVariantStock(prod, color, chosenSize) > 0;
                  const isLiked = wishlistIds.includes(prod.id);
                  return (
                    <article
                      key={prod.id}
                      className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] p-3 dark:border-zinc-800 dark:bg-[#18181B]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onOpenProduct(prod.id);
                          onClose();
                        }}
                        className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[#E4E4E0] bg-white dark:border-zinc-700 dark:bg-zinc-900"
                      >
                        <ProductImage src={prod.imageUrl} alt={prod.name} className="h-full w-full" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => {
                            onOpenProduct(prod.id);
                            onClose();
                          }}
                          className="truncate text-left font-display text-sm font-bold text-[#141413] hover:text-[#1D4ED8] dark:text-zinc-100 dark:hover:text-blue-400"
                        >
                          {prod.name}
                        </button>
                        <p className="mt-0.5 text-[11px] text-[#52525B] dark:text-zinc-400">
                          {prod.material} · <strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{formatVND(prod.price, language)}</strong>
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <select
                            aria-label={isEn ? `Select size for ${prod.name}` : `Chọn size cho ${prod.name}`}
                            value={chosenSize}
                            onChange={(e) =>
                              setPickedSizes((prev) => ({ ...prev, [prod.id]: e.target.value as SizeOption }))
                            }
                            className="h-8 rounded-lg border border-[#E4E4E0] bg-white px-2 font-mono text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                          >
                            {prod.sizes.map((s) => (
                              <option key={s} value={s}>
                                Size {s}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => toggleWishlist(prod.id)}
                            aria-label={isEn ? `Save ${prod.name} to wishlist` : `Lưu ${prod.name} vào yêu thích`}
                            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold ${
                              isLiked
                                ? 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400'
                                : 'border-[#E4E4E0] bg-white text-[#52525B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                            }`}
                          >
                            <Heart className={`h-3 w-3 ${isLiked ? 'fill-rose-500' : ''}`} />
                            {isLiked ? (isEn ? 'Saved' : 'Đã lưu') : isEn ? 'Save' : 'Lưu lại'}
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!inStock}
                        onClick={() => void handleAddSingle(prod.id)}
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-40 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                      >
                        <ShoppingBag className="h-3.5 w-3.5" />
                        {inStock ? t('product.addToCart') : isEn ? 'Sold out' : 'Hết size'}
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {resolvedProducts.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4E0] bg-[#FAF8F4] px-5 py-3.5 dark:border-zinc-800 dark:bg-[#18181B]">
              <p className="flex items-center gap-1.5 text-xs text-[#52525B] dark:text-zinc-400">
                <Tag className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                {isEn
                  ? 'Bundle 2+ tees to automatically unlock Combo savings!'
                  : 'Gộp từ 2 áo để tự động hưởng ưu đãi Combo!'}
              </p>
              <button
                type="button"
                disabled={addingAll}
                onClick={() => void handleAddAllToCart()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                {addingAll
                  ? isEn
                    ? 'Adding...'
                    : 'Đang thêm...'
                  : isEn
                    ? `Add All (${resolvedProducts.length}) to Bag`
                    : `Thêm tất cả (${resolvedProducts.length}) vào giỏ`}
              </button>
            </div>
          )}
        </div>
      </div>
    </BodyPortal>
  );
}
