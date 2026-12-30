import React from 'react';
import { CheckCircle2, Sparkles, Truck } from 'lucide-react';
import { formatVND } from '../../utils/commerce';

interface FreeshipUpsellBannerProps {
  subtotal: number;
  totalQty: number;
  freeShipThreshold: number;
  combo2DiscountPct: number;
  comboDiscount: number;
}

export const FreeshipUpsellBanner: React.FC<FreeshipUpsellBannerProps> = ({
  subtotal,
  totalQty,
  freeShipThreshold,
  combo2DiscountPct,
  comboDiscount,
}) => {
  const threshold = Math.max(100000, Math.round(freeShipThreshold || 499000));
  const remainingForFreeShip = Math.max(0, threshold - subtotal);
  const progressPct = Math.min(100, Math.round((subtotal / threshold) * 100));
  const unlockedFreeShip = remainingForFreeShip === 0 && subtotal > 0;
  const comboPct = Math.max(1, Math.round(combo2DiscountPct || 10));

  return (
    <div className="space-y-2.5" data-testid="freeship-upsell-banner">
      <div className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-medium text-stone-800">
            {unlockedFreeShip ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Truck className="h-4 w-4 shrink-0 text-stone-700" />
            )}
            {unlockedFreeShip ? (
              <span className="text-emerald-700 font-semibold">
                Đã đạt Freeship toàn quốc (đơn từ {formatVND(threshold)})
              </span>
            ) : (
              <span>
                Mua thêm <strong className="text-stone-950">{formatVND(remainingForFreeShip)}</strong> để được{' '}
                <strong className="text-emerald-700">Freeship</strong>
              </span>
            )}
          </div>
          <span className="shrink-0 font-mono text-[11px] font-semibold text-stone-500">{progressPct}%</span>
        </div>

        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-200">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              unlockedFreeShip ? 'bg-emerald-600' : 'bg-stone-900'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      <div
        className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
          totalQty >= 2
            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
            : 'border-amber-200 bg-amber-50/70 text-amber-950'
        }`}
      >
        <div className="flex items-center gap-2">
          <Sparkles className={`h-4 w-4 shrink-0 ${totalQty >= 2 ? 'text-emerald-600' : 'text-amber-600'}`} />
          {totalQty >= 2 ? (
            <span>
              <strong>Combo {totalQty} áo</strong> đang áp dụng — Tiết kiệm thêm{' '}
              <strong>{comboDiscount > 0 ? formatVND(comboDiscount) : `${comboPct}%`}</strong>
            </span>
          ) : (
            <span>
              Gợi ý tiết kiệm: <strong>Mua từ 2 áo giảm thêm {comboPct}%</strong> tự động tại giỏ hàng
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
