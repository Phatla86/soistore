import {
  formatDriveAuthError,
  loadGoogleIdentityServicesScript,
  resolveGoogleDriveClientId,
} from './googleDrive';

/**
 * Minimal subset of confirmed OAuth scopes for Google Sheets, Gmail & Google Calendar.
 * Uses Google Identity Services (GIS) OAuth2 Token Client directly — never Firebase signInWithPopup.
 */
export const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
] as const;

export class WorkspaceAuthError extends Error {
  constructor(message: string, public readonly status = 401) {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

export interface WorkspaceSession {
  accessToken: string;
  email: string;
  connectedAt: number;
}

interface WorkspaceGisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface WorkspaceGisErrorResponse {
  type?: string;
  message?: string;
}

interface WorkspaceGoogleIdentityWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          callback: (resp: WorkspaceGisTokenResponse) => void;
          error_callback?: (err: WorkspaceGisErrorResponse) => void;
        }) => {
          requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
        };
        revoke?: (token: string, done?: () => void) => void;
      };
    };
  };
}

// STRICT IN-MEMORY TOKEN CACHE ONLY (never persisted to localStorage / sessionStorage).
let memorySession: WorkspaceSession | null = null;
let memorySessionExpiresAt = 0;

export function getWorkspaceSession(): WorkspaceSession | null {
  if (memorySession && memorySessionExpiresAt > 0 && Date.now() + 30_000 >= memorySessionExpiresAt) {
    memorySession = null;
    memorySessionExpiresAt = 0;
  }
  return memorySession;
}

export function getWorkspaceAccessToken(): string | null {
  return getWorkspaceSession()?.accessToken || null;
}

export function clearWorkspaceAccessToken(): void {
  const prevToken = memorySession?.accessToken;
  memorySession = null;
  memorySessionExpiresAt = 0;
  if (prevToken && typeof window !== 'undefined') {
    const revoke = (window as WorkspaceGoogleIdentityWindow).google?.accounts?.oauth2?.revoke;
    if (typeof revoke === 'function') {
      try {
        revoke(prevToken);
      } catch {
        // ignore revoke error
      }
    }
  }
}

export async function connectGoogleWorkspace(): Promise<WorkspaceSession> {
  const clientId = await resolveGoogleDriveClientId();
  if (!clientId) {
    throw new WorkspaceAuthError(
      'Chưa cấu hình VITE_GOOGLE_DRIVE_CLIENT_ID. Hãy thêm OAuth 2.0 Web Client ID vào biến môi trường Cloud Run / AI Studio để kết nối Google Drive độc lập.',
      400,
    );
  }

  await loadGoogleIdentityServicesScript();
  const oauth2 = (window as WorkspaceGoogleIdentityWindow).google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new WorkspaceAuthError(
      'Thư viện Google Identity Services chưa sẵn sàng. Vui lòng tải lại trang và thử lại.',
      503,
    );
  }

  return await new Promise<WorkspaceSession>((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(
        new WorkspaceAuthError(
          'Hết thời gian chờ xác thực Google Workspace. Vui lòng thử kết nối lại.',
          408,
        ),
      );
    }, 90_000);

    const finishResolve = (session: WorkspaceSession, expiresInSeconds: number) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      memorySession = session;
      memorySessionExpiresAt = Date.now() + Math.max(120, expiresInSeconds) * 1000;
      resolve(session);
    };

    const finishReject = (err: WorkspaceAuthError) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      reject(err);
    };

    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: GOOGLE_WORKSPACE_SCOPES.join(' '),
        callback: (resp) => {
          if (resp.error) {
            finishReject(new WorkspaceAuthError(formatDriveAuthError(resp), 403));
            return;
          }
          if (!resp.access_token) {
            finishReject(
              new WorkspaceAuthError(
                'Không nhận được mã truy cập Google Workspace. Vui lòng thử đăng nhập lại và cấp quyền.',
                401,
              ),
            );
            return;
          }
          const expiresIn = Number(resp.expires_in) || 3500;
          finishResolve(
            {
              accessToken: resp.access_token,
              email: '',
              connectedAt: Date.now(),
            },
            expiresIn,
          );
        },
        error_callback: (err) => {
          finishReject(new WorkspaceAuthError(formatDriveAuthError(err), 401));
        },
      });

      tokenClient.requestAccessToken({ prompt: 'consent select_account' });
    } catch (err) {
      finishReject(new WorkspaceAuthError(formatDriveAuthError(err), 401));
    }
  });
}

