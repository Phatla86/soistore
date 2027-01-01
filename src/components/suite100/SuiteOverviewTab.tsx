import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Download, Search, ShieldAlert, Sun, Target, Upload } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useI18n } from '../../contexts/LanguageContext';
import { formatVND } from '../../utils/commerce';
import {
  SUITE_100_FEATURES,
  SUITE_CATEGORY_LABELS,
  computeMorningBrief,
  runDataHealthCheck,
  type SuiteCategory,
} from '../../utils/suite100';
import type { SuiteTabProps } from './types';

const SUITE_CATEGORY_LABELS_EN: Record<SuiteCategory, string> = {
  conversion: 'Sales & Conversion',
  community: 'Community & Retention',
  marketing: 'Marketing & Promos',
  warehouse: 'Warehouse & Factory',
  finance: 'Accounting & Finance',
  hr_security: 'HR & Security',
};

export function SuiteOverviewTab({
  state,
  onSaveSettings,
  onToggleFeature,
  onBackupDownload,
  onRestoreFile,
}: SuiteTabProps) {
  const { adminOrders, adminProducts, returnRequests } = useApp();
  const { language, tr } = useI18n();
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | SuiteCategory>('all');
  const [goalDraft, setGoalDraft] = useState(String(state.settings.goalMonthlyRevenue || 250_000_000));
  const [maintMsg, setMaintMsg] = useState(state.settings.maintenanceMessage);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setGoalDraft(String(state.settings.goalMonthlyRevenue || 250_000_000));
    setMaintMsg(state.settings.maintenanceMessage);
  }, [state.settings.goalMonthlyRevenue, state.settings.maintenanceMessage, state.updatedAt]);

  const brief = useMemo(
    () =>
      computeMorningBrief({
        orders: adminOrders,
        products: adminProducts,
        pendingTasks: state.tasks.filter((t) => !t.done).length,
        pendingReturns: returnRequests.filter((r) => r.status === 'pending').length,
      }),
    [adminOrders, adminProducts, state.tasks, returnRequests],
  );

  const health = useMemo(() => runDataHealthCheck(adminProducts, adminOrders), [adminProducts, adminOrders]);

  const currentRevenue = useMemo(
    () => adminOrders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0),
    [adminOrders],
  );
  const goalPct = Math.min(100, Math.round((currentRevenue / Math.max(1, state.settings.goalMonthlyRevenue)) * 100));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SUITE_100_FEATURES.filter((f) => {
      if (catFilter !== 'all' && f.category !== catFilter) return false;
      if (!q) return true;
      return f.title.toLowerCase().includes(q) || f.code.toLowerCase().includes(q) || String(f.num) === q;
    });
  }, [query, catFilter]);

  const enabledCount = SUITE_100_FEATURES.filter((f) => state.enabledFeatures[f.code] !== false).length;
  const categoryLabel = (cat: SuiteCategory) =>
    language === 'en' ? SUITE_CATEGORY_LABELS_EN[cat] : SUITE_CATEGORY_LABELS[cat];

  return (
    <div className="space-y-6">
      {/* #100 Morning Brief + #93 Goal Tracker */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2">
            <Sun className="h-4 w-4 text-amber-500 dark:text-amber-400" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('#100 Tổng hợp sáng hôm nay', '#100 Morning Brief')}
            </h3>
          </div>
          <p className="text-sm font-semibold text-[#1D4ED8] dark:text-blue-400">{brief.headline}</p>
          <ul className="space-y-1.5 text-xs text-slate-700 dark:text-zinc-300">
            {brief.bullets.map((b, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1D4ED8] dark:bg-blue-400" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                {tr('#93 Mục tiêu doanh số tháng', '#93 Monthly Revenue Goal')}
              </h3>
            </div>
            <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">{goalPct}%</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
            <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${goalPct}%` }} />
          </div>
          <p className="text-xs text-slate-600 dark:text-zinc-400">
            {tr('Đã đạt', 'Reached')}{' '}
            <strong className="font-mono text-slate-900 dark:text-zinc-100">{formatVND(currentRevenue)}</strong> /{' '}
            <span className="font-mono">{formatVND(state.settings.goalMonthlyRevenue)}</span>
          </p>
          <div className="flex gap-2">
            <input
              type="number"
              value={goalDraft}
              onChange={(e) => setGoalDraft(e.target.value)}
              className="h-9 flex-1 rounded-lg border border-slate-200 px-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <button
              type="button"
              onClick={() => onSaveSettings({ goalMonthlyRevenue: Math.max(1_000_000, Number(goalDraft) || 250_000_000) })}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {tr('Cập nhật', 'Update')}
            </button>
          </div>
        </div>
      </div>

      {/* #98 Data Health + #94 Maintenance + #97 Backup/Restore */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('#98 Sức khỏe dữ liệu', '#98 Data Health')}
            </h3>
          </div>
          <ul className="space-y-2 text-xs">
            {health.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                {item.severity === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : item.severity === 'error' ? (
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" />
                )}
                <div>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100">{item.title}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#94 Bảo trì thanh toán', '#94 Checkout Maintenance')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {tr(
              'Khi bật, khách vẫn xem mẫu bình thường nhưng thanh toán tạm dừng kèm thông báo kiểm kho.',
              'When enabled, customers can still browse products while checkout is paused with a stock-audit notice.',
            )}
          </p>
          <textarea
            value={maintMsg}
            onChange={(e) => setMaintMsg(e.target.value)}
            rows={2}
            className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onSaveSettings({
                  maintenanceMode: !state.settings.maintenanceMode,
                  maintenanceMessage: maintMsg.trim(),
                })
              }
              className={`h-9 rounded-lg px-3 text-xs font-semibold ${
                state.settings.maintenanceMode
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'bg-slate-900 text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200'
              }`}
            >
              {state.settings.maintenanceMode
                ? tr('Đang BẬT — Tắt bảo trì', 'ACTIVE — Disable Maintenance')
                : tr('Bật chế độ bảo trì', 'Enable Maintenance Mode')}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#97 Sao lưu & Khôi phục', '#97 Backup & Restore')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {tr(
              'Xuất toàn bộ cấu hình & dữ liệu 100 tính năng ra file JSON để lưu trữ hoặc khôi phục nhanh.',
              'Export all 100-Feature Center settings & data to a JSON file for archiving or quick restore.',
            )}
          </p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => void onBackupDownload()}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:border-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-400"
            >
              <Download className="h-3.5 w-3.5" />
              {tr('Tải bản sao lưu JSON', 'Download JSON Backup')}
            </button>
            <input
              ref={restoreInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void onRestoreFile(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              <Upload className="h-3.5 w-3.5" />
              {tr('Khôi phục từ file JSON', 'Restore from JSON File')}
            </button>
          </div>
        </div>
      </div>

      {/* Complete 1-100 Feature Matrix */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">
              {tr(
                `Danh mục bật/tắt 100 tính năng (${enabledCount}/100 đang bật)`,
                `100-Feature Toggle Directory (${enabledCount}/100 active)`,
              )}
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {tr(
                'Tìm theo số thứ tự (#1–#100) hoặc tên để bật/tắt từng tính năng theo thời gian thực.',
                'Search by number (#1–#100) or name to toggle each feature in real time.',
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400 dark:text-zinc-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr('Tìm # hoặc tên...', 'Search # or name...')}
                className="h-8 w-44 rounded-lg border border-slate-200 pl-8 pr-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as 'all' | SuiteCategory)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option value="all">{tr('Tất cả nhóm (100)', 'All groups (100)')}</option>
              {(Object.keys(SUITE_CATEGORY_LABELS) as SuiteCategory[]).map((k) => (
                <option key={k} value={k}>
                  {categoryLabel(k)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((f) => {
            const on = state.enabledFeatures[f.code] !== false;
            return (
              <div
                key={f.code}
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                  on
                    ? 'border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-950/60'
                    : 'border-slate-100 bg-slate-50 opacity-70 dark:border-zinc-800/70 dark:bg-zinc-800/40'
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900 dark:text-zinc-100">
                    <span className="mr-1 font-mono text-[#1D4ED8] dark:text-blue-400">#{f.num}</span>
                    {f.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {categoryLabel(f.category)} ·{' '}
                    {f.surface === 'both'
                      ? tr('Web & Admin', 'Storefront & Admin')
                      : f.surface === 'admin'
                        ? 'Admin'
                        : tr('Cửa hàng', 'Storefront')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onToggleFeature(f.code, !on)}
                  className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    on
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'bg-slate-200 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400'
                  }`}
                >
                  {on ? tr('Bật', 'On') : tr('Tắt', 'Off')}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
