import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  CreditCard,
  Download,
  Globe,
  Loader2,
  Mail,
  Megaphone,
  Palette,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Store,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { BodyPortal } from './BodyPortal';
import { useApp } from '../contexts/AppContext';
import type { Product, ShippingCarrier, ShopInfo, Voucher } from '../types';
import {
  DEFAULT_SHOP_INFO,
  POPULAR_VN_BANKS,
  buildVietQrImageUrl,
  isSafeHttpUrl,
  normalizeAccountNumber,
  normalizeBankCode,
} from '../utils/shopInfo';
import { SHIPPING_CARRIERS } from '../utils/shipping';
import { sanitizePixelId } from '../utils/attribution';
import {
  DEFAULT_GA4_MEASUREMENT_ID,
  isValidGaMeasurementId,
  sanitizeGaMeasurementId,
} from '../utils/analytics';
import { formatVND } from '../utils/commerce';
import { BRAND_ASSETS, GENZ_THEMES, type GenZThemeId } from '../utils/genzThemes';
import { PaymentQR } from './PaymentQR';

type DraftShopInfo = Omit<ShopInfo, 'id' | 'updatedAt'>;

function toDraft(info: ShopInfo): DraftShopInfo {
  const { id: _id, updatedAt: _u, ...rest } = info;
  return { ...rest };
}