async function workspaceFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getWorkspaceAccessToken();
  if (!token) {
    throw new WorkspaceAuthError('Bạn chưa kết nối Google Workspace. Vui lòng đăng nhập Google trước.');
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const resp = await fetch(url, { ...init, headers });
  if (resp.status === 401) {
    clearWorkspaceAccessToken();
    throw new WorkspaceAuthError('Phiên Google Workspace đã hết hạn. Vui lòng kết nối lại bằng Google.', 401);
  }
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    let msg = `Yêu cầu Google API thất bại (${resp.status})`;
    try {
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      if (parsed?.error?.message) msg = parsed.error.message;
    } catch {
      // keep fallback message
    }
    throw new Error(msg);
  }
  if (resp.status === 204) return {} as T;
  return (await resp.json()) as T;
}

// ---------- GOOGLE SHEETS ----------

export interface CreatedSpreadsheetResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheetTitle: string;
  rowCount: number;
}

export async function createSpreadsheetWithRows(params: {
  title: string;
  sheetName?: string;
  rows: (string | number)[][];
}): Promise<CreatedSpreadsheetResult> {
  const cleanTitle = params.title.trim() || 'SOI Studio Report';
  const requestedSheetName = (params.sheetName || 'Data').trim().slice(0, 80);

  const created = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: cleanTitle },
      sheets: [{ properties: { title: requestedSheetName } }],
    }),
  });

  // Always read the actual sheet title returned by Sheets metadata (never hardcode "Sheet1").
  const actualTitle = created.sheets?.[0]?.properties?.title || requestedSheetName;
  const escapedTitle = `'${actualTitle.replace(/'/g, "''")}'`;
  const range = `${escapedTitle}!A1`;

  if (params.rows.length > 0) {
    await workspaceFetch<unknown>(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        created.spreadsheetId,
      )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        body: JSON.stringify({
          range,
          majorDimension: 'ROWS',
          values: params.rows,
        }),
      },
    );
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}`,
    sheetTitle: actualTitle,
    rowCount: params.rows.length,
  };
}

export interface MultiSheetSpec {
  title: string;
  rows: (string | number)[][];
}

export interface CreatedWorkbookResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheetTitles: string[];
  totalRows: number;
}

export async function createMultiSheetSpreadsheet(params: {
  title: string;
  sheets: MultiSheetSpec[];
}): Promise<CreatedWorkbookResult> {
  const cleanTitle = params.title.trim() || 'SOI Studio - Doi soat thang';
  const validSheets = params.sheets
    .filter((s) => s.title.trim().length > 0)
    .map((s) => ({ title: s.title.trim().slice(0, 80), rows: s.rows }));
  if (validSheets.length === 0) {
    throw new Error('Cần ít nhất một sheet dữ liệu để xuất Google Sheets.');
  }

  const created = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: cleanTitle },
      sheets: validSheets.map((s) => ({ properties: { title: s.title } })),
    }),
  });

  // Always read the actual sheet titles returned by Sheets metadata (never hardcode "Sheet1").
  const actualTitles = validSheets.map(
    (s, idx) => created.sheets?.[idx]?.properties?.title || s.title,
  );
  const dataPayload = validSheets
    .map((s, idx) => {
      if (s.rows.length === 0) return null;
      const escaped = `'${actualTitles[idx].replace(/'/g, "''")}'`;
      return {
        range: `${escaped}!A1`,
        majorDimension: 'ROWS',
        values: s.rows,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (dataPayload.length > 0) {
    await workspaceFetch<unknown>(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        created.spreadsheetId,
      )}/values:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: dataPayload,
        }),
      },
    );
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}`,
    sheetTitles: actualTitles,
    totalRows: validSheets.reduce((sum, s) => sum + s.rows.length, 0),
  };
}

// ---------- GMAIL ----------

export interface GmailSummaryItem {
  id: string;
  threadId: string;
  snippet: string;
  from: string;
  subject: string;
  date: string;
}

function getHeaderValue(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string,
): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  return headers.find((h) => (h.name || '').toLowerCase() === target)?.value || '';
}

export async function listGmailMessages(maxResults = 10): Promise<GmailSummaryItem[]> {
  const safeMax = Math.max(1, Math.min(25, Math.floor(maxResults)));
  const list = await workspaceFetch<{
    messages?: Array<{ id: string; threadId: string }>;
  }>(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${safeMax}`);

  const refs = list.messages || [];
  if (refs.length === 0) return [];

  const details = await Promise.all(
    refs.map(async (ref) => {
      try {
        const msg = await workspaceFetch<{
          id: string;
          threadId: string;
          snippet?: string;
          payload?: { headers?: Array<{ name?: string; value?: string }> };
        }>(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
            ref.id,
          )}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        );
        return {
          id: msg.id,
          threadId: msg.threadId,
          snippet: msg.snippet || '',
          from: getHeaderValue(msg.payload?.headers, 'From'),
          subject: getHeaderValue(msg.payload?.headers, 'Subject') || '(Không tiêu đề)',
          date: getHeaderValue(msg.payload?.headers, 'Date'),
        } satisfies GmailSummaryItem;
      } catch {
        return null;
      }
    }),
  );

  return details.filter((item): item is GmailSummaryItem => item !== null);
}

