import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  CloudUpload,
  ExternalLink,
  ImagePlus,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Tag,
  Trash2,
  Undo2,
} from 'lucide-react';
import heroCampaignImg from '../assets/images/hero_tshirt_campaign_1797908455941.jpg';
import { emitHomepageContentUpdated } from '../hooks/useHomepageContent';
import {
  buildPublicDriveImageUrl,
  connectGoogleDrive,
  DEFAULT_DRIVE_FOLDER_NAME,
  DriveAuthError,
  findOrCreateShirtFolder,
  formatDriveAuthError,
  loadDrivePreferences,
  preloadGoogleDriveGis,
  saveDrivePreferences,
  slugifyVietnameseFilename,
  uploadImageDataUrlToDrive,
} from '../lib/googleDrive';
import { useI18n } from '../contexts/LanguageContext';
import type { Product } from '../types';
import {
  cloneHomepageContent,
  DEFAULT_HOMEPAGE_CONTENT,
  sanitizeHomepageContent,
  validateHomepageContentUrls,
  type HomepageContentConfig,
  type PerkSecondaryLinkTarget,
} from '../utils/homepageContent';

interface AdminHomepageCmsTabProps {
  products: Product[];
  getAuthHeaders: () => Promise<Record<string, string>>;
  onOpenVouchers: () => void;
  notify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type AccordionKey = 'marquee' | 'hero' | 'commitments' | 'perk' | 'filter';

const INPUT_CLASS =
  'mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-base text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-950';
const TEXTAREA_CLASS =
  'mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-base text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-950';
const LABEL_CLASS = 'block text-xs font-semibold text-slate-700 dark:text-zinc-300';

const PERK_TARGET_OPTIONS: Array<{ value: PerkSecondaryLinkTarget; labelVi: string; labelEn: string }> = [
  { value: 'wheel', labelVi: 'Mở Vòng quay may mắn', labelEn: 'Open Lucky Wheel' },
  { value: 'mystery', labelVi: 'Mở Hộp bí ẩn', labelEn: 'Open Mystery Box' },
  { value: 'bundle', labelVi: 'Mở Phối Combo 2–3 áo', labelEn: 'Open 2–3 Tee Bundle Builder' },
  { value: 'print', labelVi: 'Mở Studio thiết kế áo in riêng', labelEn: 'Open Custom Print Studio' },
  { value: 'shop', labelVi: 'Chuyển tới danh mục Bộ sưu tập', labelEn: 'Jump to Collection Catalog' },
  { value: 'url', labelVi: 'Liên kết tùy chỉnh (https:// hoặc /...)', labelEn: 'Custom URL (https:// or /...)' },
];

async function readFileAsOptimizedDataUrl(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Không đọc được dữ liệu ảnh.'));
    };
    reader.onerror = () => reject(new Error('Không đọc được tệp ảnh đã chọn.'));
    reader.readAsDataURL(file);
  });

  if (file.size <= 1_200_000) return rawDataUrl;

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxWidth = 1600;
      const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
      const width = Math.max(1, Math.round(img.width * ratio));
      const height = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

function serializeConfig(config: HomepageContentConfig): string {
  const { updatedAt: _u, updatedBy: _b, ...comparable } = config;
  return JSON.stringify(comparable);
}

