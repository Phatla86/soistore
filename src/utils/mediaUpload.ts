export interface MediaUploadConfig {
  cloudinaryEnabled: boolean;
  cloudName: string | null;
  uploadPreset: string | null;
}

export interface UploadedImageResult {
  url: string;
  provider: 'cloudinary' | 'local';
}

export const MAX_SERVER_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024;

const CONFIG_CACHE_TTL_MS = 60_000;
let cachedConfig: { value: MediaUploadConfig; expiresAt: number } | null = null;

export function buildCloudinaryUploadEndpoint(cloudName: string): string | null {
  const clean = cloudName.trim();
  if (!clean || !/^[a-zA-Z0-9_-]{2,80}$/.test(clean)) return null;
  return `https://api.cloudinary.com/v1_1/${encodeURIComponent(clean)}/image/upload`;
}

export function isPermanentImageUrl(url: string): boolean {
  const val = url.trim();
  return /^https:\/\//i.test(val);
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  if (!b64) return 0;
  let padding = 0;
  if (b64.endsWith('==')) padding = 2;
  else if (b64.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

export function isValidImageDataUrl(dataUrl: string): boolean {
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl.trim());
}

export function clampResizeDimensions(
  width: number,
  height: number,
  maxDim = 1400,
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(width || 1));
  const safeH = Math.max(1, Math.round(height || 1));
  const cap = Math.max(64, Math.round(maxDim || 1400));
  const longest = Math.max(safeW, safeH);
  if (longest <= cap) return { width: safeW, height: safeH };
  const scale = cap / longest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
    reader.readAsDataURL(file);
  });
}

function reencodeImageDataUrl(dataUrl: string, maxDim: number, quality: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const dims = clampResizeDimensions(img.naturalWidth || maxDim, img.naturalHeight || maxDim, maxDim);
      const canvas = document.createElement('canvas');
      canvas.width = dims.width;
      canvas.height = dims.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Trình duyệt không hỗ trợ xử lý ảnh.'));
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () =>
      reject(
        new Error(
          'Không thể giải mã tệp ảnh này (nếu là HEIC trên một số trình duyệt, vui lòng chuyển sang JPG hoặc PNG).',
        ),
      );
    img.src = dataUrl;
  });
}

export async function prepareImageDataUrlForUpload(
  file: File,
  options?: { maxDim?: number; quality?: number },
): Promise<string> {
  const mime = (file.type || '').toLowerCase();
  const isHeic = mime === 'image/heic' || mime === 'image/heif' || /\.(heic|heif)$/i.test(file.name);
  const isRasterImage =
    ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mime) ||
    /\.(jpe?g|png|webp)$/i.test(file.name);

  if (!isRasterImage && !isHeic) {
    throw new Error('Vui lòng chọn ảnh định dạng JPG, PNG, WebP hoặc HEIC.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Dung lượng tệp gốc tối đa 15MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const maxDim = options?.maxDim ?? 1400;
  const quality = options?.quality ?? 0.86;
  const rawBytes = estimateDataUrlBytes(rawDataUrl);

  if (!isHeic && isValidImageDataUrl(rawDataUrl) && rawBytes > 0 && rawBytes <= 3_200_000) {
    return rawDataUrl;
  }

  let prepared = await reencodeImageDataUrl(rawDataUrl, maxDim, quality);
  if (estimateDataUrlBytes(prepared) > MAX_SERVER_UPLOAD_BYTES) {
    prepared = await reencodeImageDataUrl(rawDataUrl, Math.min(maxDim, 1100), 0.72);
  }
  if (estimateDataUrlBytes(prepared) > MAX_SERVER_UPLOAD_BYTES) {
    throw new Error('Ảnh sau khi nén vẫn vượt quá 4MB. Vui lòng chọn ảnh nhẹ hơn.');
  }
  return prepared;
}

export async function fetchMediaUploadConfig(forceRefresh = false): Promise<MediaUploadConfig> {
  const now = Date.now();
  if (!forceRefresh && cachedConfig && cachedConfig.expiresAt > now) {
    return cachedConfig.value;
  }
  try {
    const resp = await fetch('/api/media/config');
    if (!resp.ok) throw new Error('media config unavailable');
    const json = (await resp.json()) as Partial<MediaUploadConfig>;
    const value: MediaUploadConfig = {
      cloudinaryEnabled: Boolean(json.cloudinaryEnabled && json.cloudName && json.uploadPreset),
      cloudName: typeof json.cloudName === 'string' ? json.cloudName.trim() : null,
      uploadPreset: typeof json.uploadPreset === 'string' ? json.uploadPreset.trim() : null,
    };
    cachedConfig = { value, expiresAt: now + CONFIG_CACHE_TTL_MS };
    return value;
  } catch {
    return { cloudinaryEnabled: false, cloudName: null, uploadPreset: null };
  }
}

export async function uploadImageDataUrl(dataUrl: string): Promise<UploadedImageResult> {
  const config = await fetchMediaUploadConfig();
  if (config.cloudinaryEnabled && config.cloudName && config.uploadPreset) {
    const endpoint = buildCloudinaryUploadEndpoint(config.cloudName);
    if (endpoint) {
      const form = new FormData();
      form.append('file', dataUrl);
      form.append('upload_preset', config.uploadPreset);
      const cResp = await fetch(endpoint, { method: 'POST', body: form });
      const cJson = (await cResp.json().catch(() => ({}))) as {
        secure_url?: string;
        error?: { message?: string };
      };
      if (cResp.ok && typeof cJson.secure_url === 'string' && cJson.secure_url.startsWith('https://')) {
        return { url: cJson.secure_url, provider: 'cloudinary' };
      }
      throw new Error(cJson.error?.message || 'Tải ảnh lên Cloudinary thất bại. Kiểm tra lại CLOUDINARY_UPLOAD_PRESET (chế độ Unsigned).');
    }
  }

  const resp = await fetch('/api/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl }),
  });
  const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!resp.ok || !data.url) {
    throw new Error(data.error || 'Tải ảnh lên thất bại.');
  }
  return { url: data.url, provider: 'local' };
}
