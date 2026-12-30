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
  Sparkles,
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
  'mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-base text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none';
const TEXTAREA_CLASS =
  'mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-base text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none';
const LABEL_CLASS = 'block text-xs font-semibold text-slate-700';

const PERK_TARGET_OPTIONS: Array<{ value: PerkSecondaryLinkTarget; label: string }> = [
  { value: 'wheel', label: 'Mở Vòng quay may mắn' },
  { value: 'mystery', label: 'Mở Hộp bí ẩn' },
  { value: 'bundle', label: 'Mở Phối Combo 2–3 áo' },
  { value: 'print', label: 'Mở Studio thiết kế áo in riêng' },
  { value: 'shop', label: 'Chuyển tới danh mục Bộ sưu tập' },
  { value: 'url', label: 'Liên kết tùy chỉnh (https:// hoặc /...)' },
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
      notify('Đang hiển thị nội dung mặc định do không kết nối được máy chủ.', 'info');
    } finally {
      setLoading(false);
    }
  }, [notify]);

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
        throw new Error(data.error || 'Không thể lưu nội dung trang chủ.');
      }
      const saved = sanitizeHomepageContent(data.content);
      setBaseline(saved);
      setDraft(cloneHomepageContent(saved));
      emitHomepageContentUpdated(saved);
      notify('Đã lưu và áp dụng ngay nội dung mới cho trang chủ /.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi khi lưu nội dung trang chủ.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUndo = () => {
    setDraft(cloneHomepageContent(baseline));
    setHeroPreviewFailed(false);
    notify('Đã hoàn tác về bản lưu gần nhất.', 'info');
  };

  const handleResetDefaults = () => {
    setDraft(cloneHomepageContent(DEFAULT_HOMEPAGE_CONTENT));
    setHeroPreviewFailed(false);
    notify('Đã nạp lại nội dung mặc định vào biểu mẫu. Nhấn "Lưu thay đổi" để áp dụng.', 'info');
  };

  const handleDriveUpload = async (file: File, forcePrompt = false) => {
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      notify('Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.', 'error');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      notify('Dung lượng ảnh tối đa là 10MB.', 'error');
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
        throw new Error('Google Drive không trả về mã tệp ảnh.');
      }
      const publicUrl = buildPublicDriveImageUrl(uploaded.id);
      setDraft((prev) => ({
        ...prev,
        hero: { ...prev.hero, backgroundImageUrl: publicUrl },
      }));
      setHeroPreviewFailed(false);
      notify('Đã tải ảnh nền Hero lên Google Drive. Nhấn "Lưu thay đổi" để cập nhật trang chủ.', 'success');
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
      notify('Tối đa 8 nút lọc phong cách.', 'info');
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
            label: 'Phong cách mới',
            caption: 'Gợi ý phối đồ',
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
      <div className="sticky -top-3 z-20 -mx-3 -mt-3 flex flex-col justify-between gap-3 rounded-none border-b border-slate-200 bg-white px-3 py-3 shadow-sm sm:-top-6 sm:-mx-6 sm:-mt-6 sm:flex-row sm:items-start sm:px-6 sm:py-4 lg:top-[var(--app-header-offset)] lg:mx-0 lg:mt-0 lg:rounded-xl lg:border lg:px-4">
        <div className="w-full min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-bold text-slate-900 break-words">
              Nội dung trang chủ (CMS)
            </h2>
            {isDirty ? (
              <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                Chưa lưu thay đổi
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                Đã đồng bộ
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Cập nhật trực tiếp 5 khu vực trang chủ <span className="font-mono">/</span> không cần Publish lại ứng dụng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={saving || loading}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-400 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Khôi phục mặc định
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={!isDirty || saving}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-400 hover:bg-slate-50 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            Hoàn tác
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || loading}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0f172a] px-4 text-xs font-bold text-[#D9FF00] transition hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
          </button>
        </div>
      </div>

      {/* Section 1: Marquee */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => toggleSection('marquee')}
          aria-expanded={openSections.marquee}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50"
        >
          <div>
            <p className="font-mono text-[11px] font-bold uppercase text-indigo-700">Khu vực 1</p>
            <h3 className="text-sm font-bold text-slate-900">
              Dải chữ chạy nền đen (Marquee) &middot; {draft.marquee.items.length} câu
            </h3>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${openSections.marquee ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {openSections.marquee && (
          <div className="space-y-4 border-t border-slate-100 p-5">
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={draft.marquee.enabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    marquee: { ...prev.marquee, enabled: e.target.checked },
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Hiển thị dải chữ chạy ở đầu trang chủ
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
                  className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:items-center sm:gap-2 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2 sm:items-center">
                    <span className="mt-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-200/80 font-mono text-xs font-bold text-slate-600 sm:mt-0 sm:bg-transparent sm:text-slate-400">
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
                      aria-label={`Câu thông báo marquee số ${idx + 1}`}
                      className="min-h-[3.5rem] w-full min-w-0 flex-1 resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-base leading-snug text-slate-900 focus:border-[#1D4ED8] focus:outline-none sm:min-h-[2.75rem] sm:resize-none sm:bg-slate-50 sm:py-2.5 sm:focus:bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:flex sm:shrink-0 sm:items-center sm:gap-1.5">
                    <button
                      type="button"
                      onClick={() => moveMarqueeItem(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Đưa câu ${idx + 1} lên trên`}
                      className="inline-flex h-10 w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-35 sm:w-10 sm:px-0"
                    >
                      <ArrowUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="sm:hidden">Lên</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => moveMarqueeItem(idx, 1)}
                      disabled={idx === draft.marquee.items.length - 1}
                      aria-label={`Đưa câu ${idx + 1} xuống dưới`}
                      className="inline-flex h-10 w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-35 sm:w-10 sm:px-0"
                    >
                      <ArrowDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="sm:hidden">Xuống</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (draft.marquee.items.length <= 1) {
                          notify('Cần giữ lại ít nhất 1 câu thông báo.', 'info');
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
                      aria-label={`Xóa câu ${idx + 1}`}
                      className="inline-flex h-10 w-full items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 sm:w-10 sm:px-0"
                    >
                      <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="sm:hidden">Xóa</span>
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
                placeholder="Nhập câu thông báo mới (tối đa 12 câu)..."
                className="h-11 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
              <button
                type="button"
                onClick={addMarqueeItem}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-bold text-white hover:bg-[#1D4ED8]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Thêm câu
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Hero Card */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => toggleSection('hero')}
          aria-expanded={openSections.hero}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50"
        >
          <div>
            <p className="font-mono text-[11px] font-bold uppercase text-indigo-700">Khu vực 2</p>
            <h3 className="text-sm font-bold text-slate-900">
              Khung Hero chính bên trái (Ảnh nền, Tiêu đề, CTA &amp; Sản phẩm nổi bật)
            </h3>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${openSections.hero ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {openSections.hero && (
          <div className="space-y-5 border-t border-slate-100 p-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <span className={LABEL_CLASS}>Xem trước ảnh nền Hero</span>
                <div className="relative mt-1.5 aspect-[16/10] w-full overflow-hidden rounded-xl border border-slate-200 bg-[#141413]">
                  <img
                    src={heroPreviewSrc}
                    alt="Xem trước ảnh nền Hero"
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
                    URL ảnh nền Hero (https:// hoặc /...)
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
                    placeholder="Để trống để dùng ảnh chiến dịch mặc định"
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
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                  >
                    <CloudUpload className="h-4 w-4" aria-hidden="true" />
                    {uploadingHero
                      ? 'Đang tải lên Drive...'
                      : driveReconnectNeeded
                        ? 'Kết nối lại Google Drive'
                        : 'Tải ảnh lên Google Drive'}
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
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      Dùng ảnh mặc định
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Ảnh tải qua Google Drive (GIS OAuth) được tự động bật quyền xem công khai và lưu dạng{' '}
                  <span className="font-mono">https://lh3.googleusercontent.com/d/&lt;FILE_ID&gt;</span>.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cms-hero-eyebrow" className={LABEL_CLASS}>
                  Nhãn nhỏ góc trên (Eyebrow badge)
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
                  Cụm từ nhấn màu vàng neon cuối tiêu đề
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
                Tiêu đề lớn (hỗ trợ nhấn Enter xuống dòng)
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
                Mô tả ngắn bên dưới tiêu đề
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
                  Chữ nút chính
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
                  Chữ nút phụ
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
                  Sản phẩm nổi bật góc dưới phải Hero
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
                  <option value="">Tự động (sản phẩm đầu tiên)</option>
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
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => toggleSection('commitments')}
          aria-expanded={openSections.commitments}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50"
        >
          <div>
            <p className="font-mono text-[11px] font-bold uppercase text-indigo-700">Khu vực 3</p>
            <h3 className="text-sm font-bold text-slate-900">
              4 Thẻ cam kết 01 / 02 / 03 / 04 dưới Hero
            </h3>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${openSections.commitments ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {openSections.commitments && (
          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 p-5 md:grid-cols-2">
            {draft.commitments.map((card, idx) => (
              <div key={card.code} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <span className="inline-block rounded bg-indigo-100 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-800">
                  Thẻ {card.code}
                </span>
                <div>
                  <label htmlFor={`cms-commit-label-${card.code}`} className={LABEL_CLASS}>
                    Nhãn nhỏ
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
                    Tiêu đề chính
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
                    Mô tả phụ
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
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => toggleSection('perk')}
          aria-expanded={openSections.perk}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50"
        >
          <div>
            <p className="font-mono text-[11px] font-bold uppercase text-indigo-700">Khu vực 4</p>
            <h3 className="text-sm font-bold text-slate-900">
              Thẻ Đặc quyền tối màu bên phải (&ldquo;{draft.perkCard.title}&rdquo;)
            </h3>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${openSections.perk ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {openSections.perk && (
          <div className="space-y-4 border-t border-slate-100 p-5">
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={draft.perkCard.enabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    perkCard: { ...prev.perkCard, enabled: e.target.checked },
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Hiển thị thẻ Đặc quyền trên trang chủ
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cms-perk-badge" className={LABEL_CLASS}>
                  Nhãn nhỏ trên cùng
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
                  Tiêu đề thẻ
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
                Mô tả ngắn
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
                  Chữ nút chính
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
                  Chữ liên kết phụ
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
                  Hành động liên kết phụ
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
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {draft.perkCard.secondaryLinkTarget === 'url' && (
              <div>
                <label htmlFor="cms-perk-url" className={LABEL_CLASS}>
                  URL liên kết phụ (https:// hoặc đường dẫn nội bộ /)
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
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => toggleSection('filter')}
          aria-expanded={openSections.filter}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50"
        >
          <div>
            <p className="font-mono text-[11px] font-bold uppercase text-indigo-700">Khu vực 5</p>
            <h3 className="text-sm font-bold text-slate-900">
              Bộ lọc phong cách mục &ldquo;{draft.featuredFilter.title}&rdquo; &middot;{' '}
              {draft.featuredFilter.chips.length} nút chip
            </h3>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${openSections.filter ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {openSections.filter && (
          <div className="space-y-4 border-t border-slate-100 p-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cms-filter-eyebrow" className={LABEL_CLASS}>
                  Dòng phụ trên tiêu đề khu vực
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
                  Tiêu đề khu vực sản phẩm nổi bật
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
                  className="grid grid-cols-1 items-end gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-12"
                >
                  <div className="sm:col-span-3">
                    <label className={LABEL_CLASS}>Nhãn nút chip</label>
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
                    <label className={LABEL_CLASS}>Mô tả ngắn</label>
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
                      Từ khóa khớp (cách nhau bởi dấu phẩy)
                    </label>
                    <input
                      value={chip.keywords.join(', ')}
                      placeholder="VD: boxy, oversize, 280, unisex (để trống = tất cả)"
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
                          notify('Cần giữ lại ít nhất 1 nút lọc.', 'info');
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
                      aria-label={`Xóa chip ${chip.label}`}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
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
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Thêm nút lọc phong cách
            </button>
          </div>
        )}
      </section>

      {/* Shortcut to existing Flash Sale & Freeship module */}
      <div className="flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-950 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong>Khối Flash Sale &amp; Mã Freeship</strong> tiếp tục đồng bộ trực tiếp từ mục{' '}
            <strong>Voucher &amp; Flash Sale</strong> để tránh trùng lặp dữ liệu.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenVouchers}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 text-xs font-bold text-white hover:bg-indigo-800"
        >
          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
          Mở Voucher &amp; Flash Sale
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
