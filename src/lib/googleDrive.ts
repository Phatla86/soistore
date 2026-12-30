export const GOOGLE_DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;
export const DEFAULT_DRIVE_FOLDER_NAME = 'ảnh áo';
export const DRIVE_PREFS_STORAGE_KEY = 'soi_studio_drive_prefs_v1';
export const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

export interface DriveFolderInfo {
  id: string;
  name: string;
  webViewLink: string;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  thumbnailLink?: string;
  createdTime?: string;
  size?: string;
  shared?: boolean;
  publicImageUrl?: string;
}

export interface DrivePreferences {
  autoUpload: boolean;
  folderName: string;
  cachedFolder?: DriveFolderInfo | null;
}

export interface DriveConnectResult {
  user: { email: string | null };
  accessToken: string;
  expiresAt: number;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
  error_description?: string;
  error_subtype?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

interface GoogleIdentityWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          hint?: string;
          callback: (resp: GisTokenResponse) => void;
          error_callback?: (err: GisErrorResponse) => void;
        }) => GisTokenClient;
        revoke?: (token: string, done?: () => void) => void;
      };
    };
  };
}

const DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{10,120}$/;

export function isValidDriveFileId(fileId: string): boolean {
  return DRIVE_FILE_ID_REGEX.test(fileId.trim());
}

export function buildPublicDriveImageUrl(fileId: string): string {
  const clean = fileId.trim();
  return `https://lh3.googleusercontent.com/d/${encodeURIComponent(clean)}`;
}

export function buildDriveThumbnailFallbackUrl(fileId: string): string {
  const clean = fileId.trim();
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(clean)}&sz=w1600`;
}

export function buildDriveProxyFallbackUrl(fileId: string): string {
  const clean = fileId.trim();
  return `/api/media/drive-proxy?id=${encodeURIComponent(clean)}`;
}

export function extractGoogleDriveFileId(rawUrl: string): string | null {
  const value = rawUrl.trim();
  if (!value) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'lh3.googleusercontent.com' || host.endsWith('.googleusercontent.com')) {
    const match = /^\/d\/([a-zA-Z0-9_-]{10,120})(?:=.*)?$/.exec(parsed.pathname);
    if (match && isValidDriveFileId(match[1])) return match[1];
  }
  if (host === 'drive.google.com' || host === 'docs.google.com') {
    const fileMatch = /^\/file\/d\/([a-zA-Z0-9_-]{10,120})(?:\/.*)?$/.exec(parsed.pathname);
    if (fileMatch && isValidDriveFileId(fileMatch[1])) return fileMatch[1];
    const queryId = parsed.searchParams.get('id')?.trim() || '';
    if (queryId && isValidDriveFileId(queryId)) return queryId;
  }
  return null;
}

export function normalizeDriveShareImageUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const id = extractGoogleDriveFileId(trimmed);
  return id ? buildPublicDriveImageUrl(id) : trimmed;
}

export class DriveAuthError extends Error {
  constructor(message = 'Phiên kết nối Google Drive đã hết hạn. Vui lòng bấm "Kết nối lại Google Drive".') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

// Keep OAuth access token strictly in memory — never persist to localStorage/sessionStorage.
let cachedDriveAccessToken: string | null = null;
let cachedDriveTokenExpiresAt = 0;
let cachedDriveUserEmail: string | null = null;
let cachedDriveClientId: string | null = null;
const sessionFolderCache = new Map<string, DriveFolderInfo>();
let gisScriptLoadPromise: Promise<void> | null = null;

function getBuildTimeDriveClientId(): string {
  try {
    // Access literally so Vite statically inlines VITE_GOOGLE_DRIVE_CLIENT_ID during production build.
    const val = import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID;
    return typeof val === 'string' ? val.trim() : '';
  } catch {
    return '';
  }
}

export async function resolveGoogleDriveClientId(): Promise<string> {
  if (cachedDriveClientId) return cachedDriveClientId;
  const fromBuild = getBuildTimeDriveClientId();
  if (fromBuild) {
    cachedDriveClientId = fromBuild;
    return fromBuild;
  }
  if (typeof fetch !== 'function') return '';
  try {
    const resp = await fetch('/api/public-config', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!resp.ok) return '';
    const data = (await resp.json().catch(() => ({}))) as { googleDriveClientId?: string };
    const fromServer = String(data.googleDriveClientId || '').trim();
    if (fromServer) {
      cachedDriveClientId = fromServer;
    }
    return fromServer;
  } catch {
    return '';
  }
}

export function loadGoogleIdentityServicesScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Identity Services chỉ hoạt động trên trình duyệt.'));
  }
  const win = window as GoogleIdentityWindow;
  if (win.google?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve();
  }
  if (gisScriptLoadPromise) return gisScriptLoadPromise;

  gisScriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_SRC}"]`);
    if (existing) {
      if ((window as GoogleIdentityWindow).google?.accounts?.oauth2?.initTokenClient) {
        resolve();
        return;
      }
      const onLoad = () => resolve();
      const onErr = () => {
        gisScriptLoadPromise = null;
        reject(new Error('Không thể tải thư viện xác thực Google Identity Services.'));
      };
      existing.addEventListener('load', onLoad, { once: true });
      existing.addEventListener('error', onErr, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptLoadPromise = null;
      reject(new Error('Không thể tải thư viện xác thực Google Identity Services.'));
    };
    document.head.appendChild(script);
  });

  return gisScriptLoadPromise;
}

