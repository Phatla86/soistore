import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BodyPortal } from './BodyPortal';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  Search,
  Send,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import type { InAppNotification, Order, Product } from '../types';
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
  const { language, tr } = useI18n();
  const { formatPrice } = useCurrency();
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
        lang: language,
        formatAmount: formatPrice,
      }),
    [sections, orders, products, employees, affiliates, query, language, formatPrice],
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
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-start justify-center bg-black/55 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(3.5rem+env(safe-area-inset-top,0px))] backdrop-blur-xs sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Tìm kiếm nhanh quản trị', 'Quick Admin Search')}
      onClick={onClose}
    >
      <div
        className="soi-portal-in w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-zinc-800">
          <Search className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder={tr(
              'Tìm nhanh mục quản trị, mã đơn hàng, SĐT khách, SKU sản phẩm, nhân viên, mã KOL...',
              'Search sections, order codes, phone numbers, SKUs, staff, or KOL codes...',
            )}
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Đóng tìm kiếm nhanh', 'Close quick search')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500 dark:text-zinc-400">
              {tr(`Không tìm thấy mục nào khớp với "${query}".`, `No results found for "${query}".`)}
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
                        selected
                          ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50'
                          : 'text-zinc-900 hover:bg-zinc-50 dark:text-zinc-100 dark:hover:bg-zinc-800/70'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-xs font-bold ${
                            selected ? 'text-zinc-950 dark:text-zinc-50' : 'text-zinc-900 dark:text-zinc-100'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p
                          className={`truncate text-[11px] ${
                            selected ? 'text-zinc-600 dark:text-zinc-300' : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {item.subtitle}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {item.badge && (
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                              selected
                                ? 'border-zinc-300 bg-white text-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200'
                                : 'border-zinc-200 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                        <ArrowRight
                          className={`h-3.5 w-3.5 ${
                            selected ? 'text-zinc-700 dark:text-zinc-200' : 'text-zinc-400 dark:text-zinc-500'
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
          <span>{tr('Dùng phím ↑ ↓ để chọn · Enter để mở', 'Use ↑ ↓ to navigate · Enter to open')}</span>
          <span className="font-mono">Ctrl/Cmd + K</span>
        </div>
      </div>
    </div>
    </BodyPortal>
  );
}

/* Live Operations Alert Popover */
interface AdminRealtimeAlertsPopoverProps {
  alerts: AdminRealtimeAlert[];
  inAppNotifications?: InAppNotification[];
  onMarkNotificationsRead?: (ids?: string[]) => Promise<void> | void;
  onJumpToSection: (sectionId: string) => void;
  variant?: 'default' | 'dark-icon';
}

export function AdminRealtimeAlertsButton({
  alerts,
  inAppNotifications = [],
  onMarkNotificationsRead,
  onJumpToSection,
  variant = 'default',
}: AdminRealtimeAlertsPopoverProps) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const unreadNotifs = inAppNotifications.filter((n) => !n.read);
  const totalCount = alerts.reduce((sum, a) => sum + a.count, 0) + unreadNotifs.length;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inButton = Boolean(wrapRef.current && wrapRef.current.contains(target));
      const inPopover = Boolean(popoverRef.current && popoverRef.current.contains(target));
      if (!inButton && !inPopover) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const isDarkIcon = variant === 'dark-icon';

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={tr(`Thông báo vận hành (${totalCount})`, `Operations alerts (${totalCount})`)}
        className={
          isDarkIcon
            ? 'relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition-colors hover:bg-white/15 hover:text-white'
            : `relative inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                totalCount > 0
                  ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25'
                  : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-zinc-400 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-600'
              }`
        }
      >
        <BellRing className="h-4 w-4 shrink-0" aria-hidden="true" />
        {!isDarkIcon && <span className="hidden md:inline">{tr('Cần xử lý', 'Alerts')}</span>}
        {totalCount > 0 && (
          <span
            className={
              isDarkIcon
                ? 'absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold text-white ring-2 ring-[#0f172a] tabular-nums'
                : 'inline-flex h-5 min-w-[20px] items-center justify-center rounded-md bg-rose-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums'
            }
          >
            {totalCount > 99 ? '99+' : totalCount}
          </span>
        )}
      </button>

      {open && (
        <BodyPortal>
          <div
            ref={popoverRef}
            className="soi-portal-in fixed left-3 right-3 top-[calc(var(--app-header-offset)+8px)] z-[60] rounded-2xl border border-slate-200 bg-white p-3.5 text-slate-900 shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 sm:left-auto sm:right-5 sm:w-96 lg:right-8"
          >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-zinc-800">
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">{tr('Trung tâm việc cần xử lý', 'Action Center')}</p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('Tổng hợp tức thời từ đơn hàng, HR, KOL và kho.', 'Live summary across orders, HR, KOL, and stock.')}</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={tr('Đóng thông báo', 'Close notifications')}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2.5 max-h-80 space-y-2 overflow-y-auto">
            {inAppNotifications.length > 0 && (
              <div className="space-y-1.5 border-b border-slate-100 pb-2.5 dark:border-zinc-800">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 tabular-nums dark:text-zinc-400">
                    {tr(`Cập nhật thời gian thực (${unreadNotifs.length} mới)`, `Live updates (${unreadNotifs.length} unread)`)}
                  </p>
                  {unreadNotifs.length > 0 && onMarkNotificationsRead && (
                    <button
                      type="button"
                      onClick={() => void onMarkNotificationsRead()}
                      className="text-[11px] font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
                    >
                      {tr('Đánh dấu đã đọc', 'Mark all read')}
                    </button>
                  )}
                </div>
                {inAppNotifications.slice(0, 8).map((notif) => (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => {
                      if (!notif.read && onMarkNotificationsRead) {
                        void onMarkNotificationsRead([notif.id]);
                      }
                      onJumpToSection(notif.section || 'orders');
                      setOpen(false);
                    }}
                    className={`flex w-full items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                      notif.read
                        ? 'border-slate-100 bg-white hover:bg-slate-50 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800'
                        : 'border-rose-200 bg-rose-50/70 hover:border-rose-300 dark:border-rose-500/30 dark:bg-rose-500/15 dark:hover:border-rose-500/50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {!notif.read && <span className="h-2 w-2 shrink-0 rounded-full bg-rose-600" aria-hidden="true" />}
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-zinc-100">{notif.title}</p>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-400">{notif.body}</p>
                    </div>
                    <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-500" />
                  </button>
                ))}
              </div>
            )}

            {alerts.length === 0 && inAppNotifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-center text-xs text-slate-500 dark:text-zinc-400">
                <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <p className="mt-2 font-semibold text-slate-800 dark:text-zinc-200">{tr('Mọi đầu việc đều đã xử lý xong!', 'Everything is cleared!')}</p>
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
                  className="flex w-full items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-left transition-colors hover:border-[#1D4ED8] hover:bg-[#EFF6FF]/60 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100 dark:hover:border-blue-500 dark:hover:bg-blue-500/10"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle
                        className={`h-3.5 w-3.5 shrink-0 ${
                          alert.severity === 'high'
                            ? 'text-rose-600 dark:text-rose-400'
                            : alert.severity === 'medium'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-[#1D4ED8] dark:text-blue-400'
                        }`}
                        aria-hidden="true"
                      />
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-zinc-100">{alert.title}</p>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-400">{alert.detail}</p>
                  </div>
                  <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-500" />
                </button>
              ))
            )}
          </div>
        </div>
        </BodyPortal>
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
  const { tr } = useI18n();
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
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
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
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="w-full min-w-0 flex-1">
          <h2 className="flex items-start gap-2 font-display text-base font-bold text-slate-900 break-words dark:text-zinc-100">
            <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              {tr('Báo cáo P&L tổng hợp kế toán tháng', 'Monthly Accounting P&L Summary')}
            </span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 break-words dark:text-zinc-400">
            {tr(
              'Gộp Doanh thu Web + POS, Giá vốn (COGS), Chi phí vận hành, Hoa hồng KOL đã chi & Quỹ lương nhân sự.',
              'Consolidates Web + POS Revenue, COGS, Operating Expenses, Paid KOL Commissions & Staff Payroll.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={monthPrefix}
            onChange={(e) => setMonthPrefix(e.target.value)}
            aria-label={tr('Chọn tháng báo cáo kế toán', 'Select accounting report month')}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 tabular-nums focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
          />
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-bold text-white hover:bg-[#1D4ED8] whitespace-nowrap dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-blue-500 dark:hover:text-white"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {tr('Xuất P&L Tháng (Excel/CSV)', 'Export Monthly P&L (CSV)')}
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">{tr('Doanh thu (Web+POS)', 'Revenue (Web+POS)')}</p>
          <p className="mt-1 font-mono text-sm font-extrabold text-slate-900 tabular-nums dark:text-zinc-100">
            {formatVND(summary.grossRevenue)}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-500 tabular-nums dark:text-zinc-400">
            {summary.webOrdersCount} web · {summary.posOrdersCount} POS
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">{tr('Giá vốn (COGS)', 'COGS')}</p>
          <p className="mt-1 font-mono text-sm font-extrabold text-slate-700 tabular-nums dark:text-zinc-200">
            -{formatVND(summary.cogsTotal)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">{tr('Chi phí vận hành', 'Operating Expenses')}</p>
          <p className="mt-1 font-mono text-sm font-extrabold text-amber-700 tabular-nums dark:text-amber-400">
            -{formatVND(summary.operatingExpenses)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">{tr('Hoa hồng KOL đã chi', 'KOL Commission Paid')}</p>
          <p className="mt-1 font-mono text-sm font-extrabold text-indigo-700 tabular-nums dark:text-indigo-400">
            -{formatVND(summary.kolCommissionApproved)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">{tr('Quỹ lương nhân sự', 'Staff Payroll')}</p>
          <p className="mt-1 font-mono text-sm font-extrabold text-sky-700 tabular-nums dark:text-sky-400">
            -{formatVND(summary.staffPayrollTotal)}
          </p>
        </div>
        <div
          className={`rounded-xl border p-3 ${
            summary.netProfit >= 0
              ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/15'
              : 'border-rose-300 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-500/15'
          }`}
        >
          <p className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">{tr('Lãi ròng tháng', 'Net Monthly Profit')}</p>
          <p
            className={`mt-1 font-mono text-sm font-extrabold tabular-nums ${
              summary.netProfit >= 0 ? 'text-emerald-800 dark:text-emerald-300' : 'text-rose-800 dark:text-rose-300'
            }`}
          >
            {formatVND(summary.netProfit)}
          </p>
          <p className="mt-0.5 font-mono text-[10px] font-semibold text-slate-600 tabular-nums dark:text-zinc-300">
            {tr('Biên lãi', 'Margin')}: {summary.netMarginPct}%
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
  const { getAdminAuthHeaders } = useApp();
  const { tr } = useI18n();
  const [kind, setKind] = useState<AutomationTemplateKind>('shipping_tracking');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [voucherCode, setVoucherCode] = useState('SOI10');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [sendStatus, setSendStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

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

  useEffect(() => {
    setSendStatus(null);
  }, [kind, selectedOrderId, customerEmail]);

  const handleCopyZalo = async () => {
    try {
      await navigator.clipboard.writeText(`${preview.subject}\n\n${preview.body}`);
      notify(
        tr(
          'Đã sao chép mẫu tin nhắn CSKH để dán vào Zalo / Messenger!',
          'Support message template copied for Zalo / Messenger!',
        ),
        'success',
      );
    } catch {
      notify(
        tr('Không thể tự động copy, vui lòng bôi đen văn bản.', 'Could not auto-copy. Please select and copy the text manually.'),
        'error',
      );
    }
  };

  const handleSendResendEmail = async () => {
    if (!targetEmail) {
      const msg = tr('Vui lòng nhập Email khách hàng trước khi gửi.', 'Please enter a customer email before sending.');
      setSendStatus({ type: 'error', message: msg });
      notify(msg, 'error');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      const msg = tr('Địa chỉ email không hợp lệ.', 'Invalid email address.');
      setSendStatus({ type: 'error', message: msg });
      notify(msg, 'error');
      return;
    }
    setSendingEmail(true);
    setSendStatus(null);
    try {
      const headers = {
        'Content-Type': 'application/json',
        ...(await getAdminAuthHeaders()),
      };
      const resp = await fetch('/api/admin/cskh/send-email', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          toEmail: targetEmail,
          subject: preview.subject,
          body: preview.body,
          customerName: customerName || activeOrder?.customerName || '',
          orderCode: activeOrder?.orderCode || '',
          voucherCode: voucherCode.trim().toUpperCase(),
          kind,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        sent?: boolean;
        from?: string;
        error?: string;
      };
      if (!resp.ok || !data.sent) {
        const errMsg =
          data.error ||
          tr(
            'Không thể gửi email qua Resend. Vui lòng kiểm tra cấu hình máy chủ.',
            'Failed to send email via Resend. Please check server configuration.',
          );
        setSendStatus({ type: 'error', message: errMsg });
        notify(errMsg, 'error');
        return;
      }
      const okMsg = tr(
        `Đã gửi email HTML thành công tới ${targetEmail}${data.from ? ` (từ ${data.from})` : ''}.`,
        `HTML email sent to ${targetEmail}${data.from ? ` (from ${data.from})` : ''}.`,
      );
      setSendStatus({ type: 'success', message: okMsg });
      notify(okMsg, 'success');
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : tr('Lỗi kết nối khi gửi email.', 'Connection error while sending email.');
      setSendStatus({ type: 'error', message: errMsg });
      notify(errMsg, 'error');
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="w-full min-w-0 flex-1">
          <h2 className="flex items-start gap-2 font-display text-base font-bold text-slate-900 break-words dark:text-zinc-100">
            <SlidersHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              {tr('Soạn tin nhắn CSKH tự động (Zalo ZNS & Email)', 'Automated Support Composer (Zalo ZNS & Email)')}
            </span>
          </h2>
          <p className="text-xs text-slate-500 break-words dark:text-zinc-400">
            {tr(
              'Chọn kịch bản chăm sóc để tạo sẵn nội dung kèm mã vận đơn, nhắc thanh toán VietQR hoặc tặng voucher sinh nhật.',
              'Pick a template to prefill tracking codes, VietQR payment reminders, or birthday vouchers.',
            )}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {([
          ['shipping_tracking', tr('Báo mã vận đơn', 'Tracking Update')],
          ['pending_vietqr', tr('Nhắc CK VietQR', 'VietQR Reminder')],
          ['abandoned_cart', tr('Nhắc giỏ bỏ quên', 'Abandoned Cart')],
          ['birthday_vip', tr('Chúc mừng sinh nhật', 'Birthday VIP')],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setKind(key)}
            className={`h-8 rounded-lg border px-3 text-xs font-semibold transition-colors ${
              kind === key
                ? 'border-[#141413] bg-[#141413] text-[#D9FF00] dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
            {tr('Đơn hàng mẫu', 'Sample order')}
          </label>
          <select
            value={activeOrder?.id || ''}
            onChange={(e) => setSelectedOrderId(e.target.value)}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-base text-slate-900 md:h-9 md:text-xs dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
          >
            {candidateOrders.length === 0 ? (
              <option value="">{tr('Không có đơn phù hợp — dùng mẫu mặc định', 'No matching order — using default sample')}</option>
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
          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
            {tr('Tên khách (tuỳ chỉnh)', 'Customer name (optional)')}
          </label>
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder={activeOrder?.customerName || tr('Tên khách hàng', 'Customer name')}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 md:h-9 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
            {tr('Email / Mã ưu đãi', 'Email / Voucher code')}
          </label>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[minmax(0,1fr)_96px]">
            <input
              type="email"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder={activeOrder?.customerEmail || tr('email@khach', 'customer@email.com')}
              className="h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 text-base text-slate-900 md:h-9 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            <input
              type="text"
              value={voucherCode}
              onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
              placeholder="SOI10"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-base uppercase text-slate-900 md:h-9 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
          </div>
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
        <p className="font-bold text-slate-900 break-words dark:text-zinc-100">
          {tr('Tiêu đề', 'Subject')}: {preview.subject}
        </p>
        <p className="mt-1.5 whitespace-pre-line leading-relaxed text-slate-700 break-words dark:text-zinc-300">{preview.body}</p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleCopyZalo()}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-bold text-white hover:bg-[#1D4ED8] md:h-9 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
        >
          <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {tr('Sao chép gửi Zalo', 'Copy for Zalo')}
        </button>
        <button
          type="button"
          disabled={sendingEmail || !targetEmail}
          onClick={() => void handleSendResendEmail()}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50 md:h-9"
        >
          {sendingEmail ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          {sendingEmail ? tr('Đang gửi Email...', 'Sending Email...') : tr('Gửi nhanh Email (Resend)', 'Send Email (Resend)')}
        </button>
        {targetEmail && (
          <span className="text-[11px] text-slate-500 break-all dark:text-zinc-400">
            {tr('Người nhận', 'Recipient')}: <strong className="text-slate-700 dark:text-zinc-200">{targetEmail}</strong>
          </span>
        )}
      </div>

      {sendStatus && (
        <div
          role="status"
          className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium ${
            sendStatus.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
          }`}
        >
          {sendStatus.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          )}
          <span className="min-w-0 flex-1 break-words">{sendStatus.message}</span>
        </div>
      )}
    </section>
  );
}
