import { useCallback, useEffect, useState } from 'react';
import { BodyPortal } from './BodyPortal';
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import {
  type CalendarEventItem,
  type CreatedSpreadsheetResult,
  type CreatedWorkbookResult,
  type GmailSummaryItem,
  WorkspaceAuthError,
  clearWorkspaceAccessToken,
  connectGoogleWorkspace,
  createCalendarEvent,
  createMultiSheetSpreadsheet,
  createSpreadsheetWithRows,
  getWorkspaceSession,
  listCalendarEvents,
  listGmailMessages,
  sendGmailMessage,
} from '../lib/googleWorkspace';
import { preloadGoogleDriveGis } from '../lib/googleDrive';
import { ORDER_STATUS_LABELS, formatVND, getOrderTimestampValue } from '../utils/commerce';
import type { PayslipRecord } from '../utils/hrWorkforce';

type WorkspaceTab = 'sheets' | 'gmail' | 'calendar';

interface PendingAction {
  title: string;
  description: string;
  confirmLabel: string;
  run: () => Promise<void>;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.1A11.99 11.99 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.28v-3.1H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.18 15.24 0 12 0A11.99 11.99 0 0 0 1.27 6.62l4 3.1C6.22 6.87 8.87 4.76 12 4.76z"
      />
    </svg>
  );
}