export function preloadGoogleDriveGis(): void {
  if (typeof window === 'undefined') return;
  void resolveGoogleDriveClientId();
  void loadGoogleIdentityServicesScript().catch(() => {
    // Retry lazily when user clicks Connect
  });
}

export function hasValidDriveAccessToken(nowMs = Date.now()): boolean {
  return Boolean(cachedDriveAccessToken) && nowMs + 60_000 < cachedDriveTokenExpiresAt;
}

export function getDriveAccessToken(nowMs = Date.now()): string | null {
  if (!cachedDriveAccessToken) return null;
  if (cachedDriveTokenExpiresAt > 0 && nowMs + 30_000 >= cachedDriveTokenExpiresAt) {
    cachedDriveAccessToken = null;
    cachedDriveTokenExpiresAt = 0;
    return null;
  }
  return cachedDriveAccessToken;
}

export function setDriveAccessTokenForSession(token: string, expiresInSeconds = 3500, email?: string | null): void {
  cachedDriveAccessToken = token;
  cachedDriveTokenExpiresAt = Date.now() + Math.max(120, Number(expiresInSeconds) || 3500) * 1000;
  if (email !== undefined) {
    cachedDriveUserEmail = email;
  }
}

export function getDriveUserEmail(): string | null {
  return cachedDriveUserEmail;
}

export function clearDriveAccessToken(): void {
  const prevToken = cachedDriveAccessToken;
  cachedDriveAccessToken = null;
  cachedDriveTokenExpiresAt = 0;
  cachedDriveUserEmail = null;
  sessionFolderCache.clear();
  if (prevToken && typeof window !== 'undefined') {
    const revoke = (window as GoogleIdentityWindow).google?.accounts?.oauth2?.revoke;
    if (typeof revoke === 'function') {
      try {
        revoke(prevToken);
      } catch {
        // ignore revoke error
      }
    }
  }
}

export function loadDrivePreferences(): DrivePreferences {
  try {
    const raw = localStorage.getItem(DRIVE_PREFS_STORAGE_KEY);
    if (!raw) return { autoUpload: true, folderName: DEFAULT_DRIVE_FOLDER_NAME, cachedFolder: null };
    const parsed = JSON.parse(raw) as Partial<DrivePreferences>;
    return {
      autoUpload: parsed.autoUpload !== false,
      folderName:
        typeof parsed.folderName === 'string' && parsed.folderName.trim().length > 0
          ? parsed.folderName.trim().slice(0, 80)
          : DEFAULT_DRIVE_FOLDER_NAME,
      cachedFolder:
        parsed.cachedFolder &&
        typeof parsed.cachedFolder.id === 'string' &&
        typeof parsed.cachedFolder.name === 'string' &&
        typeof parsed.cachedFolder.webViewLink === 'string'
          ? parsed.cachedFolder
          : null,
    };
  } catch {
    return { autoUpload: true, folderName: DEFAULT_DRIVE_FOLDER_NAME, cachedFolder: null };
  }
}

