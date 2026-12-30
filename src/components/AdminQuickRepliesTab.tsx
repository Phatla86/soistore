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
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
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

export function AdminQuickRepliesTab() {
  const { quickReplies, shopInfo, saveQuickReplies, adminRoleTitle, adminAllowedSections, isBootstrapAdmin, notify } = useApp();
  const isStaffOnly = !canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'support', adminAllowedSections);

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
      notify(`Tối đa ${MAX_QUICK_REPLIES} mẫu tin nhắn nhanh.`, 'error');
      return;
    }
    const label = newLabel.trim().slice(0, 40);
    const text = newText.trim().slice(0, 500);
    if (!label || !text) {
      notify('Vui lòng nhập cả nhãn ngắn và nội dung tin nhắn.', 'error');
      return;
    }
    const shortcut = normalizeShortcut(newShortcut);
    if (shortcut && draft.some((item) => item.shortcut === shortcut)) {
      notify(`Lệnh tắt ${shortcut} đã tồn tại, hãy chọn lệnh khác.`, 'error');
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
    notify('Đã thêm mẫu vào danh sách nháp. Nhớ bấm "Lưu thay đổi" để đồng bộ.', 'info');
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
      notify('Nhãn ngắn và nội dung không được để trống.', 'error');
      return;
    }
    const shortcut = normalizeShortcut(editShortcut);
    if (shortcut && draft.some((item) => item.id !== id && item.shortcut === shortcut)) {
      notify(`Lệnh tắt ${shortcut} đang được dùng cho mẫu khác.`, 'error');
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
      notify(`Đã đạt giới hạn tối đa ${MAX_QUICK_REPLIES} mẫu.`, 'error');
      return;
    }
    const copy: QuickReplyTemplate = {
      ...item,
      id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: `${item.label.slice(0, 32)} (Bản sao)`,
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
    notify('Đã nạp 5 mẫu mặc định theo thông tin shop hiện tại. Bấm "Lưu thay đổi" để áp dụng.', 'info');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const cleaned = sanitizeQuickReplies(draft);
      await saveQuickReplies(cleaned);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể lưu mẫu tin nhắn nhanh.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header action bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex w-full min-w-0 flex-1 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1D4ED8]/10 text-[#1D4ED8]">
            <Zap className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold text-slate-900 break-words">
              {isStaffOnly ? 'Danh sách tin nhắn nhanh CSKH' : 'Thiết đặt tin nhắn nhanh CSKH'} ({draft.length}/{MAX_QUICK_REPLIES})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isStaffOnly
                ? 'Sao chép câu trả lời mẫu hoặc gõ lệnh tắt / trong khung chat để trả lời khách nhanh.'
                : (
                  <>
                    Tạo sẵn câu trả lời và lệnh tắt (VD: <span className="font-mono font-semibold text-slate-700">/size</span>,{' '}
                    <span className="font-mono font-semibold text-slate-700">/ship</span>) để bấm chọn hoặc gõ{' '}
                    <span className="font-mono font-semibold text-slate-700">/</span> ngay trong khung chat hỗ trợ khách.
                  </>
                )}
            </p>
          </div>
        </div>

        {!isStaffOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadDefaults}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-400"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              Nạp mẫu mặc định
            </button>
            {isDirty && (
              <button
                type="button"
                onClick={() => {
                  setDraft(quickReplies);
                  setEditingId(null);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:border-slate-400"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Hoàn tác
              </button>
            )}
            <button
              type="button"
              disabled={saving || !isDirty}
              onClick={handleSave}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Đang lưu...' : isDirty ? 'Lưu thay đổi' : 'Đã đồng bộ'}
            </button>
          </div>
        )}
      </div>

      {isStaffOnly && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
          Tài khoản Nhân viên chỉ được xem và sao chép các mẫu tin nhắn nhanh để hỗ trợ CSKH, không được phép chỉnh sửa hoặc thêm mới.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Create new template panel */}
        {!isStaffOnly && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 lg:self-start">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Plus className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              Thêm mẫu tin nhắn mới
            </h3>
          <form onSubmit={handleAddTemplate} className="mt-4 space-y-3">
            <div>
              <label htmlFor="qr-new-label" className="block text-xs font-semibold text-slate-700">
                Nhãn nút bấm *
              </label>
              <input
                id="qr-new-label"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                maxLength={40}
                placeholder="VD: Chốt đơn & Xác nhận"
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="qr-new-shortcut" className="block text-xs font-semibold text-slate-700">
                  Lệnh tắt (/...)
                </label>
                <input
                  id="qr-new-shortcut"
                  value={newShortcut}
                  onChange={(e) => setNewShortcut(e.target.value)}
                  maxLength={20}
                  placeholder="/chot"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="qr-new-category" className="block text-xs font-semibold text-slate-700">
                  Nhóm chủ đề
                </label>
                <select
                  id="qr-new-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
                >
                  {QUICK_REPLY_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="qr-new-text" className="block text-xs font-semibold text-slate-700">
                Nội dung gửi khách *
              </label>
              <textarea
                id="qr-new-text"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                rows={4}
                maxLength={500}
                placeholder="Nhập nội dung tin nhắn mẫu đầy đủ để hỗ trợ khách nhanh nhất..."
                className="mt-1 w-full rounded-lg border border-slate-200 p-3 text-xs leading-relaxed focus:border-[#1D4ED8] focus:outline-none"
              />
              <p className="mt-1 text-right font-mono text-[10px] text-slate-400">{newText.length}/500</p>
            </div>

            <button
              type="submit"
              disabled={draft.length >= MAX_QUICK_REPLIES}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-40"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Thêm mẫu tin nhắn nhanh
            </button>
            </form>
          </section>
        )}

        {/* Template list + search + filter */}
        <section className={`space-y-4 ${isStaffOnly ? 'lg:col-span-12' : 'lg:col-span-8'}`}>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo nhãn, nội dung hoặc /lệnh..."
                className="h-9 w-full rounded-lg border border-slate-200 pr-3 pl-9 text-xs focus:border-[#1D4ED8] focus:outline-none"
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
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-400'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
              {draft.length === 0
                ? 'Chưa có mẫu tin nhắn nhanh nào. Bạn có thể tạo mẫu mới bên trái hoặc bấm "Nạp mẫu mặc định".'
                : 'Không tìm thấy mẫu nào khớp với từ khóa hoặc nhóm chủ đề đang chọn.'}
            </div>
          ) : (
            <div className="space-y-3">
              {visibleItems.map((item) => {
                const isEditing = editingId === item.id;
                const realIdx = draft.findIndex((x) => x.id === item.id);
                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300"
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid gap-2.5 sm:grid-cols-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">Nhãn ngắn</label>
                            <input
                              value={editLabel}
                              onChange={(e) => setEditLabel(e.target.value)}
                              maxLength={40}
                              className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">Lệnh tắt</label>
                            <input
                              value={editShortcut}
                              onChange={(e) => setEditShortcut(e.target.value)}
                              maxLength={20}
                              placeholder="/size"
                              className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">Chủ đề</label>
                            <select
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value)}
                              className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
                            >
                              {QUICK_REPLY_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">Nội dung trả lời</label>
                          <textarea
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            rows={3}
                            maxLength={500}
                            className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-xs leading-relaxed focus:border-[#1D4ED8] focus:outline-none"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            Hủy
                          </button>
                          <button
                            type="button"
                            onClick={() => commitEdit(item.id)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Xong
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-slate-400">#{realIdx + 1}</span>
                            <h4 className="text-sm font-bold text-slate-900">{item.label}</h4>
                            {item.shortcut && (
                              <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                {item.shortcut}
                              </span>
                            )}
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              {item.category}
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-slate-600">{resolveQuickReplyText(item, shopInfo)}</p>
                        </div>

                        {isStaffOnly ? (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard?.writeText(resolveQuickReplyText(item, shopInfo));
                                notify(`Đã sao chép mẫu "${item.label}"`, 'success');
                              } catch {
                                notify('Không thể sao chép tự động, vui lòng bôi đen để copy.', 'info');
                              }
                            }}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Sao chép
                          </button>
                        ) : (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={realIdx <= 0}
                              onClick={() => moveItem(item.id, -1)}
                              aria-label={`Đưa mẫu ${item.label} lên`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-slate-400 disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={realIdx === draft.length - 1}
                              onClick={() => moveItem(item.id, 1)}
                              aria-label={`Đưa mẫu ${item.label} xuống`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-slate-400 disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              aria-label={`Sửa mẫu ${item.label}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateItem(item)}
                              aria-label={`Nhân bản mẫu ${item.label}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-slate-400"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteItem(item.id)}
                              aria-label={`Xóa mẫu ${item.label}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-red-600 hover:border-red-300 hover:bg-red-50"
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
