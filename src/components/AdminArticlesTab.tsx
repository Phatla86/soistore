import React, { useEffect, useRef, useState } from 'react';
import { BodyPortal } from './BodyPortal';
import {
  BookOpen,
  Clock,
  CloudUpload,
  ImageOff,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import { emitStoreArticlesUpdated } from '../hooks/useStoreExtensions';
import {
  buildPublicDriveImageUrl,
  connectGoogleDrive,
  DEFAULT_DRIVE_FOLDER_NAME,
  DriveAuthError,
  findOrCreateShirtFolder,
  formatDriveAuthError,
  loadDrivePreferences,
  normalizeDriveShareImageUrl,
  preloadGoogleDriveGis,
  saveDrivePreferences,
  slugifyVietnameseFilename,
  uploadImageDataUrlToDrive,
} from '../lib/googleDrive';
import type { JournalArticle } from '../utils/features';

interface AdminArticlesTabProps {
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const DEFAULT_CATEGORIES = [
  'Xu hướng thời trang',
  'Phối đồ & Tips',
  'Chất liệu & Bảo quản',
  'Câu chuyện thương hiệu',
];

const CATEGORY_LABELS_EN: Record<string, string> = {
  'Xu hướng thời trang': 'Fashion Trends',
  'Phối đồ & Tips': 'Styling & Tips',
  'Chất liệu & Bảo quản': 'Fabric & Care',
  'Câu chuyện thương hiệu': 'Brand Story',
};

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

export function AdminArticlesTab({ notify }: AdminArticlesTabProps) {
  const { getAdminAuthHeaders } = useApp();
  const { tr, language } = useI18n();
  const dateLocale = language === 'en' ? 'en-US' : 'vi-VN';
  const categoryLabel = (cat: string) => (language === 'en' ? CATEGORY_LABELS_EN[cat] || cat : cat);
  const [articles, setArticles] = useState<JournalArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingArticle, setEditingArticle] = useState<JournalArticle | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [driveReconnectNeeded, setDriveReconnectNeeded] = useState(false);
  const [coverPreviewFailed, setCoverPreviewFailed] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Form states
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(DEFAULT_CATEGORIES[0]);
  const [readTimeMin, setReadTimeMin] = useState('3');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');

  const fetchArticles = async () => {
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/admin', { headers, cache: 'no-store' });
      if (resp.ok) {
        const data = await resp.json();
        const nextList = Array.isArray(data.articles) ? (data.articles as JournalArticle[]) : [];
        setArticles(nextList);
        setFailedImages({});
        return nextList;
      }
    } catch {
      notify(tr('Không thể tải danh sách bài viết.', 'Could not load articles.'), 'error');
    } finally {
      setLoading(false);
    }
    return null;
  };

  useEffect(() => {
    void fetchArticles();
    preloadGoogleDriveGis();
  }, [getAdminAuthHeaders]);

  const resetForm = () => {
    setEditingArticle(null);
    setTitle('');
    setCategory(DEFAULT_CATEGORIES[0]);
    setReadTimeMin('3');
    setCoverImageUrl('');
    setExcerpt('');
    setContent('');
    setCoverPreviewFailed(false);
    setDriveReconnectNeeded(false);
  };

  const openCreateModal = () => {
    resetForm();
    setShowModal(true);
  };

  const openEditModal = (art: JournalArticle) => {
    setEditingArticle(art);
    setTitle(art.title || '');
    setCategory(art.category || DEFAULT_CATEGORIES[0]);
    setReadTimeMin(String(art.readTimeMin || 3));
    setCoverImageUrl(art.coverImageUrl || '');
    setExcerpt(art.excerpt || '');
    setContent(art.content || '');
    setCoverPreviewFailed(false);
    setDriveReconnectNeeded(false);
    setShowModal(true);
  };

  const closeModal = () => {
    if (saving || uploadingCover) return;
    setShowModal(false);
    resetForm();
  };

  const handleCoverUploadToDrive = async (file: File, forcePrompt = false) => {
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      notify(tr('Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.', 'Only JPG, PNG, or WebP images are supported.'), 'error');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      notify(tr('Dung lượng ảnh tối đa là 10MB.', 'Maximum image size is 10MB.'), 'error');
      return;
    }
    setUploadingCover(true);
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

      const baseName = slugifyVietnameseFilename(file.name.replace(/\.[^.]+$/, '') || 'article-cover');
      const ext = file.type.includes('png') ? 'png' : file.type.includes('webp') ? 'webp' : 'jpg';
      const uploaded = await uploadImageDataUrlToDrive(accessToken, {
        dataUrl,
        fileName: `article-${baseName}-${Date.now()}.${ext}`,
        folderId: folder.id,
        makePublic: true,
      });
      if (!uploaded.id) {
        throw new Error(tr('Google Drive không trả về mã tệp ảnh.', 'Google Drive did not return a file ID.'));
      }
      const publicUrl = buildPublicDriveImageUrl(uploaded.id);
      setCoverImageUrl(publicUrl);
      setCoverPreviewFailed(false);
      notify(tr('Đã tải ảnh bìa lên Google Drive. Bấm Lưu để áp dụng.', 'Cover uploaded to Google Drive. Click Save to apply.'), 'success');
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setDriveReconnectNeeded(true);
      }
      notify(formatDriveAuthError(err), 'error');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleCoverFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void handleCoverUploadToDrive(file, driveReconnectNeeded);
  };

  const handleSubmitArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      notify(tr('Vui lòng nhập tiêu đề và nội dung bài viết.', 'Please enter both a title and article content.'), 'error');
      return;
    }
    const normalizedCover = coverImageUrl.trim() ? normalizeDriveShareImageUrl(coverImageUrl.trim()) : '';
    const payload = {
      title: title.trim(),
      category: category.trim() || DEFAULT_CATEGORIES[0],
      readTimeMin: Number(readTimeMin) || 3,
      coverImageUrl: normalizedCover,
      excerpt: excerpt.trim() || title.trim(),
      content: content.trim(),
    };

    setSaving(true);
    try {
      const headers = await getAdminAuthHeaders();
      const isEditing = Boolean(editingArticle?.id);
      const endpoint = isEditing
        ? `/api/features/articles/${encodeURIComponent(editingArticle!.id)}`
        : '/api/features/articles';
      const resp = await fetch(endpoint, {
        method: isEditing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      if (resp.ok) {
        const resData = (await resp.json().catch(() => ({}))) as { article?: JournalArticle };
        notify(
          isEditing
            ? tr('Đã cập nhật bài viết thành công!', 'Article updated successfully.')
            : tr('Đã đăng bài viết mới thành công!', 'Article published successfully.'),
          'success',
        );
        setShowModal(false);
        resetForm();
        const refreshed = await fetchArticles();
        if (refreshed) {
          emitStoreArticlesUpdated(refreshed);
        } else if (resData.article) {
          setArticles((prev) => {
            const exists = prev.some((a) => a.id === resData.article!.id);
            const next = exists
              ? prev.map((a) => (a.id === resData.article!.id ? resData.article! : a))
              : [resData.article!, ...prev];
            emitStoreArticlesUpdated(next);
            return next;
          });
        } else {
          emitStoreArticlesUpdated();
        }
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(
          err.error ||
            (isEditing
              ? tr('Không thể cập nhật bài viết.', 'Could not update article.')
              : tr('Không thể đăng bài viết.', 'Could not publish article.')),
          'error',
        );
      }
    } catch {
      notify(tr('Lỗi kết nối máy chủ khi lưu bài viết.', 'Server connection error while saving article.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteArticle = async (id: string) => {
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/features/articles/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      if (resp.ok) {
        notify(tr('Đã xóa bài viết.', 'Article deleted.'), 'info');
        const refreshed = await fetchArticles();
        emitStoreArticlesUpdated(refreshed || undefined);
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || tr('Không thể xóa bài viết.', 'Could not delete article.'), 'error');
      }
    } catch {
      notify(tr('Lỗi khi xóa bài viết.', 'Error deleting article.'), 'error');
    }
  };

  const categoryOptions = DEFAULT_CATEGORIES.includes(category)
    ? DEFAULT_CATEGORIES
    : [category, ...DEFAULT_CATEGORIES];

  const normalizedPreviewUrl = coverImageUrl.trim()
    ? normalizeDriveShareImageUrl(coverImageUrl.trim())
    : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900 sm:text-2xl dark:text-zinc-100">
            <BookOpen className="h-6 w-6 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
            {tr('Quản lý Bài viết & Tạp chí (Blog / Journal)', 'Articles & Journal Management')}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            {tr(
              'Dành cho Quản lý & Chủ shop · Đăng, chỉnh sửa bài viết phong cách, cẩm nang phối đồ và tin tức thời trang',
              'For Managers & Owners · Publish and edit style guides, lookbooks, and brand stories',
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-[#1E40AF]"
        >
          <Plus className="h-4 w-4" />
          {tr('Đăng bài viết mới', 'New Article')}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {loading ? (
          <div className="col-span-full w-full py-12 text-center text-sm text-slate-400 dark:text-zinc-500">
            {tr('Đang tải danh sách bài viết...', 'Loading articles...')}
          </div>
        ) : articles.length === 0 ? (
          <div className="col-span-full w-full rounded-2xl border border-dashed border-slate-200 bg-white py-12 px-4 text-center text-sm text-slate-400 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400">
            {tr(
              'Chưa có bài viết nào được đăng. Bấm "Đăng bài viết mới" để tạo bài đầu tiên.',
              'No articles published yet. Click "New Article" to create your first post.',
            )}
          </div>
        ) : (
          articles.map((art) => {
            const rawCover = (art.coverImageUrl || '').trim();
            const coverSrc = rawCover ? normalizeDriveShareImageUrl(rawCover) : '';
            const showFallback = !coverSrc || Boolean(failedImages[art.id]);

            return (
              <div
                key={art.id}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden rounded-t-xl bg-slate-100 dark:bg-zinc-800 dark:text-zinc-100">
                  {showFallback ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-slate-100 text-slate-400 dark:bg-zinc-800/80 dark:text-zinc-500">
                      <ImageOff className="h-7 w-7" aria-hidden="true" />
                      <span className="text-[11px] font-medium">{tr('Chưa có ảnh bìa', 'No cover image')}</span>
                    </div>
                  ) : (
                    <img
                      src={coverSrc}
                      alt={art.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={() =>
                        setFailedImages((prev) => (prev[art.id] ? prev : { ...prev, [art.id]: true }))
                      }
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
                    <span className="truncate rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-[#1D4ED8] dark:bg-blue-500/15 dark:text-blue-300">
                      {categoryLabel(art.category)}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 tabular-nums">
                      <Clock className="h-3 w-3" />
                      {art.readTimeMin} {tr('phút đọc', 'min read')}
                    </span>
                  </div>
                  <h3 className="mt-2 line-clamp-2 text-sm font-bold text-slate-900 dark:text-zinc-100">{art.title}</h3>
                  <p className="mt-1 line-clamp-2 flex-1 text-xs text-slate-600 dark:text-zinc-400">{art.excerpt}</p>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-400 dark:border-zinc-800 dark:text-zinc-500">
                    <span className="shrink-0 tabular-nums">
                      {Number.isFinite(Date.parse(art.publishedAt))
                        ? new Date(art.publishedAt).toLocaleDateString(dateLocale)
                        : tr('Vừa đăng', 'Just published')}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(art)}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        {tr('Sửa bài', 'Edit')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteArticle(art.id)}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-100 hover:text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        {tr('Xóa bài', 'Delete')}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {showModal && (
        <BodyPortal>
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 px-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(1rem+env(safe-area-inset-top,0px))] sm:p-4"
            onClick={closeModal}
            role="dialog"
            aria-modal="true"
            aria-label={editingArticle ? tr('Chỉnh sửa bài viết', 'Edit Article') : tr('Đăng bài viết mới', 'New Article')}
          >
            <div
              className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6 dark:bg-zinc-900 dark:text-zinc-100"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-zinc-800">
                <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100">
                  {editingArticle ? tr('Chỉnh sửa bài viết', 'Edit Article') : tr('Đăng bài viết mới', 'New Article')}
                </h3>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label={tr('Đóng biểu mẫu bài viết', 'Close article form')}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitArticle} className="mt-4 space-y-3.5">
                <div>
                  <label htmlFor="article-title" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    {tr('Tiêu đề bài viết *', 'Article Title *')}
                  </label>
                  <input
                    id="article-title"
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={tr('Ví dụ: Bí quyết phối đồ cùng áo thun Oversize tôn dáng', 'e.g. How to style an oversized tee effortlessly')}
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none sm:text-sm dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="article-category" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                      {tr('Chuyên mục', 'Category')}
                    </label>
                    <select
                      id="article-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none sm:text-sm dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    >
                      {categoryOptions.map((cat) => (
                        <option key={cat} value={cat}>
                          {categoryLabel(cat)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="article-read-time" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                      {tr('Thời gian đọc (phút)', 'Read Time (min)')}
                    </label>
                    <input
                      id="article-read-time"
                      type="number"
                      min={1}
                      max={30}
                      value={readTimeMin}
                      onChange={(e) => setReadTimeMin(e.target.value)}
                      className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-base tabular-nums text-slate-900 focus:border-[#1D4ED8] focus:outline-none sm:text-sm dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label htmlFor="article-cover" className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    {tr('Ảnh bìa bài viết (Dán URL hoặc tải lên Google Drive)', 'Cover Image (Paste URL or Upload to Google Drive)')}
                  </label>
                  <input
                    id="article-cover"
                    type="text"
                    value={coverImageUrl}
                    onChange={(e) => {
                      setCoverPreviewFailed(false);
                      setCoverImageUrl(e.target.value);
                    }}
                    placeholder={tr('https://... hoặc /...', 'https://... or /...')}
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none sm:text-sm dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleCoverFilePicked}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                    >
                      <CloudUpload className="h-4 w-4" aria-hidden="true" />
                      {uploadingCover
                        ? tr('Đang tải lên Drive...', 'Uploading to Drive...')
                        : driveReconnectNeeded
                          ? tr('Kết nối lại Google Drive', 'Reconnect Google Drive')
                          : tr('Tải ảnh lên Google Drive', 'Upload to Google Drive')}
                    </button>
                    {coverImageUrl.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setCoverImageUrl('');
                          setCoverPreviewFailed(false);
                        }}
                        className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
                      >
                        {tr('Xóa ảnh bìa', 'Remove Cover')}
                      </button>
                    )}
                  </div>
                  <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-100">
                    {!normalizedPreviewUrl || coverPreviewFailed ? (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-slate-400 dark:text-zinc-500">
                        <ImageOff className="h-6 w-6" aria-hidden="true" />
                        <span className="text-[11px] font-medium">
                          {coverPreviewFailed
                            ? tr('Không tải được ảnh bìa từ URL này', 'Could not load cover from this URL')
                            : tr('Chưa chọn ảnh bìa', 'No cover selected')}
                        </span>
                      </div>
                    ) : (
                      <img
                        src={normalizedPreviewUrl}
                        alt={tr('Xem trước ảnh bìa bài viết', 'Article cover preview')}
                        referrerPolicy="no-referrer"
                        onError={() => setCoverPreviewFailed(true)}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="article-excerpt" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    {tr('Đoạn tóm tắt (Excerpt)', 'Excerpt')}
                  </label>
                  <textarea
                    id="article-excerpt"
                    rows={2}
                    value={excerpt}
                    onChange={(e) => setExcerpt(e.target.value)}
                    placeholder={tr('Tóm tắt ngắn 1-2 câu về bài viết...', 'Short 1-2 sentence summary...')}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none sm:text-sm dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>

                <div>
                  <label htmlFor="article-content" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    {tr('Nội dung bài viết *', 'Article Content *')}
                  </label>
                  <textarea
                    id="article-content"
                    required
                    rows={6}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder={tr('Nội dung chi tiết bài viết...', 'Full article content...')}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none sm:text-sm dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="flex-1 rounded-lg border border-slate-300 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    {tr('Hủy', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={saving || uploadingCover}
                    className="flex-1 rounded-lg bg-[#1D4ED8] py-2.5 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                  >
                    {saving
                      ? tr('Đang lưu...', 'Saving...')
                      : editingArticle
                        ? tr('Lưu cập nhật', 'Save Changes')
                        : tr('Xuất bản bài viết', 'Publish Article')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </BodyPortal>
      )}
    </div>
  );
}
