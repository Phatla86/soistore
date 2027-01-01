import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, CheckSquare, Loader2, ShieldCheck, Square, Upload, X } from 'lucide-react';
import { BodyPortal } from './BodyPortal';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import type { Order } from '../types';
import { formatVND, isSafeImageUrl } from '../utils/commerce';
import { prepareImageDataUrlForUpload, uploadImageDataUrl } from '../utils/mediaUpload';

interface PackingProofModalProps {
  order: Order | null;
  open: boolean;
  onClose: () => void;
}

export function PackingProofModal({ order, open, onClose }: PackingProofModalProps) {
  const { attachOrderPackingProof, user, notify } = useApp();
  const { tr } = useI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [packedBy, setPackedBy] = useState(() => user?.displayName || 'Kho SỢI STORE');
  const [checkedIdx, setCheckedIdx] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!open || !order) {
      stopCamera();
      setCameraError('');
      setPreviewDataUrl('');
      setCheckedIdx({});
      return;
    }
    setPackedBy((prev) => prev || user?.displayName || 'Kho SỢI STORE');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stopCamera();
    };
  }, [open, order, onClose, stopCamera, user?.displayName]);

  const startCamera = useCallback(async () => {
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        tr(
          'Trình duyệt không hỗ trợ bật camera trực tiếp. Hãy dùng nút Tải ảnh từ thiết bị.',
          'Live camera is not supported in this browser. Use Upload from device instead.',
        ),
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setPreviewDataUrl('');
      setCameraActive(true);
    } catch {
      setCameraError(
        tr(
          'Không mở được camera. Vui lòng cấp quyền hoặc chọn ảnh gói hàng có sẵn từ thiết bị.',
          'Could not open camera. Please grant permission or upload a photo from your device.',
        ),
      );
    }
  }, [tr]);

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth <= 0 || video.videoHeight <= 0) {
      notify(tr('Camera chưa sẵn sàng khung hình.', 'Camera frame is not ready yet.'), 'error');
      return;
    }
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    setPreviewDataUrl(dataUrl);
    stopCamera();
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    try {
      const prepared = await prepareImageDataUrlForUpload(file, { maxDim: 1280, quality: 0.86 });
      setPreviewDataUrl(prepared);
      stopCamera();
      setCameraError('');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : tr('Không thể đọc tệp ảnh.', 'Could not read image file.'),
        'error',
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveProof = async () => {
    if (!order || !previewDataUrl) return;
    setSaving(true);
    try {
      const uploaded = await uploadImageDataUrl(previewDataUrl);
      await attachOrderPackingProof(order.id, uploaded.url, packedBy.trim() || 'Kho SỢI STORE');
      notify(
        tr(
          `Đã lưu ảnh đóng gói xác thực cho đơn ${order.orderCode}.`,
          `Saved packing verification photo for order ${order.orderCode}.`,
        ),
        'success',
      );
      onClose();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : tr('Lỗi lưu ảnh đóng gói.', 'Failed to save packing photo.'),
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  if (!open || !order) return null;

  const totalUnits = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const checkedCount = order.items.filter((_, idx) => checkedIdx[idx]).length;
  const allChecked = order.items.length > 0 && checkedCount === order.items.length;

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-end justify-center bg-black/55 pt-[calc(1rem+env(safe-area-inset-top,0px))] backdrop-blur-[2px] sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label={tr(`Chụp ảnh đóng gói đơn ${order.orderCode}`, `Capture packing photo for ${order.orderCode}`)}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="soi-sheet-in flex max-h-[calc(100dvh-env(safe-area-inset-top,0px)-1rem)] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom,0px)] shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 sm:max-h-[92dvh] sm:max-w-xl sm:rounded-2xl sm:pb-0"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                {tr('Soạn hàng & Ảnh đóng gói ·', 'Pick & Packing Photo ·')}{' '}
                <span className="font-mono text-[#1D4ED8] dark:text-blue-400">{order.orderCode}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                {order.customerName} · {totalUnits} {tr('áo', 'pcs')} · {formatVND(order.total)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Đóng cửa sổ chụp ảnh đóng gói', 'Close packing photo modal')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            {/* Picking Checklist */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                  {tr(
                    `Kiểm tra đủ mẫu & đúng size (${checkedCount}/${order.items.length} dòng)`,
                    `Verify items & sizes (${checkedCount}/${order.items.length} lines)`,
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const next: Record<number, boolean> = {};
                    order.items.forEach((_, idx) => {
                      next[idx] = !allChecked;
                    });
                    setCheckedIdx(next);
                  }}
                  className="text-[11px] font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
                >
                  {allChecked ? tr('Bỏ tick tất cả', 'Uncheck all') : tr('Tick đủ tất cả', 'Check all')}
                </button>
              </div>
              <ul className="mt-2.5 space-y-1.5">
                {order.items.map((item, idx) => {
                  const checked = Boolean(checkedIdx[idx]);
                  return (
                    <li key={`${item.productId}-${item.size}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => setCheckedIdx((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                          checked
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200'
                            : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400 dark:bg-zinc-800/60 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {checked ? (
                            <CheckSquare className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Square className="h-4 w-4 shrink-0 text-slate-400 dark:text-zinc-500" />
                          )}
                          <span className="truncate font-semibold">{item.name}</span>
                          <span className="shrink-0 text-slate-500 dark:text-zinc-400">({item.color})</span>
                        </span>
                        <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-900 tabular-nums dark:bg-zinc-800 dark:text-zinc-100">
                          Size {item.size} ×{item.quantity}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Existing proof notice */}
            {order.packingProofUrl && isSafeImageUrl(order.packingProofUrl) && !previewDataUrl && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-500/30 dark:bg-emerald-950/30">
                <p className="flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
                  <ShieldCheck className="h-4 w-4" />
                  {tr('Đơn này đã có ảnh đóng gói xác thực', 'Verified packing photo attached')}
                  {order.packedBy ? ` · ${tr('NV:', 'Staff:')} ${order.packedBy}` : ''}
                </p>
                <img
                  src={order.packingProofUrl}
                  alt={tr(`Ảnh đóng gói ${order.orderCode}`, `Packing photo ${order.orderCode}`)}
                  className="mt-2 h-40 w-full rounded-lg border border-emerald-200 bg-white object-cover dark:border-emerald-500/30 dark:bg-zinc-900"
                />
              </div>
            )}

            {/* Live Camera / Captured Image Area */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
              <div className="relative aspect-[4/3] w-full">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                />
                <canvas ref={canvasRef} className="hidden" />

                {previewDataUrl && (
                  <img
                    src={previewDataUrl}
                    alt={tr('Ảnh gói hàng vừa chụp', 'Captured package photo')}
                    className="h-full w-full object-contain bg-slate-950"
                  />
                )}

                {!cameraActive && !previewDataUrl && (
                  <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-slate-200">
                    <Camera className="h-10 w-10 text-slate-400" />
                    <p className="max-w-xs text-xs leading-relaxed text-slate-300">
                      {tr(
                        'Chụp trực tiếp kiện hàng đã mở tem + đủ số áo. Ảnh sẽ hiển thị tại trang Tra cứu đơn của khách.',
                        'Capture the sealed parcel with its label visible. This photo appears on customer order tracking.',
                      )}
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => void startCamera()}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                      >
                        <Camera className="h-4 w-4" />
                        {tr('Mở camera chụp ngay', 'Open Camera')}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-4 text-xs font-semibold text-white hover:bg-slate-700"
                      >
                        <Upload className="h-4 w-4" />
                        {tr('Tải ảnh từ máy', 'Upload Photo')}
                      </button>
                    </div>
                  </div>
                )}

                {cameraActive && (
                  <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-2 px-4">
                    <button
                      type="button"
                      onClick={handleCaptureFrame}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 text-xs font-bold text-white shadow-lg hover:bg-[#1E40AF]"
                    >
                      <Camera className="h-4 w-4" />
                      {tr('Chụp ảnh gói hàng', 'Capture Photo')}
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="h-10 rounded-full bg-black/70 px-4 text-xs font-semibold text-white"
                    >
                      {tr('Tắt cam', 'Stop')}
                    </button>
                  </div>
                )}
              </div>
              {cameraError && (
                <p className="bg-amber-950/90 px-3 py-2 text-xs text-amber-200">{cameraError}</p>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void handleFileChange(e.target.files?.[0])}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  {tr('Nhân viên soạn & đóng gói', 'Packed by')}
                </label>
                <input
                  value={packedBy}
                  onChange={(e) => setPackedBy(e.target.value)}
                  placeholder={tr('Tên nhân viên kho', 'Warehouse staff name')}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                />
              </div>
              <div className="flex items-end gap-2">
                {previewDataUrl && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewDataUrl('');
                        void startCamera();
                      }}
                      className="h-10 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      {tr('Chụp lại', 'Retake')}
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-10 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      {tr('Đổi ảnh', 'Change')}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              {tr('Đóng', 'Close')}
            </button>
            <button
              type="button"
              disabled={!previewDataUrl || saving}
              onClick={() => void handleSaveProof()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#141413] px-5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {saving ? tr('Đang tải ảnh...', 'Uploading...') : tr('Lưu ảnh đóng gói lên đơn', 'Save Packing Photo')}
            </button>
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}
