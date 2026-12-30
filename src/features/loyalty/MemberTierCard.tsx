import React from 'react';
import { Award, Crown, Star } from 'lucide-react';
import type { MemberTierCode, MemberTierSummary } from '../../types';
import { formatVND } from '../../utils/commerce';

interface MemberTierBadgeProps {
  tier: MemberTierCode;
  label?: string;
}

export const MemberTierBadge: React.FC<MemberTierBadgeProps> = ({ tier, label }) => {
  const styles: Record<MemberTierCode, string> = {
    gold: 'border-amber-300 bg-amber-50 text-amber-900',
    silver: 'border-slate-300 bg-slate-100 text-slate-800',
    member: 'border-stone-200 bg-stone-100 text-stone-700',
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${styles[tier]}`}
    >
      {tier === 'gold' ? (
        <Crown className="h-3 w-3 text-amber-600" />
      ) : tier === 'silver' ? (
        <Award className="h-3 w-3 text-slate-600" />
      ) : (
        <Star className="h-3 w-3 text-stone-500" />
      )}
      {label || (tier === 'gold' ? 'Gold' : tier === 'silver' ? 'Silver' : 'Member')}
    </span>
  );
};

interface MemberTierCardProps {
  summary: MemberTierSummary;
}

export const MemberTierCard: React.FC<MemberTierCardProps> = ({ summary }) => {
  return (
    <div
      className="rounded-2xl border border-stone-200 bg-gradient-to-br from-stone-950 via-stone-900 to-stone-800 p-5 text-white shadow-sm"
      data-testid="member-tier-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-400">
            Hạng thành viên SỢI STORE
          </p>
          <div className="mt-1 flex items-center gap-2.5">
            <span className="text-2xl font-black tracking-wide">{summary.label}</span>
            <MemberTierBadge tier={summary.tier} label={summary.label} />
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-stone-400">Điểm tích lũy</div>
          <div className="text-xl font-black font-mono text-amber-300">
            {summary.points.toLocaleString('vi-VN')} điểm
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-white/10 px-3.5 py-2.5 text-xs">
        <div>
          <div className="text-stone-400">Tổng chi tiêu hoàn thành</div>
          <div className="mt-0.5 font-bold text-white">{formatVND(summary.totalSpent)}</div>
        </div>
        <div className="text-right">
          <div className="text-stone-400">Đơn hàng hoàn thành</div>
          <div className="mt-0.5 font-bold text-white">{summary.completedOrders} đơn</div>
        </div>
      </div>

      <div className="mt-4 space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          {summary.nextTierLabel ? (
            <span className="text-stone-300">
              Chi tiêu thêm <strong className="text-white">{formatVND(summary.remainingToNext)}</strong> để lên hạng{' '}
              <strong className="text-amber-300">{summary.nextTierLabel}</strong>
            </span>
          ) : (
            <span className="font-semibold text-amber-300">
              Bạn đang ở hạng cao nhất Gold (≥ 3.000.000₫)
            </span>
          )}
          <span className="font-mono text-[11px] text-stone-300">{summary.progressPct}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full rounded-full bg-amber-400 transition-all duration-300"
            style={{ width: `${summary.progressPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] text-stone-400 pt-0.5">
          <span>Member (0₫)</span>
          <span>Silver (1.000.000₫)</span>
          <span>Gold (3.000.000₫)</span>
        </div>
      </div>
    </div>
  );
};
