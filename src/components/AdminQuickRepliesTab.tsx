import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import type { QuickReplyTemplate } from '../types';
import { canAccessAdminSection } from '../utils/commerce';
import {
  buildDefaultQuickReplies,
  MAX_QUICK_REPLIES,
  normalizeShortcut,
  QUICK_REPLY_CATEGORIES,
  resolveQuickReplyText,
  sanitizeQuickReplies,
} from '../utils/quickReplies';

const CATEGORY_LABELS_EN: Record<string, string> = {
  'Tất cả': 'All',
  'Chào hỏi': 'Greeting',
  'Tư vấn size': 'Sizing',
  'Ship & COD': 'Shipping & COD',
  'Đổi trả': 'Returns',
  'Chốt đơn': 'Closing',
  'Khác': 'Other',
};

export function AdminQuickRepliesTab() {
  const { quickReplies, shopInfo, saveQuickReplies, adminRoleTitle, adminAllowedSections, isBootstrapAdmin, notify } = useApp();
  const { tr, language } = useI18n();
  const isStaffOnly = !canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'support', adminAllowedSections);
  const categoryLabel = (cat: string) => (language === 'en' ? CATEGORY_LABELS_EN[cat] || cat : cat);

  const [draft, setDraft] = useState<QuickReplyTemplate[]>(quickReplies);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Tất cả');

  // New template form state
  const [newLabel, setNewLabel] = useState('');
  const [newShortcut, setNewShortcut] = useState('');
  const [newCategory, setNewCategory] = useState<string>(QUICK_REPLY_CATEGORIES[0]);
  const [newText, setNewText] = useState('');

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editShortcut, setEditShortcut] = useState('');
  const [editCategory, setEditCategory] = useState<string>(QUICK_REPLY_CATEGORIES[0]);
  const [editText, setEditText] = useState('');

  useEffect(() => {
    setDraft(quickReplies);
  }, [quickReplies]);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(quickReplies),
    [draft, quickReplies],
  );

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return draft.filter((item) => {
      if (categoryFilter !== 'Tất cả' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.text.toLowerCase().includes(q) ||
        item.shortcut.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [draft, search, categoryFilter]);

  const handleAddTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.length >= MAX_QUICK_REPLIES) {
      notify(tr(`Tối đa ${MAX_QUICK_REPLIES} mẫu tin nhắn nhanh.`, `Maximum ${MAX_QUICK_REPLIES} quick reply templates.`), 'error');
      return;
    }
    const label = newLabel.trim().slice(0, 40);
    const text = newText.trim().slice(0, 500);
    if (!label || !text) {
      notify(tr('Vui lòng nhập cả nhãn ngắn và nội dung tin nhắn.', 'Please enter both a short label and message body.'), 'error');
      return;
    }
    const shortcut = normalizeShortcut(newShortcut);
    if (shortcut && draft.some((item) => item.shortcut === shortcut)) {
      notify(tr(`Lệnh tắt ${shortcut} đã tồn tại, hãy chọn lệnh khác.`, `Shortcut ${shortcut} already exists. Please choose another.`), 'error');
      return;
    }

    const nextItem: QuickReplyTemplate = {
      id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      text,
      category: newCategory,
      shortcut,
    };

    setDraft((prev) => [...prev, nextItem]);
    setNewLabel('');
    setNewShortcut('');
    setNewText('');
    notify(tr('Đã thêm mẫu vào danh sách nháp. Nhớ bấm "Lưu thay đổi" để đồng bộ.', 'Added to drafts. Click "Save Changes" to sync.'), 'info');
  };

  const startEdit = (item: QuickReplyTemplate) => {
    setEditingId(item.id);
    setEditLabel(item.label);
    setEditShortcut(item.shortcut);
    setEditCategory(item.category);
    setEditText(item.text);
  };

  const commitEdit = (id: string) => {
    const label = editLabel.trim().slice(0, 40);
    const text = editText.trim().slice(0, 500);
    if (!label || !text) {
      notify(tr('Nhãn ngắn và nội dung không được để trống.', 'Label and message body are required.'), 'error');
      return;
    }
    const shortcut = normalizeShortcut(editShortcut);
    if (shortcut && draft.some((item) => item.id !== id && item.shortcut === shortcut)) {
      notify(tr(`Lệnh tắt ${shortcut} đang được dùng cho mẫu khác.`, `Shortcut ${shortcut} is already used by another template.`), 'error');
      return;
    }
    setDraft((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, label, text, category: editCategory, shortcut }
          : item,
      ),
    );
    setEditingId(null);
  };

  const moveItem = (id: string, dir: -1 | 1) => {
    setDraft((prev) => {
      const idx = prev.findIndex((x) => x.id === id);
      if (idx < 0) return prev;
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const duplicateItem = (item: QuickReplyTemplate) => {
    if (draft.length >= MAX_QUICK_REPLIES) {
      notify(tr(`Đã đạt giới hạn tối đa ${MAX_QUICK_REPLIES} mẫu.`, `Reached maximum limit of ${MAX_QUICK_REPLIES} templates.`), 'error');
      return;
    }
    const copy: QuickReplyTemplate = {
      ...item,
      id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: `${item.label.slice(0, 32)} ${tr('(Bản sao)', '(Copy)')}`,
      shortcut: '',
    };
    setDraft((prev) => [...prev, copy]);
  };

  const deleteItem = (id: string) => {
    setDraft((prev) => prev.filter((item) => item.id !== id));
    if (editingId === id) setEditingId(null);
  };

  const handleLoadDefaults = () => {
    const defaults = buildDefaultQuickReplies(shopInfo);
    setDraft(defaults);
    setEditingId(null);
    notify(tr('Đã nạp 5 mẫu mặc định theo thông tin shop hiện tại. Bấm "Lưu thay đổi" để áp dụng.', 'Loaded 5 default templates from current shop info. Click "Save Changes" to apply.'), 'info');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const cleaned = sanitizeQuickReplies(draft);
      await saveQuickReplies(cleaned);
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Không thể lưu mẫu tin nhắn nhanh.', 'Could not save quick reply templates.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header action bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-start sm:justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="flex w-full min-w-0 flex-1 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1D4ED8]/10 text-[#1D4ED8] dark:bg-blue-500/15 dark:text-blue-400">
            <Zap className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold text-slate-900 break-words tabular-nums dark:text-zinc-100">
              {isStaffOnly
                ? tr('Danh sách tin nhắn nhanh CSKH', 'Support Quick Replies')
                : tr('Thiết đặt tin nhắn nhanh CSKH', 'Configure Support Quick Replies')}{' '}
              ({draft.length}/{MAX_QUICK_REPLIES})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              {isStaffOnly
                ? tr(
                    'Sao chép câu trả lời mẫu hoặc gõ lệnh tắt / trong khung chat để trả lời khách nhanh.',
                    'Copy a template or type / in chat to reply quickly.',
                  )
                : tr(
                    'Tạo sẵn câu trả lời và lệnh tắt (VD: /size, /ship) để bấm chọn hoặc gõ / ngay trong khung chat hỗ trợ khách.',
                    'Create reusable replies and slash shortcuts (e.g. /size, /ship) for instant use in customer support chat.',
                  )}
            </p>
          </div>
        </div>

        {!isStaffOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadDefaults}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-400 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              {tr('Nạp mẫu mặc định', 'Load Defaults')}
            </button>
            {isDirty && (
              <button
                type="button"
                onClick={() => {
                  setDraft(quickReplies);
                  setEditingId(null);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:border-slate-400 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {tr('Hoàn tác', 'Undo')}
              </button>
            )}
            <button
              type="button"
              disabled={saving || !isDirty}
              onClick={handleSave}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saving
                ? tr('Đang lưu...', 'Saving...')
                : isDirty
                  ? tr('Lưu thay đổi', 'Save Changes')
                  : tr('Đã đồng bộ', 'Synced')}
            </button>
          </div>
        )}
      </div>

      {isStaffOnly && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
          {tr(
            'Tài khoản Nhân viên chỉ được xem và sao chép các mẫu tin nhắn nhanh để hỗ trợ CSKH, không được phép chỉnh sửa hoặc thêm mới.',
            'Staff accounts can view and copy quick reply templates for support, but cannot edit or create new ones.',
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {!isStaffOnly && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 lg:self-start dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-zinc-100">
              <Plus className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              {tr('Thêm mẫu tin nhắn mới', 'Add Quick Reply')}
            </h3>
            <form onSubmit={handleAddTemplate} className="mt-4 space-y-3">
              <div>
                <label htmlFor="qr-new-label" className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  {tr('Nhãn nút bấm *', 'Button Label *')}
                </label>
                <input
                  id="qr-new-label"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  maxLength={40}
                  placeholder={tr('VD: Chốt đơn & Xác nhận', 'e.g. Confirm Order')}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="qr-new-shortcut" className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    {tr('Lệnh tắt (/...)', 'Shortcut (/...)')}
                  </label>
                  <input
                    id="qr-new-shortcut"
                    value={newShortcut}
                    onChange={(e) => setNewShortcut(e.target.value)}
                    maxLength={20}
                    placeholder="/confirm"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>
                <div>
                  <label htmlFor="qr-new-category" className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    {tr('Nhóm chủ đề', 'Category')}
                  </label>
                  <select
                    id="qr-new-category"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  >
                    {QUICK_REPLY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {categoryLabel(cat)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="qr-new-text" className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  {tr('Nội dung gửi khách *', 'Message Content *')}
                </label>
                <textarea
                  id="qr-new-text"
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  rows={4}
                  maxLength={500}
                  placeholder={tr('Nhập nội dung tin nhắn mẫu đầy đủ để hỗ trợ khách nhanh nhất...', 'Enter the full reply message for customer support...')}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
                <p className="mt-1 text-right font-mono text-[10px] text-slate-400 tabular-nums dark:text-zinc-500">{newText.length}/500</p>
              </div>

              <button
                type="submit"
                disabled={draft.length >= MAX_QUICK_REPLIES}
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {tr('Thêm mẫu tin nhắn nhanh', 'Add Quick Reply')}
              </button>
            </form>
          </section>
        )}

        <section className={`space-y-4 ${isStaffOnly ? 'lg:col-span-12' : 'lg:col-span-8'}`}>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-zinc-500" aria-hidden="true" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr('Tìm theo nhãn, nội dung hoặc /lệnh...', 'Search by label, message, or /shortcut...')}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {['Tất cả', ...QUICK_REPLY_CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    categoryFilter === cat
                      ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-400 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100'
                  }`}
                >
                  {categoryLabel(cat)}
                </button>
              ))}
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              {draft.length === 0
                ? tr(
                    'Chưa có mẫu tin nhắn nhanh nào. Bạn có thể tạo mẫu mới bên trái hoặc bấm "Nạp mẫu mặc định".',
                    'No quick replies yet. Create one on the left or click "Load Defaults".',
                  )
                : tr(
                    'Không tìm thấy mẫu nào khớp với từ khóa hoặc nhóm chủ đề đang chọn.',
                    'No templates match the current search or category filter.',
                  )}
            </div>
          ) : (
            <div className="space-y-3">
              {visibleItems.map((item) => {
                const isEditing = editingId === item.id;
                const realIdx = draft.findIndex((x) => x.id === item.id);
                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid gap-2.5 sm:grid-cols-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">{tr('Nhãn ngắn', 'Label')}</label>
                            <input
                              value={editLabel}
                              onChange={(e) => setEditLabel(e.target.value)}
                              maxLength={40}
                              className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">{tr('Lệnh tắt', 'Shortcut')}</label>
                            <input
                              value={editShortcut}
                              onChange={(e) => setEditShortcut(e.target.value)}
                              maxLength={20}
                              placeholder="/size"
                              className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">{tr('Chủ đề', 'Category')}</label>
                            <select
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value)}
                              className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                            >
                              {QUICK_REPLY_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {categoryLabel(cat)}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">{tr('Nội dung trả lời', 'Reply Content')}</label>
                          <textarea
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            rows={3}
                            maxLength={500}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs leading-relaxed text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            {tr('Hủy', 'Cancel')}
                          </button>
                          <button
                            type="button"
                            onClick={() => commitEdit(item.id)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            {tr('Xong', 'Done')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-slate-400 dark:text-zinc-500 tabular-nums">#{realIdx + 1}</span>
                            <h4 className="text-sm font-bold text-slate-900 dark:text-zinc-100">{item.label}</h4>
                            {item.shortcut && (
                              <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-zinc-100 dark:text-zinc-950">
                                {item.shortcut}
                              </span>
                            )}
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                              {categoryLabel(item.category)}
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">{resolveQuickReplyText(item, shopInfo)}</p>
                        </div>

                        {isStaffOnly ? (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard?.writeText(resolveQuickReplyText(item, shopInfo));
                                notify(tr(`Đã sao chép mẫu "${item.label}"`, `Copied template "${item.label}"`), 'success');
                              } catch {
                                notify(tr('Không thể sao chép tự động, vui lòng bôi đen để copy.', 'Could not auto-copy. Please select text manually.'), 'info');
                              }
                            }}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-blue-400 dark:hover:text-blue-400"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            {tr('Sao chép', 'Copy')}
                          </button>
                        ) : (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={realIdx <= 0}
                              onClick={() => moveItem(item.id, -1)}
                              aria-label={tr(`Đưa mẫu ${item.label} lên`, `Move ${item.label} up`)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-slate-400 disabled:opacity-30 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-zinc-500"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={realIdx === draft.length - 1}
                              onClick={() => moveItem(item.id, 1)}
                              aria-label={tr(`Đưa mẫu ${item.label} xuống`, `Move ${item.label} down`)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-slate-400 disabled:opacity-30 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-zinc-500"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              aria-label={tr(`Sửa mẫu ${item.label}`, `Edit ${item.label}`)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-blue-400 dark:hover:text-blue-400"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateItem(item)}
                              aria-label={tr(`Nhân bản mẫu ${item.label}`, `Duplicate ${item.label}`)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-slate-400 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-zinc-500"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteItem(item.id)}
                              aria-label={tr(`Xóa mẫu ${item.label}`, `Delete ${item.label}`)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-red-600 hover:border-red-300 hover:bg-red-50 dark:border-zinc-700 dark:text-rose-400 dark:hover:border-rose-500/40 dark:hover:bg-rose-950/50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
