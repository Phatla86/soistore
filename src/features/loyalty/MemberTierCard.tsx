import React from 'react';
import { Award, Crown, Star } from 'lucide-react';
import type { MemberTierCode, MemberTierSummary } from '../../types';
import { useBranding } from '../../contexts/BrandingContext';
import { useI18n } from '../../contexts/LanguageContext';
import { formatVND } from '../../utils/commerce';

interface MemberTierBadgeProps {
  tier: MemberTierCode;
  label?: string;
}

export const MemberTierBadge: React.FC<MemberTierBadgeProps> = ({ tier, label }) => {
  const { t } = useI18n();
  const styles: Record<MemberTierCode, string> = {
    gold: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200',
    silver: 'border-slate-300 bg-slate-100 text-slate-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200',
    member: 'border-stone-200 bg-stone-100 text-stone-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200',
  };

  const defaultLabel =
    tier === 'gold'
      ? t('loyalty.tierGold')
      : tier === 'silver'
        ? t('loyalty.tierSilver')
        : t('loyalty.tierMember');

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${styles[tier]}`}
    >
      {tier === 'gold' ? (
        <Crown className="h-3 w-3 text-amber-600 dark:text-amber-400" strokeWidth={1.5} />
      ) : tier === 'silver' ? (
        <Award className="h-3 w-3 text-slate-600 dark:text-zinc-300" strokeWidth={1.5} />
      ) : (
        <Star className="h-3 w-3 text-stone-500 dark:text-zinc-400" strokeWidth={1.5} />
      )}
      {label || defaultLabel}
    </span>
  );
};

interface MemberTierCardProps {
  summary: MemberTierSummary;
}

export const MemberTierCard: React.FC<MemberTierCardProps> = ({ summary }) => {
  const { branding } = useBranding();
  const { language, t } = useI18n();
  const displayBrand = (branding.brandName || 'SỢI STORE').trim();
  const tierLabel =
    summary.tier === 'gold'
      ? t('loyalty.tierGold')
      : summary.tier === 'silver'
        ? t('loyalty.tierSilver')
        : t('loyalty.tierMember');
  const localeCode = language === 'vi' ? 'vi-VN' : 'en-US';

  return (
    <div
      className="rounded-2xl border border-stone-200 bg-gradient-to-br from-stone-950 via-stone-900 to-stone-800 p-5 text-white shadow-sm dark:border-zinc-700"
      data-testid="member-tier-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-400">
            {t('loyalty.memberCard')} · {displayBrand}
          </p>
          <div className="mt-1 flex items-center gap-2.5">
            <span className="text-2xl font-black tracking-wide">{tierLabel}</span>
            <MemberTierBadge tier={summary.tier} label={tierLabel} />
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-stone-400">{t('loyalty.points')}</div>
          <div className="text-xl font-black font-mono text-amber-300 tabular-nums">
            {summary.points.toLocaleString(localeCode)} {t('header.pointsUnit')}
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-white/10 px-3.5 py-2.5 text-xs">
        <div>
          <div className="text-stone-400">{t('loyalty.totalSpent')}</div>
          <div className="mt-0.5 font-bold text-white tabular-nums">{formatVND(summary.totalSpent)}</div>
        </div>
        <div className="text-right">
          <div className="text-stone-400">
            {language === 'vi' ? 'Đơn hàng hoàn thành' : 'Completed Orders'}
          </div>
          <div className="mt-0.5 font-bold text-white tabular-nums">
            {summary.completedOrders} {language === 'vi' ? 'đơn' : 'orders'}
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          {summary.nextTierLabel ? (
            <span className="text-stone-300">
              {language === 'vi' ? (
                <>
                  Chi tiêu thêm <strong className="text-white tabular-nums">{formatVND(summary.remainingToNext)}</strong> để lên hạng{' '}
                  <strong className="text-amber-300">{summary.nextTierLabel}</strong>
                </>
              ) : (
                <>
                  Spend <strong className="text-white tabular-nums">{formatVND(summary.remainingToNext)}</strong> more to reach{' '}
                  <strong className="text-amber-300">{summary.nextTierLabel}</strong>
                </>
              )}
            </span>
          ) : (
            <span className="font-semibold text-amber-300">
              {language === 'vi'
                ? 'Bạn đang ở hạng cao nhất Gold (≥ 3.000.000₫)'
                : 'You have reached the highest tier: Gold (≥ 3,000,000₫)'}
            </span>
          )}
          <span className="font-mono text-[11px] text-stone-300 tabular-nums">{summary.progressPct}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full rounded-full bg-amber-400 transition-all duration-300"
            style={{ width: `${summary.progressPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between pt-0.5 text-[10px] text-stone-400 tabular-nums">
          <span>{t('loyalty.tierMember')} (0₫)</span>
          <span>{t('loyalty.tierSilver')} (1.000.000₫)</span>
          <span>{t('loyalty.tierGold')} (3.000.000₫)</span>
        </div>
      </div>
    </div>
  );
};
