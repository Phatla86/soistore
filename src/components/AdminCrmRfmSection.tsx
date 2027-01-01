import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Crown,
  Download,
  Mail,
  Repeat,
  Search,
  Send,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '../contexts/LanguageContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useDemoMode } from '../contexts/DemoContext';
import type { Order, Voucher } from '../types';
import { triggerCsvDownload } from '../utils/csvExport';
import {
  aggregateRfmCustomers,
  buildRfmCsvContent,
  computeRfmSummary,
  filterEligibleRecipients,
  getDefaultCampaignTemplate,
  getRfmSegmentLabel,
  RFM_AT_RISK_DAYS,
  RFM_VIP_MIN_ORDERS,
  RFM_VIP_MIN_SPEND_VND,
  type RfmSegment,
} from '../utils/crmRfm';
import { BodyPortal } from './BodyPortal';

export interface AdminCrmRfmSectionProps {
  orders: ReadonlyArray<Order>;
  vouchers?: ReadonlyArray<Voucher>;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onNotify?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const SEGMENT_BADGE_CLASSES: Record<RfmSegment, string> = {
  vip: 'border-amber-200 bg-amber-50 text-amber-800',
  repeat: 'border-blue-200 bg-blue-50 text-blue-800',
  at_risk: 'border-rose-200 bg-rose-50 text-rose-800',
  new: 'border-emerald-200 bg-emerald-50 text-emerald-800',
};

export function AdminCrmRfmSection({
  orders,
  vouchers = [],
  getAuthHeaders,
  onNotify,
}: AdminCrmRfmSectionProps) {
  const { language, tr } = useI18n();
  const { formatPrice } = useCurrency();
  const { isDemoMode, notifyDemoSimulated } = useDemoMode();

  const [activeSegment, setActiveSegment] = useState<'all' | RfmSegment>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [campaignOpen, setCampaignOpen] = useState(false);
  const [campaignSegment, setCampaignSegment] = useState<RfmSegment>('at_risk');
  const [voucherCode, setVoucherCode] = useState(
    vouchers[0]?.code || 'WELCOMEBACK50',
  );
  const [subject, setSubject] = useState(
    () => getDefaultCampaignTemplate('at_risk', vouchers[0]?.code || 'WELCOMEBACK50', language).subject,
  );
  const [message, setMessage] = useState(
    () => getDefaultCampaignTemplate('at_risk', vouchers[0]?.code || 'WELCOMEBACK50', language).message,
  );
  const [sending, setSending] = useState(false);
  const [campaignStatus, setCampaignStatus] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!campaignOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCampaignOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [campaignOpen]);