export function AdminShopInfoTab() {
  const {
    user,
    shopInfo,
    saveShopInfo,
    notify,
    adminProducts,
    adminVouchers,
    saveProduct,
    saveVoucher,
    quickReplies,
    saveQuickReplies,
    isBootstrapAdmin,
    adminRoleTitle,
    getAdminAuthHeaders,
  } = useApp();
  const isOwnerOrBootstrap = isBootstrapAdmin || adminRoleTitle === 'owner';
  const [draft, setDraft] = useState<DraftShopInfo>(() => toDraft(shopInfo));
  const [saving, setSaving] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupSummary, setCleanupSummary] = useState<{
    totalDeleted: number;
    hrDeleted: number;
    kolDeleted: number;
    cskhDeleted: number;
    ordersDeleted: number;
  } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [previewQrFailed, setPreviewQrFailed] = useState(false);
  const [previewQr2Failed, setPreviewQr2Failed] = useState(false);
  const [payosConfig, setPayosConfig] = useState<{
    configured: boolean;
    webhookUrl: string;
    sepayConfigured: boolean;
    cassoConfigured: boolean;
    sepayWebhookUrl: string;
    cassoWebhookUrl: string;
    telegramConfigured: boolean;
    customWebhookConfigured: boolean;
    ghnConfigured: boolean;
    ghtkConfigured: boolean;
    zaloZnsConfigured: boolean;
    emailConfigured: boolean;
    emailProvider?: 'gmail' | 'resend' | 'none';
    gmailConfigured?: boolean;
    resendConfigured?: boolean;
    customerWebhookConfigured: boolean;
    resolvedFromEmail?: string;
    fromEmailFallbackReason?: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [testingAlert, setTestingAlert] = useState(false);
  const [testEmailTo, setTestEmailTo] = useState(() => shopInfo.email || '');
  const [testEmailSender, setTestEmailSender] = useState<'donhang@soistore.id.vn' | 'hr@soistore.id.vn' | 'kol@soistore.id.vn'>('donhang@soistore.id.vn');
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<{
    ok: boolean;
    message: string;
    fromEmail?: string;
    replyTo?: string;
    providerLabel?: string;
  } | null>(null);

  const lastSyncedJsonRef = useRef<string>(JSON.stringify(toDraft(shopInfo)));

  // Sync draft when Firestore loads updates from another tab/admin, without clobbering unsaved edits
  useEffect(() => {
    const nextDraft = toDraft(shopInfo);
    const nextJson = JSON.stringify(nextDraft);
    if (nextJson === lastSyncedJsonRef.current) return;
    setDraft((prev) => {
      const prevJson = JSON.stringify(prev);
      if (prevJson === lastSyncedJsonRef.current || prevJson === nextJson) {
        lastSyncedJsonRef.current = nextJson;
        return nextDraft;
      }
      return prev;
    });
  }, [shopInfo]);

  useEffect(() => {
    let active = true;
    fetch('/api/payments/payos-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data && typeof data.webhookUrl === 'string') {
          setPayosConfig({
            configured: Boolean(data.configured),
            webhookUrl: data.webhookUrl,
            sepayConfigured: Boolean(data.sepayConfigured),
            cassoConfigured: Boolean(data.cassoConfigured),
            sepayWebhookUrl: String(data.sepayWebhookUrl || ''),
            cassoWebhookUrl: String(data.cassoWebhookUrl || ''),
            telegramConfigured: Boolean(data.telegramConfigured),
            customWebhookConfigured: Boolean(data.customWebhookConfigured),
            ghnConfigured: Boolean(data.ghnConfigured),
            ghtkConfigured: Boolean(data.ghtkConfigured),
            zaloZnsConfigured: Boolean(data.zaloZnsConfigured),
            emailConfigured: Boolean(data.emailConfigured),
            emailProvider:
              data.emailProvider === 'gmail' || data.emailProvider === 'resend' || data.emailProvider === 'none'
                ? data.emailProvider
                : Boolean(data.emailConfigured)
                  ? 'resend'
                  : 'none',
            gmailConfigured: Boolean(data.gmailConfigured),
            resendConfigured: Boolean(data.resendConfigured),
            customerWebhookConfigured: Boolean(data.customerWebhookConfigured),
            resolvedFromEmail: typeof data.resolvedFromEmail === 'string' ? data.resolvedFromEmail : undefined,
            fromEmailFallbackReason:
              typeof data.fromEmailFallbackReason === 'string' ? data.fromEmailFallbackReason : undefined,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const copyText = (key: string, value: string, message: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    notify(message, 'success');
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 2000);
  };

  const handleSendTestAlert = async () => {
    setTestingAlert(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (user) {
        const token = await user.getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      if (typeof window !== 'undefined') {
        const gateToken = window.sessionStorage.getItem('soi_studio_admin_gate_v1');
        if (gateToken) headers['X-Admin-Gate-Token'] = gateToken;
      }
      const resp = await fetch('/api/notifications/test', {
        method: 'POST',
        headers,
        body: JSON.stringify({ telegramChatId: draft.telegramChatId.trim() }),
      });
      const data = (await resp.json().catch(() => ({}))) as { error?: string; telegramSent?: boolean; webhookSent?: boolean };
      if (!resp.ok) {
        throw new Error(data.error || 'Không thể gửi tin nhắn thử.');
      }
      const channels = [
        data.telegramSent ? 'Telegram' : '',
        data.webhookSent ? 'Webhook' : '',
      ].filter(Boolean);
      notify(
        channels.length > 0
          ? `Đã gửi tin nhắn thử thành công qua ${channels.join(' & ')}!`
          : 'Đã gửi tín hiệu kiểm tra thông báo.',
        'success',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi khi gửi tin nhắn thử.', 'error');
    } finally {
      setTestingAlert(false);
    }
  };

  const handleSendTestEmail = async () => {
    const cleanTo = testEmailTo.trim();
    if (!cleanTo || !cleanTo.includes('@')) {
      setTestEmailResult({ ok: false, message: 'Vui lòng nhập địa chỉ email nhận thử hợp lệ.' });
      return;
    }
    setTestingEmail(true);
    setTestEmailResult(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (user) {
        const token = await user.getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      if (typeof window !== 'undefined') {
        const gateToken = window.sessionStorage.getItem('soi_studio_admin_gate_v1');
        if (gateToken) headers['X-Admin-Gate-Token'] = gateToken;
      }
      const resp = await fetch('/api/notifications/test-email', {
        method: 'POST',
        headers,
        body: JSON.stringify({ toEmail: cleanTo, senderEmail: testEmailSender }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        sent?: boolean;
        provider?: 'gmail' | 'resend' | 'none';
        providerLabel?: string;
        fromEmail?: string;
        replyTo?: string;
        toEmail?: string;
        messageId?: string;
        resendId?: string;
        error?: string;
      };
      const channelLabel =
        data.providerLabel ||
        (data.provider === 'gmail' ? 'Gmail SMTP' : data.provider === 'resend' ? 'Resend' : undefined);
      if (!resp.ok || !data.sent) {
        const errMsg =
          data.error ||
          'Không thể gửi email thử. Kiểm tra lại cấu hình Gmail SMTP (GMAIL_USER / GMAIL_APP_PASSWORD) hoặc RESEND_API_KEY.';
        setTestEmailResult({
          ok: false,
          message: errMsg,
          fromEmail: data.fromEmail,
          replyTo: data.replyTo,
          providerLabel: channelLabel,
        });
        notify(errMsg, 'error');
        return;
      }
      const deliveryId = data.messageId || data.resendId;
      const okMsg = `Đã gửi email thử qua ${channelLabel || 'Email'} tới ${data.toEmail || cleanTo}${
        deliveryId ? ` (ID: ${deliveryId})` : ''
      }!`;
      setTestEmailResult({
        ok: true,
        message: okMsg,
        fromEmail: data.fromEmail,
        replyTo: data.replyTo,
        providerLabel: channelLabel,
      });
      notify(okMsg, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối khi gửi email thử.';
      setTestEmailResult({ ok: false, message: msg });
      notify(msg, 'error');
    } finally {
      setTestingEmail(false);
    }
  };

  useEffect(() => {
    setPreviewQrFailed(false);
  }, [draft.bankCode, draft.accountNumber, draft.accountName, draft.useLiveVietQR, draft.transferPrefix]);

  useEffect(() => {
    setPreviewQr2Failed(false);
  }, [
    draft.secondaryBankCode,
    draft.secondaryAccountNumber,
    draft.secondaryAccountName,
    draft.secondaryUseLiveVietQR,
    draft.secondaryTransferPrefix,
  ]);

  const isDirty = useMemo(() => {
    const base = toDraft(shopInfo);
    return JSON.stringify(draft) !== JSON.stringify(base);
  }, [draft, shopInfo]);

  const update = <K extends keyof DraftShopInfo>(key: K, value: DraftShopInfo[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleBankPreset = (code: string) => {
    const found = POPULAR_VN_BANKS.find((b) => b.code === code);
    if (!found) return;
    setDraft((prev) => ({ ...prev, bankCode: found.code, bankName: found.name }));
  };

  const handleBank2Preset = (code: string) => {
    const found = POPULAR_VN_BANKS.find((b) => b.code === code);
    if (!found) return;
    setDraft((prev) => ({
      ...prev,
      secondaryBankCode: found.code,
      secondaryBankName: found.name,
      secondaryBankLabel:
        !prev.secondaryBankLabel || prev.secondaryBankLabel.startsWith('Chuyển khoản Ngân hàng 2')
          ? `Chuyển khoản Ngân hàng 2 (${found.code})`
          : prev.secondaryBankLabel,
    }));
  };

  const previewTransferContent = `${(draft.transferPrefix || 'SOI').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'SOI'} SOI-DEMO01`;
  const previewQrPayload = `VIETQR|${normalizeBankCode(draft.bankCode) || 'VCB'}|${normalizeAccountNumber(draft.accountNumber) || '1042888999'}|${(draft.brandName || 'SỢI STORE').toUpperCase()}|350000|${previewTransferContent}`;
  const previewVietQrImg = draft.useLiveVietQR
    ? buildVietQrImageUrl({
        bankCode: draft.bankCode,
        accountNumber: draft.accountNumber,
        accountName: draft.accountName,
        amount: 350000,
        transferContent: previewTransferContent,
      })
    : null;

  const preview2TransferContent = `${(draft.secondaryTransferPrefix || 'SOI2').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'SOI2'} SOI-DEMO01`;
  const preview2QrPayload = `VIETQR|${normalizeBankCode(draft.secondaryBankCode) || 'MB'}|${normalizeAccountNumber(draft.secondaryAccountNumber) || '88886868999'}|${(draft.secondaryAccountName || draft.brandName || 'SỢI STORE').toUpperCase()}|350000|${preview2TransferContent}`;
  const preview2VietQrImg = draft.secondaryUseLiveVietQR
    ? buildVietQrImageUrl({
        bankCode: draft.secondaryBankCode,
        accountNumber: draft.secondaryAccountNumber,
        accountName: draft.secondaryAccountName,
        amount: 350000,
        transferContent: preview2TransferContent,
      })
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.brandName.trim()) {
      notify('Vui lòng nhập tên cửa hàng.', 'error');
      return;
    }
    if (!draft.enableVietQR && !draft.enableSecondaryBank && !draft.enableCard && !draft.enableCOD) {
      notify('Cần bật ít nhất một phương thức thanh toán.', 'error');
      return;
    }
    if (!isSafeHttpUrl(draft.facebookUrl) || !isSafeHttpUrl(draft.instagramUrl) || !isSafeHttpUrl(draft.tiktokUrl)) {
      notify('Liên kết mạng xã hội phải bắt đầu bằng http:// hoặc https://.', 'error');
      return;
    }
    if (draft.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) {
      notify('Email liên hệ không đúng định dạng.', 'error');
      return;
    }
    const cleanGaId = sanitizeGaMeasurementId(draft.gaMeasurementId ?? '');
    if (cleanGaId && !isValidGaMeasurementId(cleanGaId)) {
      notify('Mã Google Analytics 4 phải đúng định dạng G-XXXXXXXXXX (6–16 ký tự sau G-).', 'error');
      return;
    }
    const normalizedDraft: DraftShopInfo = { ...draft, gaMeasurementId: cleanGaId };

    setSaving(true);
    try {
      await saveShopInfo(normalizedDraft);
      setDraft(normalizedDraft);
      lastSyncedJsonRef.current = JSON.stringify(normalizedDraft);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể lưu thông tin shop.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefault = () => {
    setDraft(toDraft(DEFAULT_SHOP_INFO));
    notify('Đã nạp lại giá trị mặc định vào biểu mẫu. Nhấn Lưu để áp dụng.', 'info');
  };

  const handleExportFullBackup = async () => {
    setBackupBusy(true);
    try {
      const [extResp, suiteResp] = await Promise.all([
        fetch('/api/features/state').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/suite/public').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      const payload = {
        version: 'soi-store-backup-v1',
        exportedAt: new Date().toISOString(),
        brandName: draft.brandName || 'SỢI STORE',
        shopInfo: draft,
        products: adminProducts,
        vouchers: adminVouchers,
        quickReplies,
        extensions: extResp || {},
        suite: suiteResp || {},
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `soi-store-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify('Đã xuất bản sao lưu JSON toàn cửa hàng!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể xuất sao lưu JSON.', 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportFullBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        shopInfo?: DraftShopInfo;
        products?: Product[];
        vouchers?: Voucher[];
        quickReplies?: typeof quickReplies;
      };
      if (!parsed || typeof parsed !== 'object' || (!parsed.shopInfo && !Array.isArray(parsed.products))) {
        throw new Error('Tệp sao lưu JSON không đúng định dạng SỢI STORE.');
      }
      if (parsed.shopInfo) {
        const merged = { ...toDraft(DEFAULT_SHOP_INFO), ...parsed.shopInfo };
        await saveShopInfo(merged);
        setDraft(merged);
        lastSyncedJsonRef.current = JSON.stringify(merged);
      }
      if (Array.isArray(parsed.products)) {
        for (const p of parsed.products.slice(0, 200)) {
          if (p && p.id && p.name) {
            await saveProduct(p);
          }
        }
      }
      if (Array.isArray(parsed.vouchers)) {
        for (const v of parsed.vouchers.slice(0, 100)) {
          if (v && v.code) {
            await saveVoucher(v);
          }
        }
      }
      if (Array.isArray(parsed.quickReplies) && parsed.quickReplies.length > 0) {
        await saveQuickReplies(parsed.quickReplies);
      }
      notify('Đã khôi phục dữ liệu từ bản sao lưu JSON thành công!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể khôi phục tệp sao lưu JSON.', 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const inputClass =
    'mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none';
  const textareaClass =
    'mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none';
  const labelClass = 'block text-xs font-semibold text-slate-700';

  return (
    <form onSubmit={handleSubmit} className="min-w-0 max-w-full space-y-6 pb-8">
      {/* Sticky Top Save Bar: mobile pins 1 opaque flush row with 0px gap above/sides; title & description scroll normally below */}
      <div className="sticky -top-3 z-20 -mx-3 -mt-3 flex min-w-0 items-center justify-between gap-2 rounded-none border-b border-slate-200 bg-white px-3 py-2.5 shadow-sm sm:-top-6 sm:-mx-6 sm:-mt-6 sm:px-6 sm:py-3 lg:top-[var(--app-header-offset)] lg:mx-0 lg:mt-0 lg:rounded-xl lg:border lg:px-4">
        <div className="hidden min-w-0 flex-1 pr-3 lg:block">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Thông tin cửa hàng & Thanh toán
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Mọi thay đổi được lưu trực tiếp lên Firestore và tự động áp dụng cho trang chủ, giỏ hàng, thanh toán VietQR, hóa đơn in và trợ lý CSKH.
          </p>
        </div>
        <div className="flex w-full min-w-0 flex-nowrap items-center justify-end gap-1.5 sm:gap-2 lg:w-auto lg:shrink-0">
          <button
            type="button"
            onClick={handleResetToDefault}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap sm:h-10 sm:gap-1.5 sm:px-3 sm:text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Mặc định
          </button>
          {isDirty && (
            <button
              type="button"
              onClick={() => {
                const fresh = toDraft(shopInfo);
                lastSyncedJsonRef.current = JSON.stringify(fresh);
                setDraft(fresh);
              }}
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap sm:h-10 sm:px-3 sm:text-xs"
            >
              Hoàn tác
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 text-[11px] font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap sm:h-10 sm:flex-none sm:gap-2 sm:px-4 sm:text-xs"
          >
            <Save className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{saving ? 'Đang lưu...' : isDirty ? 'Lưu thay đổi *' : 'Lưu thông tin shop'}</span>
          </button>
        </div>
      </div>

      {/* Mobile/tablet title & description scrolls normally below the sticky button row */}
      <div className="min-w-0 max-w-full rounded-xl border border-slate-200 bg-white p-4 lg:hidden">
        <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg">
          Thông tin cửa hàng & Thanh toán
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Mọi thay đổi được lưu trực tiếp lên Firestore và tự động áp dụng cho trang chủ, giỏ hàng, thanh toán VietQR, hóa đơn in và trợ lý CSKH.
        </p>
      </div>

      {/* Section 1: Brand & Contact */}
      <section className="min-w-0 max-w-full overflow-x-clip rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex w-full min-w-0 items-start gap-3 border-b border-slate-100 pb-4">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#1D4ED8]">
            <Store className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-slate-900 break-words">1. Thương hiệu & Liên hệ</h3>
            <p className="text-xs text-slate-500 break-words">Hiển thị trên header, hero trang chủ, footer và hóa đơn giao hàng.</p>
          </div>
        </div>

        <div className="mt-5 grid min-w-0 max-w-full grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="shop-brand" className={labelClass}>Tên thương hiệu / Shop *</label>
            <input
              id="shop-brand"
              value={draft.brandName}
              onChange={(e) => update('brandName', e.target.value)}
              maxLength={60}
              required
              placeholder="VD: SỢI STORE"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="shop-tagline" className={labelClass}>Khẩu hiệu ngắn (Tagline)</label>
            <input
              id="shop-tagline"
              value={draft.tagline}
              onChange={(e) => update('tagline', e.target.value)}
              maxLength={120}
              placeholder="Áo thun thời trang nam nữ unisex"
              className={inputClass}
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="shop-badge" className={labelClass}>Nhãn nhỏ trên đầu trang chủ (Hero tag)</label>
            <input
              id="shop-badge"
              value={draft.heroBadge}
              onChange={(e) => update('heroBadge', e.target.value)}
              maxLength={80}
              placeholder="Bộ sưu tập thu đông · Cotton 280GSM"
              className={inputClass}
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="shop-desc" className={labelClass}>Mô tả giới thiệu shop</label>
            <textarea
              id="shop-desc"
              rows={2}
              value={draft.description}
              onChange={(e) => update('description', e.target.value)}
              maxLength={400}
              placeholder="Giới thiệu chất liệu, phom dáng và dịch vụ của shop..."
              className={textareaClass}
            />
          </div>
          <div>
            <label htmlFor="shop-hotline" className={labelClass}>Số điện thoại / Hotline</label>
            <input
              id="shop-hotline"
              value={draft.hotline}
              onChange={(e) => update('hotline', e.target.value)}
              maxLength={30}
              placeholder="0901 234 567"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="shop-email" className={labelClass}>Email liên hệ</label>
            <input
              id="shop-email"
              type="email"
              value={draft.email}
              onChange={(e) => update('email', e.target.value)}
              maxLength={120}
              placeholder="hello@soistore.vn"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="shop-address" className={labelClass}>Địa chỉ cửa hàng / kho gửi hàng</label>
            <input
              id="shop-address"
              value={draft.address}
              onChange={(e) => update('address', e.target.value)}
              maxLength={240}
              placeholder="123 Nguyễn Huệ, Q.1, TP. Hồ Chí Minh"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="shop-hours" className={labelClass}>Giờ mở cửa / Hỗ trợ</label>
            <input
              id="shop-hours"
              value={draft.workingHours}
              onChange={(e) => update('workingHours', e.target.value)}
              maxLength={100}
              placeholder="08:30 – 21:30 (T2 – CN)"
              className={inputClass}
            />
          </div>
        </div>
      </section>

      {/* Section 1b: Logo & Default Theme */}
      <section className="min-w-0 max-w-full overflow-x-clip rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex w-full min-w-0 flex-1 items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
              <Palette className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-slate-900 break-words">Logo &amp; Giao diện mặc định (5 bộ nhận diện)</h3>
              <p className="text-xs text-slate-500 break-words">
                Chọn giao diện mặc định cho khách truy cập lần đầu. Logo ngang, favicon và bảng màu sẽ tự đồng bộ theo từng phong cách.
              </p>
            </div>
          </div>
          <label className="flex max-w-full cursor-pointer items-center gap-2 self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 sm:shrink-0">
            <input
              type="checkbox"
              checked={draft.allowCustomerThemeSwitch !== false}
              onChange={(e) => update('allowCustomerThemeSwitch', e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[#1D4ED8]"
            />
            <span className="min-w-0 break-words">Cho phép khách tự đổi giao diện</span>
          </label>
        </div>

        <div className="mt-4 grid min-w-0 max-w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {GENZ_THEMES.map((theme) => {
            const assets = BRAND_ASSETS[theme.id];
            const selected = (draft.defaultTheme || 'y2k') === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => update('defaultTheme', theme.id as GenZThemeId)}
                className={`flex flex-col justify-between rounded-xl border-2 p-3 text-left transition-all ${
                  selected
                    ? 'border-[#1D4ED8] bg-blue-50/50 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">{theme.shortLabel}</span>
                  <img
                    src={assets.icon}
                    alt={`Icon ${theme.shortLabel}`}
                    className="h-7 w-7 rounded-md border border-slate-200 bg-white object-contain p-0.5"
                  />
                </div>
                <div className="my-3 flex h-12 items-center justify-center rounded-lg border border-slate-100 bg-white px-2">
                  <img
                    src={assets.logo}
                    alt={`Logo ${theme.shortLabel}`}
                    className="h-8 w-auto max-w-full object-contain"
                  />
                </div>
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center -space-x-1">
                    {theme.swatches.map((hex) => (
                      <span
                        key={hex}
                        className="h-3.5 w-3.5 rounded-full border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      selected ? 'bg-[#1D4ED8] text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {selected ? 'Mặc định' : 'Chọn'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 2: Social */}
      <section className="min-w-0 max-w-full overflow-x-clip rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex w-full min-w-0 items-start gap-3 border-b border-slate-100 pb-4">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <Globe className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-slate-900 break-words">2. Mạng xã hội & Kênh nhắn tin</h3>
            <p className="text-xs text-slate-500 break-words">Để trống những kênh bạn không sử dụng; hệ thống sẽ tự ẩn ở chân trang.</p>
          </div>
        </div>

        <div className="mt-5 grid min-w-0 max-w-full grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="shop-zalo" className={labelClass}>Số điện thoại Zalo</label>
            <input
              id="shop-zalo"
              value={draft.zaloPhone}
              onChange={(e) => update('zaloPhone', e.target.value)}
              maxLength={30}
              placeholder="0901234567"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="shop-fb" className={labelClass}>Facebook Fanpage (URL)</label>
            <input
              id="shop-fb"
              type="url"
              value={draft.facebookUrl}
              onChange={(e) => update('facebookUrl', e.target.value)}
              maxLength={300}
              placeholder="https://facebook.com/..."
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="shop-ig" className={labelClass}>Instagram (URL)</label>
            <input
              id="shop-ig"
              type="url"
              value={draft.instagramUrl}
              onChange={(e) => update('instagramUrl', e.target.value)}
              maxLength={300}
              placeholder="https://instagram.com/..."
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="shop-tiktok" className={labelClass}>TikTok (URL)</label>
            <input
              id="shop-tiktok"
              type="url"
              value={draft.tiktokUrl}
              onChange={(e) => update('tiktokUrl', e.target.value)}
              maxLength={300}
              placeholder="https://tiktok.com/@..."
              className={inputClass}
            />
          </div>
        </div>
      </section>

      {/* Section 3: Payment & Bank / VietQR */}
      <section className="min-w-0 max-w-full overflow-x-clip rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex w-full min-w-0 flex-1 items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <CreditCard className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-slate-900 break-words">3. Thanh toán & Tài khoản ngân hàng (VietQR / PayOS)</h3>
              <p className="text-xs text-slate-500 break-words">Áp dụng trực tiếp khi khách thanh toán đơn hàng online và tạo mã QR chuyển khoản.</p>
            </div>
          </div>
          {payosConfig && (
            <span
              className={`inline-flex max-w-full items-center gap-1.5 self-start rounded-full px-3 py-1 text-[11px] font-semibold whitespace-normal break-words sm:shrink-0 ${
                payosConfig.configured
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border border-amber-200'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">
                {payosConfig.configured
                  ? 'Đã bật PayOS Tự động đối soát'
                  : 'Chưa cấu hình PayOS (Đang dùng VietQR thủ công)'}
              </span>
            </span>
          )}
        </div>

        {payosConfig && (
          <div className="mt-4 min-w-0 max-w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 sm:p-4">
            <div className="flex min-w-0 max-w-full flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-900 break-words">
                  Cổng đối soát tự động PayOS (không cần quản lý kiểm tra tay)
                </p>
                <p className="mt-1 text-slate-600 whitespace-normal break-words">
                  Thêm 3 khóa <code className="font-mono font-semibold whitespace-normal break-all [overflow-wrap:anywhere]">PAYOS_CLIENT_ID</code>,{' '}
                  <code className="font-mono font-semibold whitespace-normal break-all [overflow-wrap:anywhere]">PAYOS_API_KEY</code>,{' '}
                  <code className="font-mono font-semibold whitespace-normal break-all [overflow-wrap:anywhere]">PAYOS_CHECKSUM_KEY</code> trong{' '}
                  <strong>Settings → Secrets</strong> và dán Webhook URL bên dưới vào{' '}
                  <strong>my.payos.vn</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText('payos', payosConfig.webhookUrl, 'Đã sao chép Webhook URL PayOS!')}
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                {copiedKey === 'payos' ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> : <Copy className="h-3.5 w-3.5 shrink-0" />}
                {copiedKey === 'payos' ? 'Đã sao chép' : 'Sao chép Webhook URL'}
              </button>
            </div>
            <div className="mt-2.5 min-w-0 max-w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] text-slate-800 whitespace-normal break-all [overflow-wrap:anywhere]">
              {payosConfig.webhookUrl}
            </div>
          </div>
        )}

        <div className="mt-5 grid min-w-0 max-w-full grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="min-w-0 max-w-full space-y-4 lg:col-span-7">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draft.enableVietQR}
                  onChange={(e) => update('enableVietQR', e.target.checked)}
                  className="h-4 w-4 accent-[#1D4ED8]"
                />
                Bật VietQR (TK 1)
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draft.enableSecondaryBank}
                  onChange={(e) => update('enableSecondaryBank', e.target.checked)}
                  className="h-4 w-4 accent-[#1D4ED8]"
                />
                Bật Ngân hàng 2
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draft.enableCard}
                  onChange={(e) => update('enableCard', e.target.checked)}
                  className="h-4 w-4 accent-[#1D4ED8]"
                />
                Bật Thẻ Online
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draft.enableCOD}
                  onChange={(e) => update('enableCOD', e.target.checked)}
                  className="h-4 w-4 accent-[#1D4ED8]"
                />
                Bật COD
              </label>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="bank-preset" className={labelClass}>Chọn nhanh ngân hàng Việt Nam</label>
                <select
                  id="bank-preset"
                  value={POPULAR_VN_BANKS.some((b) => b.code === draft.bankCode) ? draft.bankCode : ''}
                  onChange={(e) => handleBankPreset(e.target.value)}
                  className={inputClass}
                >
                  <option value="">— Chọn ngân hàng —</option>
                  {POPULAR_VN_BANKS.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="shop-bank-name" className={labelClass}>Tên ngân hàng hiển thị</label>
                <input
                  id="shop-bank-name"
                  value={draft.bankName}
                  onChange={(e) => update('bankName', e.target.value)}
                  maxLength={80}
                  placeholder="Vietcombank (VCB)"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="shop-bank-code" className={labelClass}>Mã ngân hàng (VietQR)</label>
                <input
                  id="shop-bank-code"
                  value={draft.bankCode}
                  onChange={(e) => update('bankCode', normalizeBankCode(e.target.value))}
                  maxLength={16}
                  placeholder="VCB / MB / TCB / ACB..."
                  className={`${inputClass} font-mono uppercase`}
                />
              </div>
              <div>
                <label htmlFor="shop-acc-num" className={labelClass}>Số tài khoản</label>
                <input
                  id="shop-acc-num"
                  value={draft.accountNumber}
                  onChange={(e) => update('accountNumber', e.target.value)}
                  maxLength={40}
                  placeholder="1042 888 999"
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="shop-prefix" className={labelClass}>Tiền tố nội dung CK</label>
                <input
                  id="shop-prefix"
                  value={draft.transferPrefix}
                  onChange={(e) => update('transferPrefix', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16))}
                  maxLength={16}
                  placeholder="SOI"
                  className={`${inputClass} font-mono uppercase`}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="shop-acc-name" className={labelClass}>Tên chủ tài khoản (không dấu IN HOA)</label>
                <input
                  id="shop-acc-name"
                  value={draft.accountName}
                  onChange={(e) => update('accountName', e.target.value.toUpperCase())}
                  maxLength={100}
                  placeholder="CONG TY TNHH SOI STORE"
                  className={`${inputClass} uppercase`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={draft.useLiveVietQR}
                    onChange={(e) => update('useLiveVietQR', e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#1D4ED8]"
                  />
                  <span>
                    <strong className="block text-slate-900">Tạo mã QR chuẩn VietQR thật (img.vietqr.io)</strong>
                    Khi bật, khách hàng có thể quét trực tiếp bằng ứng dụng ngân hàng để tự điền số tài khoản, số tiền và nội dung chuyển khoản. Nếu thiết bị không tải được ảnh, hệ thống tự quay về mã QR dự phòng.
                  </span>
                </label>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="shop-pay-note" className={labelClass}>Ghi chú thanh toán hiển thị cho khách</label>
                <textarea
                  id="shop-pay-note"
                  rows={2}
                  value={draft.paymentNote}
                  onChange={(e) => update('paymentNote', e.target.value)}
                  maxLength={400}
                  placeholder="Vui lòng giữ đúng nội dung chuyển khoản..."
                  className={textareaClass}
                />
              </div>
            </div>
          </div>

          {/* Live Bank Transfer & QR Preview */}
          <div className="min-w-0 max-w-full lg:col-span-5">
            <div className="min-w-0 max-w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center sm:p-5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Xem trước khi khách thanh toán
              </p>
              <div className="mt-3 flex justify-center">
                {previewVietQrImg && !previewQrFailed ? (
                  <img
                    src={previewVietQrImg}
                    alt="Xem trước mã VietQR"
                    onError={() => setPreviewQrFailed(true)}
                    className="h-44 w-44 max-w-full rounded-lg border border-slate-200 bg-white object-contain p-1.5"
                  />
                ) : (
                  <PaymentQR value={previewQrPayload} size={156} />
                )}
              </div>
              <dl className="mt-4 space-y-1.5 text-left text-xs">
                <div className="flex min-w-0 justify-between gap-2">
                  <dt className="shrink-0 text-slate-500">Ngân hàng</dt>
                  <dd className="min-w-0 break-words text-right font-semibold text-slate-900">{draft.bankName || '—'}</dd>
                </div>
                <div className="flex min-w-0 justify-between gap-2">
                  <dt className="shrink-0 text-slate-500">Số TK</dt>
                  <dd className="min-w-0 break-all text-right font-mono font-bold text-slate-900">{draft.accountNumber || '—'}</dd>
                </div>
                <div className="flex min-w-0 justify-between gap-2">
                  <dt className="shrink-0 text-slate-500">Chủ TK</dt>
                  <dd className="min-w-0 max-w-[65%] truncate text-right font-semibold text-slate-900">{draft.accountName || '—'}</dd>
                </div>
                <div className="flex min-w-0 justify-between gap-2">
                  <dt className="shrink-0 text-slate-500">Nội dung CK</dt>
                  <dd className="min-w-0 break-all text-right font-mono font-bold text-[#1D4ED8]">{previewTransferContent}</dd>
                </div>
                <div className="flex min-w-0 justify-between gap-2 border-t border-slate-200 pt-2">
                  <dt className="shrink-0 text-slate-500">Số tiền mẫu</dt>
                  <dd className="font-mono font-bold text-slate-900 tabular-nums">{formatVND(350000)}</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>

        {/* Cổng 2: Tài khoản ngân hàng thứ 2 */}
        <div className="mt-8 min-w-0 max-w-full border-t border-slate-200 pt-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="w-full min-w-0 flex-1">
              <h4 className="text-sm font-bold text-slate-900 break-words">
                Cổng 2: Tài khoản ngân hàng khác (VietQR + Tự động đối soát SePay / Casso)
              </h4>
              <p className="text-xs text-slate-500 break-words">
                Cho phép khách chuyển khoản vào tài khoản ngân hàng thứ 2 và tự động xác nhận đơn tức thì qua webhook SePay hoặc Casso.
              </p>
            </div>
            <div className="flex max-w-full flex-wrap items-center gap-2 self-start sm:shrink-0">
              {payosConfig && (
                <span
                  className={`inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-normal break-words ${
                    payosConfig.sepayConfigured || payosConfig.cassoConfigured
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">
                    {payosConfig.sepayConfigured || payosConfig.cassoConfigured
                      ? `Auto-check: ${[payosConfig.sepayConfigured ? 'SePay' : '', payosConfig.cassoConfigured ? 'Casso' : ''].filter(Boolean).join(' + ')}`
                      : 'Chưa gắn Webhook SePay/Casso'}
                  </span>
                </span>
              )}
              <span
                className={`max-w-full rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-normal break-words ${
                  draft.enableSecondaryBank
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                {draft.enableSecondaryBank ? 'Đang bật ở trang thanh toán' : 'Đang tắt'}
              </span>
            </div>
          </div>

          {payosConfig && (
            <div className="mt-4 grid min-w-0 max-w-full grid-cols-1 gap-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:p-4 md:grid-cols-2">
              <div className="min-w-0">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <span className="min-w-0 flex-1 font-bold text-slate-900 break-words">
                    Webhook SePay {payosConfig.sepayConfigured ? '(Đã cấu hình)' : '(Cần SEPAY_WEBHOOK_TOKEN)'}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('sepay', payosConfig.sepayWebhookUrl, 'Đã sao chép SePay Webhook URL!')}
                    className="inline-flex shrink-0 self-start items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {copiedKey === 'sepay' ? <Check className="h-3 w-3 shrink-0 text-emerald-600" /> : <Copy className="h-3 w-3 shrink-0" />}
                    {copiedKey === 'sepay' ? 'Đã chép' : 'Sao chép'}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 whitespace-normal break-words">
                  Dán vào my.sepay.vn với kiểu xác thực <code className="font-mono whitespace-normal break-all [overflow-wrap:anywhere]">Authorization: Apikey &lt;token&gt;</code>.
                </p>
                <div className="mt-1.5 min-w-0 max-w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 whitespace-normal break-all [overflow-wrap:anywhere]">
                  {payosConfig.sepayWebhookUrl}
                </div>
              </div>
              <div className="min-w-0">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <span className="min-w-0 flex-1 font-bold text-slate-900 break-words">
                    Webhook Casso {payosConfig.cassoConfigured ? '(Đã cấu hình)' : '(Cần CASSO_WEBHOOK_TOKEN)'}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('casso', payosConfig.cassoWebhookUrl, 'Đã sao chép Casso Webhook URL!')}
                    className="inline-flex shrink-0 self-start items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {copiedKey === 'casso' ? <Check className="h-3 w-3 shrink-0 text-emerald-600" /> : <Copy className="h-3 w-3 shrink-0" />}
                    {copiedKey === 'casso' ? 'Đã chép' : 'Sao chép'}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 whitespace-normal break-words">
                  Dán vào my.casso.vn kèm header <code className="font-mono whitespace-normal break-all [overflow-wrap:anywhere]">secure-token</code>.
                </p>
                <div className="mt-1.5 min-w-0 max-w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 whitespace-normal break-all [overflow-wrap:anywhere]">
                  {payosConfig.cassoWebhookUrl}
                </div>
              </div>
            </div>
          )}

          <div className="mt-5 grid min-w-0 max-w-full grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="min-w-0 max-w-full space-y-4 lg:col-span-7">
              <div className="grid min-w-0 max-w-full grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="bank2-label" className={labelClass}>
                    Tên hiển thị ở trang thanh toán
                  </label>
                  <input
                    id="bank2-label"
                    value={draft.secondaryBankLabel}
                    onChange={(e) => update('secondaryBankLabel', e.target.value)}
                    maxLength={80}
                    placeholder="Chuyển khoản Ngân hàng 2 (MBBank)"
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="bank2-preset" className={labelClass}>Chọn nhanh ngân hàng thứ 2</label>
                  <select
                    id="bank2-preset"
                    value={POPULAR_VN_BANKS.some((b) => b.code === draft.secondaryBankCode) ? draft.secondaryBankCode : ''}
                    onChange={(e) => handleBank2Preset(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">— Chọn ngân hàng —</option>
                    {POPULAR_VN_BANKS.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="shop-bank2-name" className={labelClass}>Tên ngân hàng 2 hiển thị</label>
                  <input
                    id="shop-bank2-name"
                    value={draft.secondaryBankName}
                    onChange={(e) => update('secondaryBankName', e.target.value)}
                    maxLength={80}
                    placeholder="MBBank (MB)"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="shop-bank2-code" className={labelClass}>Mã ngân hàng 2 (VietQR)</label>
                  <input
                    id="shop-bank2-code"
                    value={draft.secondaryBankCode}
                    onChange={(e) => update('secondaryBankCode', normalizeBankCode(e.target.value))}
                    maxLength={16}
                    placeholder="MB / TCB / ACB..."
                    className={`${inputClass} font-mono uppercase`}
                  />
                </div>
                <div>
                  <label htmlFor="shop-acc2-num" className={labelClass}>Số tài khoản ngân hàng 2</label>
                  <input
                    id="shop-acc2-num"
                    value={draft.secondaryAccountNumber}
                    onChange={(e) => update('secondaryAccountNumber', e.target.value)}
                    maxLength={40}
                    placeholder="8888 6868 999"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="shop-prefix2" className={labelClass}>Tiền tố nội dung CK (TK 2)</label>
                  <input
                    id="shop-prefix2"
                    value={draft.secondaryTransferPrefix}
                    onChange={(e) =>
                      update('secondaryTransferPrefix', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16))
                    }
                    maxLength={16}
                    placeholder="SOI2"
                    className={`${inputClass} font-mono uppercase`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="shop-acc2-name" className={labelClass}>Tên chủ tài khoản 2 (không dấu IN HOA)</label>
                  <input
                    id="shop-acc2-name"
                    value={draft.secondaryAccountName}
                    onChange={(e) => update('secondaryAccountName', e.target.value.toUpperCase())}
                    maxLength={100}
                    placeholder="CONG TY TNHH SOI STORE"
                    className={`${inputClass} uppercase`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={draft.secondaryUseLiveVietQR}
                      onChange={(e) => update('secondaryUseLiveVietQR', e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#1D4ED8]"
                    />
                    <span>
                      <strong className="block text-slate-900">Tạo mã QR chuẩn VietQR thật cho Ngân hàng 2 (img.vietqr.io)</strong>
                      Quét trực tiếp bằng app ngân hàng để tự điền STK 2, số tiền và nội dung chuyển khoản.
                    </span>
                  </label>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="shop-pay2-note" className={labelClass}>Ghi chú thanh toán riêng cho Ngân hàng 2</label>
                  <textarea
                    id="shop-pay2-note"
                    rows={2}
                    value={draft.secondaryPaymentNote}
                    onChange={(e) => update('secondaryPaymentNote', e.target.value)}
                    maxLength={400}
                    placeholder="Tài khoản ngân hàng dự phòng — vui lòng giữ đúng nội dung chuyển khoản..."
                    className={textareaClass}
                  />
                </div>
              </div>
            </div>

            <div className="min-w-0 max-w-full lg:col-span-5">
              <div className="min-w-0 max-w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center sm:p-5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Xem trước Cổng Ngân hàng 2
                </p>
                <div className="mt-3 flex justify-center">
                  {preview2VietQrImg && !previewQr2Failed ? (
                    <img
                      src={preview2VietQrImg}
                      alt="Xem trước mã VietQR Ngân hàng 2"
                      onError={() => setPreviewQr2Failed(true)}
                      className="h-44 w-44 max-w-full rounded-lg border border-slate-200 bg-white object-contain p-1.5"
                    />
                  ) : (
                    <PaymentQR value={preview2QrPayload} size={156} />
                  )}
                </div>
                <dl className="mt-4 space-y-1.5 text-left text-xs">
                  <div className="flex min-w-0 justify-between gap-2">
                    <dt className="shrink-0 text-slate-500">Ngân hàng 2</dt>
                    <dd className="min-w-0 break-words text-right font-semibold text-slate-900">{draft.secondaryBankName || '—'}</dd>
                  </div>
                  <div className="flex min-w-0 justify-between gap-2">
                    <dt className="shrink-0 text-slate-500">Số TK</dt>
                    <dd className="min-w-0 break-all text-right font-mono font-bold text-slate-900">{draft.secondaryAccountNumber || '—'}</dd>
                  </div>
                  <div className="flex min-w-0 justify-between gap-2">
                    <dt className="shrink-0 text-slate-500">Chủ TK</dt>
                    <dd className="min-w-0 max-w-[65%] truncate text-right font-semibold text-slate-900">
                      {draft.secondaryAccountName || '—'}
                    </dd>
                  </div>
                  <div className="flex min-w-0 justify-between gap-2">
                    <dt className="shrink-0 text-slate-500">Nội dung CK</dt>
                    <dd className="min-w-0 break-all text-right font-mono font-bold text-[#1D4ED8]">{preview2TransferContent}</dd>
                  </div>
                  <div className="flex min-w-0 justify-between gap-2 border-t border-slate-200 pt-2">
                    <dt className="shrink-0 text-slate-500">Số tiền mẫu</dt>
                    <dd className="font-mono font-bold text-slate-900 tabular-nums">{formatVND(350000)}</dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Shipping, Combo & Policies */}
      <section className="min-w-0 max-w-full overflow-x-clip rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex w-full min-w-0 flex-1 items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
              <Truck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-slate-900 break-words">4. Vận chuyển, Hãng giao hàng & Chính sách</h3>
              <p className="text-xs text-slate-500 break-words">Tự động áp dụng biểu phí vùng miền GHN / GHTK / Viettel Post và công thức tính tiền.</p>
            </div>
          </div>
          {payosConfig && (
            <span className="max-w-full self-start rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-700 whitespace-normal break-words sm:shrink-0">
              {payosConfig.ghnConfigured || payosConfig.ghtkConfigured
                ? `API đối tác: ${[payosConfig.ghnConfigured ? 'GHN' : '', payosConfig.ghtkConfigured ? 'GHTK' : ''].filter(Boolean).join(', ')}`
                : 'Đang dùng bảng cước nội địa chuẩn (hỗ trợ GHN/GHTK API)'}
            </span>
          )}
        </div>

        <div className="mt-5 grid min-w-0 max-w-full grid-cols-1 gap-4 md:grid-cols-3">
          <div className="min-w-0 md:col-span-2">
            <label className="flex h-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50/50 px-3.5 py-2.5 text-xs text-slate-800">
              <input
                type="checkbox"
                checked={draft.enableCarrierShipping}
                onChange={(e) => update('enableCarrierShipping', e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[#1D4ED8]"
              />
              <span className="min-w-0 break-words">
                <strong className="block text-slate-900">Bật chọn hãng vận chuyển & tính phí theo Tỉnh/Thành phố (GHN / GHTK / Viettel Post)</strong>
                Khi bật, trang thanh toán tự tính cước giao hàng theo khu vực nhận hàng và hãng vận chuyển khách chọn.
              </span>
            </label>
          </div>
          <div>
            <label htmlFor="shop-default-carrier" className={labelClass}>Hãng vận chuyển mặc định</label>
            <select
              id="shop-default-carrier"
              value={draft.defaultCarrier}
              onChange={(e) => update('defaultCarrier', e.target.value as ShippingCarrier)}
              className={inputClass}
            >
              {Object.values(SHIPPING_CARRIERS).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="shop-ship-fee" className={labelClass}>Phí giao hàng chuẩn (₫)</label>
            <input
              id="shop-ship-fee"
              type="number"
              min={0}
              max={1000000}
              step={1000}
              value={draft.shippingFee}
              onChange={(e) => update('shippingFee', Math.max(0, Number(e.target.value) || 0))}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="shop-freeship" className={labelClass}>Ngưỡng Freeship (₫, 0 = tắt)</label>
            <input
              id="shop-freeship"
              type="number"
              min={0}
              max={50000000}
              step={10000}
              value={draft.freeShipThreshold}
              onChange={(e) => update('freeShipThreshold', Math.max(0, Number(e.target.value) || 0))}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="shop-return-days" className={labelClass}>Số ngày hỗ trợ đổi size</label>
            <input
              id="shop-return-days"
              type="number"
              min={0}
              max={365}
              value={draft.returnDays}
              onChange={(e) => update('returnDays', Math.max(0, Math.min(365, Number(e.target.value) || 0)))}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="shop-cod-threshold" className={labelClass}>Ngưỡng yêu cầu cọc VietQR đơn COD (₫, 0 = tắt)</label>
            <input
              id="shop-cod-threshold"
              type="number"
              min={0}
              max={50000000}
              step={50000}
              value={draft.codDepositThreshold ?? 0}
              onChange={(e) => update('codDepositThreshold', Math.max(0, Number(e.target.value) || 0))}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="shop-cod-pct" className={labelClass}>Tỷ lệ cọc COD vượt ngưỡng (%)</label>
            <input
              id="shop-cod-pct"
              type="number"
              min={5}
              max={100}
              value={draft.codDepositPct ?? 20}
              onChange={(e) => update('codDepositPct', Math.max(5, Math.min(100, Number(e.target.value) || 20)))}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="shop-combo2" className={labelClass}>Giảm Combo 2 áo (%, 0 = tắt)</label>
            <input
              id="shop-combo2"
              type="number"
              min={0}
              max={50}
              value={draft.combo2DiscountPct}
              onChange={(e) => update('combo2DiscountPct', Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="shop-combo3" className={labelClass}>Giảm Combo 3+ áo (%, 0 = tắt)</label>
            <input
              id="shop-combo3"
              type="number"
              min={0}
              max={50}
              value={draft.combo3DiscountPct}
              onChange={(e) => update('combo3DiscountPct', Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="shop-ws5" className={labelClass}>Giá sỉ từ 5+ áo (%, 0 = tắt)</label>
            <input
              id="shop-ws5"
              type="number"
              min={0}
              max={60}
              value={draft.wholesale5DiscountPct}
              onChange={(e) => update('wholesale5DiscountPct', Math.max(0, Math.min(60, Number(e.target.value) || 0)))}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="shop-ws10" className={labelClass}>Giá sỉ từ 10+ áo (%, 0 = tắt)</label>
            <input
              id="shop-ws10"
              type="number"
              min={0}
              max={60}
              value={draft.wholesale10DiscountPct}
              onChange={(e) => update('wholesale10DiscountPct', Math.max(0, Math.min(60, Number(e.target.value) || 0)))}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="shop-ws20" className={labelClass}>Giá sỉ từ 20+ áo (%, 0 = tắt)</label>
            <input
              id="shop-ws20"
              type="number"
              min={0}
              max={60}
              value={draft.wholesale20DiscountPct}
              onChange={(e) => update('wholesale20DiscountPct', Math.max(0, Math.min(60, Number(e.target.value) || 0)))}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="shop-ship-note" className={labelClass}>Ghi chú giao hàng ngắn</label>
            <input
              id="shop-ship-note"
              value={draft.shippingNote}
              onChange={(e) => update('shippingNote', e.target.value)}
              maxLength={300}
              placeholder="Giao nhanh 1–3 ngày toàn quốc..."
              className={inputClass}
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="shop-return-policy" className={labelClass}>Chính sách đổi / trả hàng</label>
            <textarea
              id="shop-return-policy"
              rows={2}
              value={draft.returnPolicy}
              onChange={(e) => update('returnPolicy', e.target.value)}
              maxLength={500}
              className={textareaClass}
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="shop-invoice-footer" className={labelClass}>Lời cảm ơn / Chân trang hóa đơn in</label>
            <input
              id="shop-invoice-footer"
              value={draft.invoiceFooter}
              onChange={(e) => update('invoiceFooter', e.target.value)}
              maxLength={300}
              className={inputClass}
            />
          </div>
        </div>
      </section>

      {/* Section 5: Instant Order Alerts (Telegram / Webhook) */}
      <section className="min-w-0 max-w-full overflow-x-clip rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex w-full min-w-0 flex-1 items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <Bell className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-slate-900 break-words">5. Thông báo đơn hàng tức thì (Telegram / Webhook)</h3>
              <p className="text-xs text-slate-500 break-words">Báo ngay về nhóm Telegram hoặc Webhook nội bộ khi có đơn mới, tiền vào hoặc yêu cầu đổi trả.</p>
            </div>
          </div>
          {payosConfig && (
            <span
              className={`max-w-full self-start rounded-full border px-3 py-1 text-[11px] font-semibold whitespace-normal break-words sm:shrink-0 ${
                payosConfig.telegramConfigured || payosConfig.customWebhookConfigured
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {payosConfig.telegramConfigured || payosConfig.customWebhookConfigured
                ? `Đã kết nối: ${[payosConfig.telegramConfigured ? 'Telegram Bot' : '', payosConfig.customWebhookConfigured ? 'Webhook' : ''].filter(Boolean).join(' & ')}`
                : 'Cần TELEGRAM_BOT_TOKEN hoặc SHOP_ALERT_WEBHOOK_URL'}
            </span>
          )}
        </div>

        <div className="mt-5 min-w-0 max-w-full space-y-4">
          <div className="grid min-w-0 max-w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={draft.enableOrderAlerts}
                onChange={(e) => update('enableOrderAlerts', e.target.checked)}
                className="h-4 w-4 accent-[#1D4ED8]"
              />
              Bật thông báo tức thì
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={draft.alertOnNewOrder}
                onChange={(e) => update('alertOnNewOrder', e.target.checked)}
                className="h-4 w-4 accent-[#1D4ED8]"
              />
              Báo khi có đơn mới
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={draft.alertOnPaymentConfirmed}
                onChange={(e) => update('alertOnPaymentConfirmed', e.target.checked)}
                className="h-4 w-4 accent-[#1D4ED8]"
              />
              Báo khi tiền đã vào
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={draft.alertOnReturnRequest}
                onChange={(e) => update('alertOnReturnRequest', e.target.checked)}
                className="h-4 w-4 accent-[#1D4ED8]"
              />
              Báo yêu cầu đổi / trả
            </label>
          </div>
          <label className="flex min-w-0 max-w-full cursor-pointer flex-col gap-2 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2.5 text-xs font-semibold text-slate-800 sm:flex-row sm:items-start sm:justify-between">
            <span className="flex w-full min-w-0 flex-1 items-start gap-2.5">
              <input
                type="checkbox"
                checked={draft.enableAutoDailyReport !== false}
                onChange={(e) => update('enableAutoDailyReport', e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#1D4ED8]"
              />
              <span className="min-w-0 flex-1 break-words">Tự động gửi báo cáo tổng kết cuối ngày lúc 22:00 (giờ VN)</span>
            </span>
            {draft.lastDailyReportDate && (
              <span className="self-start font-mono text-[11px] font-medium text-blue-800 whitespace-normal break-words sm:shrink-0">
                Gửi gần nhất: {draft.lastDailyReportDate}
              </span>
            )}
          </label>

          <div className="grid min-w-0 max-w-full grid-cols-1 items-end gap-3 md:grid-cols-12">
            <div className="min-w-0 md:col-span-8">
              <label htmlFor="shop-telegram-chat-id" className={`${labelClass} break-words`}>
                Telegram Chat ID / Group ID (ghi đè biến <code className="font-mono break-all [overflow-wrap:anywhere]">TELEGRAM_CHAT_ID</code> nếu muốn)
              </label>
              <input
                id="shop-telegram-chat-id"
                value={draft.telegramChatId}
                onChange={(e) => update('telegramChatId', e.target.value.replace(/[^0-9-]/g, '').slice(0, 64))}
                maxLength={64}
                placeholder="VD: -1001234567890 hoặc 612345678"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="md:col-span-4">
              <button
                type="button"
                onClick={handleSendTestAlert}
                disabled={testingAlert}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-4 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {testingAlert ? 'Đang gửi thử...' : 'Gửi tin nhắn thử'}
              </button>
            </div>
          </div>

          <div className="min-w-0 max-w-full border-t border-slate-100 pt-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <span className="min-w-0 flex-1 text-xs font-bold text-slate-900 break-words">
                Thông báo tự động cho khách hàng (Xác nhận đơn, Mã vận đơn, Báo có hàng lại)
              </span>
              {payosConfig && (
                <span
                  className={`max-w-full self-start rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-normal break-words sm:shrink-0 ${
                    payosConfig.zaloZnsConfigured || payosConfig.emailConfigured || payosConfig.customerWebhookConfigured
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  {payosConfig.zaloZnsConfigured || payosConfig.emailConfigured || payosConfig.customerWebhookConfigured
                    ? `Kênh Live: ${[
                        payosConfig.zaloZnsConfigured ? 'Zalo ZNS' : '',
                        payosConfig.emailConfigured
                          ? payosConfig.emailProvider === 'gmail'
                            ? 'Gmail SMTP'
                            : 'Resend Email'
                          : '',
                        payosConfig.customerWebhookConfigured ? 'Webhook' : '',
                      ]
                        .filter(Boolean)
                        .join(' & ')}`
                    : 'Đang lưu nhật ký cục bộ (Cần GMAIL_USER + GMAIL_APP_PASSWORD, RESEND_API_KEY hoặc ZALO_ZNS_ACCESS_TOKEN để gửi Live)'}
                </span>
              )}
            </div>
            <div className="mt-3 grid min-w-0 max-w-full grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draft.enableAutoCustomerNotify}
                  onChange={(e) => update('enableAutoCustomerNotify', e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-[#1D4ED8]"
                />
                <span className="min-w-0 break-words">Tự động gửi thông báo cho khách</span>
              </label>
              <label className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draft.notifyViaZaloZns}
                  onChange={(e) => update('notifyViaZaloZns', e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-[#1D4ED8]"
                />
                <span className="min-w-0 break-words">Gửi qua Zalo ZNS (SĐT khách)</span>
              </label>
              <label className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draft.notifyViaEmail}
                  onChange={(e) => update('notifyViaEmail', e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-[#1D4ED8]"
                />
                <span className="min-w-0 break-words">Gửi qua Email (Gmail SMTP / Resend)</span>
              </label>
            </div>

            {/* Email Live Diagnostic & Test Email Box (Gmail SMTP priority + Resend fallback) */}
            <div className="mt-4 min-w-0 max-w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 sm:p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex w-full min-w-0 flex-1 flex-wrap items-start gap-2">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" aria-hidden="true" />
                  <span className="min-w-0 text-xs font-bold text-slate-900 break-words">
                    Kết nối & kiểm tra gửi Email khách hàng
                  </span>
                  {payosConfig && (
                    <span
                      className={`max-w-full rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-normal break-words ${
                        payosConfig.emailProvider === 'gmail'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : payosConfig.emailProvider === 'resend'
                            ? 'border-sky-200 bg-sky-50 text-sky-700'
                            : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {payosConfig.emailProvider === 'resend'
                        ? `Đang kết nối: Resend (soistore.id.vn)${payosConfig.gmailConfigured ? ' + Gmail dự phòng' : ''}`
                        : payosConfig.emailProvider === 'gmail'
                          ? 'Đang kết nối: Gmail SMTP'
                          : 'Chưa cấu hình Resend / Gmail SMTP'}
                    </span>
                  )}
                </div>
                {payosConfig?.resolvedFromEmail && (
                  <span className="max-w-full self-start rounded-md border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700 whitespace-normal break-all [overflow-wrap:anywhere] sm:shrink-0">
                    {payosConfig.emailProvider === 'gmail' ? 'Gmail gửi: ' : 'From: '}
                    {payosConfig.resolvedFromEmail}
                  </span>
                )}
              </div>
              <div className="mt-1.5 min-w-0 max-w-full text-[11px] leading-relaxed text-slate-600">
                <p className="whitespace-normal break-words">
                  Hệ thống ưu tiên gửi qua <strong className="text-slate-800">Resend</strong> theo đúng bộ phận:
                </p>
                <div className="mt-1 flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
                  <code className="max-w-full rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800 whitespace-normal break-all [overflow-wrap:anywhere]">
                    donhang@soistore.id.vn
                  </code>
                  <code className="max-w-full rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800 whitespace-normal break-all [overflow-wrap:anywhere]">
                    hr@soistore.id.vn
                  </code>
                  <code className="max-w-full rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800 whitespace-normal break-all [overflow-wrap:anywhere]">
                    kol@soistore.id.vn
                  </code>
                </div>
              </div>
              <div className="mt-3 min-w-0 max-w-full">
                <span className="mb-1.5 block text-[11px] font-semibold text-slate-700">
                  Chọn nhanh địa chỉ gửi thử (From / Reply-To)
                </span>
                <div className="grid min-w-0 max-w-full grid-cols-1 gap-1.5 sm:grid-cols-3">
                  {(
                    [
                      { value: 'donhang@soistore.id.vn', label: 'Đơn hàng & CSKH' },
                      { value: 'hr@soistore.id.vn', label: 'Nhân sự & Lương' },
                      { value: 'kol@soistore.id.vn', label: 'Đối tác KOL' },
                    ] as const
                  ).map((opt) => {
                    const active = testEmailSender === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setTestEmailSender(opt.value)}
                        className={`min-w-0 max-w-full rounded-lg border px-2.5 py-2 text-left transition ${
                          active
                            ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                        }`}
                      >
                        <div className="text-[11px] font-bold break-words">{opt.label}</div>
                        <div className="font-mono text-[10px] opacity-85 whitespace-normal break-all [overflow-wrap:anywhere]">{opt.value}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="mt-3 grid min-w-0 max-w-full grid-cols-1 items-end gap-2.5 sm:grid-cols-12">
                <div className="min-w-0 sm:col-span-8">
                  <label htmlFor="shop-test-email-to" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Email nhận thử
                  </label>
                  <input
                    id="shop-test-email-to"
                    type="email"
                    value={testEmailTo}
                    onChange={(e) => setTestEmailTo(e.target.value)}
                    placeholder="nhap-email-nhan-thu@gmail.com"
                    className={`${inputClass} bg-white`}
                  />
                </div>
                <div className="min-w-0 sm:col-span-4">
                  <button
                    type="button"
                    onClick={handleSendTestEmail}
                    disabled={testingEmail}
                    className="inline-flex min-h-10 w-full max-w-full items-center justify-center gap-2 rounded-lg bg-[#141413] px-3 py-2 text-center text-xs font-semibold text-white transition hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-normal break-words"
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      {testingEmail
                        ? 'Đang gửi Email...'
                        : payosConfig?.emailProvider === 'gmail'
                          ? 'Gửi Email thử (Gmail SMTP)'
                          : payosConfig?.emailProvider === 'resend'
                            ? 'Gửi Email thử (Resend)'
                            : 'Gửi Email thử'}
                    </span>
                  </button>
                </div>
              </div>
              {testEmailResult && (
                <div
                  className={`mt-3 min-w-0 max-w-full overflow-hidden rounded-lg border px-3 py-2 text-xs ${
                    testEmailResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  <p className="font-semibold whitespace-normal break-words">{testEmailResult.message}</p>
                  {(testEmailResult.providerLabel || testEmailResult.fromEmail || testEmailResult.replyTo) && (
                    <p className="mt-0.5 font-mono text-[11px] opacity-85 whitespace-normal break-all [overflow-wrap:anywhere]">
                      {[
                        testEmailResult.providerLabel ? `Kênh: ${testEmailResult.providerLabel}` : '',
                        testEmailResult.fromEmail ? `From: ${testEmailResult.fromEmail}` : '',
                        testEmailResult.replyTo ? `Reply-To: ${testEmailResult.replyTo}` : '',
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="min-w-0 max-w-full overflow-x-clip rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex w-full min-w-0 flex-1 items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <Megaphone className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-slate-900 break-words">
                6. Đo lường &amp; Traffic (Google Analytics 4)
              </h3>
              <p className="text-xs text-slate-500 break-words">
                Chỉ đo cổng bán hàng <span className="font-mono">/</span>, không đếm truy cập nội bộ (<span className="font-mono">/admin</span>, <span className="font-mono">/staff</span>, <span className="font-mono">/kol</span>, <span className="font-mono">/chamcong</span>).
              </p>
            </div>
          </div>
          {(() => {
            const currentGa = sanitizeGaMeasurementId(draft.gaMeasurementId ?? '');
            if (!currentGa) {
              return (
                <span className="inline-flex max-w-full self-start items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 whitespace-normal break-words sm:shrink-0">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-slate-400" aria-hidden="true" />
                  Chưa bật
                </span>
              );
            }
            if (isValidGaMeasurementId(currentGa)) {
              return (
                <span className="inline-flex max-w-full self-start items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-800 whitespace-normal break-words sm:shrink-0">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
                  Đang kích hoạt · {currentGa}
                </span>
              );
            }
            return (
              <span className="inline-flex max-w-full self-start items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 whitespace-normal break-words sm:shrink-0">
                <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
                Sai định dạng
              </span>
            );
          })()}
        </div>

        <div className="mt-5 grid min-w-0 max-w-full grid-cols-1 gap-4 md:grid-cols-3">
          <div className="min-w-0">
            <label htmlFor="shop-ga4-id" className={labelClass}>
              Mã Google Analytics 4 (GA4 Measurement ID)
            </label>
            <input
              id="shop-ga4-id"
              value={draft.gaMeasurementId ?? DEFAULT_GA4_MEASUREMENT_ID}
              onChange={(e) => update('gaMeasurementId', sanitizeGaMeasurementId(e.target.value))}
              maxLength={32}
              placeholder="G-XXXXXXXXXX"
              inputMode="text"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-base uppercase text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500 whitespace-normal break-words">
              Để trống để tắt GA4 (tự dự phòng <code className="font-mono break-all [overflow-wrap:anywhere]">VITE_GA_MEASUREMENT_ID</code> nếu có). Mặc định: <code className="font-mono font-semibold text-slate-700 break-all">{DEFAULT_GA4_MEASUREMENT_ID}</code>.
            </p>
          </div>
          <div>
            <label htmlFor="shop-fb-pixel" className={labelClass}>Facebook / Meta Pixel ID</label>
            <input
              id="shop-fb-pixel"
              value={draft.facebookPixelId}
              onChange={(e) => update('facebookPixelId', sanitizePixelId(e.target.value))}
              maxLength={40}
              placeholder="VD: 123456789012345"
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-base text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="shop-tt-pixel" className={labelClass}>TikTok Pixel ID</label>
            <input
              id="shop-tt-pixel"
              value={draft.tiktokPixelId}
              onChange={(e) => update('tiktokPixelId', sanitizePixelId(e.target.value))}
              maxLength={40}
              placeholder="VD: C8ABC12345XYZ"
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-base uppercase text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 min-w-0 max-w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <span className="min-w-0 flex-1 font-semibold text-slate-800 break-words">Liên kết mẫu gắn UTM để đo doanh thu chiến dịch:</span>
            <button
              type="button"
              onClick={() => {
                const origin = typeof window !== 'undefined' ? window.location.origin : 'https://soistore.vn';
                copyText(
                  'utm',
                  `${origin}/?utm_source=facebook&utm_medium=ads&utm_campaign=summer`,
                  'Đã sao chép liên kết UTM mẫu!',
                );
              }}
              className="inline-flex shrink-0 self-start items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              {copiedKey === 'utm' ? <Check className="h-3 w-3 shrink-0 text-emerald-600" /> : <Copy className="h-3 w-3 shrink-0" />}
              {copiedKey === 'utm' ? 'Đã chép' : 'Sao chép link mẫu'}
            </button>
          </div>
          <p className="mt-1.5 min-w-0 max-w-full whitespace-normal break-all [overflow-wrap:anywhere] rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-700">
            {(typeof window !== 'undefined' ? window.location.origin : 'https://soistore.vn')}/?utm_source=facebook&amp;utm_medium=ads&amp;utm_campaign=summer
          </p>
        </div>
      </section>

      {/* Section 7: 1-Click Full Store JSON Backup / Restore */}
      <section className="min-w-0 max-w-full overflow-x-clip rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex w-full min-w-0 flex-1 items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-slate-900 break-words">7. Sao lưu &amp; Khôi phục dữ liệu toàn cửa hàng (JSON 1 chạm)</h3>
              <p className="text-xs text-slate-500 break-words">
                Tải về bản sao lưu gồm cài đặt shop, {adminProducts.length} sản phẩm, {adminVouchers.length} voucher và mẫu tin nhắn nhanh để chủ động khôi phục bất cứ lúc nào.
              </p>
            </div>
          </div>
          <div className="flex max-w-full flex-wrap items-center gap-2 self-start sm:shrink-0">
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleExportFullBackup}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              {backupBusy ? 'Đang xử lý...' : 'Sao lưu JSON toàn shop'}
            </button>
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => restoreInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Khôi phục từ tệp JSON
            </button>
            <input
              ref={restoreInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFullBackup}
              className="hidden"
            />
            {isOwnerOrBootstrap && (
              <button
                type="button"
                disabled={cleanupBusy}
                onClick={() => setCleanupModalOpen(true)}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                {cleanupBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Dọn sạch dữ liệu mẫu còn sót
              </button>
            )}
          </div>
        </div>
        {cleanupSummary && (
          <div className="mt-4 min-w-0 max-w-full rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 break-words">
            Đã hoàn tất dọn dữ liệu mẫu: <strong>{cleanupSummary.totalDeleted}</strong> bản ghi đã xóa (HR:{' '}
            <strong>{cleanupSummary.hrDeleted}</strong> · KOL/CTV: <strong>{cleanupSummary.kolDeleted}</strong> ·
            CSKH: <strong>{cleanupSummary.cskhDeleted}</strong> · Đơn mẫu:{' '}
            <strong>{cleanupSummary.ordersDeleted}</strong>). Toàn bộ dữ liệu thật được giữ nguyên.
          </div>
        )}
      </section>

      {cleanupModalOpen && (
        <BodyPortal>
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
            onClick={() => !cleanupBusy && setCleanupModalOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h4 className="text-base font-bold text-slate-900">
                Xác nhận dọn sạch dữ liệu mẫu còn sót
              </h4>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Thao tác này chỉ xóa các bản ghi mẫu/mồ côi trên Cloud Firestore:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
                <li>Nhân sự ảo (Trần Lan Anh, Nguyễn Minh Khoa...) &amp; chấm công/OT/ca/tạm ứng/phiếu lương mồ côi.</li>
                <li>Hồ sơ KOL mẫu (KOL-LINHCHI), media kit mẫu &amp; yêu cầu rút tiền KOL mẫu.</li>
                <li>Đánh giá, hỗ trợ, đổi trả, thẻ quà tặng, đơn hàng có gắn cờ demo/seed.</li>
              </ul>
              <p className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-900">
                Bảo toàn 100%: sản phẩm thật, đơn hàng thật, nhân viên thật (La Phát, Sợi Store), cài đặt shop, GA4, CMS trang chủ và voucher thật.
              </p>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={cleanupBusy}
                  onClick={() => setCleanupModalOpen(false)}
                  className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={cleanupBusy}
                  onClick={async () => {
                    setCleanupBusy(true);
                    try {
                      const headers: Record<string, string> = {
                        'Content-Type': 'application/json',
                        ...(await getAdminAuthHeaders()),
                      };
                      const resp = await fetch('/api/admin/cleanup-demo-data', {
                        method: 'POST',
                        headers,
                      });
                      const data = (await resp.json().catch(() => ({}))) as {
                        ok?: boolean;
                        error?: string;
                        totalDeleted?: number;
                        ordersDeleted?: number;
                        hr?: { totalDeleted?: number };
                        kol?: { totalDeleted?: number };
                        cskh?: { totalDeleted?: number };
                      };
                      if (!resp.ok || !data.ok) {
                        throw new Error(data.error || 'Không thể dọn dữ liệu mẫu.');
                      }
                      const summary = {
                        totalDeleted: Number(data.totalDeleted || 0),
                        hrDeleted: Number(data.hr?.totalDeleted || 0),
                        kolDeleted: Number(data.kol?.totalDeleted || 0),
                        cskhDeleted: Number(data.cskh?.totalDeleted || 0),
                        ordersDeleted: Number(data.ordersDeleted || 0),
                      };
                      setCleanupSummary(summary);
                      setCleanupModalOpen(false);
                      notify(
                        `Đã dọn sạch ${summary.totalDeleted} bản ghi mẫu (HR: ${summary.hrDeleted}, KOL: ${summary.kolDeleted}, CSKH: ${summary.cskhDeleted}).`,
                        'success',
                      );
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Lỗi khi dọn dữ liệu mẫu.', 'error');
                    } finally {
                      setCleanupBusy(false);
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {cleanupBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  {cleanupBusy ? 'Đang dọn sạch...' : 'Xác nhận dọn sạch'}
                </button>
              </div>
            </div>
          </div>
        </BodyPortal>
      )}
    </form>
  );
}