export function saveDrivePreferences(prefs: DrivePreferences): void {
  try {
    localStorage.setItem(DRIVE_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function formatDriveAuthError(error: unknown, currentEmail?: string | null): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : typeof error === 'object' && error !== null && 'type' in error
        ? String((error as { type?: unknown }).type || '').toLowerCase()
        : typeof error === 'object' && error !== null && 'error' in error
          ? String((error as { error?: unknown }).error || '').toLowerCase()
          : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  const combined = `${code} ${msg}`.toLowerCase();

  if (code === 'auth/user-mismatch') {
    return currentEmail
      ? `Vui lòng chọn đúng tài khoản Google đang đăng nhập (${currentEmail}) để kết nối Google Drive mà không làm mất quyền chủ shop.`
      : 'Vui lòng chọn đúng tài khoản Google đang đăng nhập để kết nối Google Drive.';
  }
  if (combined.includes('access_denied') || combined.includes('403') || combined.includes('org_internal')) {
    return 'Google từ chối cấp quyền Drive (403 access_denied). Vui lòng kiểm tra tài khoản đã được thêm vào danh sách Test Users của OAuth Client hoặc bấm "Kết nối lại Google Drive".';
  }
  if (code === 'popup_closed' || code === 'auth/popup-closed-by-user' || combined.includes('popup_closed')) {
    return 'Bạn đã đóng cửa sổ xác thực Google Drive trước khi hoàn tất. Vui lòng bấm "Kết nối lại Google Drive".';
  }
  if (
    code === 'popup_failed_to_open' ||
    code === 'auth/popup-blocked' ||
    combined.includes('popup_blocked') ||
    combined.includes('popup_failed_to_open')
  ) {
    return 'Trình duyệt (hoặc iOS Safari) đang chặn cửa sổ bật lên. Vui lòng cho phép cửa sổ bật lên cho trang này và bấm "Kết nối lại Google Drive".';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Yêu cầu kết nối Google Drive trước đó đã bị hủy. Vui lòng thử lại.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'Email này đã liên kết với phương thức đăng nhập khác. Vui lòng dùng đúng tài khoản Google.';
  }
  if (combined.includes('invalid_client') || combined.includes('client_id')) {
    return 'Thiếu hoặc sai cấu hình VITE_GOOGLE_DRIVE_CLIENT_ID. Vui lòng kiểm tra biến môi trường OAuth Client ID trên Cloud Run / AI Studio.';
  }
  return msg || 'Không thể kết nối Google Drive. Vui lòng bấm "Kết nối lại Google Drive".';
}

export async function connectGoogleDrive(options?: { forcePrompt?: boolean }): Promise<DriveConnectResult> {
  const existingToken = !options?.forcePrompt ? getDriveAccessToken() : null;
  if (existingToken) {
    return {
      user: { email: cachedDriveUserEmail || null },
      accessToken: existingToken,
      expiresAt: cachedDriveTokenExpiresAt,
    };
  }

  const clientId = await resolveGoogleDriveClientId();
  if (!clientId) {
    throw new Error(
      'Chưa cấu hình VITE_GOOGLE_DRIVE_CLIENT_ID. Hãy thêm OAuth 2.0 Web Client ID vào biến môi trường Cloud Run / AI Studio để kết nối Google Drive độc lập.',
    );
  }

  await loadGoogleIdentityServicesScript();
  const oauth2 = (window as GoogleIdentityWindow).google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new Error('Thư viện Google Identity Services chưa sẵn sàng. Vui lòng tải lại trang và thử lại.');
  }

  // Only hint the previously connected Drive account so owners can freely pick e.g. soistore39@gmail.com.
  const loginHint = cachedDriveUserEmail || undefined;

  return await new Promise<DriveConnectResult>((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(
        new Error(
          'Hết thời gian chờ xác thực Google Drive (có thể popup bị chặn trên iOS Safari). Vui lòng bấm "Kết nối lại Google Drive".',
        ),
      );
    }, 90_000);

    const finishResolve = (res: DriveConnectResult) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      resolve(res);
    };

    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      reject(err);
    };

    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: GOOGLE_DRIVE_SCOPES.join(' '),
        ...(loginHint ? { hint: loginHint } : {}),
        callback: (resp: GisTokenResponse) => {
          if (resp.error) {
            finishReject(new Error(formatDriveAuthError(resp, loginHint)));
            return;
          }
          if (!resp.access_token) {
            finishReject(new Error('Không nhận được quyền truy cập Google Drive. Vui lòng bấm "Kết nối lại Google Drive".'));
            return;
          }
          const expiresIn = Number(resp.expires_in) || 3500;
          const resolvedEmail = loginHint || cachedDriveUserEmail || null;
          setDriveAccessTokenForSession(resp.access_token, expiresIn, resolvedEmail);
          finishResolve({
            user: { email: resolvedEmail },
            accessToken: resp.access_token,
            expiresAt: cachedDriveTokenExpiresAt,
          });
        },
        error_callback: (err: GisErrorResponse) => {
          finishReject(new Error(formatDriveAuthError(err, loginHint)));
        },
      });

      tokenClient.requestAccessToken({
        prompt: options?.forcePrompt ? 'consent select_account' : 'select_account',
        ...(loginHint ? { hint: loginHint } : {}),
      });
    } catch (err) {
      finishReject(new Error(formatDriveAuthError(err, loginHint)));
    }
  });
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function slugifyVietnameseFilename(input: string): string {
  const base = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'anh-ao';
}

