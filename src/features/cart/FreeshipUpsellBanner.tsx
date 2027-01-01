import React from 'react';
import { CheckCircle2, Tag, Truck } from 'lucide-react';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useI18n } from '../../contexts/LanguageContext';
import { FREESHIP_THRESHOLD_VND } from '../../utils/commerce';

interface FreeshipUpsellBannerProps {
  subtotal: number;
  totalQty: number;
  freeShipThreshold: number;
  combo2DiscountPct: number;
  comboDiscount: number;
  comboTierLabel?: string;
}

export const FreeshipUpsellBanner: React.FC<FreeshipUpsellBannerProps> = ({
  subtotal,
  totalQty,
  freeShipThreshold,
  combo2DiscountPct,
  comboDiscount,
  comboTierLabel,
}) => {
  const { language, t } = useI18n();
  const { formatPrice } = useCurrency();
  const threshold = Math.max(100000, Math.round(freeShipThreshold || FREESHIP_THRESHOLD_VND));
  const remainingForFreeShip = Math.max(0, threshold - subtotal);
  const progressPct = Math.min(100, Math.round((subtotal / threshold) * 100));
  const unlockedFreeShip = remainingForFreeShip === 0 && subtotal > 0;
  const comboPct = Math.max(0, Math.round(combo2DiscountPct ?? 5));
  const showComboLine = comboDiscount > 0 || comboPct > 0;

  return (
    <div className="space-y-2.5" data-testid="freeship-upsell-banner">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex min-w-0 items-center gap-1.5 text-[#141414] dark:text-[#FAFAFA]">
            {unlockedFreeShip ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Truck className="h-3.5 w-3.5 shrink-0 text-[#66625C] dark:text-[#A1A1AA]" strokeWidth={1.5} aria-hidden="true" />
            )}
            {unlockedFreeShip ? (
              <span className="font-medium text-emerald-800 dark:text-emerald-400">
                {t('cart.freeshipUnlocked')}
              </span>
            ) : (
              <span className="text-[#4B4843] dark:text-[#D4D4D8]">
                {language === 'vi' ? (
                  <>
                    Thêm <strong className="font-mono font-semibold text-[#141414] tabular-nums dark:text-[#FAFAFA]">{formatPrice(remainingForFreeShip)}</strong> để miễn phí vận chuyển
                  </>
                ) : (
                  <>
                    Add <strong className="font-mono font-semibold text-[#141414] tabular-nums dark:text-[#FAFAFA]">{formatPrice(remainingForFreeShip)}</strong> for free shipping
                  </>
                )}
              </span>
            )}
          </div>
          <span className="shrink-0 font-mono text-[11px] font-medium text-[#66625C] tabular-nums dark:text-[#A1A1AA]">{progressPct}%</span>
        </div>

        <div className="h-[3px] w-full overflow-hidden rounded-full bg-black/10 dark:bg-zinc-800">
          <div
            className={`h-full transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              unlockedFreeShip ? 'bg-emerald-700 dark:bg-emerald-500' : 'bg-[#141414] dark:bg-[#FAFAFA]'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {showComboLine && (
        <div className="flex items-center gap-2 text-[11px] text-[#66625C] dark:text-[#A1A1AA]">
          <Tag
            className={`h-3.5 w-3.5 shrink-0 ${comboDiscount > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#8C5A3C] dark:text-amber-400'}`}
            strokeWidth={1.5}
            aria-hidden="true"
          />
          {comboDiscount > 0 ? (
            <span className="text-[#141414] dark:text-[#FAFAFA]">
              {(() => {
                const resolvedTierLabel =
                  comboTierLabel ||
                  (totalQty >= 3
                    ? language === 'vi'
                      ? 'Combo từ 3 áo'
                      : '3+ Tee Combo'
                    : language === 'vi'
                      ? 'Combo 2 áo'
                      : '2-Tee Combo');
                return language === 'vi'
                  ? `${resolvedTierLabel} đang áp dụng · Tiết kiệm `
                  : `${resolvedTierLabel} applied · Saved `;
              })()}
              <strong className="font-mono font-semibold tabular-nums dark:text-emerald-400">
                {formatPrice(comboDiscount)}
              </strong>
            </span>
          ) : (
            <span>
              {language === 'vi' ? (
                <>
                  Mua từ 2 áo tự động giảm thêm <strong className="font-semibold text-[#141414] tabular-nums dark:text-[#FAFAFA]">{comboPct}%</strong> tại giỏ hàng
                </>
              ) : (
                <>
                  Buy 2+ tees to automatically save <strong className="font-semibold text-[#141414] tabular-nums dark:text-[#FAFAFA]">{comboPct}%</strong> in bag
                </>
              )}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
