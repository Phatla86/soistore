import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Mail,
  MessageCircle,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { Order, Product } from '../types';
import { formatVND } from '../utils/commerce';
import type { AffiliatePayoutRequest, AffiliateStat } from '../utils/features';
import type { EmployeeCompProfile, PayslipRecord } from '../utils/hrWorkforce';
import {
  buildAdminCommandItems,
  buildCustomerAutomationMessage,
  buildMonthlyAccountingCsv,
  computeMonthlyAccountingSummary,
  type AdminCommandItem,
  type AdminNavItemMeta,
  type AdminRealtimeAlert,
  type AutomationTemplateKind,
} from '../utils/upgradeFeatures';

/* ── 1. Global Ctrl/Cmd+K Command Palette ── */
interface AdminCommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  sections: AdminNavItemMeta[];
  orders: Order[];
  products: Product[];
  employees: EmployeeCompProfile[];
  affiliates: AffiliateStat[];
  onSelectCommand: (item: AdminCommandItem) => void;
}

export function AdminCommandPaletteModal({
  open,
  onClose,
  sections,
  orders,
  products,
  employees,
  affiliates,
  onSelectCommand,
}: AdminCommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [open]);

  const items = useMemo(
    () =>
      buildAdminCommandItems({
        sections,
        orders,
        products,
        employees,
        affiliates,
        query,
        limit: 16,
      }),
    [sections, orders, products, employees, affiliates, query],
  );

  useEffect(() => {
    if (activeIndex >= items.length) setActiveIndex(0);
  }, [items.length, activeIndex]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length > 0 ? (prev - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        onSelectCommand(items[activeIndex]);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, items, activeIndex, onSelectCommand, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-16 backdrop-blur-xs sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm nhanh quản trị"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Tìm nhanh mục quản trị, mã đơn hàng, SĐT khách, SKU sản phẩm, nhân viên, mã KOL..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tìm kiếm nhanh"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500">
              Không tìm thấy mục nào khớp với "{query}".
            </div>
          ) : (
            <ul className="space-y-1">
              {items.map((item, idx) => {
                const selected = idx === activeIndex;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onSelectCommand(item);
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                        selected ? 'bg-[#EFF6FF] text-[#141413]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-slate-900">{item.title}</p>
                        <p className="truncate text-[11px] text-slate-500">{item.subtitle}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {item.badge && (
                          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {item.badge}
                          </span>
                        )}
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
          <span>Dùng phím ↑ ↓ để chọn · Enter để mở</span>
          <span className="font-mono">Ctrl/Cmd + K</span>
        </div>
      </div>
    </div>
  );
}

/* ── 2. Live Operations Alert Popover ── */
interface AdminRealtimeAlertsPopoverProps {
  alerts: AdminRealtimeAlert[];
  onJumpToSection: (sectionId: string) => void;
}

export function AdminRealtimeAlertsButton({
  alerts,
  onJumpToSection,
}: AdminRealtimeAlertsPopoverProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const totalCount = alerts.reduce((sum, a) => sum + a.count, 0);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Thông báo vận hành (${totalCount})`}
        className={`relative inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
          totalCount > 0
            ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
            : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-zinc-400'
        }`}
      >
        <BellRing className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="hidden md:inline">Cần xử lý</span>
        {totalCount > 0 && (
          <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-md bg-rose-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
            {totalCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-80 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div>
              <p className="font-display text-sm font-bold text-slate-900">Trung tâm việc cần xử lý</p>
              <p className="text-[11px] text-slate-500">Tổng hợp tức thời từ đơn hàng, HR, KOL và kho.</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2.5 max-h-80 space-y-2 overflow-y-auto">
            {alerts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-center text-xs text-slate-500">
                <CheckCircle2 className="h-6 w-6 text-emerald-600" aria-hidden="true" />
                <p className="mt-2 font-semibold text-slate-800">Mọi đầu việc đều đã xử lý xong!</p>
              </div>
            ) : (
              alerts.map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => {
                    onJumpToSection(alert.targetSection);
                    setOpen(false);
                  }}
                  className="flex w-full items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-left transition-colors hover:border-[#1D4ED8] hover:bg-[#EFF6FF]/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle
                        className={`h-3.5 w-3.5 shrink-0 ${
                          alert.severity === 'high'
                            ? 'text-rose-600'
                            : alert.severity === 'medium'
                              ? 'text-amber-600'
                              : 'text-[#1D4ED8]'
                        }`}
                        aria-hidden="true"
                      />
                      <p className="truncate text-xs font-bold text-slate-900">{alert.title}</p>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600">{alert.detail}</p>
                  </div>
                  <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ── 3. Monthly P&L & Accounting Summary Card ── */
interface AdminMonthlyAccountingCardProps {
  brandName: string;
  orders: Order[];
  products: Product[];
  posReceipts?: Array<{ total: number; createdAt?: string }>;
  expenses: Array<{ date?: string; amount: number }>;
  affiliatePayouts: AffiliatePayoutRequest[];
  payslips: PayslipRecord[];
  loading?: boolean;
  onExportSuccess?: () => void;
}

export function AdminMonthlyAccountingCard({
  brandName,
  orders,
  products,
  posReceipts = [],
  expenses,
  affiliatePayouts,
  payslips,
  loading = false,
  onExportSuccess,
}: AdminMonthlyAccountingCardProps) {
  const [monthPrefix, setMonthPrefix] = useState(() => new Date().toISOString().slice(0, 7));

  const summary = useMemo(
    () =>
      computeMonthlyAccountingSummary({
        monthPrefix,
        orders,
        products,
        posReceipts,
        expenses,
        affiliatePayouts,
        payslips,
      }),
    [monthPrefix, orders, products, posReceipts, expenses, affiliatePayouts, payslips],
  );

  const handleDownloadCsv = () => {
    const csv = buildMonthlyAccountingCsv(summary, brandName);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bao-cao-pl-ke-toan-${summary.monthPrefix}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onExportSuccess?.();
  };

  if (loading) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="soi-skeleton h-5 w-64 rounded" />
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="soi-skeleton h-20 rounded-xl" />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
            <FileSpreadsheet className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            Báo cáo P&amp;L tổng hợp kế toán tháng
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Gộp Doanh thu Web + POS, Giá vốn (COGS), Chi phí vận hành, Hoa hồng KOL đã chi &amp; Quỹ lương nhân sự.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={monthPrefix}
            onChange={(e) => setMonthPrefix(e.target.value)}
            aria-label="Chọn tháng báo cáo kế toán"
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-bold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Xuất P&amp;L Tháng (Excel/CSV)
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-medium text-slate-500">Doanh thu (Web+POS)</p>
          <p className="mt-1 font-mono text-sm font-extrabold text-slate-900 tabular-nums">
            {formatVND(summary.grossRevenue)}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-500">
            {summary.webOrdersCount} web · {summary.posOrdersCount} POS
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-medium text-slate-500">Giá vốn (COGS)</p>
          <p className="mt-1 font-mono text-sm font-extrabold text-slate-700 tabular-nums">
            -{formatVND(summary.cogsTotal)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-medium text-slate-500">Chi phí vận hành</p>
          <p className="mt-1 font-mono text-sm font-extrabold text-amber-700 tabular-nums">
            -{formatVND(summary.operatingExpenses)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-medium text-slate-500">Hoa hồng KOL đã chi</p>
          <p className="mt-1 font-mono text-sm font-extrabold text-indigo-700 tabular-nums">
            -{formatVND(summary.kolCommissionApproved)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-medium text-slate-500">Quỹ lương nhân sự</p>
          <p className="mt-1 font-mono text-sm font-extrabold text-purple-700 tabular-nums">
            -{formatVND(summary.staffPayrollTotal)}
          </p>
        </div>
        <div
          className={`rounded-xl border p-3 ${
            summary.netProfit >= 0
              ? 'border-emerald-300 bg-emerald-50/70'
              : 'border-rose-300 bg-rose-50/70'
          }`}
        >
          <p className="text-[11px] font-semibold text-slate-700">Lãi ròng tháng</p>
          <p
            className={`mt-1 font-mono text-sm font-extrabold tabular-nums ${
              summary.netProfit >= 0 ? 'text-emerald-800' : 'text-rose-800'
            }`}
          >
            {formatVND(summary.netProfit)}
          </p>
          <p className="mt-0.5 font-mono text-[10px] font-semibold text-slate-600">
            Biên lãi: {summary.netMarginPct}%
          </p>
        </div>
      </div>
    </section>
  );
}

/* ── 4. Automated CSKH / Zalo & Email Template Composer ── */
interface CustomerAutomationComposerProps {
  brandName: string;
  orders: Order[];
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function CustomerAutomationComposer({
  brandName,
  orders,
  notify,
}: CustomerAutomationComposerProps) {
  const [kind, setKind] = useState<AutomationTemplateKind>('shipping_tracking');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [voucherCode, setVoucherCode] = useState('SOI10');

  const candidateOrders = useMemo(() => {
    if (kind === 'shipping_tracking') {
      return orders.filter((o) => o.status === 'shipping' || Boolean(o.waybillCode)).slice(0, 30);
    }
    if (kind === 'pending_vietqr') {
      return orders.filter((o) => o.paymentMethod === 'vietqr' && o.paymentStatus !== 'paid').slice(0, 30);
    }
    return orders.slice(0, 30);
  }, [orders, kind]);

  const activeOrder = useMemo(
    () => candidateOrders.find((o) => o.id === selectedOrderId) || candidateOrders[0] || null,
    [candidateOrders, selectedOrderId],
  );

  const preview = useMemo(
    () =>
      buildCustomerAutomationMessage({
        kind,
        brandName,
        customerName: customerName || activeOrder?.customerName,
        orderCode: activeOrder?.orderCode,
        waybillCode: activeOrder?.waybillCode,
        carrier: activeOrder?.shippingCarrier,
        totalAmount: activeOrder?.total,
        voucherCode,
      }),
    [kind, brandName, customerName, activeOrder, voucherCode],
  );

  const targetEmail = (customerEmail || activeOrder?.customerEmail || '').trim();

  const handleCopyZalo = async () => {
    try {
      await navigator.clipboard.writeText(`${preview.subject}\n\n${preview.body}`);
      notify('Đã sao chép mẫu tin nhắn CSKH để dán vào Zalo / Messenger!', 'success');
    } catch {
      notify('Không thể tự động copy, vui lòng bôi đen văn bản.', 'error');
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
            <Sparkles className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            Soạn tin nhắn CSKH tự động (Zalo ZNS &amp; Email)
          </h2>
          <p className="text-xs text-slate-500">
            Chọn kịch bản chăm sóc để tạo sẵn nội dung kèm mã vận đơn, nhắc thanh toán VietQR hoặc tặng voucher sinh nhật.
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {([
          ['shipping_tracking', 'Báo mã vận đơn'],
          ['pending_vietqr', 'Nhắc CK VietQR'],
          ['abandoned_cart', 'Nhắc giỏ bỏ quên'],
          ['birthday_vip', 'Chúc mừng sinh nhật'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setKind(key)}
            className={`h-8 rounded-lg border px-3 text-xs font-semibold transition-colors ${
              kind === key
                ? 'border-[#141413] bg-[#141413] text-[#D9FF00]'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">Đơn hàng mẫu</label>
          <select
            value={activeOrder?.id || ''}
            onChange={(e) => setSelectedOrderId(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
          >
            {candidateOrders.length === 0 ? (
              <option value="">Không có đơn phù hợp — dùng mẫu mặc định</option>
            ) : (
              candidateOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  #{o.orderCode} · {o.customerName} ({formatVND(o.total)})
                </option>
              ))
            )}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">Tên khách (tuỳ chỉnh)</label>
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder={activeOrder?.customerName || 'Tên khách hàng'}
            className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">Email / Mã ưu đãi</label>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="email"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder={activeOrder?.customerEmail || 'email@khach'}
              className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
            />
            <input
              type="text"
              value={voucherCode}
              onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
              placeholder="SOI10"
              className="h-9 w-full rounded-lg border border-slate-200 px-2.5 font-mono text-xs uppercase"
            />
          </div>
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
        <p className="font-bold text-slate-900">Tiêu đề: {preview.subject}</p>
        <p className="mt-1.5 whitespace-pre-line leading-relaxed text-slate-700">{preview.body}</p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleCopyZalo()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-bold text-white hover:bg-[#1D4ED8]"
        >
          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          Sao chép gửi Zalo
        </button>
        {targetEmail && (
          <a
            href={`mailto:${encodeURIComponent(targetEmail)}?subject=${encodeURIComponent(preview.subject)}&body=${encodeURIComponent(preview.body)}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:border-slate-900"
          >
            <Mail className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
            Mở ứng dụng Email ({targetEmail})
          </a>
        )}
      </div>
    </section>
  );
}
