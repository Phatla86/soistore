import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Download, Search, ShieldAlert, Sun, Target, Upload } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { formatVND } from '../../utils/commerce';
import {
  SUITE_100_FEATURES,
  SUITE_CATEGORY_LABELS,
  computeMorningBrief,
  runDataHealthCheck,
  type SuiteCategory,
} from '../../utils/suite100';
import type { SuiteTabProps } from './types';

export function SuiteOverviewTab({
  state,
  onSaveSettings,
  onToggleFeature,
  onBackupDownload,
  onRestoreFile,
}: SuiteTabProps) {
  const { adminOrders, adminProducts, returnRequests } = useApp();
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

  return (
    <div className="space-y-6">
      {/* #100 Morning Brief + #93 Goal Tracker */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sun className="h-4 w-4 text-amber-500" />
            <h3 className="font-display text-sm font-bold text-slate-900">
              #100 Tổng hợp sáng hôm nay
            </h3>
          </div>
          <p className="text-sm font-semibold text-[#1D4ED8]">{brief.headline}</p>
          <ul className="space-y-1.5 text-xs text-slate-700">
            {brief.bullets.map((b, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1D4ED8]" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-emerald-600" />
              <h3 className="font-display text-sm font-bold text-slate-900">
                #93 Mục tiêu doanh số tháng
              </h3>
            </div>
            <span className="font-mono text-xs font-bold text-emerald-700">{goalPct}%</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${goalPct}%` }} />
          </div>
          <p className="text-xs text-slate-600">
            Đã đạt <strong className="font-mono text-slate-900">{formatVND(currentRevenue)}</strong> /{' '}
            <span className="font-mono">{formatVND(state.settings.goalMonthlyRevenue)}</span>
          </p>
          <div className="flex gap-2">
            <input
              type="number"
              value={goalDraft}
              onChange={(e) => setGoalDraft(e.target.value)}
              className="h-9 flex-1 rounded-lg border border-slate-200 px-3 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => onSaveSettings({ goalMonthlyRevenue: Math.max(1_000_000, Number(goalDraft) || 250_000_000) })}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              Cập nhật
            </button>
          </div>
        </div>
      </div>

      {/* #98 Data Health + #94 Maintenance + #97 Backup/Restore */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#1D4ED8]" />
            <h3 className="font-display text-sm font-bold text-slate-900">#98 Sức khỏe dữ liệu</h3>
          </div>
          <ul className="space-y-2 text-xs">
            {health.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                {item.severity === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                ) : item.severity === 'error' ? (
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                )}
                <div>
                  <p className="font-semibold text-slate-900">{item.title}</p>
                  <p className="text-[11px] text-slate-500">{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">#94 Bảo trì thanh toán</h3>
          <p className="text-xs text-slate-500">
            Khi bật, khách vẫn xem mẫu bình thường nhưng thanh toán tạm dừng kèm thông báo kiểm kho.
          </p>
          <textarea
            value={maintMsg}
            onChange={(e) => setMaintMsg(e.target.value)}
            rows={2}
            className="w-full rounded-lg border border-slate-200 p-2 text-xs"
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
              className={`h-9 rounded-lg px-3 text-xs font-semibold text-white ${
                state.settings.maintenanceMode ? 'bg-rose-600 hover:bg-rose-700' : 'bg-slate-900 hover:bg-[#1D4ED8]'
              }`}
            >
              {state.settings.maintenanceMode ? 'Đang BẬT — Tắt bảo trì' : 'Bật chế độ bảo trì'}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">#97 Sao lưu & Khôi phục</h3>
          <p className="text-xs text-slate-500">
            Xuất toàn bộ cấu hình & dữ liệu 100 tính năng ra file JSON để lưu trữ hoặc khôi phục nhanh 1 chạm.
          </p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => void onBackupDownload()}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:border-slate-900"
            >
              <Download className="h-3.5 w-3.5" />
              Tải bản sao lưu JSON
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
              Khôi phục từ file JSON
            </button>
          </div>
        </div>
      </div>

      {/* Complete 1-100 Feature Matrix */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Danh mục bật/tắt 100 tính năng ({enabledCount}/100 đang bật)
            </h3>
            <p className="text-xs text-slate-500">
              Tìm theo số thứ tự (#1–#100) hoặc tên để bật/tắt từng tính năng theo thời gian thực.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm # hoặc tên..."
                className="h-8 w-44 rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as 'all' | SuiteCategory)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
            >
              <option value="all">Tất cả nhóm (100)</option>
              {(Object.keys(SUITE_CATEGORY_LABELS) as SuiteCategory[]).map((k) => (
                <option key={k} value={k}>
                  {SUITE_CATEGORY_LABELS[k]}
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
                  on ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50 opacity-70'
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">
                    <span className="mr-1 font-mono text-[#1D4ED8]">#{f.num}</span>
                    {f.title}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {SUITE_CATEGORY_LABELS[f.category]} · {f.surface === 'both' ? 'Web & Admin' : f.surface === 'admin' ? 'Admin' : 'Cửa hàng'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onToggleFeature(f.code, !on)}
                  className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    on ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {on ? 'Bật' : 'Tắt'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
