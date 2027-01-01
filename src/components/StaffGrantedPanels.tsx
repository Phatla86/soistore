import React, { useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Eye,
  EyeOff,
  Headphones,
  Layers,
  Plus,
  Search,
  Send,
  Star,
  Tag,
  Trash2,
  TrendingUp,
  Users,
  Warehouse,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import type {
  AdminExpenseCategory,
  Product,
  SizeOption,
  UniformRequestStatus,
  Voucher,
} from '../types';
import {
  formatVND,
  getOrderTimestampValue,
  getVariantStock,
  variantStockKey,
} from '../utils/commerce';
import { CUSTOMER_TAG_PRESETS, EXPENSE_CATEGORY_LABELS } from '../utils/adminOps';
import {
  AdminFollowUpsAndGroupOrdersPanel,
  AdminNetProfitAndDeadStockPanel,
} from './AdminProInsights';
import { AdminQuickRepliesTab } from './AdminQuickRepliesTab';
import { CustomerAutomationComposer } from './AdminCommandAndAlerts';
import { StocktakeAndReorderPanel } from './StocktakeAndReorderPanel';

const UNIFORM_STATUS_LABELS: Record<UniformRequestStatus, string> = {
  pending: 'Chờ báo giá',
  quoted: 'Đã báo giá',
  approved: 'Đã chốt đơn',
  completed: 'Hoàn tất',
  cancelled: 'Đã hủy',
};

const UNIFORM_STATUS_LABELS_EN: Record<UniformRequestStatus, string> = {
  pending: 'Awaiting Quote',
  quoted: 'Quoted',
  approved: 'Approved',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const EXPENSE_CATEGORY_LABELS_EN: Record<AdminExpenseCategory, string> = {
  ads_facebook: 'Facebook Ads',
  ads_tiktok: 'TikTok Ads',
  ads_google: 'Google Ads',
  packaging: 'Packaging',
  shipping_subsidy: 'Shipping Subsidy',
  other: 'Other Expense',
};

const ALL_SIZES: SizeOption[] = ['S', 'M', 'L', 'XL', 'XXL'];

export function StaffAnalyticsPanel({ onJumpToProducts }: { onJumpToProducts?: () => void }) {
  const { language, tr } = useI18n();
  const expLabel = (k: AdminExpenseCategory) =>
    language === 'en' ? (EXPENSE_CATEGORY_LABELS_EN[k] ?? EXPENSE_CATEGORY_LABELS[k]) : EXPENSE_CATEGORY_LABELS[k];
  const {
    adminOrders,
    adminProducts,
    adminExpenses,
    addAdminExpense,
    deleteAdminExpense,
  } = useApp();

  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expCat, setExpCat] = useState<AdminExpenseCategory>('ads_facebook');
  const [expAmount, setExpAmount] = useState('');
  const [expNote, setExpNote] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  const summary = useMemo(() => {
    const valid = adminOrders.filter((o) => o.status !== 'cancelled');
    const revenue = valid.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const paidOrders = valid.filter((o) => o.paymentStatus === 'paid').length;
    const totalExpenses = adminExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const cogs = valid.reduce((sum, order) => {
      return (
        sum +
        order.items.reduce((itemSum, item) => {
          const p = adminProducts.find((prod) => prod.id === item.productId);
          return itemSum + (Number(p?.costPrice) || 0) * (Number(item.quantity) || 0);
        }, 0)
      );
    }, 0);
    const netProfit = revenue - cogs - totalExpenses;
    return { orderCount: valid.length, paidOrders, revenue, cogs, totalExpenses, netProfit };
  }, [adminOrders, adminProducts, adminExpenses]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(expAmount));
    if (!Number.isFinite(amt) || amt <= 0) return;
    setSavingExp(true);
    try {
      await addAdminExpense({ date: expDate, category: expCat, amount: amt, note: expNote });
      setExpAmount('');
      setExpNote('');
    } finally {
      setSavingExp(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <h1 className="font-display text-lg font-extrabold text-slate-900 dark:text-zinc-100">
          {tr('Doanh thu & Lợi nhuận', 'Revenue & Profit')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          {tr(
            'Số liệu doanh thu, giá vốn, chi phí vận hành và lợi nhuận ròng theo thời gian thực.',
            'Real-time revenue, COGS, operating expenses, and net profit.',
          )}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            {tr('Doanh thu hợp lệ', 'Valid Revenue')}
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-slate-900 tabular-nums dark:text-zinc-100">
            {formatVND(summary.revenue)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
            {tr(
              `${summary.orderCount} đơn (${summary.paidOrders} đã thanh toán)`,
              `${summary.orderCount} orders (${summary.paidOrders} paid)`,
            )}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            {tr('Giá vốn hàng bán', 'Cost of Goods')}
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-slate-700 tabular-nums dark:text-zinc-200">
            {formatVND(summary.cogs)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            {tr('Chi phí vận hành', 'Operating Expenses')}
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-amber-700 tabular-nums dark:text-amber-400">
            {formatVND(summary.totalExpenses)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
            {tr(`${adminExpenses.length} khoản ghi nhận`, `${adminExpenses.length} entries`)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            {tr('Lợi nhuận ròng ước tính', 'Est. Net Profit')}
          </p>
          <p
            className={`mt-1 font-mono text-xl font-extrabold tabular-nums ${
              summary.netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {formatVND(summary.netProfit)}
          </p>
        </div>
      </div>

      <AdminNetProfitAndDeadStockPanel onJumpToProducts={onJumpToProducts} />

      {/* Expense Entry */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <h2 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
          <TrendingUp className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
          {tr('Ghi nhận chi phí vận hành', 'Log Operating Expense')}
        </h2>
        <form onSubmit={handleAddExpense} className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="date"
            value={expDate}
            onChange={(e) => setExpDate(e.target.value)}
            required
            className="h-9 w-full max-w-full min-w-0 box-border rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />
          <select
            value={expCat}
            onChange={(e) => setExpCat(e.target.value as AdminExpenseCategory)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
          >
            {(Object.keys(EXPENSE_CATEGORY_LABELS) as AdminExpenseCategory[]).map((k) => (
              <option key={k} value={k}>
                {expLabel(k)}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="1000"
            step="1000"
            value={expAmount}
            onChange={(e) => setExpAmount(e.target.value)}
            placeholder={tr('Số tiền (₫)', 'Amount (VND)')}
            required
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
          <input
            type="text"
            value={expNote}
            onChange={(e) => setExpNote(e.target.value)}
            placeholder={tr('Ghi chú ngắn...', 'Short note...')}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
          <button
            type="submit"
            disabled={savingExp}
            className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white"
          >
            {savingExp ? tr('Đang lưu...', 'Saving...') : tr('+ Lưu chi phí', '+ Save Expense')}
          </button>
        </form>

        {adminExpenses.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                <tr>
                  <th className="py-2 pr-3">{tr('Ngày', 'Date')}</th>
                  <th className="py-2 pr-3">{tr('Danh mục', 'Category')}</th>
                  <th className="py-2 pr-3">{tr('Ghi chú', 'Note')}</th>
                  <th className="py-2 pr-3 text-right">{tr('Số tiền', 'Amount')}</th>
                  <th className="py-2 text-right">{tr('Thao tác', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                {adminExpenses.slice(0, 20).map((ex) => (
                  <tr key={ex.id}>
                    <td className="py-2 pr-3 font-mono text-[11px]">{ex.date}</td>
                    <td className="py-2 pr-3 font-medium">{expLabel(ex.category)}</td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-zinc-400">{ex.note || '—'}</td>
                    <td className="py-2 pr-3 text-right font-mono font-bold tabular-nums">
                      {formatVND(ex.amount)}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => void deleteAdminExpense(ex.id)}
                        aria-label={tr('Xóa chi phí', 'Delete expense')}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-zinc-500 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export function StaffProductsPanel() {
  const { tr } = useI18n();
  const {
    adminProducts,
    adminOrders,
    inventoryLogs,
    saveProduct,
    deleteProduct,
    recordInventoryAdjustment,
    notify,
  } = useApp();

  const [subTab, setSubTab] = useState<'catalog' | 'stocktake' | 'logs'>('catalog');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Product | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Edit / Create form state
  const [formOpen, setFormOpen] = useState(false);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Product['category']>('unisex');
  const [price, setPrice] = useState('249000');
  const [costPrice, setCostPrice] = useState('0');
  const [stock, setStock] = useState('20');
  const [material, setMaterial] = useState('100% Cotton');
  const [fit, setFit] = useState('Boxy Relaxed');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [active, setActive] = useState(true);
  const [featured, setFeatured] = useState(false);
  const [saving, setSaving] = useState(false);

  // Quick stock adjustment modal/inline state
  const [adjProdId, setAdjProdId] = useState<string | null>(null);
  const [adjDelta, setAdjDelta] = useState('10');
  const [adjType, setAdjType] = useState<'restock' | 'adjust' | 'return'>('restock');
  const [adjReason, setAdjReason] = useState('Nhập thêm lô hàng');
  const [adjVariant, setAdjVariant] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return adminProducts.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.colors.some((c) => c.name.toLowerCase().includes(q))
      );
    });
  }, [adminProducts, query]);

  const startCreate = () => {
    setEditing(null);
    setSku(`SOI-${Math.random().toString(36).slice(2, 6).toUpperCase()}`);
    setName('');
    setCategory('unisex');
    setPrice('249000');
    setCostPrice('0');
    setStock('20');
    setMaterial('100% Cotton 250gsm');
    setFit('Relaxed');
    setDescription('');
    setImageUrl('/assets/products/tee-black.png');
    setActive(true);
    setFeatured(false);
    setFormOpen(true);
  };

  const startEdit = (p: Product) => {
    setEditing(p);
    setSku(p.sku);
    setName(p.name);
    setCategory(p.category);
    setPrice(String(p.price));
    setCostPrice(String(p.costPrice || 0));
    setStock(String(p.stock));
    setMaterial(p.material);
    setFit(p.fit);
    setDescription(p.description);
    setImageUrl(p.imageUrl);
    setActive(p.active);
    setFeatured(p.featured);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2 || sku.trim().length < 2) {
      notify(tr('Vui lòng nhập đầy đủ mã SKU và tên sản phẩm.', 'Please enter both SKU and product name.'), 'error');
      return;
    }
    setSaving(true);
    try {
      const id = editing ? editing.id : `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await saveProduct({
        id,
        sku: sku.trim(),
        name: name.trim(),
        category,
        price: Math.max(1000, Math.round(Number(price) || 0)),
        costPrice: Math.max(0, Math.round(Number(costPrice) || 0)),
        compareAtPrice: editing?.compareAtPrice ?? 0,
        description: description.trim(),
        material: material.trim() || '100% Cotton',
        fit: fit.trim() || 'Relaxed',
        imageUrl: imageUrl.trim() || editing?.imageUrl || '/assets/products/tee-black.png',
        secondaryImageUrl: editing?.secondaryImageUrl,
        colors: editing?.colors?.length ? editing.colors : [{ name: 'Đen', hex: '#232325' }],
        sizes: editing?.sizes?.length ? editing.sizes : ['S', 'M', 'L', 'XL'],
        stock: Math.max(0, Math.floor(Number(stock) || 0)),
        variantStock: editing?.variantStock,
        featured,
        active,
      });
      setFormOpen(false);
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustStock = async (p: Product) => {
    const delta = Math.trunc(Number(adjDelta));
    if (!Number.isFinite(delta) || delta === 0) {
      notify(tr('Vui lòng nhập số lượng điều chỉnh khác 0.', 'Please enter a non-zero quantity adjustment.'), 'error');
      return;
    }
    await recordInventoryAdjustment({
      productId: p.id,
      delta,
      type: adjType,
      reason: adjReason.trim() || 'Điều chỉnh kho tại cổng nhân viên',
      variantKey: adjVariant || undefined,
    });
    setAdjProdId(null);
    setAdjVariant('');
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="w-full min-w-0 flex-1">
          <h1 className="font-display text-lg font-extrabold text-slate-900 break-words dark:text-zinc-100">
            {tr('Sản phẩm & Quản lý kho', 'Products & Inventory')}
          </h1>
          <p className="text-xs text-slate-500 break-words dark:text-zinc-400">
            {tr(
              'Bạn đã được phân quyền đầy đủ để thêm/sửa sản phẩm, điều chỉnh tồn kho theo màu/size và xem lịch sử xuất nhập.',
              'You can add/edit products, adjust stock by color/size, and view inventory logs.',
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs dark:border-zinc-800 dark:bg-zinc-800/70 dark:text-zinc-100">
            <button
              type="button"
              onClick={() => setSubTab('catalog')}
              className={`rounded-md px-3 py-1 font-semibold ${
                subTab === 'catalog' ? 'bg-white text-slate-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100' : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              {tr('Sản phẩm', 'Products')} ({adminProducts.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('stocktake')}
              className={`rounded-md px-3 py-1 font-semibold whitespace-nowrap ${
                subTab === 'stocktake' ? 'bg-white text-slate-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100' : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              {tr('Kiểm kho QR & Gợi ý', 'Stocktake & Reorder')}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('logs')}
              className={`rounded-md px-3 py-1 font-semibold ${
                subTab === 'logs' ? 'bg-white text-slate-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100' : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              {tr('Lịch sử kho', 'Audit Log')} ({inventoryLogs.length})
            </button>
          </div>
          {subTab === 'catalog' && (
            <button
              type="button"
              onClick={startCreate}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 text-xs font-bold text-white hover:bg-[#1E40AF]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Thêm sản phẩm', 'Add Product')}
            </button>
          )}
        </div>
      </div>

      {subTab === 'catalog' && (
        <>
          {formOpen && (
            <form onSubmit={handleSave} className="rounded-2xl border border-[#1D4ED8]/30 bg-white p-4 shadow-xs space-y-3 dark:bg-zinc-900 dark:border-blue-500/40 dark:text-zinc-100">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {editing ? `${tr('Chỉnh sửa:', 'Edit:')} ${editing.name}` : tr('Thêm sản phẩm mới', 'Add New Product')}
                </h2>
                <button
                  type="button"
                  onClick={() => { setFormOpen(false); setEditing(null); }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  {tr('Đóng', 'Close')}
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">SKU</span>
                  <input value={sku} onChange={(e) => setSku(e.target.value)} required className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">{tr('Tên sản phẩm', 'Product Name')}</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} required className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">{tr('Danh mục', 'Category')}</span>
                  <select value={category} onChange={(e) => setCategory(e.target.value as Product['category'])} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100">
                    <option value="unisex">Unisex</option>
                    <option value="men">{tr('Nam', 'Men')}</option>
                    <option value="women">{tr('Nữ', 'Women')}</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">{tr('Giá bán (₫)', 'Sale Price (VND)')}</span>
                  <input type="number" min="1000" value={price} onChange={(e) => setPrice(e.target.value)} required className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">{tr('Giá vốn (₫)', 'Cost Price (VND)')}</span>
                  <input type="number" min="0" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">{tr('Tổng tồn kho', 'Total Stock')}</span>
                  <input type="number" min="0" value={stock} onChange={(e) => setStock(e.target.value)} required className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">{tr('Chất liệu', 'Material')}</span>
                  <input value={material} onChange={(e) => setMaterial(e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">{tr('Form dáng', 'Fit')}</span>
                  <input value={fit} onChange={(e) => setFit(e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">{tr('Link ảnh chính', 'Primary Image URL')}</span>
                  <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} required className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                </label>
              </div>
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-slate-600 dark:text-zinc-300">{tr('Mô tả', 'Description')}</span>
                <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
              </label>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-1.5 font-medium">
                    <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="accent-[#1D4ED8]" />
                    {tr('Đang mở bán', 'Active')}
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-medium">
                    <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} className="accent-[#1D4ED8]" />
                    {tr('Nổi bật', 'Featured')}
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 rounded-lg bg-[#141413] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white"
                >
                  {saving ? tr('Đang lưu...', 'Saving...') : editing ? tr('Lưu thay đổi', 'Save Changes') : tr('Tạo sản phẩm', 'Create Product')}
                </button>
              </div>
            </form>
          )}

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr('Tìm tên áo, SKU, màu...', 'Search product, SKU, color...')}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {filtered.map((p) => (
              <article key={p.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] font-bold text-slate-500 dark:text-zinc-400">
                      {p.sku} · {p.active ? tr('Đang bán', 'Active') : tr('Đang ẩn', 'Hidden')}
                    </p>
                    <p className="truncate font-display text-sm font-bold text-slate-900 dark:text-zinc-100">{p.name}</p>
                    <p className="text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
                      {formatVND(p.price)} {p.costPrice ? `· ${tr('Vốn', 'Cost')} ${formatVND(p.costPrice)}` : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                      p.stock === 0
                        ? 'bg-red-100 text-red-700 dark:bg-rose-950/60 dark:text-rose-300'
                        : p.stock <= 10
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    }`}
                  >
                    {tr('Tồn', 'Stock')} {p.stock}
                  </span>
                </div>

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                        <th className="py-1 pr-2">{tr('Màu', 'Color')}</th>
                        {p.sizes.map((s) => (
                          <th key={s} className="px-1.5 py-1 text-center font-mono">{s}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                      {p.colors.map((c) => (
                        <tr key={c.name}>
                          <td className="py-1 pr-2 font-medium text-slate-800 dark:text-zinc-200">{c.name}</td>
                          {p.sizes.map((s) => {
                            const st = getVariantStock(p, c.name, s);
                            return (
                              <td
                                key={s}
                                className={`px-1.5 py-1 text-center font-mono font-bold tabular-nums ${
                                  st === 0 ? 'text-red-500 dark:text-rose-400' : st <= 3 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-zinc-100'
                                }`}
                              >
                                {st}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {adjProdId === p.id && (
                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-100">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <select
                        value={adjType}
                        onChange={(e) => setAdjType(e.target.value as 'restock' | 'adjust' | 'return')}
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
                      >
                        <option value="restock">{tr('Nhập kho (+)', 'Restock (+)')}</option>
                        <option value="return">{tr('Hàng hoàn về (+)', 'Return (+)')}</option>
                        <option value="adjust">{tr('Kiểm kê (+/-)', 'Count (+/-)')}</option>
                      </select>
                      <select
                        value={adjVariant}
                        onChange={(e) => setAdjVariant(e.target.value)}
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
                      >
                        <option value="">{tr('Tổng tồn kho', 'Total Stock')}</option>
                        {p.colors.flatMap((c) =>
                          p.sizes.map((s) => {
                            const key = variantStockKey(c.name, s);
                            return (
                              <option key={key} value={key}>
                                {c.name} · Size {s}
                              </option>
                            );
                          }),
                        )}
                      </select>
                      <input
                        type="number"
                        value={adjDelta}
                        onChange={(e) => setAdjDelta(e.target.value)}
                        placeholder={tr('+/- SL', '+/- Qty')}
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
                      />
                    </div>
                    <input
                      type="text"
                      value={adjReason}
                      onChange={(e) => setAdjReason(e.target.value)}
                      placeholder={tr('Lý do điều chỉnh...', 'Adjustment reason...')}
                      className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setAdjProdId(null)}
                        className="h-7 rounded border border-slate-200 bg-white px-2.5 text-[11px] dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-200"
                      >
                        {tr('Hủy', 'Cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleAdjustStock(p)}
                        className="h-7 rounded bg-[#1D4ED8] px-3 text-[11px] font-bold text-white"
                      >
                        {tr('Áp dụng', 'Apply')}
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startEdit(p)}
                    className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-[11px] font-semibold text-slate-800 hover:border-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500"
                  >
                    {tr('Sửa sản phẩm', 'Edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAdjProdId(adjProdId === p.id ? null : p.id); setAdjVariant(''); }}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-50 px-3 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                  >
                    <Warehouse className="h-3.5 w-3.5" aria-hidden="true" />
                    {tr('Nhập / Điều chỉnh kho', 'Adjust Stock')}
                  </button>
                  {confirmDeleteId === p.id ? (
                    <span className="ml-auto inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => { void deleteProduct(p.id); setConfirmDeleteId(null); }}
                        className="h-7 rounded bg-rose-600 px-2.5 text-[11px] font-bold text-white"
                      >
                        {tr('Xác nhận xóa', 'Confirm Delete')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="h-7 rounded border border-slate-200 px-2 text-[11px] dark:border-zinc-700 dark:text-zinc-300"
                      >
                        {tr('Hủy', 'Cancel')}
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(p.id)}
                      className="ml-auto text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                    >
                      {tr('Xóa', 'Delete')}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {subTab === 'stocktake' && (
        <StocktakeAndReorderPanel
          products={adminProducts}
          orders={adminOrders}
          onRecordAdjustment={recordInventoryAdjustment}
          notify={notify}
        />
      )}

      {subTab === 'logs' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:bg-zinc-800/70 dark:border-zinc-800 dark:text-zinc-300">
              <tr>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">{tr('Sản phẩm', 'Product')}</th>
                <th className="px-4 py-3">{tr('Loại', 'Type')}</th>
                <th className="px-4 py-3 text-right">{tr('Biến động', 'Delta')}</th>
                <th className="px-4 py-3 text-right">{tr('Tồn sau', 'New Stock')}</th>
                <th className="px-4 py-3">{tr('Lý do', 'Reason')}</th>
                <th className="px-4 py-3">{tr('Người thực hiện', 'Actor')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
              {inventoryLogs.slice(0, 80).map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-zinc-400">{log.sku}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-zinc-100">{log.productName}</td>
                  <td className="px-4 py-2.5 uppercase text-[10px] font-bold text-slate-600 dark:text-zinc-400">{log.type}</td>
                  <td className={`px-4 py-2.5 text-right font-mono font-bold tabular-nums ${log.delta >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {log.delta >= 0 ? `+${log.delta}` : log.delta}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{log.newStock}</td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-zinc-300">{log.reason}</td>
                  <td className="px-4 py-2.5 text-slate-500 dark:text-zinc-400">{log.actorName}</td>
                </tr>
              ))}
              {inventoryLogs.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-zinc-400">
                    {tr('Chưa có lịch sử xuất nhập kho nào.', 'No inventory log entries yet.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function StaffVouchersPanel() {
  const { tr } = useI18n();
  const { adminVouchers, flashSale, saveVoucher, deleteVoucher, saveFlashSale } = useApp();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [discountType, setDiscountType] = useState<Voucher['discountType']>('percent');
  const [discountValue, setDiscountValue] = useState('10');
  const [minOrder, setMinOrder] = useState('299000');
  const [maxDiscount, setMaxDiscount] = useState('50000');
  const [usageLimit, setUsageLimit] = useState('100');
  const [expiresAt, setExpiresAt] = useState('2028-12-31');

  // Flash sale state
  const [fsEnabled, setFsEnabled] = useState(Boolean(flashSale?.enabled));
  const [fsTitle, setFsTitle] = useState(flashSale?.title || 'Flash Sale cuối tuần');
  const [fsCode, setFsCode] = useState(flashSale?.voucherCode || '');
  const [fsLabel, setFsLabel] = useState(flashSale?.discountLabel || 'Giảm đến 30%');
  const [fsEndsAt, setFsEndsAt] = useState(flashSale?.endsAt || '');

  const handleSaveVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 3 || title.trim().length < 2) return;
    const prev = editingId ? adminVouchers.find((v) => v.id === editingId) : undefined;
    await saveVoucher({
      id: editingId || `voucher-${cleanCode.toLowerCase()}`,
      code: cleanCode,
      title: title.trim(),
      description: title.trim(),
      discountType,
      discountValue: Math.max(0, Number(discountValue) || 0),
      minOrderAmount: Math.max(0, Number(minOrder) || 0),
      maxDiscountAmount: Math.max(0, Number(maxDiscount) || 0),
      usageLimit: Math.max(1, Math.floor(Number(usageLimit) || 100)),
      usedCount: prev?.usedCount || 0,
      active: prev ? prev.active : true,
      expiresAt: `${/^\d{4}-\d{2}-\d{2}$/.test(expiresAt) ? expiresAt : '2028-12-31'}T23:59:59Z`,
    });
    setEditingId(null);
    setCode('');
    setTitle('');
  };

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <h1 className="flex items-center gap-2 font-display text-lg font-extrabold text-slate-900 dark:text-zinc-100">
          <Tag className="h-5 w-5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
          Voucher &amp; Flash Sale
        </h1>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          {tr(
            'Quản lý mã giảm giá, bật/tắt hiệu lực và cấu hình banner Flash Sale.',
            'Manage discount codes, toggle status, and configure the Flash Sale banner.',
          )}
        </p>
      </div>

      {/* Flash Sale config */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void saveFlashSale({
            enabled: fsEnabled,
            title: fsTitle,
            voucherCode: fsCode,
            discountLabel: fsLabel,
            endsAt: fsEndsAt,
          });
        }}
        className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <h2 className="min-w-0 flex-1 font-display text-sm font-bold text-slate-900 break-words dark:text-zinc-100">
            {tr('Flash Sale toàn cửa hàng', 'Storewide Flash Sale')}
          </h2>
          <label className="inline-flex self-start items-center gap-1.5 font-semibold sm:shrink-0">
            <input type="checkbox" checked={fsEnabled} onChange={(e) => setFsEnabled(e.target.checked)} className="accent-[#1D4ED8]" />
            {tr('Đang bật', 'Enabled')}
          </label>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <input value={fsTitle} onChange={(e) => setFsTitle(e.target.value)} placeholder={tr('Tiêu đề Flash Sale', 'Flash Sale title')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
          <input value={fsCode} onChange={(e) => setFsCode(e.target.value)} placeholder={tr('Mã voucher kèm', 'Linked voucher code')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono uppercase text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
          <input value={fsLabel} onChange={(e) => setFsLabel(e.target.value)} placeholder={tr('Nhãn giảm (VD: -30%)', 'Discount badge (e.g. -30%)')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
          <input value={fsEndsAt} onChange={(e) => setFsEndsAt(e.target.value)} placeholder={tr('Kết thúc (YYYY-MM-DDTHH:mm)', 'Ends at (YYYY-MM-DDTHH:mm)')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
        </div>
        <button type="submit" className="h-8 rounded-lg bg-[#141413] px-4 font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white">
          {tr('Lưu Flash Sale', 'Save Flash Sale')}
        </button>
      </form>

      {/* Voucher CRUD */}
      <form onSubmit={handleSaveVoucher} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
          {editingId ? tr('Chỉnh sửa voucher', 'Edit Voucher') : tr('Tạo voucher mới', 'Create New Voucher')}
        </h2>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder={tr('MÃ GIẢM (VD: SOI10)', 'CODE (e.g. SOI10)')} required className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono uppercase text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr('Tiêu đề khuyến mãi', 'Promotion title')} required className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
          <select value={discountType} onChange={(e) => setDiscountType(e.target.value as Voucher['discountType'])} className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100">
            <option value="percent">{tr('Giảm %', 'Percent %')}</option>
            <option value="fixed">{tr('Giảm tiền cố định', 'Fixed amount')}</option>
            <option value="freeship">{tr('Miễn phí vận chuyển', 'Free shipping')}</option>
          </select>
          <input type="number" min="0" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} placeholder={tr('Giá trị giảm', 'Discount value')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
          <input type="number" min="0" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} placeholder={tr('Đơn tối thiểu', 'Min order')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
          <input type="number" min="0" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} placeholder={tr('Giảm tối đa', 'Max discount')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
          <input type="number" min="1" value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} placeholder={tr('Lượt dùng tối đa', 'Usage limit')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
          <input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="h-9 w-full max-w-full min-w-0 box-border rounded-lg border border-slate-200 bg-white px-3 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
        </div>
        <div className="flex gap-2">
          <button type="submit" className="h-9 rounded-lg bg-[#1D4ED8] px-4 font-bold text-white">
            {editingId ? tr('Cập nhật voucher', 'Update Voucher') : tr('+ Tạo voucher', '+ Create Voucher')}
          </button>
          {editingId && (
            <button type="button" onClick={() => { setEditingId(null); setCode(''); setTitle(''); }} className="h-9 rounded-lg border border-slate-200 px-3 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
              {tr('Hủy', 'Cancel')}
            </button>
          )}
        </div>
      </form>

      <div className="grid gap-3 md:grid-cols-2">
        {adminVouchers.map((v) => (
          <div key={v.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-sm font-extrabold text-[#1D4ED8] dark:text-blue-400">{v.code}</p>
                <p className="font-semibold text-slate-900 dark:text-zinc-100">{v.title}</p>
                <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
                  {v.discountType === 'percent'
                    ? `${tr('Giảm', 'Off')} ${v.discountValue}%`
                    : v.discountType === 'freeship'
                      ? 'Freeship'
                      : `${tr('Giảm', 'Off')} ${formatVND(v.discountValue)}`}{' '}
                  · {tr('Đơn từ', 'Min')} {formatVND(v.minOrderAmount)} · {tr('Đã dùng', 'Used')} {v.usedCount}/{v.usageLimit}
                </p>
              </div>
              <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${v.active ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-300'}`}>
                {v.active ? tr('Đang bật', 'Active') : tr('Đã tắt', 'Inactive')}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void saveVoucher({ ...v, active: !v.active })}
                className="h-8 rounded-lg border border-slate-300 px-2.5 text-[11px] font-semibold dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
              >
                {v.active ? tr('Tạm tắt', 'Pause') : tr('Kích hoạt', 'Activate')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingId(v.id);
                  setCode(v.code);
                  setTitle(v.title);
                  setDiscountType(v.discountType);
                  setDiscountValue(String(v.discountValue));
                  setMinOrder(String(v.minOrderAmount));
                  setMaxDiscount(String(v.maxDiscountAmount));
                  setUsageLimit(String(v.usageLimit));
                  setExpiresAt(typeof v.expiresAt === 'string' && v.expiresAt.length >= 10 ? v.expiresAt.slice(0, 10) : '2028-12-31');
                }}
                className="h-8 rounded-lg border border-slate-300 px-2.5 text-[11px] font-semibold dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
              >
                {tr('Sửa', 'Edit')}
              </button>
              <button
                type="button"
                onClick={() => void deleteVoucher(v.id)}
                className="ml-auto h-8 rounded-lg border border-rose-200 px-2.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60"
              >
                {tr('Xóa', 'Delete')}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function StaffCrmPanel() {
  const { tr } = useI18n();
  const { adminOrders, customerInternalNotesMap, saveCustomerInternalNote } = useApp();
  const [query, setQuery] = useState('');
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [usualSize, setUsualSize] = useState('');
  const [tags, setTags] = useState<string[]>([]);

  const customers = useMemo(() => {
    const map = new Map<
      string,
      {
        phoneKey: string;
        phone: string;
        name: string;
        email: string;
        orderCount: number;
        totalSpent: number;
        lastOrderMs: number;
      }
    >();
    for (const o of adminOrders) {
      const phoneKey = (o.customerPhone || '').replace(/\D+/g, '') || o.id;
      const prev = map.get(phoneKey);
      const ts = getOrderTimestampValue(o);
      const spent = o.status !== 'cancelled' ? Number(o.total) || 0 : 0;
      if (prev) {
        prev.orderCount += 1;
        prev.totalSpent += spent;
        if (ts > prev.lastOrderMs) {
          prev.lastOrderMs = ts;
          prev.name = o.customerName;
          prev.email = o.customerEmail;
        }
      } else {
        map.set(phoneKey, {
          phoneKey,
          phone: o.customerPhone,
          name: o.customerName,
          email: o.customerEmail,
          orderCount: 1,
          totalSpent: spent,
          lastOrderMs: ts,
        });
      }
    }
    const q = query.trim().toLowerCase();
    return Array.from(map.values())
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone.includes(q) || c.email.toLowerCase().includes(q))
      .sort((a, b) => b.totalSpent - a.totalSpent);
  }, [adminOrders, query]);

  const openNote = (phoneKey: string) => {
    const existing = customerInternalNotesMap[phoneKey];
    setSelectedPhone(phoneKey);
    setNoteText(existing?.note || '');
    setUsualSize(existing?.usualSize || '');
    setTags(existing?.tags || []);
  };

  const handleSaveNote = async () => {
    if (!selectedPhone) return;
    await saveCustomerInternalNote({
      phoneKey: selectedPhone,
      note: noteText,
      pinned: false,
      usualSize,
      tags,
    });
    setSelectedPhone(null);
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="w-full min-w-0 flex-1">
          <h1 className="flex items-start gap-2 font-display text-lg font-extrabold text-slate-900 break-words dark:text-zinc-100">
            <Users className="mt-0.5 h-5 w-5 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
            <span className="min-w-0 flex-1">{tr('Khách hàng (CRM)', 'Customers (CRM)')}</span>
          </h1>
          <p className="text-xs text-slate-500 break-words dark:text-zinc-400">
            {tr(
              'Tra cứu lịch sử mua, ghi chú nội bộ, size hay mặc và gắn nhãn khách hàng.',
              'Look up purchase history, internal notes, usual size, and customer tags.',
            )}
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr('Tìm tên, SĐT, email...', 'Search name, phone, email...')}
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {customers.slice(0, 60).map((c) => {
          const meta = customerInternalNotesMap[c.phoneKey];
          const isEditing = selectedPhone === c.phoneKey;
          return (
            <div key={c.phoneKey} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">{c.name}</p>
                  <p className="font-mono text-[11px] text-[#1D4ED8] dark:text-blue-400">{c.phone}</p>
                  {meta?.usualSize && (
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-400">
                      {tr('Size hay mặc:', 'Usual size:')} <strong>{meta.usualSize}</strong>
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className="font-mono font-extrabold text-slate-900 tabular-nums dark:text-zinc-100">{formatVND(c.totalSpent)}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
                    {c.orderCount} {tr('đơn hàng', 'orders')}
                  </p>
                </div>
              </div>
              {meta?.tags && meta.tags.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {meta.tags.map((t) => (
                    <span key={t} className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#1D4ED8] dark:bg-blue-950/60 dark:text-blue-300">
                      {t}
                    </span>
                  ))}
                </div>
              )}
              {meta?.note && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-[11px] text-slate-700 dark:bg-zinc-800/70 dark:text-zinc-200">{meta.note}</p>}

              {isEditing ? (
                <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-100">
                  <textarea
                    rows={2}
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder={tr('Ghi chú nội bộ về khách...', 'Internal note about customer...')}
                    className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                  <select value={usualSize} onChange={(e) => setUsualSize(e.target.value)} className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100">
                    <option value="">{tr('Chưa lưu size hay mặc', 'No usual size saved')}</option>
                    {ALL_SIZES.map((s) => (
                      <option key={s} value={s}>Size {s}</option>
                    ))}
                  </select>
                  <div className="flex flex-wrap gap-1.5">
                    {CUSTOMER_TAG_PRESETS.map((preset) => {
                      const active = tags.includes(preset);
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setTags((prev) => (active ? prev.filter((x) => x !== preset) : [...prev, preset]))}
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                            active ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white' : 'border-slate-200 bg-white text-slate-600 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setSelectedPhone(null)} className="h-7 rounded border border-slate-200 bg-white px-2.5 text-[11px] dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-200">
                      {tr('Hủy', 'Cancel')}
                    </button>
                    <button type="button" onClick={() => void handleSaveNote()} className="h-7 rounded bg-[#1D4ED8] px-3 text-[11px] font-bold text-white">
                      {tr('Lưu ghi chú', 'Save Note')}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => openNote(c.phoneKey)}
                  className="mt-3 h-8 rounded-lg border border-slate-300 px-3 text-[11px] font-semibold text-slate-700 hover:border-slate-900 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
                >
                  {meta ? tr('Sửa ghi chú / nhãn', 'Edit Note / Tags') : tr('+ Thêm ghi chú nội bộ', '+ Add Internal Note')}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <AdminFollowUpsAndGroupOrdersPanel />
    </section>
  );
}

export function StaffUniformsPanel() {
  const { language, tr } = useI18n();
  const { uniformRequests, updateUniformRequestStatus } = useApp();
  const [busyId, setBusyId] = useState<string | null>(null);

  const transition = async (id: string, status: UniformRequestStatus) => {
    setBusyId(id);
    try {
      await updateUniformRequestStatus(id, status, 'Cập nhật từ Cổng Nhân Viên (/staff)');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-3">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <h1 className="flex items-center gap-2 font-display text-lg font-extrabold text-slate-900 dark:text-zinc-100">
          <Layers className="h-5 w-5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
          {tr('Đặt đồng phục & Đơn sỉ', 'Uniform & Wholesale Orders')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          {tr(
            'Xử lý yêu cầu báo giá và tiến độ đơn đặt đồng phục số lượng lớn.',
            'Handle bulk quote requests and track uniform production status.',
          )}
        </p>
      </div>
      {uniformRequests.map((req) => (
        <div key={req.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-mono text-sm font-bold text-[#1D4ED8] dark:text-blue-400">{req.requestCode}</p>
              <p className="font-semibold text-slate-900 dark:text-zinc-100">
                {req.customerName} ({req.organizationName || tr('Khách lẻ', 'Individual')}) · {req.customerPhone}
              </p>
              <p className="mt-1 text-slate-600 dark:text-zinc-300">
                {req.productName} · {tr('Màu', 'Color')} {req.color} · {tr('SL', 'Qty')}: <strong>{req.totalQty}</strong> · {tr('Dự kiến', 'Est.')}{' '}
                <strong className="font-mono tabular-nums">{formatVND(req.estimatedTotal)}</strong>
              </p>
              {req.note && <p className="mt-0.5 text-slate-500 dark:text-zinc-400">{tr('Ghi chú:', 'Note:')} {req.note}</p>}
            </div>
            <span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700 dark:bg-zinc-800 dark:text-zinc-200">
              {language === 'en' ? UNIFORM_STATUS_LABELS_EN[req.status] : UNIFORM_STATUS_LABELS[req.status]}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {req.status === 'pending' && (
              <button type="button" disabled={busyId === req.id} onClick={() => void transition(req.id, 'quoted')} className="h-8 rounded-lg bg-[#1D4ED8] px-3 font-bold text-white">
                {tr('Đánh dấu đã báo giá', 'Mark Quoted')}
              </button>
            )}
            {req.status === 'quoted' && (
              <button type="button" disabled={busyId === req.id} onClick={() => void transition(req.id, 'approved')} className="h-8 rounded-lg bg-indigo-600 px-3 font-bold text-white">
                {tr('Đã chốt đơn', 'Approve Order')}
              </button>
            )}
            {req.status === 'approved' && (
              <button type="button" disabled={busyId === req.id} onClick={() => void transition(req.id, 'completed')} className="h-8 rounded-lg bg-emerald-600 px-3 font-bold text-white">
                {tr('Hoàn tất', 'Complete')}
              </button>
            )}
            {req.status !== 'cancelled' && req.status !== 'completed' && (
              <button type="button" disabled={busyId === req.id} onClick={() => void transition(req.id, 'cancelled')} className="h-8 rounded-lg border border-rose-200 px-3 font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60">
                {tr('Hủy', 'Cancel')}
              </button>
            )}
          </div>
        </div>
      ))}
      {uniformRequests.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400">
          {tr('Chưa có yêu cầu đặt đồng phục hoặc sỉ nào.', 'No uniform or wholesale requests yet.')}
        </div>
      )}
    </section>
  );
}

export function StaffNotificationsPanel() {
  const { tr } = useI18n();
  const {
    adminOrders,
    shopInfo,
    restockAlerts,
    customerNotifications,
    notifyRestockAlerts,
    deleteRestockAlert,
    notify,
  } = useApp();

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <h1 className="flex items-center gap-2 font-display text-lg font-extrabold text-slate-900 dark:text-zinc-50">
          <BellRing className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
          {tr('Nhắc có hàng & Nhật ký ZNS/Email', 'Restock Alerts & Message Log')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          {tr(
            'Gửi thông báo nhắc hàng lại cho khách đang chờ và theo dõi lịch sử gửi tin.',
            'Notify waiting customers when items restock and review message logs.',
          )}
        </p>
      </div>

      <CustomerAutomationComposer
        brandName={shopInfo.brandName}
        orders={adminOrders}
        notify={notify}
      />

      <div className="space-y-2.5">
        {restockAlerts.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div>
              <p className="font-bold text-slate-900 dark:text-zinc-100">{a.productName} · {a.color} · Size {a.size}</p>
              <p className="text-slate-600 dark:text-zinc-400">{a.customerPhone || a.customerEmail} · {tr('Kênh:', 'Channel:')} {a.channel}</p>
            </div>
            <div className="flex items-center gap-2">
              {a.status === 'waiting' ? (
                <button
                  type="button"
                  onClick={() => void notifyRestockAlerts({ alertId: a.id, force: true })}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#1D4ED8] px-3 font-bold text-white"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr('Báo có hàng', 'Notify')}
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" /> {tr('Đã báo', 'Notified')}
                </span>
              )}
              <button
                type="button"
                onClick={() => void deleteRestockAlert(a.id)}
                className="h-8 rounded-lg border border-rose-200 px-2.5 font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60"
              >
                {tr('Xóa', 'Delete')}
              </button>
            </div>
          </div>
        ))}
        {restockAlerts.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400">
            {tr('Chưa có khách nào đăng ký chờ hàng.', 'No customers waiting for restock.')}
          </div>
        )}
      </div>

      {customerNotifications.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('Lịch sử gửi gần đây', 'Recent Sent History')} ({customerNotifications.length})
          </h2>
          <ul className="mt-2 divide-y divide-slate-100 text-xs dark:divide-zinc-800">
            {customerNotifications.slice(0, 20).map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <strong>{n.recipientName || n.recipientPhone || n.recipientEmail}</strong> · {n.subject}
                </span>
                <span className="font-mono text-[10px] text-slate-500 dark:text-zinc-400">{n.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function StaffReviewsPanel() {
  const { tr } = useI18n();
  const { adminReviews, adminProducts, toggleReviewVisibility, deleteReview } = useApp();
  return (
    <section className="space-y-3">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <h1 className="flex items-center gap-2 font-display text-lg font-extrabold text-slate-900 dark:text-zinc-50">
          <Star className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
          {tr('Đánh giá sản phẩm', 'Product Reviews')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          {tr('Ẩn/hiện hoặc xóa đánh giá vi phạm quy định cửa hàng.', 'Hide, show, or delete product reviews.')}
        </p>
      </div>
      {adminReviews.map((r) => {
        const prod = adminProducts.find((p) => p.id === r.productId);
        return (
          <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900 dark:text-zinc-100">
                  {r.userName} · {'★'.repeat(Math.max(1, Math.min(5, r.rating)))}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">{prod?.name || r.productId} · Size {r.sizePurchased}</p>
                <p className="mt-1.5 text-slate-700 dark:text-zinc-300">{r.comment}</p>
              </div>
              <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${r.visible ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-300'}`}>
                {r.visible ? tr('Đang hiện', 'Visible') : tr('Đã ẩn', 'Hidden')}
              </span>
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => void toggleReviewVisibility(r.id, !r.visible)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-3 text-[11px] font-semibold dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
              >
                {r.visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {r.visible ? tr('Ẩn đánh giá', 'Hide') : tr('Hiện đánh giá', 'Show')}
              </button>
              <button
                type="button"
                onClick={() => void deleteReview(r.id)}
                className="ml-auto h-8 rounded-lg border border-rose-200 px-3 text-[11px] font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60"
              >
                {tr('Xóa', 'Delete')}
              </button>
            </div>
          </div>
        );
      })}
      {adminReviews.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400">
          {tr('Chưa có đánh giá sản phẩm nào.', 'No product reviews yet.')}
        </div>
      )}
    </section>
  );
}

export function StaffAuditPanel() {
  const { tr } = useI18n();
  const { auditLogs } = useApp();
  return (
    <section className="space-y-3">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <h1 className="font-display text-lg font-extrabold text-slate-900 dark:text-zinc-100">{tr('Nhật ký quản trị', 'Admin Audit Log')}</h1>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          {tr('Lịch sử thao tác hệ thống được chủ sở hữu cấp quyền xem.', 'System activity log granted by the owner.')}
        </p>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:bg-zinc-800/70 dark:border-zinc-800 dark:text-zinc-300">
            <tr>
              <th className="px-4 py-3">{tr('Người thao tác', 'Actor')}</th>
              <th className="px-4 py-3">{tr('Hành động', 'Action')}</th>
              <th className="px-4 py-3">{tr('Đối tượng', 'Target')}</th>
              <th className="px-4 py-3">{tr('Chi tiết', 'Details')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
            {auditLogs.map((log) => (
              <tr key={log.id}>
                <td className="px-4 py-2.5 font-medium">{log.actorName || log.actorEmail}</td>
                <td className="px-4 py-2.5 font-mono text-[11px] text-[#1D4ED8] dark:text-blue-400">{log.action}</td>
                <td className="px-4 py-2.5 text-slate-600 dark:text-zinc-400">{log.targetType}</td>
                <td className="px-4 py-2.5 text-slate-700 dark:text-zinc-300">{log.summary}</td>
              </tr>
            ))}
            {auditLogs.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500 dark:text-zinc-400">
                  {tr('Chưa có bản ghi nhật ký nào.', 'No audit entries yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function StaffSupportPanel() {
  const { tr } = useI18n();
  const {
    storedChatRooms,
    chatThreads,
    chatMessages,
    activeChatRoom,
    joinChatRoom,
    sendChatMessage,
    profile,
    user,
  } = useApp();
  const [subTab, setSubTab] = useState<'chat' | 'quick'>('chat');
  const [replyText, setReplyText] = useState('');

  const threads = useMemo(() => {
    const map = new Map<string, { roomId: string; customerName: string; lastMessage: string; lastTimestamp: number }>();
    for (const r of storedChatRooms) map.set(r.roomId, r);
    for (const t of chatThreads) {
      const prev = map.get(t.roomId);
      if (!prev || t.lastTimestamp >= prev.lastTimestamp) map.set(t.roomId, t);
    }
    return Array.from(map.values()).sort((a, b) => b.lastTimestamp - a.lastTimestamp);
  }, [storedChatRooms, chatThreads]);

  const adminName = profile?.displayName || user?.displayName || user?.email || tr('CSKH', 'Support');

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="w-full min-w-0 flex-1">
          <h1 className="flex items-start gap-2 font-display text-lg font-extrabold text-slate-900 break-words dark:text-zinc-50">
            <Headphones className="mt-0.5 h-5 w-5 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
            <span className="min-w-0 flex-1">{tr('Hỗ trợ khách hàng & Tin nhắn nhanh', 'Customer Support & Quick Replies')}</span>
          </h1>
          <p className="text-xs text-slate-500 break-words dark:text-zinc-400">
            {tr('Phản hồi chat trực tiếp với khách và quản lý mẫu tin nhắn trả lời nhanh.', 'Reply to live chats and manage quick reply templates.')}
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs dark:border-zinc-800 dark:bg-zinc-800/70 dark:text-zinc-100">
          <button
            type="button"
            onClick={() => setSubTab('chat')}
            className={`rounded-md px-3 py-1 font-semibold ${subTab === 'chat' ? 'bg-white text-slate-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100' : 'text-slate-600 dark:text-zinc-400'}`}
          >
            {tr('Chat trực tiếp', 'Live Chat')} ({threads.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('quick')}
            className={`rounded-md px-3 py-1 font-semibold ${subTab === 'quick' ? 'bg-white text-slate-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100' : 'text-slate-600 dark:text-zinc-400'}`}
          >
            {tr('Mẫu tin nhanh', 'Quick Replies')}
          </button>
        </div>
      </div>

      {subTab === 'quick' ? (
        <AdminQuickRepliesTab />
      ) : (
        <div className="grid gap-3 md:grid-cols-[260px_minmax(0,1fr)]">
          <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-1.5 max-h-[520px] overflow-y-auto dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            {threads.map((t) => (
              <button
                key={t.roomId}
                type="button"
                onClick={() => joinChatRoom(t.roomId, 'admin', adminName)}
                className={`w-full rounded-xl p-2.5 text-left text-xs transition-colors ${
                  activeChatRoom === t.roomId ? 'bg-[#1D4ED8] text-white' : 'hover:bg-slate-100 text-slate-800 dark:text-zinc-200 dark:hover:bg-zinc-800'
                }`}
              >
                <p className="font-bold truncate">{t.customerName}</p>
                <p className={`truncate text-[11px] ${activeChatRoom === t.roomId ? 'text-blue-100' : 'text-slate-500 dark:text-zinc-400'}`}>
                  {t.lastMessage}
                </p>
              </button>
            ))}
            {threads.length === 0 && (
              <p className="p-4 text-center text-xs text-slate-500 dark:text-zinc-400">
                {tr('Chưa có cuộc trò chuyện nào.', 'No conversations yet.')}
              </p>
            )}
          </div>

          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 min-h-[360px] max-h-[520px] dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            {activeChatRoom ? (
              <>
                <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                  {chatMessages.map((m) => (
                    <div key={m.id} className={`flex ${m.senderRole === 'admin' ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[80%] rounded-xl px-3 py-2 text-xs ${
                          m.senderRole === 'admin' ? 'bg-[#1D4ED8] text-white' : 'bg-slate-100 text-slate-900 dark:bg-zinc-800 dark:text-zinc-100'
                        }`}
                      >
                        <p className="text-[10px] opacity-75">{m.senderName}</p>
                        <p>{m.text}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!replyText.trim()) return;
                    sendChatMessage(activeChatRoom, replyText.trim(), 'admin', adminName);
                    setReplyText('');
                  }}
                  className="mt-3 flex gap-2"
                >
                  <input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={tr('Nhập tin nhắn phản hồi...', 'Type a reply...')}
                    className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <button type="submit" className="h-9 rounded-lg bg-[#141413] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white">
                    {tr('Gửi', 'Send')}
                  </button>
                </form>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-xs text-slate-500 dark:text-zinc-400">
                {tr(
                  'Chọn một cuộc trò chuyện bên trái để bắt đầu hỗ trợ khách hàng.',
                  'Select a conversation on the left to start chatting.',
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
