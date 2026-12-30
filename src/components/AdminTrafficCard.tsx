import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, BarChart3, Globe, Percent, RefreshCw, Settings2 } from 'lucide-react';
import type { Order, ShopInfo } from '../types';
import {
  calculateConversionRatePct,
  countTodayOnlineOrders,
  getActiveStorefrontGa4Id,
  getVietnamDateYmd,
  type DailyTrafficReport,
  type TrafficSourceKey,
} from '../utils/analytics';

interface AdminTrafficCardProps {
  orders: Order[];
  shopInfo: ShopInfo;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onOpenShopSettings?: () => void;
}

const SOURCE_DISPLAY: Array<{
  key: TrafficSourceKey;
  label: string;
  barClass: string;
  dotClass: string;
  badgeClass: string;
}> = [
  {
    key: 'tiktok',
    label: 'TikTok',
    barClass: 'bg-slate-900',
    dotClass: 'bg-slate-900',
    badgeClass: 'border-slate-200 bg-slate-50 text-slate-800',
  },
  {
    key: 'facebook',
    label: 'Facebook',
    barClass: 'bg-blue-600',
    dotClass: 'bg-blue-600',
    badgeClass: 'border-blue-200 bg-blue-50 text-blue-800',
  },
  {
    key: 'google',
    label: 'Google',
    barClass: 'bg-emerald-600',
    dotClass: 'bg-emerald-600',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  {
    key: 'kol',
    label: 'KOL',
    barClass: 'bg-amber-500',
    dotClass: 'bg-amber-500',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  {
    key: 'direct',
    label: 'Trực tiếp',
    barClass: 'bg-indigo-600',
    dotClass: 'bg-indigo-600',
    badgeClass: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  },
];

function formatShortDay(dateYmd: string): string {
  const parts = dateYmd.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
  return dateYmd;
}

export function AdminTrafficCard({
  orders,
  shopInfo,
  getAuthHeaders,
  onOpenShopSettings,
}: AdminTrafficCardProps) {
  const [todayYmd, setTodayYmd] = useState<string>(() => getVietnamDateYmd());
  const [report, setReport] = useState<DailyTrafficReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const loadTraffic = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const vnDate = getVietnamDateYmd();
        setTodayYmd(vnDate);
        const headers = await getAuthHeaders();
        const resp = await fetch(`/api/admin/analytics/traffic?date=${encodeURIComponent(vnDate)}`, {
          headers,
        });
        if (resp.ok) {
          const json = (await resp.json()) as {
            ok?: boolean;
            traffic?: DailyTrafficReport;
          };
          if (json?.ok && json.traffic) {
            setReport(json.traffic);
          }
        }
      } catch {
        // Keep previous snapshot when refresh fails transiently
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getAuthHeaders],
  );

  useEffect(() => {
    void loadTraffic(false);
  }, [loadTraffic]);

  const activeDateYmd = report?.today?.dateYmd || report?.dateYmd || todayYmd;
  const totalViews = report?.today?.total ?? report?.total ?? report?.totalViews ?? 0;
  const sourceCounts = report?.today?.sources || report?.sources;
  const last7Days = report?.last7Days || [];
  const total7Days = report?.totals7Days?.total ?? 0;
  const max7DayViews = useMemo(
    () => Math.max(1, ...last7Days.map((d) => d.total ?? d.totalViews ?? 0)),
    [last7Days],
  );

  const todayOnlineOrders = useMemo(
    () => countTodayOnlineOrders(orders, activeDateYmd),
    [orders, activeDateYmd],
  );

  const conversionRatePct = useMemo(
    () => calculateConversionRatePct(todayOnlineOrders, totalViews),
    [todayOnlineOrders, totalViews],
  );

  const safeConversionText = Number.isFinite(conversionRatePct)
    ? `${conversionRatePct.toFixed(1)}%`
    : '0%';

  const activeGaId = useMemo(() => getActiveStorefrontGa4Id(shopInfo), [shopInfo]);

  const displayDateLabel = useMemo(() => {
    const parts = activeDateYmd.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return activeDateYmd;
  }, [activeDateYmd]);

  return (
    <section
      aria-label="Traffic hôm nay và Tỷ lệ chốt đơn"
      className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-5"
    >
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-3.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex w-full min-w-0 flex-1 items-start gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
            <Activity className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-sm font-bold text-slate-900 break-words sm:text-base">
              Traffic hôm nay &middot; Tỷ lệ chốt đơn ({displayDateLabel})
            </h2>
            <p className="text-xs text-slate-500 break-words">
              Chỉ đếm khách truy cập cổng bán hàng <span className="font-mono">/</span> (giờ Việt Nam, lọc bot tự động).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeGaId ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-800">
              <BarChart3 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              GA4: {activeGaId}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
              GA4: Chưa bật
            </span>
          )}
          {onOpenShopSettings && (
            <button
              type="button"
              onClick={onOpenShopSettings}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-slate-400 hover:bg-slate-50"
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
              Cấu hình GA4
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadTraffic(true)}
            disabled={refreshing}
            aria-label="Làm mới số liệu traffic hôm nay"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-slate-400 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            Làm mới
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 lg:col-span-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Traffic hôm nay</span>
            <Globe className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {loading ? '—' : totalViews.toLocaleString('vi-VN')}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            7 ngày gần nhất: {loading ? '—' : total7Days.toLocaleString('vi-VN')} lượt
          </p>
        </div>

        <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/60 p-4 lg:col-span-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-indigo-900">Tỷ lệ chốt đơn (%)</span>
            <Percent className="h-4 w-4 text-indigo-700" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-indigo-950 tabular-nums">
            {loading ? '—' : totalViews === 0 ? '0%' : safeConversionText}
          </p>
          <p className="mt-1 text-xs text-indigo-800/80 tabular-nums">
            {todayOnlineOrders.toLocaleString('vi-VN')} đơn Online / {totalViews.toLocaleString('vi-VN')} lượt
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">Phân bổ nhanh theo nguồn</span>
            <span className="text-[11px] text-slate-400">TikTok &middot; Facebook &middot; Google &middot; KOL &middot; Trực tiếp</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-3.5 gap-y-2.5 sm:grid-cols-5">
            {SOURCE_DISPLAY.map((item) => {
              const count = sourceCounts?.[item.key] ?? 0;
              const pct = totalViews > 0 ? Math.round((count / totalViews) * 100) : 0;
              return (
                <div key={item.key} className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${item.dotClass}`} aria-hidden="true" />
                    <span className="truncate font-medium text-slate-700">{item.label}</span>
                  </div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {loading ? '—' : count.toLocaleString('vi-VN')}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      ({pct}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${item.barClass}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {last7Days.length > 0 && (
        <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-3">
          <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-700">Lượt truy cập 7 ngày gần nhất</span>
            <span className="font-mono text-slate-500 tabular-nums">
              Cao nhất: {Math.max(0, ...last7Days.map((d) => d.total ?? d.totalViews ?? 0)).toLocaleString('vi-VN')} lượt/ngày
            </span>
          </div>
          <div className="grid grid-cols-7 items-end gap-1.5 sm:gap-2.5">
            {last7Days.map((day) => {
              const views = day.total ?? day.totalViews ?? 0;
              const isToday = day.dateYmd === activeDateYmd;
              const barPct = views > 0 ? Math.max(12, Math.round((views / max7DayViews) * 100)) : 4;
              return (
                <div key={day.dateYmd} className="flex min-w-0 flex-col items-center gap-1">
                  <span className="font-mono text-[10px] font-semibold text-slate-600 tabular-nums">
                    {views}
                  </span>
                  <div className="flex h-12 w-full items-end overflow-hidden rounded-md bg-slate-200/70">
                    <div
                      title={`${formatShortDay(day.dateYmd)}: ${views} lượt`}
                      className={`w-full rounded-md transition-all ${isToday ? 'bg-indigo-600' : 'bg-slate-400'}`}
                      style={{ height: `${barPct}%` }}
                    />
                  </div>
                  <span className={`font-mono text-[10px] tabular-nums ${isToday ? 'font-bold text-indigo-700' : 'text-slate-500'}`}>
                    {formatShortDay(day.dateYmd)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
