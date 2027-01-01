import { useEffect } from 'react';
import { X, ShoppingBag } from 'lucide-react';
import type { Product } from '../types';
import { buildComparisonRows } from '../utils/features';
import { formatVND } from '../utils/commerce';
import { BodyPortal } from './BodyPortal';
import { ProductImage } from './ProductImage';

interface CompareModalProps {
  open: boolean;
  products: Product[];
  onClose: () => void;
  onRemove: (productId: string) => void;
  onAddToCart: (product: Product) => void;
  onOpenDetail: (productId: string) => void;
}

export function CompareModal({
  open,
  products,
  onClose,
  onRemove,
  onAddToCart,
  onOpenDetail,
}: CompareModalProps) {
  useEffect(() => {
    if (!open || products.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, products.length, onClose]);

  if (!open || products.length === 0) return null;
  const rows = buildComparisonRows(products);

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="So sánh sản phẩm"
      onClick={onClose}
    >
      <div
        className="soi-modal-in max-h-[88dvh] w-full max-w-4xl overflow-auto rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-2xl sm:p-6 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-[#E4E4E0] pb-3 dark:border-zinc-800">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#1D4ED8] dark:text-blue-400">
              So sánh chi tiết
            </p>
            <h2 className="font-display text-xl font-bold text-[#141413] dark:text-zinc-50">
              Đối chiếu {products.length} mẫu áo SỢI STORE
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng so sánh"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E4E4E0] text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-500"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-xs">
            <thead>
              <tr>
                <th className="w-32 p-2 align-top text-[#52525B] dark:text-zinc-400">Tiêu chí</th>
                {products.map((p) => (
                  <th key={p.id} className="p-2 align-top">
                    <div className="relative mb-2 aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#F3EFE7] dark:bg-zinc-900">
                      <ProductImage src={p.imageUrl} alt={p.name} className="absolute inset-0 h-full w-full" />
                      <button
                        type="button"
                        onClick={() => onRemove(p.id)}
                        aria-label={`Bỏ ${p.name} khỏi so sánh`}
                        className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/95 text-[#141413] shadow-xs dark:bg-zinc-900/90 dark:text-zinc-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenDetail(p.id);
                      }}
                      className="text-left font-display text-sm font-bold text-[#141413] hover:text-[#1D4ED8] dark:text-zinc-100 dark:hover:text-blue-400"
                    >
                      {p.name}
                    </button>
                    <p className="mt-0.5 font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                      {formatVND(p.price)}
                    </p>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-t border-[#E4E4E0] dark:border-zinc-800">
                  <td className="p-2.5 font-semibold text-[#52525B] dark:text-zinc-400">{row.label}</td>
                  {row.values.map((val, idx) => (
                    <td key={`${row.label}-${idx}`} className="p-2.5 font-medium text-[#141413] dark:text-zinc-200">
                      {val}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-t border-[#E4E4E0] dark:border-zinc-800">
                <td className="p-2.5 font-semibold text-[#52525B] dark:text-zinc-400">Thao tác</td>
                {products.map((p) => (
                  <td key={`act-${p.id}`} className="p-2.5">
                    <button
                      type="button"
                      disabled={p.stock <= 0}
                      onClick={() => onAddToCart(p)}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-40 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      Thêm vào giỏ
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      </div>
    </BodyPortal>
  );
}
