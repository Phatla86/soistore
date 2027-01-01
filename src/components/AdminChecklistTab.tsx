import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import {
  computeChecklistProgress,
  type AdminChecklistItem,
  type ChecklistCategory,
} from '../utils/features';

const CATEGORY_META: Record<ChecklistCategory, { labelVi: string; labelEn: string; className: string }> = {
  orders: { labelVi: 'Đơn hàng', labelEn: 'Orders', className: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30' },
  inventory: { labelVi: 'Kho hàng', labelEn: 'Inventory', className: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30' },
  support: { labelVi: 'CSKH', labelEn: 'Support', className: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30' },
  finance: { labelVi: 'KOL & Tài chính', labelEn: 'KOL & Finance', className: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30' },
  other: { labelVi: 'Khác', labelEn: 'Other', className: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200' },
};

export function AdminChecklistTab() {
  const {
    adminOrders,
    adminProducts,
    returnRequests,
    getAdminAuthHeaders,
    profile,
    user,
    notify,
  } = useApp();

  const { tr, language } = useI18n();
  const dateLocale = language === 'en' ? 'en-US' : 'vi-VN';

  const [items, setItems] = useState<AdminChecklistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | 'todo' | 'done'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ChecklistCategory>('all');

  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<ChecklistCategory>('orders');
  const [newNote, setNewNote] = useState('');
  const [newRecurring, setNewRecurring] = useState(true);
  const [adding, setAdding] = useState(false);

  const actorName = useMemo(
    () => (profile?.displayName || user?.displayName || user?.email || 'Admin').slice(0, 80),
    [profile?.displayName, user?.displayName, user?.email],
  );

  const loadChecklist = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/admin/checklist', { headers });
      const json = (await resp.json().catch(() => ({}))) as { items?: AdminChecklistItem[]; error?: string };
      if (!resp.ok) throw new Error(json.error || tr('Không thể tải checklist vận hành.', 'Could not load operations checklist.'));
      setItems(Array.isArray(json.items) ? json.items : []);
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi tải checklist vận hành.', 'Error loading operations checklist.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, notify, tr]);

  useEffect(() => {
    void loadChecklist();
  }, [loadChecklist]);

  const progress = useMemo(() => computeChecklistProgress(items), [items]);

  const liveCounts = useMemo(() => {
    const pendingOrders = adminOrders.filter((o) => o.status === 'pending').length;
    const shippingOrders = adminOrders.filter((o) => o.status === 'shipping').length;
    const pendingReturns = returnRequests.filter((r) => r.status === 'pending').length;
    let lowStockVariants = 0;
    for (const p of adminProducts) {
      if (!p.active) continue;
      const entries = Object.entries(p.variantStock || {});
      if (entries.length > 0) {
        for (const [, qty] of entries) {
          if (Number(qty) <= 5) lowStockVariants += 1;
        }
      } else if (Number(p.stock) <= 5) {
        lowStockVariants += 1;
      }
    }
    return { pendingOrders, shippingOrders, pendingReturns, lowStock: lowStockVariants };
  }, [adminOrders, adminProducts, returnRequests]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter === 'todo' && item.completed) return false;
      if (statusFilter === 'done' && !item.completed) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      return true;
    });
  }, [items, statusFilter, categoryFilter]);

  const handleToggle = async (item: AdminChecklistItem) => {
    setBusyId(item.id);
    try {
      const headers = {
        'Content-Type': 'application/json',
        ...(await getAdminAuthHeaders()),
      };
      const resp = await fetch(`/api/admin/checklist/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ completed: !item.completed, actorName }),
      });
      const json = (await resp.json().catch(() => ({}))) as { items?: AdminChecklistItem[]; error?: string };
      if (!resp.ok) throw new Error(json.error || tr('Không thể cập nhật đầu việc.', 'Could not update task.'));
      if (Array.isArray(json.items)) setItems(json.items);
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi cập nhật checklist.', 'Error updating checklist.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) {
      notify(tr('Vui lòng nhập nội dung đầu việc cần kiểm tra.', 'Please enter a checklist task title.'), 'error');
      return;
    }
    setAdding(true);
    try {
      const headers = {
        'Content-Type': 'application/json',
        ...(await getAdminAuthHeaders()),
      };
      const resp = await fetch('/api/admin/checklist', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title,
          category: newCategory,
          note: newNote.trim(),
          recurring: newRecurring,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as { items?: AdminChecklistItem[]; error?: string };
      if (!resp.ok) throw new Error(json.error || tr('Không thể thêm đầu việc.', 'Could not add task.'));
      if (Array.isArray(json.items)) setItems(json.items);
      setNewTitle('');
      setNewNote('');
      notify(tr('Đã thêm đầu việc vào checklist vận hành.', 'Added task to operations checklist.'), 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi thêm đầu việc.', 'Error adding task.'), 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/admin/checklist/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      const json = (await resp.json().catch(() => ({}))) as { items?: AdminChecklistItem[]; error?: string };
      if (!resp.ok) throw new Error(json.error || tr('Không thể xóa đầu việc.', 'Could not delete task.'));
      if (Array.isArray(json.items)) setItems(json.items);
      setConfirmDeleteId(null);
      notify(tr('Đã xóa đầu việc khỏi checklist.', 'Removed task from checklist.'), 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi xóa đầu việc.', 'Error deleting task.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleResetDaily = async () => {
    setResetting(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/admin/checklist/reset', {
        method: 'POST',
        headers,
      });
      const json = (await resp.json().catch(() => ({}))) as { items?: AdminChecklistItem[]; error?: string };
      if (!resp.ok) throw new Error(json.error || tr('Không thể làm mới checklist.', 'Could not reset checklist.'));
      if (Array.isArray(json.items)) setItems(json.items);
      setConfirmReset(false);
      notify(tr('Đã làm mới các đầu việc lặp lại hằng ngày.', 'Reset all daily recurring tasks.'), 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi làm mới checklist.', 'Error resetting checklist.'), 'error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Progress */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex w-full min-w-0 flex-1 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1D4ED8] dark:bg-blue-500/15 dark:text-blue-400">
              <ListChecks className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-lg font-bold text-slate-900 break-words dark:text-zinc-100">
                {tr('Checklist vận hành hàng ngày', 'Daily Operations Checklist')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 break-words dark:text-zinc-400">
                {tr(
                  'Theo dõi đầu việc chốt ca, đối soát đơn giao không thành công, tồn kho và hoa hồng KOL/CTV. Lưu đồng bộ trên máy chủ.',
                  'Track shift handoffs, failed deliveries, stock levels, and affiliate payouts. Synced to the server.',
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadChecklist()}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-400 disabled:opacity-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              {tr('Tải lại', 'Reload')}
            </button>
            {confirmReset ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 dark:border-amber-500/30 dark:bg-amber-500/15">
                <span className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                  {tr('Bỏ tick việc hằng ngày?', 'Uncheck daily tasks?')}
                </span>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => void handleResetDaily()}
                  className="rounded bg-amber-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {resetting ? tr('Đang làm mới...', 'Resetting...') : tr('Xác nhận', 'Confirm')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded px-1.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-zinc-300 dark:hover:text-zinc-100"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:border-zinc-700 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {tr('Làm mới ngày mới', 'Start New Day')}
              </button>
            )}
          </div>
        </div>

        <div className="mt-5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-slate-700 dark:text-zinc-300">
              {tr('Tiến độ hoàn thành:', 'Completion:')}{' '}
              <span className="font-mono text-slate-900 tabular-nums dark:text-zinc-100">{progress.done}/{progress.total}</span>{' '}
              {tr('đầu việc', 'tasks')}
            </span>
            <span className="font-mono text-[#1D4ED8] tabular-nums dark:text-blue-400">{progress.pct}%</span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800 dark:text-zinc-100">
            <div
              className="h-full rounded-full bg-[#1D4ED8] transition-all duration-300 dark:bg-blue-500"
              style={{ width: `${progress.pct}%` }}
            />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-100">
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('Đơn chờ xác nhận', 'Pending orders')}</p>
            <p className="mt-1 font-mono text-xl font-bold text-amber-700 tabular-nums dark:text-amber-400">{liveCounts.pendingOrders}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-100">
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('Đơn đang giao', 'Shipping orders')}</p>
            <p className="mt-1 font-mono text-xl font-bold text-blue-700 tabular-nums dark:text-blue-400">{liveCounts.shippingOrders}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-100">
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('Đổi trả chờ duyệt', 'Pending returns')}</p>
            <p className="mt-1 font-mono text-xl font-bold text-rose-700 tabular-nums dark:text-rose-400">{liveCounts.pendingReturns}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-100">
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('Sản phẩm sắp hết (≤5)', 'Low stock (≤5)')}</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-zinc-100">{liveCounts.lowStock}</p>
          </div>
        </div>
      </div>

      <form onSubmit={(e) => void handleAddItem(e)} className="rounded-xl border border-slate-200 bg-white p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">{tr('Thêm đầu việc mới', 'Add New Task')}</h3>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-12">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder={tr('Ví dụ: Kiểm tra lô áo cotton 280GSM mới nhập...', 'e.g. Inspect new 280GSM cotton shirt batch...')}
            className="h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none sm:col-span-5 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-950"
          />
          <select
            aria-label={tr('Nhóm đầu việc', 'Task category')}
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as ChecklistCategory)}
            className="h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none sm:col-span-2 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:focus:bg-zinc-950"
          >
            {(Object.keys(CATEGORY_META) as ChecklistCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {language === 'en' ? CATEGORY_META[cat].labelEn : CATEGORY_META[cat].labelVi}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder={tr('Ghi chú ngắn (tùy chọn)', 'Short note (optional)')}
            className="h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none sm:col-span-3 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-950"
          />
          <button
            type="submit"
            disabled={adding}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50 sm:col-span-2"
          >
            {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            {tr('Thêm việc', 'Add Task')}
          </button>
        </div>
        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
          <input
            type="checkbox"
            checked={newRecurring}
            onChange={(e) => setNewRecurring(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8] dark:border-zinc-700 dark:bg-zinc-950"
          />
          {tr(
            'Lặp lại mỗi ngày (tự động bỏ tick khi bấm "Làm mới ngày mới")',
            'Repeat daily (auto-unchecked on "Start New Day")',
          )}
        </label>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-zinc-800">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: 'all', label: tr(`Tất cả (${progress.total})`, `All (${progress.total})`) },
              { id: 'todo', label: tr(`Chưa xong (${progress.remaining})`, `Remaining (${progress.remaining})`) },
              { id: 'done', label: tr(`Đã xong (${progress.done})`, `Done (${progress.done})`) },
            ] as const).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors tabular-nums ${
                  statusFilter === f.id
                    ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <select
            aria-label={tr('Lọc theo nhóm', 'Filter by category')}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ChecklistCategory)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-200"
          >
            <option value="all">{tr('Mọi nhóm việc', 'All categories')}</option>
            {(Object.keys(CATEGORY_META) as ChecklistCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {language === 'en' ? CATEGORY_META[cat].labelEn : CATEGORY_META[cat].labelVi}
              </option>
            ))}
          </select>
        </div>

        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500 dark:text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            {tr('Đang tải checklist...', 'Loading checklist...')}
          </div>
        ) : filteredItems.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500 dark:text-zinc-400">
            {tr('Không có đầu việc nào khớp bộ lọc hiện tại.', 'No tasks match the current filters.')}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-zinc-800">
            {filteredItems.map((item) => {
              const cat = CATEGORY_META[item.category] || CATEGORY_META.other;
              const isBusy = busyId === item.id;
              return (
                <li key={item.id} className="flex items-start justify-between gap-3 py-3.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleToggle(item)}
                    className="flex min-w-0 flex-1 items-start gap-3 text-left disabled:opacity-60"
                  >
                    {isBusy ? (
                      <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-[#1D4ED8] dark:text-blue-400" />
                    ) : item.completed ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300 dark:text-zinc-600" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-sm font-semibold ${
                            item.completed ? 'text-slate-400 line-through dark:text-zinc-500' : 'text-slate-900 dark:text-zinc-100'
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${cat.className}`}>
                          {language === 'en' ? cat.labelEn : cat.labelVi}
                        </span>
                        {item.recurring && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-zinc-800 dark:text-zinc-300">
                            {tr('Hằng ngày', 'Daily')}
                          </span>
                        )}
                      </div>
                      {item.note && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">{item.note}</p>
                      )}
                      {item.completed && item.completedAt && (
                        <p className="mt-1 text-[11px] text-emerald-700 tabular-nums dark:text-emerald-400">
                          {tr('Hoàn thành bởi', 'Completed by')} {item.completedBy || tr('Quản trị viên', 'Admin')}{' '}
                          {tr('lúc', 'at')} {new Date(item.completedAt).toLocaleString(dateLocale)}
                        </p>
                      )}
                    </div>
                  </button>

                  {confirmDeleteId === item.id ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDelete(item.id)}
                        className="rounded bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        {tr('Xóa', 'Delete')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      >
                        {tr('Hủy', 'Cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label={tr(`Xóa đầu việc ${item.title}`, `Delete task ${item.title}`)}
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-zinc-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
