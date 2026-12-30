import { useState } from 'react';
import { Shirt } from 'lucide-react';
import type { Product, SizeOption } from '../types';
import { formatVND, getVariantStock } from '../utils/commerce';

interface PosProductCardProps {
  product: Product;
  colorNames: string[];
  activeColor: string;
  onSelectColor: (colorName: string) => void;
  getCartQty: (size: SizeOption) => number;
  onAddSize: (size: SizeOption) => void;
}

export function PosProductCard({
  product,
  colorNames,
  activeColor,
  onSelectColor,
  getCartQty,
  onAddSize,
}: PosProductCardProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const sizes: SizeOption[] =
    product.sizes && product.sizes.length > 0
      ? (product.sizes as SizeOption[])
      : (['S', 'M', 'L', 'XL'] as SizeOption[]);
  const hasImage = Boolean(product.imageUrl && product.imageUrl.trim()) && !imageFailed;
  const totalOutOfStock = product.stock <= 0;

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-2.5 transition-shadow hover:shadow-sm">
      <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-slate-100">
        {hasImage ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-slate-100 text-slate-400">
            <Shirt className="h-9 w-9 stroke-[1.5]" aria-hidden="true" />
            <span className="text-[10px] font-medium text-slate-400">Chưa có ảnh</span>
          </div>
        )}
        <span
          className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold leading-tight tabular-nums ${
            totalOutOfStock
              ? 'bg-rose-600 text-white'
              : product.stock <= 5
                ? 'bg-amber-600 text-white'
                : 'bg-slate-900/80 text-white'
          }`}
        >
          {totalOutOfStock ? 'Hết' : `Tồn ${product.stock}`}
        </span>
      </div>

      <div className="mt-2.5 flex min-w-0 flex-1 flex-col">
        <h4 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug text-slate-900">
          {product.name}
        </h4>

        <div className="mt-1 flex min-w-0 items-baseline justify-between gap-1.5">
          <span className="shrink-0 font-mono text-sm font-bold text-amber-700 tabular-nums">
            {formatVND(product.price)}
          </span>
          <span className="min-w-0 truncate font-mono text-[10px] text-slate-500">
            {product.sku}
          </span>
        </div>

        {colorNames.length > 1 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {colorNames.slice(0, 4).map((cName) => {
              const selected = activeColor === cName;
              return (
                <button
                  key={cName}
                  type="button"
                  onClick={() => onSelectColor(cName)}
                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                    selected
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-400'
                  }`}
                >
                  {cName}
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-auto pt-2.5">
          <div className="grid grid-cols-4 gap-1.5">
            {sizes.map((size) => {
              const variantStock = getVariantStock(product, activeColor, size);
              const sizeOutOfStock = totalOutOfStock || variantStock <= 0;
              const inCartQty = getCartQty(size);

              return (
                <button
                  key={size}
                  type="button"
                  disabled={sizeOutOfStock}
                  onClick={() => onAddSize(size)}
                  aria-label={
                    sizeOutOfStock
                      ? `${product.name} màu ${activeColor} size ${size} đã hết hàng`
                      : `Thêm ${product.name} màu ${activeColor} size ${size} vào hóa đơn`
                  }
                  className={`relative inline-flex h-9 min-w-0 items-center justify-center rounded-lg border px-1 font-mono text-xs font-bold transition-colors ${
                    sizeOutOfStock
                      ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through opacity-55'
                      : inCartQty > 0
                        ? 'border-slate-900 bg-[#D9FF00] text-slate-900'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-900 hover:bg-slate-100 active:scale-[0.97]'
                  }`}
                >
                  <span className="truncate">{size}</span>
                  {!sizeOutOfStock && inCartQty > 0 && (
                    <span className="absolute -right-1 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-slate-900 px-1 font-mono text-[9px] font-bold leading-none text-white tabular-nums">
                      {inCartQty}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </article>
  );
}
