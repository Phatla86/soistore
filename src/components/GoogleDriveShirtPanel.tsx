import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, FolderOpen, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import {
  buildDriveProxyFallbackUrl,
  buildDriveThumbnailFallbackUrl,
  preloadGoogleDriveGis,
  type DriveFileItem,
  type DriveFolderInfo,
} from '../lib/googleDrive';
import { useI18n } from '../contexts/LanguageContext';
import { MobileSheet } from './MobileSheet';

interface GoogleDriveShirtPanelProps {
  connected: boolean;
  connecting: boolean;
  userEmail: string | null;
  folder: DriveFolderInfo | null;
  autoUpload: boolean;
  files: DriveFileItem[];
  loadingFiles: boolean;
  error: string;
  onConnect: () => Promise<void>;
  onDisconnect: () => void;
  onToggleAutoUpload: (enabled: boolean) => void;
  onRefresh: () => Promise<void>;
  onDeleteFile: (file: DriveFileItem) => Promise<void>;
  onUseAsPrimary?: (file: DriveFileItem) => Promise<void> | void;
  onUseAsSecondary?: (file: DriveFileItem) => Promise<void> | void;
  onCopyPublicLink?: (file: DriveFileItem) => Promise<void> | void;
}

function formatFileSize(sizeStr?: string): string {
  const bytes = Number(sizeStr || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function DriveThumbnailImg({ file }: { file: DriveFileItem }) {
  const candidates = Array.from(
    new Set(
      [
        file.thumbnailLink || '',
        file.publicImageUrl || '',
        buildDriveThumbnailFallbackUrl(file.id),
        buildDriveProxyFallbackUrl(file.id),
      ].filter(Boolean),
    ),
  );
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    setIdx(0);
  }, [file.id, file.thumbnailLink, file.publicImageUrl, file.shared]);
  const src = candidates[idx];

  if (!src) {
    return (
      <div className="flex h-full items-center justify-center text-slate-400">
        <FolderOpen className="h-5 w-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={file.name}
      referrerPolicy="no-referrer"
      onError={() => setIdx((prev) => prev + 1)}
      className="h-full w-full object-cover"
    />
  );
}

export function GoogleDriveShirtPanel({
  connected,
  connecting,
  userEmail,
  folder,
  autoUpload,
  files,
  loadingFiles,
  error,
  onConnect,
  onDisconnect,
  onToggleAutoUpload,
  onRefresh,
  onDeleteFile,
  onUseAsPrimary,
  onUseAsSecondary,
  onCopyPublicLink,
}: GoogleDriveShirtPanelProps) {
  const { tr } = useI18n();
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<DriveFileItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);

  useEffect(() => {
    preloadGoogleDriveGis();
  }, []);

  const handleConfirmDelete = async () => {
    if (!confirmDeleteFile) return;
    setDeleting(true);
    try {
      await onDeleteFile(confirmDeleteFile);
      setConfirmDeleteFile(null);
    } finally {
      setDeleting(false);
    }
  };

  const runFileAction = async (fileId: string, fn: (() => Promise<void> | void) | undefined) => {
    if (!fn) return;
    setBusyFileId(fileId);
    try {
      await fn();
    } finally {
      setBusyFileId(null);
    }
  };

  return (
    <>
      <section className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 sm:p-5 dark:border-blue-500/30 dark:bg-blue-950/25">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex w-full min-w-0 flex-1 items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-white text-[#1D4ED8] shadow-xs dark:border-blue-500/30 dark:bg-zinc-900 dark:text-blue-400">
              <FolderOpen className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-sm font-bold text-slate-900 break-words dark:text-zinc-100">
                {tr('Thư mục Google Drive chứa ảnh áo', 'Google Drive Shirt Photos Folder')}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 break-words dark:text-zinc-300">
                {connected && folder ? (
                  <>
                    {tr('Đang kết nối thư mục', 'Connected to folder')} <strong>{folder.name}</strong>
                    {userEmail ? ` (${userEmail})` : ''}.{' '}
                    {tr(
                      'Ảnh tải lên sẽ tự bật công khai và đổi thành link ảnh cố định trên web.',
                      'Uploaded images are automatically set public and converted to stable web links.',
                    )}
                  </>
                ) : (
                  tr(
                    'Kết nối Google Drive (GIS độc lập) để tự động lưu ảnh vào thư mục "ảnh áo", bật công khai và gắn link ảnh ổn định trên iOS & mọi trình duyệt.',
                    'Connect Google Drive (standalone GIS) to auto-save uploads into "ảnh áo", make them public, and generate stable URLs across all browsers.',
                  )
                )}
              </p>
            </div>
          </div>

          {!connected ? (
            <button
              type="button"
              disabled={connecting}
              onClick={() => void onConnect()}
              className="inline-flex h-10 items-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 shadow-xs transition-colors hover:border-slate-400 hover:bg-slate-50 disabled:opacity-60 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              >
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>{connecting ? tr('Đang kết nối...', 'Connecting...') : tr('Kết nối Google Drive', 'Connect Google Drive')}</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {folder?.webViewLink && (
                <a
                  href={folder.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr('Mở thư mục Drive', 'Open Drive Folder')}
                </a>
              )}
              <button
                type="button"
                disabled={loadingFiles}
                onClick={() => void onRefresh()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-500 disabled:opacity-60 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingFiles ? 'animate-spin' : ''}`} aria-hidden="true" />
                {tr('Làm mới', 'Refresh')}
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:text-slate-900 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
              >
                {tr('Ngắt phiên', 'Disconnect')}
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-rose-500/35 dark:bg-rose-950/40 dark:text-rose-200">
            <span className="min-w-0 flex-1">{error}</span>
            <button
              type="button"
              disabled={connecting}
              onClick={() => void onConnect()}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-red-300 bg-white px-2.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60 dark:border-rose-500/40 dark:bg-zinc-900 dark:text-rose-300 dark:hover:bg-rose-950/60"
            >
              <RefreshCw className={`h-3 w-3 ${connecting ? 'animate-spin' : ''}`} aria-hidden="true" />
              {tr('Kết nối lại Google Drive', 'Reconnect Google Drive')}
            </button>
          </div>
        )}

        {connected && folder && (
          <div className="mt-3 space-y-3 border-t border-blue-100 pt-3 dark:border-blue-500/20">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 dark:text-zinc-200">
              <input
                type="checkbox"
                checked={autoUpload}
                onChange={(e) => onToggleAutoUpload(e.target.checked)}
                className="h-4 w-4 accent-[#1D4ED8]"
              />
              <UploadCloud className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              {tr(
                'Tự động lưu Drive & đổi thành link ảnh trên trang mỗi khi tải ảnh lên',
                'Auto-save uploads to Drive and use public image URLs',
              )}
            </label>

            {loadingFiles ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="soi-skeleton h-24 rounded-lg border border-blue-100 dark:border-zinc-800" />
                ))}
              </div>
            ) : files.length === 0 ? (
              <p className="rounded-lg border border-dashed border-blue-200 bg-white/70 px-3 py-4 text-center text-xs text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                {tr('Thư mục', 'Folder')} <strong>{folder.name}</strong>{' '}
                {tr(
                  'đã sẵn sàng trên Google Drive nhưng chưa có ảnh nào. Hãy tải ảnh áo lên trong biểu mẫu sản phẩm để tự động lưu & gắn link vào đây.',
                  'is ready on Google Drive but has no images yet. Upload shirt photos in the product form to auto-save them here.',
                )}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                {files.slice(0, 10).map((file) => {
                  const isBusy = busyFileId === file.id;
                  return (
                    <div
                      key={file.id}
                      className="group flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                    >
                      <div className="relative aspect-[4/3] bg-slate-100 dark:bg-zinc-900 dark:text-zinc-100">
                        <DriveThumbnailImg file={file} />
                        {file.shared && (
                          <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded bg-emerald-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            <Check className="h-2.5 w-2.5" aria-hidden="true" />
                            {tr('Công khai', 'Public')}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFile(file)}
                          aria-label={tr(`Xóa ${file.name} khỏi Google Drive`, `Delete ${file.name} from Google Drive`)}
                          className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-md bg-white/95 text-red-600 shadow-xs hover:bg-red-50 dark:bg-zinc-900 dark:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                        <div className="min-w-0">
                          <p className="truncate text-[11px] font-medium text-slate-800 dark:text-zinc-100" title={file.name}>
                            {file.name}
                          </p>
                          {file.size && (
                            <p className="font-mono text-[10px] text-slate-400 dark:text-zinc-400">{formatFileSize(file.size)}</p>
                          )}
                        </div>
                        {file.webViewLink && (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={tr(`Mở ${file.name} trên Google Drive`, `Open ${file.name} on Google Drive`)}
                            className="shrink-0 text-[#1D4ED8] hover:text-[#1E40AF] dark:text-blue-400 dark:hover:text-blue-300"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                      {(onUseAsPrimary || onUseAsSecondary || onCopyPublicLink) && (
                        <div className="flex flex-wrap gap-1 border-t border-slate-100 bg-slate-50/70 px-1.5 py-1.5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                          {onUseAsPrimary && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void runFileAction(file.id, () => onUseAsPrimary(file))}
                              className="flex-1 rounded border border-blue-200 bg-white px-1.5 py-1 text-[10px] font-semibold text-[#1D4ED8] hover:bg-blue-50 disabled:opacity-50 dark:bg-zinc-900 dark:border-zinc-800 dark:text-blue-400"
                            >
                              {tr('Ảnh chính', 'Primary')}
                            </button>
                          )}
                          {onUseAsSecondary && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void runFileAction(file.id, () => onUseAsSecondary(file))}
                              className="flex-1 rounded border border-slate-200 bg-white px-1.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
                            >
                              {tr('Ảnh phụ', 'Secondary')}
                            </button>
                          )}
                          {onCopyPublicLink && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void runFileAction(file.id, () => onCopyPublicLink(file))}
                              aria-label={tr(`Sao chép link công khai của ${file.name}`, `Copy public link for ${file.name}`)}
                              title={tr('Sao chép link ảnh', 'Copy image link')}
                              className="inline-flex items-center justify-center rounded border border-slate-200 bg-white px-1.5 py-1 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
                            >
                              <Copy className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      <MobileSheet
        open={Boolean(confirmDeleteFile)}
        onClose={() => setConfirmDeleteFile(null)}
        title={tr('Xác nhận xóa ảnh trên Google Drive', 'Confirm Delete from Google Drive')}
        subtitle={confirmDeleteFile?.name}
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
            {tr('Bạn có chắc muốn xóa tệp', 'Are you sure you want to delete')}{' '}
            <strong className="text-slate-900 dark:text-zinc-100">{confirmDeleteFile?.name}</strong>{' '}
            {tr('khỏi thư mục', 'from folder')}{' '}
            <strong className="text-slate-900 dark:text-zinc-100">{folder?.name || 'Google Drive'}</strong>?{' '}
            {tr('Thao tác này không thể hoàn tác.', 'This action cannot be undone.')}
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteFile(null)}
              className="h-10 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
              className="h-10 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {deleting ? tr('Đang xóa...', 'Deleting...') : tr('Xóa khỏi Drive', 'Delete from Drive')}
            </button>
          </div>
        </div>
      </MobileSheet>
    </>
  );
}