  const profiles = useMemo(() => aggregateRfmCustomers(orders), [orders]);
  const summary = useMemo(() => computeRfmSummary(profiles), [profiles]);

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profiles.filter((p) => {
      if (activeSegment !== 'all' && p.segment !== activeSegment) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q)
      );
    });
  }, [activeSegment, profiles, searchQuery]);

  const campaignRecipients = useMemo(
    () => filterEligibleRecipients(profiles, campaignSegment),
    [campaignSegment, profiles],
  );

  const emitToast = (text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    if (onNotify) {
      onNotify(text, tone);
    }
  };

  const openCampaignForSegment = (seg: RfmSegment) => {
    const defaultCode =
      vouchers[0]?.code || (seg === 'vip' ? 'VIPSOI100' : 'WELCOMEBACK50');
    const tpl = getDefaultCampaignTemplate(seg, defaultCode, language);
    setCampaignSegment(seg);
    setVoucherCode(defaultCode);
    setSubject(tpl.subject);
    setMessage(tpl.message);
    setCampaignStatus(null);
    setCampaignOpen(true);
  };

  const handleSegmentChangeInModal = (seg: RfmSegment) => {
    setCampaignSegment(seg);
    const tpl = getDefaultCampaignTemplate(seg, voucherCode, language);
    setSubject(tpl.subject);
    setMessage(tpl.message);
    setCampaignStatus(null);
  };

  const handleExportCsv = () => {
    const csv = buildRfmCsvContent(filteredProfiles, language);
    const suffix = activeSegment === 'all' ? 'all' : activeSegment;
    triggerCsvDownload(`soi-crm-rfm-${suffix}-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    emitToast(
      tr(
        `Đã xuất ${filteredProfiles.length} khách hàng ra CSV (UTF-8 BOM).`,
        `Exported ${filteredProfiles.length} customers to CSV (UTF-8 BOM).`,
      ),
      'success',
    );
  };

  const handleSendCampaign = async () => {
    setCampaignStatus(null);
    if (!subject.trim() || !message.trim()) {
      setCampaignStatus({
        ok: false,
        text: tr('Vui lòng nhập tiêu đề và nội dung email.', 'Please enter subject and message.'),
      });
      return;
    }
    if (campaignRecipients.length === 0) {
      setCampaignStatus({
        ok: false,
        text: tr(
          'Phân nhóm này chưa có khách hàng có email hợp lệ.',
          'No customers with a valid email in this segment.',
        ),
      });
      return;
    }

    if (isDemoMode) {
      notifyDemoSimulated(
        tr(
          `Mô phỏng gửi chiến dịch ${getRfmSegmentLabel(campaignSegment, 'vi')} (${campaignRecipients.length} email) từ donhang@soistore.id.vn.`,
          `Simulated ${getRfmSegmentLabel(campaignSegment, 'en')} campaign (${campaignRecipients.length} emails) from donhang@soistore.id.vn.`,
        ),
      );
      setCampaignStatus({
        ok: true,
        text: tr(
          `Chế độ Demo: Đã mô phỏng gửi ${campaignRecipients.length} email ưu đãi (không gửi email thật).`,
          `Demo Mode: Simulated sending ${campaignRecipients.length} voucher emails (no real emails sent).`,
        ),
      });
      emitToast(
        tr(
          `Demo Mode: đã mô phỏng gửi ${campaignRecipients.length} email.`,
          `Demo Mode: simulated ${campaignRecipients.length} emails.`,
        ),
        'success',
      );
      return;
    }

    setSending(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(getAuthHeaders ? await getAuthHeaders() : {}),
      };
      const response = await fetch('/api/admin/crm/send-campaign', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          segment: campaignSegment,
          voucherCode: voucherCode.trim(),
          subject: subject.trim(),
          message: message.trim(),
          language,
          recipients: campaignRecipients,
        }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        sent?: number;
        failed?: number;
        error?: string;
        senderEmail?: string;
      };
      if (!response.ok || !data.ok) {
        const msg =
          data.error ||
          tr('Không thể gửi chiến dịch lúc này.', 'Unable to send campaign right now.');
        setCampaignStatus({ ok: false, text: msg });
        emitToast(msg, 'error');
        return;
      }
      const sentCount = data.sent ?? campaignRecipients.length;
      const failedCount = data.failed ?? 0;
      const successText = tr(
        `Đã gửi ${sentCount} email từ ${data.senderEmail || 'donhang@soistore.id.vn'}${failedCount > 0 ? ` (${failedCount} lỗi)` : ''}.`,
        `Sent ${sentCount} emails from ${data.senderEmail || 'donhang@soistore.id.vn'}${failedCount > 0 ? ` (${failedCount} failed)` : ''}.`,
      );
      setCampaignStatus({ ok: true, text: successText });
      emitToast(successText, 'success');
    } catch {
      const msg = tr('Lỗi kết nối máy chủ khi gửi email.', 'Network error while sending campaign.');
      setCampaignStatus({ ok: false, text: msg });
      emitToast(msg, 'error');
    } finally {
      setSending(false);
    }
  };

  const kpiCards: Array<{
    key: RfmSegment;
    label: string;
    hint: string;
    icon: typeof Crown;
    accent: string;
  }> = [
    {
      key: 'vip',
      label: getRfmSegmentLabel('vip', language),
      hint: tr(
        `>= ${RFM_VIP_MIN_ORDERS} đơn hoặc >= ${formatPrice(RFM_VIP_MIN_SPEND_VND)}`,
        `>= ${RFM_VIP_MIN_ORDERS} orders or >= ${formatPrice(RFM_VIP_MIN_SPEND_VND)}`,
      ),
      icon: Crown,
      accent: 'text-amber-700 bg-amber-50 border-amber-200',
    },
    {
      key: 'repeat',
      label: getRfmSegmentLabel('repeat', language),
      hint: tr('Từ 2 đơn trở lên', '2+ recent orders'),
      icon: Repeat,
      accent: 'text-blue-700 bg-blue-50 border-blue-200',
    },
    {
      key: 'at_risk',
      label: getRfmSegmentLabel('at_risk', language),
      hint: tr(`> ${RFM_AT_RISK_DAYS} ngày chưa đặt`, `No order in > ${RFM_AT_RISK_DAYS} days`),
      icon: AlertTriangle,
      accent: 'text-rose-700 bg-rose-50 border-rose-200',
    },
    {
      key: 'new',
      label: getRfmSegmentLabel('new', language),
      hint: tr('1 đơn gần đây', '1 recent order'),
      icon: UserPlus,
      accent: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    },
  ];

  return (
    <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-4.5 w-4.5 text-[#141413]" />
            <h3 className="text-base font-black tracking-tight text-[#141413]">
              {tr('CRM & Phân nhóm RFM', 'CRM & RFM Retention')}
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-stone-500">
            {tr(
              `${summary.totalCustomers} khách hàng hợp lệ · Tổng doanh thu ${formatPrice(summary.totalRevenue)}`,
              `${summary.totalCustomers} active customers · Total value ${formatPrice(summary.totalRevenue)}`,
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-800 transition hover:border-stone-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
          >
            <Download className="h-3.5 w-3.5" />
            {tr('Xuất CSV (UTF-8)', 'Export CSV')}
          </button>
          <button
            type="button"
            onClick={() => openCampaignForSegment(activeSegment === 'all' ? 'at_risk' : activeSegment)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#141413] px-3.5 text-xs font-bold text-[#D9FF00] transition hover:bg-stone-800"
          >
            <Mail className="h-3.5 w-3.5" />
            {tr('Gửi Win-Back / VIP Voucher', 'Send Win-Back / VIP Voucher')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const bucket = summary.segments[card.key];
          const isSelected = activeSegment === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setActiveSegment(isSelected ? 'all' : card.key)}
              className={`rounded-xl border p-3 text-left transition ${
                isSelected
                  ? 'border-[#141413] bg-[#FAF8F4] ring-1 ring-[#141413] dark:bg-zinc-900 dark:text-zinc-100'
                  : 'border-stone-200 bg-white hover:border-stone-400 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${card.accent}`}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span className="text-[11px] font-semibold text-stone-500 tabular-nums">
                  {bucket.withEmail} email
                </span>
              </div>
              <p className="mt-2.5 text-xl font-black text-[#141413] tabular-nums">{bucket.count}</p>
              <p className="text-xs font-bold text-stone-800">{card.label}</p>
              <p className="mt-0.5 text-[11px] text-stone-500 tabular-nums">
                {formatPrice(bucket.revenue)} · {card.hint}
              </p>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'vip', 'repeat', 'at_risk', 'new'] as const).map((seg) => (
            <button
              key={seg}
              type="button"
              onClick={() => setActiveSegment(seg)}
              className={`h-8 rounded-lg border px-2.5 text-xs font-bold transition ${
                activeSegment === seg
                  ? 'border-[#141413] bg-[#141413] text-white'
                  : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-400 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100'
              }`}
            >
              {seg === 'all' ? tr('Tất cả', 'All') : getRfmSegmentLabel(seg, language)}
            </button>
          ))}
        </div>

        <label className="relative w-full sm:w-64">
          <span className="sr-only">{tr('Tìm khách hàng', 'Search customers')}</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr('Tìm tên, SĐT, email...', 'Search name, phone, email...')}
            className="h-8 w-full rounded-lg border border-stone-300 bg-white pl-8 pr-3 text-xs outline-none focus:border-[#1D4ED8] dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
          />
        </label>
      </div>

      <div className="overflow-x-auto rounded-xl border border-stone-200">
        <table className="min-w-full divide-y divide-stone-200 text-left text-xs">
          <thead className="bg-[#FAF8F4] text-[11px] font-bold uppercase tracking-wider text-stone-600 dark:bg-zinc-900 dark:text-zinc-100">
            <tr>
              <th className="px-3 py-2.5">{tr('Khách hàng', 'Customer')}</th>
              <th className="px-3 py-2.5">{tr('Phân nhóm', 'Segment')}</th>
              <th className="px-3 py-2.5 text-right">{tr('Số đơn', 'Orders')}</th>
              <th className="px-3 py-2.5 text-right">{tr('Giá trị trọn đời', 'Lifetime Value')}</th>
              <th className="px-3 py-2.5">{tr('Đơn gần nhất', 'Last Order')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 bg-white dark:bg-zinc-900 dark:text-zinc-100">
            {filteredProfiles.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-xs text-stone-500">
                  {tr('Chưa có khách hàng phù hợp bộ lọc.', 'No customers match the current filter.')}
                </td>
              </tr>
            ) : (
              filteredProfiles.slice(0, 60).map((customer) => (
                <tr key={customer.key} className="hover:bg-stone-50/70 dark:hover:bg-zinc-800/60">
                  <td className="px-3 py-2.5">
                    <div className="font-bold text-[#141413]">{customer.name}</div>
                    <div className="text-[11px] text-stone-500">
                      {customer.phone || '—'}
                      {customer.email ? ` · ${customer.email}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${SEGMENT_BADGE_CLASSES[customer.segment]}`}
                    >
                      {getRfmSegmentLabel(customer.segment, language)}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold text-stone-800 tabular-nums">
                    {customer.totalOrders}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold text-[#141413] tabular-nums">
                    {formatPrice(customer.lifetimeValue)}
                  </td>
                  <td className="px-3 py-2.5 text-stone-600 tabular-nums">
                    {customer.lastOrderMs > 0
                      ? new Date(customer.lastOrderMs).toLocaleDateString(
                          language === 'vi' ? 'vi-VN' : 'en-US',
                        )
                      : '—'}
                    <span className="ml-1.5 text-[11px] text-stone-400">
                      ({customer.daysSinceLastOrder}d)
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {campaignOpen ? (
        <BodyPortal>
          <div
            className="fixed inset-0 z-[125] flex items-center justify-center bg-black/60 p-3 sm:p-5 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={tr('Gửi Win-Back / VIP Voucher', 'Send Win-Back / VIP Voucher')}
            onClick={() => setCampaignOpen(false)}
          >
            <div
              className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-stone-200 bg-[#FAF8F4] px-5 py-3.5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#141413] text-[#D9FF00]">
                    <Mail className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-[#141413]">
                      {tr('Gửi Win-Back / VIP Voucher', 'Send Win-Back / VIP Voucher')}
                    </h4>
                    <p className="text-[11px] text-stone-500">
                      {tr('Người gửi: donhang@soistore.id.vn (Resend)', 'Sender: donhang@soistore.id.vn (Resend)')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCampaignOpen(false)}
                  aria-label={tr('Đóng modal chiến dịch', 'Close campaign modal')}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:text-stone-900 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid gap-4 overflow-y-auto p-5 md:grid-cols-2">
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-600">
                      {tr('Phân nhóm nhận email', 'Target Segment')}
                    </label>
                    <select
                      value={campaignSegment}
                      onChange={(e) => handleSegmentChangeInModal(e.target.value as RfmSegment)}
                      className="h-9 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-[#141413] outline-none focus:border-[#1D4ED8] dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                    >
                      {(['vip', 'repeat', 'at_risk', 'new'] as const).map((seg) => (
                        <option key={seg} value={seg}>
                          {getRfmSegmentLabel(seg, language)} ({summary.segments[seg].withEmail} email)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-600">
                      {tr('Mã voucher đính kèm', 'Voucher Code')}
                    </label>
                    <input
                      type="text"
                      value={voucherCode}
                      onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                      placeholder="VIPSOI100"
                      className="h-9 w-full rounded-lg border border-stone-300 px-3 font-mono text-xs font-bold text-[#141413] outline-none focus:border-[#1D4ED8]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-600">
                      {tr('Tiêu đề email', 'Email Subject')}
                    </label>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="h-9 w-full rounded-lg border border-stone-300 px-3 text-xs font-medium text-[#141413] outline-none focus:border-[#1D4ED8]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-600">
                      {tr('Nội dung', 'Message')}
                    </label>
                    <textarea
                      rows={4}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 p-3 text-xs leading-relaxed text-[#141413] outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                    <span className="text-xs font-semibold text-stone-600">
                      {tr('Người nhận hợp lệ', 'Eligible recipients')}
                    </span>
                    <span className="text-sm font-black text-[#141413] tabular-nums">
                      {campaignRecipients.length} email
                    </span>
                  </div>

                  <div className="rounded-xl border border-stone-200 bg-[#FAF8F4] p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                    <div className="border-b border-stone-200 pb-2">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-stone-500">
                        {tr('Xem trước mẫu email', 'Email Template Preview')}
                      </p>
                      <p className="mt-1 text-xs font-black text-[#141413]">
                        {subject || tr('(Chưa có tiêu đề)', '(No subject)')}
                      </p>
                    </div>
                    <div className="mt-3 space-y-2 text-xs leading-relaxed text-stone-700">
                      <p>
                        {tr('Xin chào Quý khách,', 'Hello valued customer,')}
                      </p>
                      <p className="whitespace-pre-line">{message}</p>
                      {voucherCode.trim() ? (
                        <div className="rounded-lg border border-dashed border-[#141413] bg-white px-3 py-2 text-center dark:bg-zinc-900 dark:text-zinc-100">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                            {tr('Mã ưu đãi', 'Voucher Code')}
                          </span>
                          <p className="font-mono text-sm font-black tracking-widest text-[#141413]">
                            {voucherCode.trim()}
                          </p>
                        </div>
                      ) : null}
                      <p className="pt-2 text-[10px] text-stone-500">
                        {tr('Gửi từ', 'From')}: SỢI STORE &lt;donhang@soistore.id.vn&gt;
                      </p>
                    </div>
                  </div>

                  {isDemoMode ? (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800">
                      {tr(
                        'Đang bật Demo Mode: chiến dịch sẽ được mô phỏng an toàn, không gửi email thật qua Resend.',
                        'Demo Mode active: campaign will be simulated safely without sending real emails via Resend.',
                      )}
                    </p>
                  ) : null}

                  {campaignStatus ? (
                    <div
                      role="status"
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                        campaignStatus.ok
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-rose-200 bg-rose-50 text-rose-800'
                      }`}
                    >
                      {campaignStatus.text}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <button
                  type="button"
                  onClick={() => setCampaignOpen(false)}
                  className="h-9 rounded-xl border border-stone-300 bg-white px-4 text-xs font-bold text-stone-700 hover:bg-stone-100 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  {tr('Đóng', 'Close')}
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleSendCampaign()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#141413] px-4 text-xs font-bold text-[#D9FF00] transition hover:bg-stone-800 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sending
                    ? tr('Đang gửi...', 'Sending...')
                    : tr(
                        `Gửi (${campaignRecipients.length})`,
                        `Send (${campaignRecipients.length})`,
                      )}
                </button>
              </div>
            </div>
          </div>
        </BodyPortal>
      ) : null}
    </section>
  );
}