function utf8ToBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function utf8ToBase64Url(input: string): string {
  return utf8ToBase64(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function buildRfc2822Message(params: { to: string; subject: string; body: string }): string {
  const cleanTo = params.to.replace(/[\r\n]/g, '').trim();
  const cleanSubject = params.subject.replace(/[\r\n]/g, '').trim();
  const encodedSubject = `=?UTF-8?B?${utf8ToBase64(cleanSubject)}?=`;
  const lines = [
    `To: ${cleanTo}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    params.body,
  ];
  return utf8ToBase64Url(lines.join('\r\n'));
}

export async function sendGmailMessage(params: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ id: string }> {
  const cleanTo = params.to.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    throw new Error('Địa chỉ email người nhận không hợp lệ.');
  }
  const raw = buildRfc2822Message({
    to: cleanTo,
    subject: params.subject,
    body: params.body,
  });
  return workspaceFetch<{ id: string }>('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    body: JSON.stringify({ raw }),
  });
}

export function buildPayslipEmailBody(
  p: {
    month: string;
    employeeName: string;
    positionLabel: string;
    gradeLevel: number;
    workedDays: number;
    workedHours: number;
    overtimeHours: number;
    basePay: number;
    overtimePay: number;
    mealAllowance: number;
    kpiBonus: number;
    salesCommission: number;
    lateMinutes: number;
    latePenalty: number;
    advanceDeducted: number;
    netPay: number;
  },
  brandName = 'SỢI STORE',
): string {
  const fmt = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('vi-VN')}đ`;
  return [
    `Xin chào ${p.employeeName},`,
    '',
    `${brandName} gửi bạn Phiếu lương chi tiết kỳ ${p.month} (${p.positionLabel} - Bậc ${p.gradeLevel}):`,
    '----------------------------------------',
    `• Ngày công / Giờ chuẩn: ${p.workedDays} công / ${p.workedHours} giờ`,
    `• Lương giờ chuẩn: ${fmt(p.basePay)}`,
    `• Tăng ca (${p.overtimeHours}h OT): +${fmt(p.overtimePay)}`,
    `• Phụ cấp ăn trưa: +${fmt(p.mealAllowance)}`,
    `• Thưởng KPI vai trò: +${fmt(p.kpiBonus)}`,
    `• Hoa hồng doanh số: +${fmt(p.salesCommission)}`,
    `• Khấu trừ đi muộn (${p.lateMinutes} phút): -${fmt(p.latePenalty)}`,
    `• Đã tạm ứng trong kỳ: -${fmt(p.advanceDeducted)}`,
    '----------------------------------------',
    `THỰC LĨNH KỲ ${p.month}: ${fmt(p.netPay)}`,
    '',
    'Vui lòng đăng nhập Cổng nhân viên để xem bản in PDF bảo mật và bấm "Xác nhận đã xem".',
    `Trân trọng,\n${brandName}`,
  ].join('\n');
}

// ---------- GOOGLE CALENDAR ----------

export interface CalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

export async function listCalendarEvents(maxResults = 12): Promise<CalendarEventItem[]> {
  const safeMax = Math.max(1, Math.min(30, Math.floor(maxResults)));
  const timeMin = new Date().toISOString();
  const resp = await workspaceFetch<{ items?: CalendarEventItem[] }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=${safeMax}&timeMin=${encodeURIComponent(
      timeMin,
    )}`,
  );
  return resp.items || [];
}

export async function createCalendarEvent(params: {
  summary: string;
  description?: string;
  location?: string;
  startIso: string;
  endIso: string;
  timeZone?: string;
  reminderMinutes?: number;
}): Promise<CalendarEventItem> {
  const timeZone = params.timeZone || 'Asia/Ho_Chi_Minh';
  const reminders =
    typeof params.reminderMinutes === 'number' && params.reminderMinutes >= 0
      ? {
          useDefault: false,
          overrides: [{ method: 'popup', minutes: Math.round(params.reminderMinutes) }],
        }
      : undefined;
  return workspaceFetch<CalendarEventItem>(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      body: JSON.stringify({
        summary: params.summary.trim(),
        description: params.description?.trim() || undefined,
        location: params.location?.trim() || undefined,
        start: { dateTime: params.startIso, timeZone },
        end: { dateTime: params.endIso, timeZone },
        ...(reminders ? { reminders } : {}),
      }),
    },
  );
}
