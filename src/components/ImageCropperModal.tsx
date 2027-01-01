import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cloud, Crop, X } from 'lucide-react';
import { useI18n } from '../contexts/LanguageContext';
import { preloadGoogleDriveGis } from '../lib/googleDrive';
import { BodyPortal } from './BodyPortal';

interface ImageCropperModalProps {
  open: boolean;
  dataUrl: string;
  driveConnected?: boolean;
  driveAutoUpload?: boolean;
  driveConnecting?: boolean;
  onConnectDriveAndConfirm?: (croppedDataUrl: string) => void;
  onClose: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

function renderCroppedCanvasDataUrl(
  img: HTMLImageElement,
  zoom: number,
  offsetX: number,
  offsetY: number,
): string | null {
  if (!img.naturalWidth || !img.naturalHeight) return null;
  const targetW = 1200;
  const targetH = 900; // 4:3 studio ratio
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#F3EFE7';
  ctx.fillRect(0, 0, targetW, targetH);

  const baseScale = Math.max(targetW / img.naturalWidth, targetH / img.naturalHeight);
  const drawW = img.naturalWidth * baseScale * zoom;
  const drawH = img.naturalHeight * baseScale * zoom;
  const dx = (targetW - drawW) / 2 + offsetX * 3;
  const dy = (targetH - drawH) / 2 + offsetY * 3;
  ctx.drawImage(img, dx, dy, drawW, drawH);
  return canvas.toDataURL('image/jpeg', 0.88);
}

export function ImageCropperModal({
  open,
  dataUrl,
  driveConnected = false,
  driveAutoUpload = true,
  driveConnecting = false,
  onConnectDriveAndConfirm,
  onClose,
  onConfirm,
}: ImageCropperModalProps) {
  const { tr } = useI18n();
  const [zoom, setZoom] = useState(1);
  const [offsetY, setOffsetY] = useState(0);
  const [offsetX, setOffsetX] = useState(0);
  const previewImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (open) {
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
      preloadGoogleDriveGis();
    }
  }, [open, dataUrl]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !dataUrl) return null;

  const cropSyncFromPreview = (): string | null => {
    const img = previewImgRef.current;
    if (!img || !img.complete || img.naturalWidth <= 0) return null;
    try {
      return renderCroppedCanvasDataUrl(img, zoom, offsetX, offsetY);
    } catch {
      return null;
    }
  };

  const handleApply = () => {
    const syncCropped = cropSyncFromPreview();
    if (syncCropped) {
      onConfirm(syncCropped);
      return;
    }
    const img = new Image();
    img.onload = () => {
      onConfirm(renderCroppedCanvasDataUrl(img, zoom, offsetX, offsetY) || dataUrl);
    };
    img.onerror = () => onConfirm(dataUrl);
    img.src = dataUrl;
  };

  const handleConnectDriveAndApply = () => {
    if (!onConnectDriveAndConfirm) return;
    // Synchronous crop ensures GIS OAuth2 initTokenClient popup runs inside the user click gesture (iOS Safari safe).
    const cropped = cropSyncFromPreview() || dataUrl;
    onConnectDriveAndConfirm(cropped);
  };

  const showConnectCta = Boolean(!driveConnected && driveAutoUpload && onConnectDriveAndConfirm);

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(1rem+env(safe-area-inset-top,0px))] backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Cắt ảnh tỉ lệ 4:3', 'Crop image 4:3')}
      onClick={onClose}
    >
      <div
        className="soi-modal-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <p className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-zinc-100">
            <Crop className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
            {tr('Căn khung ảnh sản phẩm (4:3)', 'Crop Product Image (4:3)')}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Đóng cắt ảnh', 'Close image cropper')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-700 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-slate-200 bg-[#F3EFE7] dark:border-zinc-800 dark:bg-zinc-950">
          <img
            ref={previewImgRef}
            src={dataUrl}
            alt={tr('Xem trước cắt ảnh', 'Crop preview')}
            style={{ transform: `translate(${offsetX}px, ${offsetY}px) scale(${zoom})` }}
            className="absolute inset-0 h-full w-full object-cover transition-transform"
          />
        </div>

        <div className="mt-4 space-y-2.5 text-xs text-slate-700 dark:text-zinc-300">
          <label className="flex items-center gap-3">
            <span className="w-16 font-medium">{tr('Thu phóng', 'Zoom')}</span>
            <input
              type="range"
              min={1}
              max={2.4}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1"
            />
          </label>
          <label className="flex items-center gap-3">
            <span className="w-16 font-medium">{tr('Lên/Xuống', 'Vertical')}</span>
            <input
              type="range"
              min={-90}
              max={90}
              step={2}
              value={offsetY}
              onChange={(e) => setOffsetY(Number(e.target.value))}
              className="flex-1"
            />
          </label>
          <label className="flex items-center gap-3">
            <span className="w-16 font-medium">{tr('Trái/Phải', 'Horizontal')}</span>
            <input
              type="range"
              min={-90}
              max={90}
              step={2}
              value={offsetX}
              onChange={(e) => setOffsetX(Number(e.target.value))}
              className="flex-1"
            />
          </label>
        </div>

        {driveConnected && driveAutoUpload && (
          <p className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {tr(
              'Ảnh sẽ tự động lưu vào Google Drive & tự đổi thành link ảnh cố định trên web.',
              'Image will auto-save to Google Drive and convert to a permanent web URL.',
            )}
          </p>
        )}

        {showConnectCta && (
          <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] leading-relaxed text-blue-900 dark:border-blue-500/35 dark:bg-blue-950/40 dark:text-blue-300">
            <Cloud className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
            <span>
              {tr(
                'Chưa kết nối phiên Google Drive. Nhấn nút xanh bên dưới để mở Drive lưu ảnh vào thư mục áo & tự đổi thành link vĩnh viễn.',
                'Google Drive is not connected. Click the blue button below to save into your Drive folder with a permanent link.',
              )}
            </span>
          </p>
        )}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 sm:flex-none dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
          >
            {tr('Hủy', 'Cancel')}
          </button>

          {showConnectCta ? (
            <>
              <button
                type="button"
                onClick={handleApply}
                className="h-10 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
              >
                {tr('Tải không dùng Drive', 'Upload without Drive')}
              </button>
              <button
                type="button"
                disabled={driveConnecting}
                onClick={handleConnectDriveAndApply}
                className="h-10 flex-1 rounded-xl bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
              >
                {driveConnecting
                  ? tr('Đang mở Drive...', 'Opening Drive...')
                  : tr('Kết nối Drive & Đổi link', 'Connect Drive & Save')}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleApply}
              className="h-10 flex-1 rounded-xl bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              {driveConnected && driveAutoUpload
                ? tr('Cắt, lưu Drive & đổi link', 'Crop & Save to Drive')
                : tr('Cắt & Tải lên', 'Crop & Upload')}
            </button>
          )}
        </div>
      </div>
    </div>
    </BodyPortal>
  );
}