export function parseImageDataUrl(
  dataUrl: string,
): { mimeType: string; ext: string; base64: string } | null {
  const match = dataUrl.trim().match(/^data:(image\/(jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const base64 = match[3].replace(/\s+/g, '');
  if (!base64) return null;
  return { mimeType, ext, base64 };
}

export function buildShirtDriveFileName(
  productName: string,
  slot: 'primary' | 'secondary',
  mimeType: string,
  now = new Date(),
): string {
  const slug = slugifyVietnameseFilename(productName);
  const slotLabel = slot === 'secondary' ? 'phu' : 'chinh';
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const lower = mimeType.toLowerCase();
  const ext = lower.includes('png') ? 'png' : lower.includes('webp') ? 'webp' : 'jpg';
  return `${slug}-${slotLabel}-${stamp}.${ext}`;
}

async function handleDriveResponse<T>(resp: Response, fallbackError: string): Promise<T> {
  if (resp.status === 401) {
    clearDriveAccessToken();
    throw new DriveAuthError();
  }
  if (resp.status === 403) {
    const data403 = (await resp.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new DriveAuthError(
      data403.error?.message
        ? `Google Drive từ chối quyền truy cập (403): ${data403.error.message}. Vui lòng kết nối lại Google Drive.`
        : 'Google Drive từ chối quyền truy cập (403). Vui lòng bấm "Kết nối lại Google Drive".',
    );
  }
  const data = (await resp.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!resp.ok) {
    throw new Error(data.error?.message || fallbackError);
  }
  return data;
}

export async function makeDriveFilePublic(accessToken: string, fileId: string): Promise<void> {
  if (!isValidDriveFileId(fileId)) {
    throw new Error('Mã tệp Google Drive không hợp lệ.');
  }
  const resp = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId.trim())}/permissions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    },
  );
  await handleDriveResponse<{ id?: string }>(
    resp,
    'Không thể bật quyền xem công khai cho ảnh trên Google Drive.',
  );
}

export async function ensureDriveFilePublicImageUrl(accessToken: string, fileId: string): Promise<string> {
  await makeDriveFilePublic(accessToken, fileId);
  return buildPublicDriveImageUrl(fileId);
}