export function AdminWorkspacePanel() {
  const { adminOrders, adminProducts, adminExpenses, getAdminAuthHeaders, shopInfo, notify } = useApp();
  const { tr, language } = useI18n();
  const dateLocale = language === 'en' ? 'en-US' : 'vi-VN';
  const [session, setSession] = useState(() => getWorkspaceSession());
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState('');
  const [tab, setTab] = useState<WorkspaceTab>('sheets');
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);

  // Sheets state
  const [exportType, setExportType] = useState<'orders' | 'products'>('orders');
  const [sheetTitle, setSheetTitle] = useState(() => {
    const d = new Date().toISOString().slice(0, 10);
    return `SOI Studio - ${tr('Báo cáo', 'Report')} ${d}`;
  });
  const [lastSheet, setLastSheet] = useState<CreatedSpreadsheetResult | null>(null);
  const [workbookMonth, setWorkbookMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [lastWorkbook, setLastWorkbook] = useState<CreatedWorkbookResult | null>(null);

  // Gmail state
  const [gmailItems, setGmailItems] = useState<GmailSummaryItem[]>([]);
  const [gmailLoaded, setGmailLoaded] = useState(false);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');

  // Calendar state
  const [calEvents, setCalEvents] = useState<CalendarEventItem[]>([]);
  const [calLoaded, setCalLoaded] = useState(false);
  const [calLoading, setCalLoading] = useState(false);
  const [evSummary, setEvSummary] = useState('');
  const [evLocation, setEvLocation] = useState(shopInfo.address || '');
  const [evDate, setEvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [evStartTime, setEvStartTime] = useState('09:00');
  const [evEndTime, setEvEndTime] = useState('11:00');
  const [evDesc, setEvDesc] = useState('');

  useEffect(() => {
    preloadGoogleDriveGis();
  }, []);

  const handleAuthError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof WorkspaceAuthError) {
        clearWorkspaceAccessToken();
        setSession(null);
        setAuthError(err.message);
        notify(err.message, 'error');
        return;
      }
      const message = err instanceof Error ? err.message : fallback;
      notify(message, 'error');
    },
    [notify],
  );

  const handleConnect = async () => {
    setConnecting(true);
    setAuthError('');
    try {
      const next = await connectGoogleWorkspace();
      setSession(next);
      notify(
        tr(
          `Đã kết nối Google Workspace (${next.email || 'Google'}).`,
          `Connected Google Workspace (${next.email || 'Google'}).`,
        ),
        'success',
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : tr(
              'Không thể kết nối Google Workspace. Vui lòng thử lại.',
              'Unable to connect to Google Workspace. Please try again.',
            );
      setAuthError(msg);
      notify(msg, 'error');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    clearWorkspaceAccessToken();
    setSession(null);
    setGmailItems([]);
    setGmailLoaded(false);
    setCalEvents([]);
    setCalLoaded(false);
    setLastSheet(null);
    setLastWorkbook(null);
    notify(
      tr(
        'Đã ngắt kết nối Google Workspace (token trong bộ nhớ đã được xóa).',
        'Disconnected Google Workspace (in-memory token cleared).',
      ),
      'info',
    );
  };

  const executePending = async () => {
    if (!pendingAction) return;
    setBusy(true);
    try {
      await pendingAction.run();
      setPendingAction(null);
    } catch (err) {
      handleAuthError(
        err,
        tr('Không thể hoàn tất thao tác Google Workspace.', 'Could not complete Google Workspace action.'),
      );
    } finally {
      setBusy(false);
    }
  };

  const requestSheetExport = () => {
    const cleanTitle = sheetTitle.trim() || `SOI Studio - ${new Date().toISOString().slice(0, 10)}`;
    const rowCount = exportType === 'orders' ? adminOrders.length : adminProducts.length;
    const label =
      exportType === 'orders'
        ? tr('đơn hàng', 'order')
        : tr('sản phẩm & tồn kho', 'product & inventory');
    setPendingAction({
      title: tr('Xác nhận xuất Google Sheets', 'Confirm Google Sheets export'),
      description: tr(
        `Tạo bảng tính mới "${cleanTitle}" trên Google Drive với ${rowCount} dòng dữ liệu ${label}.`,
        `Create a new spreadsheet "${cleanTitle}" in Google Drive with ${rowCount} ${label} rows.`,
      ),
      confirmLabel: tr('Tạo Google Sheet', 'Create Google Sheet'),
      run: async () => {
        const rows: (string | number)[][] =
          exportType === 'orders'
            ? [
                ['Mã đơn', 'Khách hàng', 'SĐT', 'Trạng thái', 'Thanh toán', 'Tổng tiền (VND)', 'Địa chỉ'],
                ...adminOrders.map((o) => [
                  o.orderCode || o.id,
                  o.customerName || '',
                  o.customerPhone || '',
                  ORDER_STATUS_LABELS[o.status] || o.status,
                  o.paymentStatus || '',
                  o.total || 0,
                  o.shippingAddress || '',
                ]),
              ]
            : [
                ['SKU', 'Tên sản phẩm', 'Danh mục', 'Giá bán (VND)', 'Giá vốn (VND)', 'Tồn kho', 'Trạng thái'],
                ...adminProducts.map((p) => [
                  p.sku || '',
                  p.name || '',
                  p.category || '',
                  p.price || 0,
                  p.costPrice || 0,
                  p.stock || 0,
                  p.active === false ? 'Đã ẩn' : 'Đang bán',
                ]),
              ];

        const result = await createSpreadsheetWithRows({
          title: cleanTitle,
          sheetName: exportType === 'orders' ? 'DonHang' : 'TonKho',
          rows,
        });
        setLastSheet(result);
        notify(
          tr(`Đã xuất ${rowCount} dòng sang Google Sheets.`, `Exported ${rowCount} rows to Google Sheets.`),
          'success',
        );
      },
    });
  };

  const toVnMonthStr = (ms: number): string => {
    if (!ms || Number.isNaN(ms)) return '';
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
      }).formatToParts(new Date(ms));
      const y = parts.find((p) => p.type === 'year')?.value;
      const m = parts.find((p) => p.type === 'month')?.value;
      return y && m ? `${y}-${m}` : '';
    } catch {
      return new Date(ms).toISOString().slice(0, 7);
    }
  };

  const requestMonthlyWorkbookExport = () => {
    const targetMonth = /^\d{4}-\d{2}$/.test(workbookMonth)
      ? workbookMonth
      : new Date().toISOString().slice(0, 7);
    const monthOrders = adminOrders.filter((o) => toVnMonthStr(getOrderTimestampValue(o)) === targetMonth);
    const monthExpenses = adminExpenses.filter((e) => (e.date || '').startsWith(targetMonth));
    const title = `${shopInfo.brandName || 'SOI Studio'} - ${tr('Đối soát', 'Reconciliation')} ${targetMonth}`;

    setPendingAction({
      title: tr(`Xác nhận xuất sổ đối soát tháng ${targetMonth}`, `Confirm ${targetMonth} reconciliation workbook`),
      description: tr(
        `Tạo 1 file Google Sheets gồm 4 sheet (DonHang: ${monthOrders.length} đơn, TonKho: ${adminProducts.length} SP, BangLuong kỳ ${targetMonth}, ChiPhi: ${monthExpenses.length} khoản chi).`,
        `Create 1 Google Sheets workbook with 4 tabs (DonHang: ${monthOrders.length} orders, TonKho: ${adminProducts.length} products, BangLuong ${targetMonth}, ChiPhi: ${monthExpenses.length} expenses).`,
      ),
      confirmLabel: tr('Xuất sổ 4 sheet', 'Export 4-tab workbook'),
      run: async () => {
        let monthPayslips: PayslipRecord[] = [];
        try {
          const headers = await getAdminAuthHeaders();
          const resp = await fetch('/api/hr/state', { headers });
          if (resp.ok) {
            const payload = (await resp.json()) as { payslips?: PayslipRecord[] };
            if (Array.isArray(payload?.payslips)) {
              monthPayslips = payload.payslips.filter((p) => p.month === targetMonth);
            }
          }
        } catch {
          monthPayslips = [];
        }

        const result = await createMultiSheetSpreadsheet({
          title,
          sheets: [
            {
              title: 'DonHang',
              rows: [
                ['Mã đơn', 'Khách hàng', 'SĐT', 'Trạng thái', 'PTTT', 'Thanh toán', 'Tổng tiền (VND)', 'Địa chỉ'],
                ...monthOrders.map((o) => [
                  o.orderCode || o.id,
                  o.customerName || '',
                  o.customerPhone || '',
                  ORDER_STATUS_LABELS[o.status] || o.status,
                  o.paymentMethod || '',
                  o.paymentStatus || '',
                  o.total || 0,
                  o.shippingAddress || '',
                ]),
              ],
            },
            {
              title: 'TonKho',
              rows: [
                ['SKU', 'Tên sản phẩm', 'Danh mục', 'Giá bán (VND)', 'Giá vốn (VND)', 'Tồn kho', 'Trạng thái'],
                ...adminProducts.map((p) => [
                  p.sku || '',
                  p.name || '',
                  p.category || '',
                  p.price || 0,
                  p.costPrice || 0,
                  p.stock || 0,
                  p.active === false ? 'Đã ẩn' : 'Đang bán',
                ]),
              ],
            },
            {
              title: 'BangLuong',
              rows: [
                ['Kỳ lương', 'Nhân viên', 'Email', 'Vị trí', 'Bậc', 'Ngày công', 'Giờ làm', 'OT (h)', 'Lương cơ bản', 'Tăng ca', 'Ăn trưa', 'Thưởng KPI', 'Hoa hồng', 'Phạt muộn', 'Tạm ứng', 'Thực lĩnh (VND)', 'Trạng thái'],
                ...monthPayslips.map((p) => [
                  p.month,
                  p.employeeName,
                  p.employeeEmail || '',
                  p.positionLabel,
                  p.gradeLevel,
                  p.workedDays,
                  p.workedHours,
                  p.overtimeHours,
                  p.basePay,
                  p.overtimePay,
                  p.mealAllowance,
                  p.kpiBonus,
                  p.salesCommission,
                  p.latePenalty,
                  p.advanceDeducted,
                  p.netPay,
                  p.status,
                ]),
              ],
            },
            {
              title: 'ChiPhi',
              rows: [
                ['Ngày', 'Danh mục', 'Số tiền (VND)', 'Ghi chú', 'Người tạo'],
                ...monthExpenses.map((e) => [
                  e.date || '',
                  e.category || '',
                  e.amount || 0,
                  e.note || '',
                  e.actorName || '',
                ]),
              ],
            },
          ],
        });
        setLastWorkbook(result);
        notify(
          tr(
            `Đã xuất sổ đối soát ${targetMonth} (${result.sheetTitles.length} sheet, ${result.totalRows} dòng).`,
            `Exported ${targetMonth} workbook (${result.sheetTitles.length} tabs, ${result.totalRows} rows).`,
          ),
          'success',
        );
      },
    });
  };

  const handleLoadGmail = async () => {
    setGmailLoading(true);
    try {
      const items = await listGmailMessages(12);
      setGmailItems(items);
      setGmailLoaded(true);
    } catch (err) {
      handleAuthError(err, tr('Không thể tải danh sách email từ Gmail.', 'Failed to load messages from Gmail.'));
    } finally {
      setGmailLoading(false);
    }
  };

  const requestSendEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mailTo.trim() || !mailSubject.trim() || !mailBody.trim()) {
      notify(
        tr(
          'Vui lòng nhập đầy đủ người nhận, tiêu đề và nội dung email.',
          'Please enter recipient, subject, and message body.',
        ),
        'error',
      );
      return;
    }
    setPendingAction({
      title: tr('Xác nhận gửi email qua Gmail', 'Confirm Gmail send'),
      description: tr(
        `Gửi email từ tài khoản Google của bạn tới "${mailTo.trim()}" với tiêu đề "${mailSubject.trim()}".`,
        `Send an email from your Google account to "${mailTo.trim()}" with subject "${mailSubject.trim()}".`,
      ),
      confirmLabel: tr('Gửi email ngay', 'Send email now'),
      run: async () => {
        await sendGmailMessage({
          to: mailTo.trim(),
          subject: mailSubject.trim(),
          body: mailBody.trim(),
        });
        setMailTo('');
        setMailSubject('');
        setMailBody('');
        notify(tr('Đã gửi email thành công qua Gmail.', 'Email sent successfully via Gmail.'), 'success');
      },
    });
  };

  const handleLoadCalendar = async () => {
    setCalLoading(true);
    try {
      const items = await listCalendarEvents(12);
      setCalEvents(items);
      setCalLoaded(true);
    } catch (err) {
      handleAuthError(
        err,
        tr('Không thể tải sự kiện từ Google Calendar.', 'Failed to load events from Google Calendar.'),
      );
    } finally {
      setCalLoading(false);
    }
  };

  const requestCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evSummary.trim() || !evDate) {
      notify(tr('Vui lòng nhập tên sự kiện và ngày diễn ra.', 'Please enter event title and date.'), 'error');
      return;
    }
    const startIso = `${evDate}T${evStartTime || '09:00'}:00+07:00`;
    const endIso = `${evDate}T${evEndTime || '11:00'}:00+07:00`;
    if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      notify(tr('Giờ kết thúc phải lớn hơn giờ bắt đầu.', 'End time must be after start time.'), 'error');
      return;
    }
    setPendingAction({
      title: tr('Xác nhận tạo lịch Google Calendar', 'Confirm Google Calendar event'),
      description: tr(
        `Thêm sự kiện "${evSummary.trim()}" vào Google Calendar chính ngày ${evDate} (${evStartTime}–${evEndTime}).`,
        `Add "${evSummary.trim()}" to your primary Google Calendar on ${evDate} (${evStartTime}–${evEndTime}).`,
      ),
      confirmLabel: tr('Tạo sự kiện', 'Create event'),
      run: async () => {
        await createCalendarEvent({
          summary: evSummary.trim(),
          location: evLocation.trim(),
          description: evDesc.trim(),
          startIso,
          endIso,
        });
        setEvSummary('');
        setEvDesc('');
        notify(tr('Đã tạo sự kiện trên Google Calendar.', 'Event created on Google Calendar.'), 'success');
        await handleLoadCalendar();
      },
    });
  };

  if (!session) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="mx-auto max-w-xl text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-[#1D4ED8] dark:bg-zinc-900 dark:text-blue-400">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-zinc-100">
            {tr(
              'Kết nối Google Workspace (Sheets · Gmail · Calendar)',
              'Connect Google Workspace (Sheets · Gmail · Calendar)',
            )}
          </h3>
          <p className="mt-2 text-sm text-slate-600 dark:text-zinc-400">
            {tr(
              'Đăng nhập bằng Google để xuất báo cáo đơn hàng & tồn kho sang Google Sheets, gửi thông báo qua Gmail và đồng bộ lịch sự kiện/ca trực lên Google Calendar.',
              'Sign in with Google to export orders & inventory to Google Sheets, send emails via Gmail, and sync drops or shifts with Google Calendar.',
            )}
          </p>
          <div className="mt-5 grid grid-cols-1 gap-2.5 text-left text-xs text-slate-600 sm:grid-cols-3 dark:text-zinc-400">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-300">
              <FileSpreadsheet className="mb-1.5 h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <p className="font-semibold text-slate-900 dark:text-zinc-100">Google Sheets</p>
              <p className="mt-0.5 tabular-nums">
                {tr(
                  `Xuất đơn hàng (${adminOrders.length}) & sản phẩm (${adminProducts.length}) thành bảng tính mới.`,
                  `Export orders (${adminOrders.length}) & products (${adminProducts.length}) into a new sheet.`,
                )}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-300">
              <Mail className="mb-1.5 h-4 w-4 text-rose-600 dark:text-rose-400" />
              <p className="font-semibold text-slate-900 dark:text-zinc-100">Gmail</p>
              <p className="mt-0.5">
                {tr(
                  'Xem thư mới và gửi email CSKH / phiếu lương trực tiếp.',
                  'Read recent mail and send customer or payslip emails directly.',
                )}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-300">
              <Calendar className="mb-1.5 h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
              <p className="font-semibold text-slate-900 dark:text-zinc-100">Google Calendar</p>
              <p className="mt-0.5">
                {tr(
                  'Theo dõi và tạo lịch drop áo mới hoặc lịch họp/ca trực.',
                  'Track and schedule new drops, team meetings, or shifts.',
                )}
              </p>
            </div>
          </div>

          {authError && (
            <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
              {authError}
            </p>
          )}

          <button
            type="button"
            disabled={connecting}
            onClick={() => void handleConnect()}
            className="mt-6 inline-flex h-11 items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-60 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleMark />}
            <span>{connecting ? tr('Đang kết nối Google...', 'Connecting Google...') : 'Sign in with Google'}</span>
          </button>

          <p className="mt-3 text-[11px] text-slate-500 dark:text-zinc-400">
            {tr(
              'Token truy cập chỉ được giữ trong bộ nhớ tạm của phiên hiện tại và tự xóa khi bạn đăng xuất. Mọi thao tác tạo/gửi dữ liệu đều yêu cầu xác nhận trước.',
              'Access tokens stay only in session memory and clear on sign-out. Every write or send action requires explicit confirmation.',
            )}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 sm:flex-row sm:items-start sm:justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="flex w-full min-w-0 flex-1 flex-wrap items-start gap-2 text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span className="font-semibold text-slate-900 break-words dark:text-zinc-100">
            {tr('Đã kết nối Google Workspace', 'Google Workspace Connected')}
          </span>
          {session.email && (
            <code className="max-w-full font-mono text-xs text-slate-500 break-all [overflow-wrap:anywhere] dark:text-zinc-400">({session.email})</code>
          )}
        </div>
        <button
          type="button"
          onClick={handleDisconnect}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          {tr('Ngắt kết nối', 'Disconnect')}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        {[
          { id: 'sheets' as const, label: 'Google Sheets', icon: FileSpreadsheet },
          { id: 'gmail' as const, label: 'Gmail', icon: Mail },
          { id: 'calendar' as const, label: 'Google Calendar', icon: Calendar },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#141413] text-[#D9FF00] dark:bg-[#D9FF00] dark:text-zinc-950'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'sheets' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div>
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                {tr('Xuất báo cáo trực tiếp sang Google Sheets', 'Export Report Directly to Google Sheets')}
              </h4>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-zinc-400">
                {tr(
                  `Tạo bảng tính mới trong Google Drive của bạn từ dữ liệu đơn hàng hoặc kho sản phẩm thực tế (${formatVND(adminOrders.reduce((s, o) => s + (o.total || 0), 0))} tổng giá trị đơn).`,
                  `Create a new spreadsheet in your Google Drive from live orders or inventory (${formatVND(adminOrders.reduce((s, o) => s + (o.total || 0), 0))} total order value).`,
                )}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2 dark:text-zinc-300">
                {tr('Tên bảng tính mới', 'New spreadsheet title')}
                <input
                  value={sheetTitle}
                  onChange={(e) => setSheetTitle(e.target.value)}
                  placeholder={tr('VD: SOI Studio - Báo cáo tháng', 'e.g. SOI Studio - Monthly Report')}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {tr('Loại dữ liệu', 'Dataset')}
                <select
                  value={exportType}
                  onChange={(e) => setExportType(e.target.value as 'orders' | 'products')}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                >
                  <option value="orders">{tr('Đơn hàng', 'Orders')} ({adminOrders.length})</option>
                  <option value="products">{tr('Sản phẩm & Tồn kho', 'Products & Inventory')} ({adminProducts.length})</option>
                </select>
              </label>
            </div>
            <button
              type="button"
              onClick={requestSheetExport}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              {tr('Xuất sang Google Sheets', 'Export to Google Sheets')}
            </button>

            {lastSheet && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                <span className="tabular-nums">
                  {tr('Đã tạo sheet', 'Created sheet')} <strong>{lastSheet.sheetTitle}</strong> ({lastSheet.rowCount}{' '}
                  {tr('dòng', 'rows')}).
                </span>
                <a
                  href={lastSheet.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-emerald-800 underline dark:text-emerald-300"
                >
                  {tr('Mở bảng tính', 'Open spreadsheet')}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div>
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                {tr('Xuất sổ đối soát tháng (4 sheet)', 'Export Monthly Reconciliation Workbook (4 tabs)')}
              </h4>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                {tr(
                  'Tạo 1 file Google Sheets tổng hợp theo tháng gồm 4 tab:',
                  'Creates 1 monthly Google Sheets workbook with 4 tabs:',
                )}{' '}
                <strong>DonHang · TonKho · BangLuong · ChiPhi</strong>{' '}
                {tr('để kế toán và chủ shop đối soát nhanh.', 'for fast accounting and owner reconciliation.')}
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {tr('Chọn kỳ đối soát', 'Reconciliation month')}
                <input
                  type="month"
                  value={workbookMonth}
                  onChange={(e) => setWorkbookMonth(e.target.value)}
                  className="mt-1 block h-10 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 tabular-nums dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                />
              </label>
              <button
                type="button"
                onClick={requestMonthlyWorkbookExport}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#141413] px-4 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white tabular-nums dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white"
              >
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                {tr(`Xuất sổ đối soát tháng ${workbookMonth}`, `Export ${workbookMonth} Workbook`)}
              </button>
            </div>

            {lastWorkbook && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                <span className="tabular-nums">
                  {tr('Đã tạo sổ đối soát', 'Created workbook')} <strong>{lastWorkbook.sheetTitles.join(' · ')}</strong> ({lastWorkbook.totalRows}{' '}
                  {tr('dòng', 'rows')}).
                </span>
                <a
                  href={lastWorkbook.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-emerald-800 underline dark:text-emerald-300"
                >
                  {tr('Mở sổ đối soát', 'Open workbook')}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'gmail' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                {tr('Hộp thư Gmail gần đây', 'Recent Gmail Inbox')}
              </h4>
              <button
                type="button"
                disabled={gmailLoading}
                onClick={() => void handleLoadGmail()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${gmailLoading ? 'animate-spin' : ''}`} />
                {gmailLoaded ? tr('Làm mới', 'Refresh') : tr('Tải hộp thư', 'Load Inbox')}
              </button>
            </div>
            {!gmailLoaded ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-zinc-400">
                {tr(
                  'Nhấn "Tải hộp thư" để đọc danh sách thư mới nhất từ tài khoản Gmail đã kết nối.',
                  'Click "Load Inbox" to read the latest messages from your connected Gmail account.',
                )}
              </p>
            ) : gmailItems.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-zinc-400">
                {tr('Hộp thư hiện chưa có email nào.', 'Your inbox is currently empty.')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                {gmailItems.map((m) => (
                  <div key={m.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-semibold text-slate-900 dark:text-zinc-100">{m.subject}</p>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums dark:text-zinc-500">
                        {m.date ? m.date.slice(0, 16) : ''}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">{m.from}</p>
                    <p className="mt-0.5 line-clamp-2 text-slate-600 dark:text-zinc-300">{m.snippet}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={requestSendEmail} className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 space-y-3 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('Soạn & gửi email', 'Compose & Send Email')}
            </h4>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300">
              {tr('Người nhận', 'Recipient')}
              <input
                type="email"
                required
                value={mailTo}
                onChange={(e) => setMailTo(e.target.value)}
                placeholder={tr('khachhang@example.com', 'customer@example.com')}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-normal text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </label>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300">
              {tr('Tiêu đề', 'Subject')}
              <input
                required
                value={mailSubject}
                onChange={(e) => setMailSubject(e.target.value)}
                placeholder={tr('Thông báo từ SOI Studio', 'Update from SOI Studio')}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-normal text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </label>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300">
              {tr('Nội dung', 'Message')}
              <textarea
                required
                rows={5}
                value={mailBody}
                onChange={(e) => setMailBody(e.target.value)}
                placeholder={tr('Nhập nội dung email...', 'Write your message...')}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 font-normal text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </label>
            <button
              type="submit"
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] font-semibold text-white hover:bg-[#1E40AF]"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Gửi qua Gmail', 'Send via Gmail')}
            </button>
          </form>
        </div>
      )}

      {tab === 'calendar' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                {tr('Sự kiện sắp tới', 'Upcoming Events')}
              </h4>
              <button
                type="button"
                disabled={calLoading}
                onClick={() => void handleLoadCalendar()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${calLoading ? 'animate-spin' : ''}`} />
                {calLoaded ? tr('Làm mới', 'Refresh') : tr('Tải lịch', 'Load Calendar')}
              </button>
            </div>
            {!calLoaded ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-zinc-400">
                {tr(
                  'Nhấn "Tải lịch" để đồng bộ sự kiện sắp tới từ Google Calendar.',
                  'Click "Load Calendar" to sync upcoming events from Google Calendar.',
                )}
              </p>
            ) : calEvents.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-zinc-400">
                {tr('Chưa có sự kiện sắp tới nào trên lịch chính.', 'No upcoming events on your primary calendar.')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                {calEvents.map((ev) => (
                  <div key={ev.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-zinc-100">
                        {ev.summary || tr('(Không tiêu đề)', '(Untitled)')}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
                        {ev.start?.dateTime
                          ? new Date(ev.start.dateTime).toLocaleString(dateLocale)
                          : ev.start?.date || ''}
                      </p>
                      {ev.location && <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">{ev.location}</p>}
                    </div>
                    {ev.htmlLink && (
                      <a
                        href={ev.htmlLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 text-[#1D4ED8] hover:underline dark:text-blue-400"
                        aria-label={tr(`Mở sự kiện ${ev.summary}`, `Open event ${ev.summary}`)}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={requestCreateEvent} className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 space-y-3 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('Tạo lịch mới', 'Create Event')}
            </h4>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300">
              {tr('Tên sự kiện / Ca trực', 'Event / Shift title')}
              <input
                required
                value={evSummary}
                onChange={(e) => setEvSummary(e.target.value)}
                placeholder={tr('VD: Kiểm kho cuối tháng / Drop áo mới', 'e.g. Month-end stocktake / New drop')}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-normal text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </label>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300">
              {tr('Địa điểm', 'Location')}
              <input
                value={evLocation}
                onChange={(e) => setEvLocation(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-normal text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
              />
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="font-semibold text-slate-700 dark:text-zinc-300">
                {tr('Ngày', 'Date')}
                <input
                  type="date"
                  required
                  value={evDate}
                  onChange={(e) => setEvDate(e.target.value)}
                  className="mt-1 h-9 w-full max-w-full min-w-0 box-border rounded-lg border border-slate-200 bg-white px-2 font-mono font-normal text-slate-900 tabular-nums dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-zinc-300">
                {tr('Từ', 'From')}
                <input
                  type="time"
                  value={evStartTime}
                  onChange={(e) => setEvStartTime(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono font-normal text-slate-900 tabular-nums dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-zinc-300">
                {tr('Đến', 'To')}
                <input
                  type="time"
                  value={evEndTime}
                  onChange={(e) => setEvEndTime(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono font-normal text-slate-900 tabular-nums dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                />
              </label>
            </div>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300">
              {tr('Ghi chú', 'Notes')}
              <textarea
                rows={2}
                value={evDesc}
                onChange={(e) => setEvDesc(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 font-normal text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
              />
            </label>
            <button
              type="submit"
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] font-semibold text-white hover:bg-[#1E40AF]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Thêm vào Google Calendar', 'Add to Google Calendar')}
            </button>
          </form>
        </div>
      )}

      {pendingAction && (
        <BodyPortal>
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 dark:bg-black/75"
            onClick={() => !busy && setPendingAction(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
              onClick={(e) => e.stopPropagation()}
            >
              <h4 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">{pendingAction.title}</h4>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">{pendingAction.description}</p>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingAction(null)}
                  className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void executePending()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {pendingAction.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </BodyPortal>
      )}
    </div>
  );
}