export function AdminHomepageCmsTab({
  products,
  getAuthHeaders,
  onOpenVouchers,
  notify,
}: AdminHomepageCmsTabProps) {
  const { tr } = useI18n();
  const [baseline, setBaseline] = useState<HomepageContentConfig>(() =>
    cloneHomepageContent(DEFAULT_HOMEPAGE_CONTENT),
  );
  const [draft, setDraft] = useState<HomepageContentConfig>(() =>
    cloneHomepageContent(DEFAULT_HOMEPAGE_CONTENT),
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingHero, setUploadingHero] = useState(false);
  const [heroPreviewFailed, setHeroPreviewFailed] = useState(false);
  const [driveReconnectNeeded, setDriveReconnectNeeded] = useState(false);
  const [newMarqueeText, setNewMarqueeText] = useState('');
  const [openSections, setOpenSections] = useState<Record<AccordionKey, boolean>>({
    marquee: true,
    hero: true,
    commitments: false,
    perk: false,
    filter: false,
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadContent = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/homepage-content', { cache: 'no-store' });
      if (resp.ok) {
        const json = (await resp.json()) as {
          ok?: boolean;
          content?: HomepageContentConfig;
        };
        if (json?.ok && json.content) {
          const clean = sanitizeHomepageContent(json.content);
          setBaseline(clean);
          setDraft(cloneHomepageContent(clean));
          setHeroPreviewFailed(false);
        }
      }
    } catch {
      notify(tr('Đang hiển thị nội dung mặc định do không kết nối được máy chủ.', 'Showing default content due to server connection issue.'), 'info');
    } finally {
      setLoading(false);
    }
  }, [notify, tr]);

  useEffect(() => {
    void loadContent();
    preloadGoogleDriveGis();
  }, [loadContent]);

  const isDirty = useMemo(
    () => serializeConfig(draft) !== serializeConfig(baseline),
    [draft, baseline],
  );

  const toggleSection = (key: AccordionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = async () => {
    const urlError = validateHomepageContentUrls(draft);
    if (urlError) {
      notify(urlError, 'error');
      return;
    }

    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/admin/homepage-content', {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(draft),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        content?: HomepageContentConfig;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.content) {
        throw new Error(data.error || tr('Không thể lưu nội dung trang chủ.', 'Unable to save homepage content.'));
      }
      const saved = sanitizeHomepageContent(data.content);
      setBaseline(saved);
      setDraft(cloneHomepageContent(saved));
      emitHomepageContentUpdated(saved);
      notify(tr('Đã lưu và áp dụng ngay nội dung mới cho trang chủ /.', 'Saved and published new homepage content immediately.'), 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi khi lưu nội dung trang chủ.', 'Error saving homepage content.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUndo = () => {
    setDraft(cloneHomepageContent(baseline));
    setHeroPreviewFailed(false);
    notify(tr('Đã hoàn tác về bản lưu gần nhất.', 'Reverted to last saved version.'), 'info');
  };

  const handleResetDefaults = () => {
    setDraft(cloneHomepageContent(DEFAULT_HOMEPAGE_CONTENT));
    setHeroPreviewFailed(false);
    notify(tr('Đã nạp lại nội dung mặc định vào biểu mẫu. Nhấn "Lưu thay đổi" để áp dụng.', 'Default content loaded into form. Click "Save Changes" to apply.'), 'info');
  };

  const handleDriveUpload = async (file: File, forcePrompt = false) => {
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      notify(tr('Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.', 'Only JPG, PNG, or WebP images are supported.'), 'error');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      notify(tr('Dung lượng ảnh tối đa là 10MB.', 'Maximum image file size is 10MB.'), 'error');
      return;
    }

    setUploadingHero(true);
    setDriveReconnectNeeded(false);
    try {
      const dataUrl = await readFileAsOptimizedDataUrl(file);
      const { accessToken } = await connectGoogleDrive({ forcePrompt });
      const prefs = loadDrivePreferences();
      const folderName = prefs.folderName || DEFAULT_DRIVE_FOLDER_NAME;
      const folder = prefs.cachedFolder?.id
        ? prefs.cachedFolder
        : await findOrCreateShirtFolder(accessToken, folderName);
      saveDrivePreferences({ ...prefs, folderName, cachedFolder: folder });

      const baseName = slugifyVietnameseFilename(file.name.replace(/\.[^.]+$/, '') || 'hero-banner');
      const ext = file.type.includes('png') ? 'png' : file.type.includes('webp') ? 'webp' : 'jpg';
      const uploaded = await uploadImageDataUrlToDrive(accessToken, {
        dataUrl,
        fileName: `hero-${baseName}-${Date.now()}.${ext}`,
        folderId: folder.id,
        makePublic: true,
      });
      if (!uploaded.id) {
        throw new Error(tr('Google Drive không trả về mã tệp ảnh.', 'Google Drive did not return an image file ID.'));
      }
      const publicUrl = buildPublicDriveImageUrl(uploaded.id);
      setDraft((prev) => ({
        ...prev,
        hero: { ...prev.hero, backgroundImageUrl: publicUrl },
      }));
      setHeroPreviewFailed(false);
      notify(tr('Đã tải ảnh nền Hero lên Google Drive. Nhấn "Lưu thay đổi" để cập nhật trang chủ.', 'Hero background uploaded to Google Drive. Click "Save Changes" to publish.'), 'success');
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setDriveReconnectNeeded(true);
      }
      notify(formatDriveAuthError(err), 'error');
    } finally {
      setUploadingHero(false);
    }
  };

  const handleHeroFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void handleDriveUpload(file, driveReconnectNeeded);
  };

  const moveMarqueeItem = (index: number, delta: -1 | 1) => {
    setDraft((prev) => {
      const next = [...prev.marquee.items];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return { ...prev, marquee: { ...prev.marquee, items: next } };
    });
  };

  const addMarqueeItem = () => {
    const clean = newMarqueeText.trim();
    if (!clean) return;
    setDraft((prev) => ({
      ...prev,
      marquee: {
        ...prev.marquee,
        items: [...prev.marquee.items, clean.slice(0, 120)].slice(0, 12),
      },
    }));
    setNewMarqueeText('');
  };

  const addFilterChip = () => {
    if (draft.featuredFilter.chips.length >= 8) {
      notify(tr('Tối đa 8 nút lọc phong cách.', 'Maximum 8 style filter chips.'), 'info');
      return;
    }
    const suffix = Date.now().toString(36).slice(-4);
    setDraft((prev) => ({
      ...prev,
      featuredFilter: {
        ...prev.featuredFilter,
        chips: [
          ...prev.featuredFilter.chips,
          {
            id: `vibe-${suffix}`,
            label: tr('Phong cách mới', 'New Style'),
            caption: tr('Gợi ý phối đồ', 'Outfit Suggestion'),
            keywords: [],
          },
        ],
      },
    }));
  };

  const heroPreviewSrc =
    !heroPreviewFailed && draft.hero.backgroundImageUrl
      ? draft.hero.backgroundImageUrl
      : heroCampaignImg;

  return (
    <div className="space-y-5 pb-10">
      <div className="sticky -top-3 z-20 -mx-3 -mt-3 flex flex-col justify-between gap-3 rounded-none border-b border-slate-200 bg-white px-3 py-3 shadow-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 sm:-top-6 sm:-mx-6 sm:-mt-6 sm:flex-row sm:items-start sm:px-6 sm:py-4 lg:top-[var(--app-header-offset)] lg:mx-0 lg:mt-0 lg:rounded-xl lg:border lg:px-4">
        <div className="w-full min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-bold text-slate-900 break-words dark:text-zinc-100">
              {tr('Nội dung trang chủ (CMS)', 'Homepage Content (CMS)')}
            </h2>
            {isDirty ? (
              <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                {tr('Chưa lưu thay đổi', 'Unsaved changes')}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                {tr('Đã đồng bộ', 'Synced')}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
            {tr('Cập nhật trực tiếp 5 khu vực trang chủ', 'Update all 5 homepage sections on')}{' '}
            <span className="font-mono">/</span>{' '}
            {tr('không cần Publish lại ứng dụng.', 'instantly without republishing.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={saving || loading}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-400 hover:bg-slate-50 disabled:opacity-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {tr('Khôi phục mặc định', 'Reset Defaults')}
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={!isDirty || saving}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-400 hover:bg-slate-50 disabled:opacity-40 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            {tr('Hoàn tác', 'Undo')}
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || loading}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0f172a] px-4 text-xs font-bold text-[#D9FF00] transition hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50 dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? tr('Đang lưu...', 'Saving...') : tr('Lưu thay đổi', 'Save Changes')}
          </button>
        </div>
      </div>

      {/* Section 1: Marquee */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <button
          type="button"
          onClick={() => toggleSection('marquee')}
          aria-expanded={openSections.marquee}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-zinc-800/60"
        >
          <div>
            <p className="font-mono text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-400">
              {tr('Khu vực 1', 'Section 1')}
            </p>
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('Dải chữ chạy nền đen (Marquee)', 'Dark Announcement Ticker (Marquee)')} &middot;{' '}
              {draft.marquee.items.length} {tr('câu', 'items')}
            </h3>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 dark:text-zinc-400 transition-transform ${openSections.marquee ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {openSections.marquee && (
          <div className="space-y-4 border-t border-slate-100 p-5 dark:border-zinc-800">
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-800 dark:text-zinc-200">
              <input
                type="checkbox"
                checked={draft.marquee.enabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    marquee: { ...prev.marquee, enabled: e.target.checked },
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-950"
              />
              {tr('Hiển thị dải chữ chạy ở đầu trang chủ', 'Show announcement marquee at top of homepage')}
            </label>

            {draft.marquee.enabled && (
              <div className="overflow-hidden rounded-lg bg-[#141413] px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-wider text-[#D9FF00]">
                <div className="flex items-center gap-4 overflow-x-auto whitespace-nowrap">
                  {draft.marquee.items.map((txt, idx) => (
                    <span key={`${idx}-${txt}`} className="inline-flex items-center gap-4">
                      <span>{txt}</span>
                      <span aria-hidden="true">◆</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3 sm:space-y-2.5">
              {draft.marquee.items.map((item, idx) => (
                <div
                  key={idx}
                  className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 sm:flex-row sm:items-center sm:gap-2 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 sm:dark:bg-transparent"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2 sm:items-center">
                    <span className="mt-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-200/80 font-mono text-xs font-bold text-slate-600 dark:bg-zinc-800 dark:text-zinc-300 sm:mt-0 sm:bg-transparent sm:text-slate-400 sm:dark:bg-transparent sm:dark:text-zinc-400">
                      {idx + 1}
                    </span>
                    <textarea
                      rows={2}
                      value={item}
                      maxLength={120}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((prev) => {
                          const next = [...prev.marquee.items];
                          next[idx] = val;
                          return { ...prev, marquee: { ...prev.marquee, items: next } };
                        });
                      }}
                      aria-label={tr(`Câu thông báo marquee số ${idx + 1}`, `Marquee message #${idx + 1}`)}
                      className="min-h-[3.5rem] w-full min-w-0 flex-1 resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-base leading-snug text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 sm:min-h-[2.75rem] sm:resize-none sm:bg-slate-50 sm:py-2.5 sm:focus:bg-white sm:dark:bg-zinc-900 sm:dark:focus:bg-zinc-900"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:flex sm:shrink-0 sm:items-center sm:gap-1.5">
                    <button
                      type="button"
                      onClick={() => moveMarqueeItem(idx, -1)}
                      disabled={idx === 0}
                      aria-label={tr(`Đưa câu ${idx + 1} lên trên`, `Move item ${idx + 1} up`)}
                      className="inline-flex h-10 w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-35 sm:w-10 sm:px-0 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <ArrowUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="sm:hidden">{tr('Lên', 'Up')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => moveMarqueeItem(idx, 1)}
                      disabled={idx === draft.marquee.items.length - 1}
                      aria-label={tr(`Đưa câu ${idx + 1} xuống dưới`, `Move item ${idx + 1} down`)}
                      className="inline-flex h-10 w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-35 sm:w-10 sm:px-0 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <ArrowDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="sm:hidden">{tr('Xuống', 'Down')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (draft.marquee.items.length <= 1) {
                          notify(tr('Cần giữ lại ít nhất 1 câu thông báo.', 'At least 1 announcement item is required.'), 'info');
                          return;
                        }
                        setDraft((prev) => ({
                          ...prev,
                          marquee: {
                            ...prev.marquee,
                            items: prev.marquee.items.filter((_, i) => i !== idx),
                          },
                        }));
                      }}
                      aria-label={tr(`Xóa câu ${idx + 1}`, `Delete item ${idx + 1}`)}
                      className="inline-flex h-10 w-full items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 sm:w-10 sm:px-0 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
                    >
                      <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="sm:hidden">{tr('Xóa', 'Delete')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={newMarqueeText}
                onChange={(e) => setNewMarqueeText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addMarqueeItem();
                  }
                }}
                maxLength={120}
                placeholder={tr('Nhập câu thông báo mới (tối đa 12 câu)...', 'Enter new ticker message (max 12)...')}
                className="h-11 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              <button
                type="button"
                onClick={addMarqueeItem}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {tr('Thêm câu', 'Add Line')}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Hero Card */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <button
          type="button"
          onClick={() => toggleSection('hero')}
          aria-expanded={openSections.hero}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-zinc-800/60"
        >
          <div>
            <p className="font-mono text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-400">
              {tr('Khu vực 2', 'Section 2')}
            </p>
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('Khung Hero chính bên trái (Ảnh nền, Tiêu đề, CTA & Sản phẩm nổi bật)', 'Main Left Hero Card (Background, Headline, CTAs & Spotlight)')}
            </h3>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 dark:text-zinc-400 transition-transform ${openSections.hero ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {openSections.hero && (
          <div className="space-y-5 border-t border-slate-100 p-5 dark:border-zinc-800">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <span className={LABEL_CLASS}>{tr('Xem trước ảnh nền Hero', 'Hero Background Preview')}</span>
                <div className="relative mt-1.5 aspect-[16/10] w-full overflow-hidden rounded-xl border border-slate-200 bg-[#141413] dark:border-zinc-800">
                  <img
                    src={heroPreviewSrc}
                    alt={tr('Xem trước ảnh nền Hero', 'Hero background preview')}
                    referrerPolicy="no-referrer"
                    onError={() => setHeroPreviewFailed(true)}
                    className="h-full w-full object-cover object-top"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                  <div className="absolute inset-x-3 bottom-3 text-white">
                    <span className="inline-block rounded bg-[#D9FF00] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#141413]">
                      {draft.hero.eyebrowBadge || 'Eyebrow'}
                    </span>
                    <p className="mt-1 whitespace-pre-line font-display text-sm font-black uppercase leading-tight">
                      {draft.hero.title}{' '}
                      <span className="text-[#D9FF00]">{draft.hero.highlightText}</span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3 lg:col-span-7">
                <div>
                  <label htmlFor="cms-hero-url" className={LABEL_CLASS}>
                    {tr('URL ảnh nền Hero (https:// hoặc /...)', 'Hero Background Image URL (https:// or /...)')}
                  </label>
                  <input
                    id="cms-hero-url"
                    type="text"
                    value={draft.hero.backgroundImageUrl}
                    onChange={(e) => {
                      setHeroPreviewFailed(false);
                      setDraft((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, backgroundImageUrl: e.target.value },
                      }));
                    }}
                    placeholder={tr('Để trống để dùng ảnh chiến dịch mặc định', 'Leave empty to use default campaign photo')}
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleHeroFilePicked}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingHero}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                  >
                    <CloudUpload className="h-4 w-4" aria-hidden="true" />
                    {uploadingHero
                      ? tr('Đang tải lên Drive...', 'Uploading to Drive...')
                      : driveReconnectNeeded
                        ? tr('Kết nối lại Google Drive', 'Reconnect Google Drive')
                        : tr('Tải ảnh lên Google Drive', 'Upload Photo to Google Drive')}
                  </button>
                  {draft.hero.backgroundImageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeroPreviewFailed(false);
                        setDraft((prev) => ({
                          ...prev,
                          hero: { ...prev.hero, backgroundImageUrl: '' },
                        }));
                      }}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      {tr('Dùng ảnh mặc định', 'Use Default Photo')}
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  {tr(
                    'Ảnh tải qua Google Drive (GIS OAuth) được tự động bật quyền xem công khai và lưu dạng',
                    'Photos uploaded via Google Drive (GIS OAuth) are automatically shared publicly as',
                  )}{' '}
                  <span className="font-mono">https://lh3.googleusercontent.com/d/&lt;FILE_ID&gt;</span>.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cms-hero-eyebrow" className={LABEL_CLASS}>
                  {tr('Nhãn nhỏ góc trên (Eyebrow badge)', 'Top-Left Eyebrow Badge')}
                </label>
                <input
                  id="cms-hero-eyebrow"
                  value={draft.hero.eyebrowBadge}
                  maxLength={80}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      hero: { ...prev.hero, eyebrowBadge: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="cms-hero-highlight" className={LABEL_CLASS}>
                  {tr('Cụm từ nhấn màu vàng neon cuối tiêu đề', 'Neon Accent Phrase at End of Headline')}
                </label>
                <input
                  id="cms-hero-highlight"
                  value={draft.hero.highlightText}
                  maxLength={48}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      hero: { ...prev.hero, highlightText: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div>
              <label htmlFor="cms-hero-title" className={LABEL_CLASS}>
                {tr('Tiêu đề lớn (hỗ trợ nhấn Enter xuống dòng)', 'Main Headline (supports Enter for line breaks)')}
              </label>
              <textarea
                id="cms-hero-title"
                rows={2}
                maxLength={120}
                value={draft.hero.title}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, title: e.target.value },
                  }))
                }
                className={TEXTAREA_CLASS}
              />
            </div>

            <div>
              <label htmlFor="cms-hero-subtitle" className={LABEL_CLASS}>
                {tr('Mô tả ngắn bên dưới tiêu đề', 'Short Subtitle Below Headline')}
              </label>
              <textarea
                id="cms-hero-subtitle"
                rows={2}
                maxLength={280}
                value={draft.hero.subtitle}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, subtitle: e.target.value },
                  }))
                }
                className={TEXTAREA_CLASS}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="cms-hero-cta1" className={LABEL_CLASS}>
                  {tr('Chữ nút chính', 'Primary CTA Label')}
                </label>
                <input
                  id="cms-hero-cta1"
                  maxLength={40}
                  value={draft.hero.primaryCtaLabel}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      hero: { ...prev.hero, primaryCtaLabel: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="cms-hero-cta2" className={LABEL_CLASS}>
                  {tr('Chữ nút phụ', 'Secondary CTA Label')}
                </label>
                <input
                  id="cms-hero-cta2"
                  maxLength={40}
                  value={draft.hero.secondaryCtaLabel}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      hero: { ...prev.hero, secondaryCtaLabel: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="cms-hero-spotlight" className={LABEL_CLASS}>
                  {tr('Sản phẩm nổi bật góc dưới phải Hero', 'Bottom-Right Hero Spotlight Product')}
                </label>
                <select
                  id="cms-hero-spotlight"
                  value={draft.hero.spotlightProductId}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      hero: { ...prev.hero, spotlightProductId: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                >
                  <option value="">{tr('Tự động (sản phẩm đầu tiên)', 'Automatic (first product)')}</option>
                  {products.map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.name} ({prod.price.toLocaleString('vi-VN')}₫)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Section 3: 4 Commitment Cards */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <button
          type="button"
          onClick={() => toggleSection('commitments')}
          aria-expanded={openSections.commitments}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-zinc-800/60"
        >
          <div>
            <p className="font-mono text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-400">
              {tr('Khu vực 3', 'Section 3')}
            </p>
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('4 Thẻ cam kết 01 / 02 / 03 / 04 dưới Hero', '4 Value Promise Cards (01 / 02 / 03 / 04) Below Hero')}
            </h3>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 dark:text-zinc-400 transition-transform ${openSections.commitments ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {openSections.commitments && (
          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 p-5 md:grid-cols-2 dark:border-zinc-800">
            {draft.commitments.map((card, idx) => (
              <div key={card.code} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
                <span className="inline-block rounded bg-indigo-100 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300">
                  {tr('Thẻ', 'Card')} {card.code}
                </span>
                <div>
                  <label htmlFor={`cms-commit-label-${card.code}`} className={LABEL_CLASS}>
                    {tr('Nhãn nhỏ', 'Short Label')}
                  </label>
                  <input
                    id={`cms-commit-label-${card.code}`}
                    maxLength={32}
                    value={card.label}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => {
                        const next = prev.commitments.map((c, i) =>
                          i === idx ? { ...c, label: val } : c,
                        );
                        return { ...prev, commitments: next };
                      });
                    }}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor={`cms-commit-title-${card.code}`} className={LABEL_CLASS}>
                    {tr('Tiêu đề chính', 'Main Title')}
                  </label>
                  <input
                    id={`cms-commit-title-${card.code}`}
                    maxLength={64}
                    value={card.title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => {
                        const next = prev.commitments.map((c, i) =>
                          i === idx ? { ...c, title: val } : c,
                        );
                        return { ...prev, commitments: next };
                      });
                    }}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor={`cms-commit-desc-${card.code}`} className={LABEL_CLASS}>
                    {tr('Mô tả phụ', 'Subtitle')}
                  </label>
                  <input
                    id={`cms-commit-desc-${card.code}`}
                    maxLength={120}
                    value={card.description}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => {
                        const next = prev.commitments.map((c, i) =>
                          i === idx ? { ...c, description: val } : c,
                        );
                        return { ...prev, commitments: next };
                      });
                    }}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 4: Obsidian Perk Card */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <button
          type="button"
          onClick={() => toggleSection('perk')}
          aria-expanded={openSections.perk}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-zinc-800/60"
        >
          <div>
            <p className="font-mono text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-400">
              {tr('Khu vực 4', 'Section 4')}
            </p>
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('Thẻ Đặc quyền tối màu bên phải', 'Right-Side Dark Perk Card')} (&ldquo;{draft.perkCard.title}&rdquo;)
            </h3>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 dark:text-zinc-400 transition-transform ${openSections.perk ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {openSections.perk && (
          <div className="space-y-4 border-t border-slate-100 p-5 dark:border-zinc-800">
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-800 dark:text-zinc-200">
              <input
                type="checkbox"
                checked={draft.perkCard.enabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    perkCard: { ...prev.perkCard, enabled: e.target.checked },
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-950"
              />
              {tr('Hiển thị thẻ Đặc quyền trên trang chủ', 'Display Perk Card on homepage')}
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cms-perk-badge" className={LABEL_CLASS}>
                  {tr('Nhãn nhỏ trên cùng', 'Top Eyebrow Badge')}
                </label>
                <input
                  id="cms-perk-badge"
                  maxLength={32}
                  value={draft.perkCard.badge}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      perkCard: { ...prev.perkCard, badge: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="cms-perk-title" className={LABEL_CLASS}>
                  {tr('Tiêu đề thẻ', 'Card Title')}
                </label>
                <input
                  id="cms-perk-title"
                  maxLength={80}
                  value={draft.perkCard.title}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      perkCard: { ...prev.perkCard, title: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div>
              <label htmlFor="cms-perk-desc" className={LABEL_CLASS}>
                {tr('Mô tả ngắn', 'Short Description')}
              </label>
              <textarea
                id="cms-perk-desc"
                rows={2}
                maxLength={180}
                value={draft.perkCard.description}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    perkCard: { ...prev.perkCard, description: e.target.value },
                  }))
                }
                className={TEXTAREA_CLASS}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="cms-perk-cta" className={LABEL_CLASS}>
                  {tr('Chữ nút chính', 'Primary Button Label')}
                </label>
                <input
                  id="cms-perk-cta"
                  maxLength={40}
                  value={draft.perkCard.primaryCtaLabel}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      perkCard: { ...prev.perkCard, primaryCtaLabel: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="cms-perk-link-label" className={LABEL_CLASS}>
                  {tr('Chữ liên kết phụ', 'Secondary Link Label')}
                </label>
                <input
                  id="cms-perk-link-label"
                  maxLength={48}
                  value={draft.perkCard.secondaryLinkLabel}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      perkCard: { ...prev.perkCard, secondaryLinkLabel: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="cms-perk-target" className={LABEL_CLASS}>
                  {tr('Hành động liên kết phụ', 'Secondary Link Action')}
                </label>
                <select
                  id="cms-perk-target"
                  value={draft.perkCard.secondaryLinkTarget}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      perkCard: {
                        ...prev.perkCard,
                        secondaryLinkTarget: e.target.value as PerkSecondaryLinkTarget,
                      },
                    }))
                  }
                  className={INPUT_CLASS}
                >
                  {PERK_TARGET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {tr(opt.labelVi, opt.labelEn)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {draft.perkCard.secondaryLinkTarget === 'url' && (
              <div>
                <label htmlFor="cms-perk-url" className={LABEL_CLASS}>
                  {tr('URL liên kết phụ (https:// hoặc đường dẫn nội bộ /)', 'Secondary Link URL (https:// or internal / path)')}
                </label>
                <input
                  id="cms-perk-url"
                  value={draft.perkCard.secondaryLinkUrl}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      perkCard: { ...prev.perkCard, secondaryLinkUrl: e.target.value },
                    }))
                  }
                  placeholder="https://soistore.id.vn/..."
                  className={INPUT_CLASS}
                />
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 5: Featured Vibe Filter Chips */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <button
          type="button"
          onClick={() => toggleSection('filter')}
          aria-expanded={openSections.filter}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-zinc-800/60"
        >
          <div>
            <p className="font-mono text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-400">
              {tr('Khu vực 5', 'Section 5')}
            </p>
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('Bộ lọc phong cách mục', 'Style Filter Chips for')} &ldquo;{draft.featuredFilter.title}&rdquo; &middot;{' '}
              {draft.featuredFilter.chips.length} {tr('nút chip', 'chips')}
            </h3>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 dark:text-zinc-400 transition-transform ${openSections.filter ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {openSections.filter && (
          <div className="space-y-4 border-t border-slate-100 p-5 dark:border-zinc-800">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cms-filter-eyebrow" className={LABEL_CLASS}>
                  {tr('Dòng phụ trên tiêu đề khu vực', 'Section Eyebrow Label')}
                </label>
                <input
                  id="cms-filter-eyebrow"
                  maxLength={60}
                  value={draft.featuredFilter.eyebrow}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      featuredFilter: { ...prev.featuredFilter, eyebrow: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="cms-filter-title" className={LABEL_CLASS}>
                  {tr('Tiêu đề khu vực sản phẩm nổi bật', 'Featured Section Title')}
                </label>
                <input
                  id="cms-filter-title"
                  maxLength={80}
                  value={draft.featuredFilter.title}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      featuredFilter: { ...prev.featuredFilter, title: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="space-y-3">
              {draft.featuredFilter.chips.map((chip, idx) => (
                <div
                  key={`${chip.id}-${idx}`}
                  className="grid grid-cols-1 items-end gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-12 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100"
                >
                  <div className="sm:col-span-3">
                    <label className={LABEL_CLASS}>{tr('Nhãn nút chip', 'Chip Label')}</label>
                    <input
                      maxLength={40}
                      value={chip.label}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((prev) => ({
                          ...prev,
                          featuredFilter: {
                            ...prev.featuredFilter,
                            chips: prev.featuredFilter.chips.map((c, i) =>
                              i === idx ? { ...c, label: val } : c,
                            ),
                          },
                        }));
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className={LABEL_CLASS}>{tr('Mô tả ngắn', 'Short Caption')}</label>
                    <input
                      maxLength={48}
                      value={chip.caption}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((prev) => ({
                          ...prev,
                          featuredFilter: {
                            ...prev.featuredFilter,
                            chips: prev.featuredFilter.chips.map((c, i) =>
                              i === idx ? { ...c, caption: val } : c,
                            ),
                          },
                        }));
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className={LABEL_CLASS}>
                      {tr('Từ khóa khớp (cách nhau bởi dấu phẩy)', 'Matching Keywords (comma-separated)')}
                    </label>
                    <input
                      value={chip.keywords.join(', ')}
                      placeholder={tr('VD: boxy, oversize, 280, unisex (để trống = tất cả)', 'E.g. boxy, oversize, 280, unisex (empty = all)')}
                      onChange={(e) => {
                        const nextKeywords = e.target.value
                          .split(',')
                          .map((kw) => kw.trim().toLowerCase())
                          .filter(Boolean);
                        setDraft((prev) => ({
                          ...prev,
                          featuredFilter: {
                            ...prev.featuredFilter,
                            chips: prev.featuredFilter.chips.map((c, i) =>
                              i === idx ? { ...c, keywords: nextKeywords } : c,
                            ),
                          },
                        }));
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (draft.featuredFilter.chips.length <= 1) {
                          notify(tr('Cần giữ lại ít nhất 1 nút lọc.', 'At least 1 filter chip is required.'), 'info');
                          return;
                        }
                        setDraft((prev) => ({
                          ...prev,
                          featuredFilter: {
                            ...prev.featuredFilter,
                            chips: prev.featuredFilter.chips.filter((_, i) => i !== idx),
                          },
                        }));
                      }}
                      aria-label={tr(`Xóa chip ${chip.label}`, `Delete chip ${chip.label}`)}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addFilterChip}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Thêm nút lọc phong cách', 'Add Style Filter Chip')}
            </button>
          </div>
        )}
      </section>

      {/* Shortcut to existing Flash Sale & Freeship module */}
      <div className="flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-950 sm:flex-row sm:items-start sm:justify-between dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
        <div className="flex items-start gap-2.5">
          <SlidersHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700 dark:text-indigo-400" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong>{tr('Khối Flash Sale & Mã Freeship', 'Flash Sale & Free Shipping Bar')}</strong>{' '}
            {tr('tiếp tục đồng bộ trực tiếp từ mục', 'continues to sync directly from')}{' '}
            <strong>{tr('Voucher & Flash Sale', 'Vouchers & Flash Sale')}</strong>{' '}
            {tr('để tránh trùng lặp dữ liệu.', 'to avoid duplicate data.')}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenVouchers}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 text-xs font-bold text-white hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
        >
          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
          {tr('Mở Voucher & Flash Sale', 'Open Vouchers & Flash Sale')}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