export async function findOrCreateShirtFolder(
  accessToken: string,
  folderName = DEFAULT_DRIVE_FOLDER_NAME,
): Promise<DriveFolderInfo> {
  const cleanName = folderName.trim().slice(0, 80) || DEFAULT_DRIVE_FOLDER_NAME;
  const cacheKey = cleanName.toLowerCase();
  const memCached = sessionFolderCache.get(cacheKey);
  if (memCached?.id) {
    return memCached;
  }

  const q = `name='${escapeDriveQueryValue(cleanName)}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&spaces=drive&pageSize=10`;
  const found = await handleDriveResponse<{ files?: DriveFolderInfo[] }>(
    await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
    'Không thể tìm thư mục ảnh áo trên Google Drive.',
  );

  if (found.files && found.files.length > 0) {
    const existing = found.files[0];
    const resolved: DriveFolderInfo = {
      id: existing.id,
      name: existing.name,
      webViewLink: existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`,
    };
    sessionFolderCache.set(cacheKey, resolved);
    return resolved;
  }

  const created = await handleDriveResponse<Partial<DriveFolderInfo>>(
    await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: cleanName,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }),
    'Không thể tạo thư mục ảnh áo trên Google Drive.',
  );

  if (!created.id) {
    throw new Error('Google Drive không trả về mã thư mục vừa tạo.');
  }
  const resolved: DriveFolderInfo = {
    id: created.id,
    name: created.name || cleanName,
    webViewLink: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
  sessionFolderCache.set(cacheKey, resolved);
  return resolved;
}

export async function uploadImageDataUrlToDrive(
  accessToken: string,
  input: {
    dataUrl: string;
    fileName: string;
    folderId: string;
    makePublic?: boolean;
  },
): Promise<DriveFileItem> {
  const parsed = parseImageDataUrl(input.dataUrl);
  if (!parsed) {
    throw new Error('Định dạng ảnh không hợp lệ để tải lên Google Drive.');
  }

  const boundary = `soi_drive_${Date.now().toString(36)}`;
  const metadata = JSON.stringify({
    name: input.fileName.trim().slice(0, 120),
    mimeType: parsed.mimeType,
    parents: [input.folderId],
  });

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${parsed.mimeType}\r\n` +
    `Content-Transfer-Encoding: base64\r\n\r\n` +
    `${parsed.base64}\r\n` +
    `--${boundary}--`;

  const uploadUrl =
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,thumbnailLink,createdTime,size,shared';

  const uploaded = await handleDriveResponse<DriveFileItem>(
    await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }),
    'Không thể lưu ảnh áo lên Google Drive.',
  );

  if (input.makePublic !== false && uploaded.id) {
    await makeDriveFilePublic(accessToken, uploaded.id);
    uploaded.shared = true;
    uploaded.publicImageUrl = buildPublicDriveImageUrl(uploaded.id);
  } else if (uploaded.shared && uploaded.id) {
    uploaded.publicImageUrl = buildPublicDriveImageUrl(uploaded.id);
  }

  return uploaded;
}

export async function listFilesInDriveFolder(
  accessToken: string,
  folderId: string,
): Promise<DriveFileItem[]> {
  const q = `'${escapeDriveQueryValue(folderId)}' in parents and mimeType contains 'image/' and trashed=false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&orderBy=createdTime%20desc&pageSize=24&fields=files(id,name,mimeType,webViewLink,thumbnailLink,createdTime,size,shared)`;
  const data = await handleDriveResponse<{ files?: DriveFileItem[] }>(
    await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
    'Không thể đọc danh sách ảnh trong thư mục Google Drive.',
  );
  return Array.isArray(data.files)
    ? data.files.map((item) => ({
        ...item,
        publicImageUrl: item.shared && item.id ? buildPublicDriveImageUrl(item.id) : undefined,
      }))
    : [];
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  const resp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (resp.status === 401) {
    clearDriveAccessToken();
    throw new DriveAuthError();
  }
  if (!resp.ok && resp.status !== 204) {
    const json = (await resp.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(json.error?.message || 'Không thể xóa ảnh trên Google Drive.');
  }
}
