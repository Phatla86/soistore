import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  Film,
  Flame,
  LayoutTemplate,
  Loader2,
  MessageSquare,
  Plus,
  Receipt,
  Send,
  FileBarChart2,
  Store,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import { formatVND } from '../utils/commerce';
import {
  DEFAULT_CMS_SETTINGS,
  buildProductsCsv,
  computeCohortMetrics,
  parseProductsCsv,
  type StoreCmsSettings,
  type StoreExtensionsPayload,
} from '../utils/features';
import type { SizeOption } from '../types';
import { computeUnifiedSlowStock } from '../utils/slowStock';

type ExtTab = 'cms' | 'preorders' | 'media_csv' | 'suppliers' | 'community' | 'gift_vat' | 'insights';

const EMPTY_EXT: StoreExtensionsPayload = {
  cms: DEFAULT_CMS_SETTINGS,
  productMedia: {},
  questions: [],
  articles: [],
  suppliers: [],
  purchaseOrders: [],
  posReceipts: [],
  giftCards: [],
  vatInvoices: [],
  redemptions: [],
  affiliates: {},
  payoutRequests: [],
  preOrderDrops: [],
  preOrderReservations: [],
  shiftKpis: [],
  reviewMeta: { helpfulByReview: {}, repliesByReview: {} },
  pushSubscribers: [],
};

const EXT_TABS: Array<{ id: ExtTab; label: string; labelEn: string; icon: typeof LayoutTemplate }> = [
  { id: 'cms', label: 'CMS Trang chủ', labelEn: 'Homepage CMS', icon: LayoutTemplate },
  { id: 'preorders', label: 'Pre-Order Drop', labelEn: 'Pre-Order Drop', icon: Flame },
  { id: 'media_csv', label: 'Ảnh/Video & CSV', labelEn: 'Media & CSV', icon: Film },
  { id: 'suppliers', label: 'NCC, PO & Tồn chậm', labelEn: 'Suppliers, PO & Slow Stock', icon: Truck },
  { id: 'community', label: 'Hỏi đáp Q&A', labelEn: 'Product Q&A', icon: MessageSquare },
  { id: 'gift_vat', label: 'Hóa đơn VAT', labelEn: 'VAT Invoices', icon: Receipt },
  { id: 'insights', label: 'Cohort, Phân tích & KPI', labelEn: 'Cohort, Insights & KPI', icon: BarChart3 },
];

export function AdminExtensionsPanel() {
  const {
    adminProducts,
    adminOrders,
    shopInfo,
    saveProduct,
    getAdminAuthHeaders,
    notify,
  } = useApp();
  const { language, tr } = useI18n();
  const brandDisplayName = shopInfo.brandName?.trim() || 'SỢI STORE';
  const [tab, setTab] = useState<ExtTab>('cms');
  const [data, setData] = useState<StoreExtensionsPayload>(EMPTY_EXT);
  const [loading, setLoading] = useState(true);
  const [mediaConfig, setMediaConfig] = useState<{ cloudinaryEnabled: boolean; cloudName: string | null }>({
    cloudinaryEnabled: false,
    cloudName: null,
  });

  // CMS state
  const [cmsDraft, setCmsDraft] = useState<StoreCmsSettings>(DEFAULT_CMS_SETTINGS);
  const [savingCms, setSavingCms] = useState(false);

  // Media / Video state
  const [selectedProdId, setSelectedProdId] = useState('');
  const [galleryText, setGalleryText] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [savingMedia, setSavingMedia] = useState(false);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);

  // Suppliers & PO state
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supSpecialty, setSupSpecialty] = useState('');
  const [poItemName, setPoItemName] = useState('');
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poQty, setPoQty] = useState('50');
  const [poUnitCost, setPoUnitCost] = useState('120000');

  // Community: Q&A
  const [qReplyDrafts, setQReplyDrafts] = useState<Record<string, string>>({});

  // Insights: Executive analysis + Shift KPI
  const [aiQuestion, setAiQuestion] = useState(() =>
    tr('Phân tích hiệu quả bán hàng và đề xuất hành động tuần này', 'Analyze sales performance and suggest actions for this week'),
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<{ answer: string; actions: string[] } | null>(null);
  const [aiError, setAiError] = useState('');
  const [kpiStaff, setKpiStaff] = useState('');
  const [kpiShift, setKpiShift] = useState<'morning' | 'afternoon' | 'evening'>('morning');
  const [kpiOrders, setKpiOrders] = useState('0');
  const [kpiRevenue, setKpiRevenue] = useState('0');
  const [kpiChats, setKpiChats] = useState('0');

  // Pre-order management drafts
  const [dropTitle, setDropTitle] = useState('');
  const [dropSubtitle, setDropSubtitle] = useState('');
  const [dropImageUrl, setDropImageUrl] = useState('');
  const [dropMaterial, setDropMaterial] = useState(() =>
    tr('100% Cotton Chải Kỹ 300GSM', '100% Combed Cotton 300GSM'),
  );
  const [dropFit, setDropFit] = useState('Boxy Drop Shoulder');
  const [dropColors, setDropColors] = useState(() =>
    tr('Than Khoáng, Kem Gạo', 'Mineral Charcoal, Rice Cream'),
  );
  const [dropPrice, setDropPrice] = useState('389000');
  const [dropDeposit, setDropDeposit] = useState('150000');
  const [dropShipDate, setDropShipDate] = useState(() =>
    tr('Sau 7 ngày mở bán', 'Ships 7 days after drop'),
  );
  const [dropQuotas, setDropQuotas] = useState<Record<SizeOption, string>>({
    S: '15',
    M: '30',
    L: '30',
    XL: '20',
    XXL: '10',
  });
  const [savingDrop, setSavingDrop] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const authHeaders = await getAdminAuthHeaders();
      const [extRes, cfgRes] = await Promise.all([
        fetch('/api/features/admin', { headers: authHeaders }),
        fetch('/api/media/config'),
      ]);
      if (extRes.ok) {
        const json = (await extRes.json()) as StoreExtensionsPayload;
        setData(json);
        setCmsDraft({ ...DEFAULT_CMS_SETTINGS, ...(json.cms || {}) });
      }
      if (cfgRes.ok) {
        const cfg = (await cfgRes.json()) as { cloudinaryEnabled: boolean; cloudName: string | null };
        setMediaConfig(cfg);
      }
    } catch {
      notify(tr('Không thể tải dữ liệu mở rộng từ máy chủ.', 'Could not load extensions data from server.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, notify, tr]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedProdId && adminProducts.length > 0) {
      setSelectedProdId(adminProducts[0].id);
    }
  }, [adminProducts, selectedProdId]);

  useEffect(() => {
    if (!selectedProdId) return;
    const entry = data.productMedia[selectedProdId];
    setGalleryText((entry?.gallery || []).join('\n'));
    setVideoUrl(entry?.videoUrl || '');
  }, [selectedProdId, data.productMedia]);

  const slowStockReport = useMemo(
    () => computeUnifiedSlowStock(adminProducts, adminOrders, { windowDays: 60 }),
    [adminProducts, adminOrders],
  );
  const deadStock = slowStockReport.slowItems;
  const cohort = useMemo(() => computeCohortMetrics(adminOrders), [adminOrders]);

  const handleSaveCms = async () => {
    setSavingCms(true);
    try {
      const authHeaders = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/cms', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(cmsDraft),
      });
      const json = (await resp.json().catch(() => ({}))) as { cms?: StoreCmsSettings; error?: string };
      if (!resp.ok || !json.cms) throw new Error(json.error || tr('Lỗi lưu CMS.', 'Failed to save CMS.'));
      setData((prev) => ({ ...prev, cms: json.cms! }));
      notify(tr('Đã cập nhật nội dung CMS trang chủ.', 'Homepage CMS updated.'), 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi lưu CMS.', 'Failed to save CMS.'), 'error');
    } finally {
      setSavingCms(false);
    }
  };

  const handleSaveMedia = async () => {
    if (!selectedProdId) return;
    setSavingMedia(true);
    try {
      const authHeaders = await getAdminAuthHeaders();
      const gallery = galleryText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const resp = await fetch(`/api/features/media/${encodeURIComponent(selectedProdId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          gallery,
          videoUrl: videoUrl.trim(),
          colorGalleries: data.productMedia[selectedProdId]?.colorGalleries || {},
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as { error?: string };
      if (!resp.ok) throw new Error(json.error || tr('Lỗi lưu media.', 'Failed to save media.'));
      notify(tr('Đã lưu gallery ảnh & video cho sản phẩm.', 'Saved product image gallery & video.'), 'success');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi lưu media.', 'Failed to save media.'), 'error');
    } finally {
      setSavingMedia(false);
    }
  };

  const handleExportProductsCsv = () => {
    const csv = buildProductsCsv(adminProducts);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `soi-store-products-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(tr('Đã xuất danh sách sản phẩm ra CSV.', 'Exported product catalog to CSV.'), 'success');
  };

  const handleImportProductsCsv = async (file: File | undefined) => {
    if (!file) return;
    setImportingCsv(true);
    try {
      const text = await file.text();
      const rows = parseProductsCsv(text);
      if (rows.length === 0) {
        notify(tr('Tệp CSV không có dòng sản phẩm hợp lệ.', 'CSV file has no valid product rows.'), 'error');
        return;
      }
      let okCount = 0;
      for (const r of rows) {
        if (!r.name) continue;
        const id = `tee-csv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        await saveProduct({
          id,
          sku: r.sku || 'SOI-CSV',
          name: r.name,
          category: r.category || 'unisex',
          price: r.price || 250000,
          costPrice: r.costPrice || 0,
          compareAtPrice: r.compareAtPrice || 0,
          fit: r.fit || 'Boxy Unisex',
          material: r.material || '100% Cotton 280GSM',
          stock: r.stock || 10,
          sizes: (r.sizes && r.sizes.length > 0 ? r.sizes : ['S', 'M', 'L', 'XL']) as SizeOption[],
          colors: r.colors && r.colors.length > 0 ? r.colors : [{ name: 'Đen', hex: '#141413' }],
          imageUrl: r.imageUrl || 'https://placehold.co/800x600/F3EFE7/141413?text=SOI+STORE',
          description: r.description || `Áo thun cotton chất lượng cao từ ${brandDisplayName}.`,
          featured: false,
          active: true,
        });
        okCount += 1;
      }
      notify(tr(`Đã nhập thành công ${okCount} sản phẩm từ CSV.`, `Imported ${okCount} products from CSV.`), 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi nhập CSV.', 'CSV import error.'), 'error');
    } finally {
      setImportingCsv(false);
      if (csvInputRef.current) csvInputRef.current.value = '';
    }
  };

  const handleAskAiInsights = async () => {
    if (!aiQuestion.trim()) return;
    setAiLoading(true);
    setAiError('');
    try {
      const validOrders = adminOrders.filter((o) => o.status !== 'cancelled');
      const totalRev = validOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
      const summary = [
        `Tổng số đơn: ${adminOrders.length} (hợp lệ: ${validOrders.length}, hủy: ${cohort.cancelledRatePct}%)`,
        `Tổng doanh thu: ${formatVND(totalRev)}, AOV: ${formatVND(cohort.averageOrderValue)}`,
        `Khách duy nhất: ${cohort.uniqueCustomers}, Khách quay lại: ${cohort.repeatCustomers} (${cohort.repeatRatePct}%)`,
        `Sản phẩm đang bán: ${adminProducts.length}, Tồn chậm >60 ngày: ${deadStock.length} mã`,
        `Hóa đơn POS tại quầy: ${data.posReceipts.length}, Câu hỏi chưa trả lời: ${data.questions.filter((q) => !q.answer).length}`,
        `Thuê bao Web Push: ${data.pushSubscribers.length}`,
      ].join('\n');
      const authHeaders = await getAdminAuthHeaders();
      const resp = await fetch('/api/ai/admin-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ question: aiQuestion.trim(), metricsSummary: summary }),
      });
      const json = (await resp.json().catch(() => ({}))) as { answer?: string; actions?: string[]; error?: string };
      if (!resp.ok || !json.answer) throw new Error(json.error || tr('Chưa nhận được kết quả phân tích.', 'No analysis result received.'));
      setAiResult({ answer: json.answer, actions: Array.isArray(json.actions) ? json.actions : [] });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : tr('Lỗi kết nối công cụ phân tích.', 'Connection error while running analysis.'));
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="w-full min-w-0 flex-1">
          <h2 className="font-display text-xl font-bold text-slate-900 break-words dark:text-zinc-100">
            {tr('Tính năng mở rộng & Vận hành', 'Extensions & Operations')}
          </h2>
          <p className="text-xs text-slate-500 break-words dark:text-zinc-400">
            {tr(
              'CMS trang chủ, Pre-Order Drop, Gallery/Video & CSV, NCC/PO & Tồn chậm, Hỏi đáp Q&A, Hóa đơn VAT, Cohort & Phân tích.',
              'Homepage CMS, Pre-Order Drops, Media/Video & CSV, Suppliers/PO & Slow Stock, Product Q&A, VAT Invoices, Cohort & Insights.',
            )}
          </p>
        </div>
        {mediaConfig.cloudinaryEnabled ? (
          <span className="self-start rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 sm:shrink-0 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-300">
            {tr(`Cloudinary sẵn sàng (${mediaConfig.cloudName})`, `Cloudinary ready (${mediaConfig.cloudName})`)}
          </span>
        ) : (
          <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-300">
            {tr('Ảnh CDN: chưa đặt CLOUDINARY_* (tùy chọn)', 'Image CDN: CLOUDINARY_* not set (optional)')}
          </span>
        )}
      </div>

      {/* Sub-navigation */}
      <div className="no-scrollbar flex flex-nowrap gap-2 overflow-x-auto border-b border-slate-200 pb-3 sm:flex-wrap dark:border-zinc-800">
        {EXT_TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'border-[#141413] bg-[#141413] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-600'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              {language === 'en' ? t.labelEn : t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16 text-xs text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          {tr('Đang tải dữ liệu mở rộng...', 'Loading extensions data...')}
        </div>
      ) : (
        <>
          {/* 1. CMS */}
          {tab === 'cms' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 md:col-span-2 dark:text-zinc-200">
                  <input
                    type="checkbox"
                    checked={cmsDraft.announcementEnabled}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, announcementEnabled: e.target.checked }))}
                    className="accent-[#1D4ED8]"
                  />
                  {tr('Bật thanh thông báo trên đỉnh trang (Announcement Bar)', 'Enable top Announcement Bar')}
                </label>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('Nội dung thanh thông báo', 'Announcement bar copy')}</label>
                  <input
                    value={cmsDraft.announcementText}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, announcementText: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('Nhãn nhỏ Hero (Badge)', 'Hero badge')}</label>
                  <input
                    value={cmsDraft.heroBadge}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, heroBadge: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('URL Ảnh Banner Hero (tùy chọn)', 'Hero banner image URL (optional)')}</label>
                  <input
                    value={cmsDraft.heroBannerUrl}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, heroBannerUrl: e.target.value }))}
                    placeholder="https://..."
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('Tiêu đề Hero', 'Hero title')}</label>
                  <input
                    value={cmsDraft.heroTitle}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, heroTitle: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('Từ khóa nhấn màu xanh', 'Blue accent keyword')}</label>
                  <input
                    value={cmsDraft.heroHighlight}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, heroHighlight: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('Mô tả phụ Hero', 'Hero subtitle')}</label>
                  <textarea
                    rows={2}
                    value={cmsDraft.heroSubtitle}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, heroSubtitle: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 grid grid-cols-1 gap-4 md:grid-cols-2 dark:border-zinc-800">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 md:col-span-2 dark:text-zinc-200">
                  <input
                    type="checkbox"
                    checked={cmsDraft.dropEnabled}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, dropEnabled: e.target.checked }))}
                    className="accent-[#1D4ED8]"
                  />
                  {tr('Bật đồng hồ đếm ngược Drop / Pre-order giới hạn', 'Enable limited Drop / Pre-order countdown')}
                </label>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('Tên đợt mở bán (Drop Title)', 'Drop title')}</label>
                  <input
                    value={cmsDraft.dropTitle}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, dropTitle: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('Thời điểm kết thúc (ISO)', 'End timestamp (ISO)')}</label>
                  <input
                    value={cmsDraft.dropEndsAt}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, dropEndsAt: e.target.value }))}
                    placeholder="2026-12-31T15:00:00.000Z"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('Mô tả đợt Drop', 'Drop description')}</label>
                  <input
                    value={cmsDraft.dropSubtitle}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, dropSubtitle: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-3 dark:border-zinc-800">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-zinc-200">
                    <input
                      type="checkbox"
                      checked={cmsDraft.pickupEnabled}
                      onChange={(e) => setCmsDraft((p) => ({ ...p, pickupEnabled: e.target.checked }))}
                      className="accent-[#1D4ED8]"
                    />
                    <Store className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" />
                    {tr('Bật nhận hàng tại cửa hàng (Click & Collect 0₫)', 'Enable in-store pickup (Click & Collect 0₫)')}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setCmsDraft((p) => ({
                        ...p,
                        pickupStores: [
                          ...p.pickupStores,
                          { id: `pickup-${Date.now().toString(36)}`, name: tr('Chi nhánh mới', 'New branch'), address: '', hours: '09:00 – 21:00', phone: '' },
                        ],
                      }))
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <Plus className="h-3.5 w-3.5" /> {tr('Thêm cửa hàng', 'Add store')}
                  </button>
                </div>
                {cmsDraft.pickupStores.map((st, idx) => (
                  <div key={st.id} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                    <input
                      value={st.name}
                      placeholder={tr('Tên shop', 'Store name')}
                      onChange={(e) =>
                        setCmsDraft((p) => {
                          const copy = [...p.pickupStores];
                          copy[idx] = { ...copy[idx], name: e.target.value };
                          return { ...p, pickupStores: copy };
                        })
                      }
                      className="h-9 rounded border border-slate-200 bg-white px-2.5 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                    />
                    <input
                      value={st.address}
                      placeholder={tr('Địa chỉ', 'Address')}
                      onChange={(e) =>
                        setCmsDraft((p) => {
                          const copy = [...p.pickupStores];
                          copy[idx] = { ...copy[idx], address: e.target.value };
                          return { ...p, pickupStores: copy };
                        })
                      }
                      className="h-9 rounded border border-slate-200 bg-white px-2.5 text-xs sm:col-span-2 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                    />
                    <div className="flex gap-1.5">
                      <input
                        value={st.hours}
                        placeholder={tr('Giờ mở cửa', 'Opening hours')}
                        onChange={(e) =>
                          setCmsDraft((p) => {
                            const copy = [...p.pickupStores];
                            copy[idx] = { ...copy[idx], hours: e.target.value };
                            return { ...p, pickupStores: copy };
                          })
                        }
                        className="h-9 flex-1 rounded border border-slate-200 bg-white px-2.5 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                      />
                      <button
                        type="button"
                        aria-label={tr('Xóa cửa hàng', 'Delete store')}
                        onClick={() =>
                          setCmsDraft((p) => ({
                            ...p,
                            pickupStores: p.pickupStores.filter((_, i) => i !== idx),
                          }))
                        }
                        className="h-9 w-9 shrink-0 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center dark:border-rose-500/35 dark:text-rose-400 dark:hover:bg-rose-950/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2.5 text-xs text-slate-700 dark:border-blue-500/30 dark:bg-blue-950/30 dark:text-zinc-200">
                <strong className="text-slate-900 dark:text-zinc-100">{tr('Logo & Giao diện mặc định:', 'Logo & Default Theme:')}</strong> {tr('Cấu hình chọn theme mặc định và bật/tắt quyền khách tự đổi giao diện đã được gộp tập trung tại mục', 'Default theme selection and customer theme-switcher controls are managed under')} <strong className="text-[#1D4ED8] dark:text-blue-400">{tr('Cài đặt shop → Logo & Giao diện mặc định', 'Shop Settings → Logo & Default Theme')}</strong>.
              </div>

              <button
                type="button"
                disabled={savingCms}
                onClick={() => void handleSaveCms()}
                className="h-10 rounded-lg bg-[#1D4ED8] px-5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {savingCms ? tr('Đang lưu...', 'Saving...') : tr('Lưu cấu hình CMS', 'Save CMS settings')}
              </button>
            </div>
          )}

          {/* 2. Media & CSV */}
          {tab === 'media_csv' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                  <Film className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
                  {tr('Gallery đa góc & Video sản phẩm', 'Multi-angle Gallery & Product Video')}
                </h3>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('Chọn sản phẩm', 'Select product')}</label>
                  <select
                    value={selectedProdId}
                    onChange={(e) => setSelectedProdId(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  >
                    {adminProducts.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('Danh sách URL ảnh góc chụp phụ (mỗi dòng 1 link)', 'Additional angle image URLs (one per line)')}</label>
                  <textarea
                    rows={4}
                    value={galleryText}
                    onChange={(e) => setGalleryText(e.target.value)}
                    placeholder="https://.../front.jpg&#10;https://.../back.jpg&#10;https://.../fabric-closeup.jpg"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('URL Video ngắn (MP4 / WebM)', 'Short Video URL (MP4 / WebM)')}</label>
                  <input
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://.../tee-reel.mp4"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingMedia}
                  onClick={() => void handleSaveMedia()}
                  className="h-10 rounded-lg bg-[#141413] px-5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white"
                >
                  {savingMedia ? tr('Đang lưu...', 'Saving...') : tr('Lưu Gallery & Video', 'Save Gallery & Video')}
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                  <FileSpreadsheet className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
                  {tr('Nhập / Xuất sản phẩm hàng loạt (CSV)', 'Bulk Product Import / Export (CSV)')}
                </h3>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                  {tr(`Xuất toàn bộ ${adminProducts.length} mẫu áo ra tệp Excel/CSV để chỉnh sửa giá, tồn kho hoặc chuẩn bị dữ liệu nhập mới hàng loạt.`, `Export all ${adminProducts.length} products to Excel/CSV to edit pricing, stock, or prepare bulk product imports.`)}
                </p>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleExportProductsCsv}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-900 hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500"
                  >
                    <Download className="h-4 w-4" />
                    {tr('Xuất CSV sản phẩm', 'Export products CSV')}
                  </button>
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => void handleImportProductsCsv(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    disabled={importingCsv}
                    onClick={() => csvInputRef.current?.click()}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                  >
                    <Upload className="h-4 w-4" />
                    {importingCsv ? tr('Đang nhập...', 'Importing...') : tr('Nhập CSV thêm mới', 'Import CSV')}
                  </button>
                </div>
                <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-600 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-300">
                  {tr('Cột hỗ trợ:', 'Supported columns:')} sku, name, category, price, costPrice, compareAtPrice, fit, material, stock, sizes (S|M|L), colors ({tr('Đen:#141413|Trắng:#FFFFFF', 'Black:#141413|White:#FFFFFF')}), imageUrl, description
                </p>
              </div>
            </div>
          )}



          {/* 4. Suppliers, PO & Dead Stock */}
          {tab === 'suppliers' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">{tr('Nhà cung cấp (NCC)', 'Suppliers')}</h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input value={supName} onChange={(e) => setSupName(e.target.value)} placeholder={tr('Tên xưởng / NCC *', 'Factory / Supplier name *')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
                    <input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} placeholder={tr('SĐT', 'Phone')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
                    <input value={supSpecialty} onChange={(e) => setSupSpecialty(e.target.value)} placeholder={tr('Chuyên môn vải/in', 'Fabric / Print specialty')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!supName.trim()) return;
                      try {
                        const authHeaders = await getAdminAuthHeaders();
                        const resp = await fetch('/api/features/suppliers', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json', ...authHeaders },
                          body: JSON.stringify({ name: supName, phone: supPhone, specialty: supSpecialty }),
                        });
                        if (!resp.ok) {
                          notify(tr('Không thể thêm nhà cung cấp.', 'Could not add supplier.'), 'error');
                          return;
                        }
                        setSupName('');
                        setSupPhone('');
                        setSupSpecialty('');
                        notify(tr('Đã thêm nhà cung cấp.', 'Supplier added.'), 'success');
                        await loadAll();
                      } catch {
                        notify(tr('Lỗi kết nối khi thêm nhà cung cấp.', 'Connection error adding supplier.'), 'error');
                      }
                    }}
                    className="h-9 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white"
                  >
                    {tr('Thêm nhà cung cấp', 'Add supplier')}
                  </button>
                  <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
                    {data.suppliers.map((s) => (
                      <li key={s.id} className="py-2 flex justify-between">
                        <span className="font-semibold text-slate-900 dark:text-zinc-100">{s.name}</span>
                        <span className="text-slate-500 dark:text-zinc-400">{s.phone} · {s.specialty}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">{tr('Đơn nhập hàng (PO)', 'Purchase Orders (PO)')}</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <input value={poItemName} onChange={(e) => setPoItemName(e.target.value)} placeholder={tr('Tên phôi / nguyên liệu *', 'Blank / Material name *')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs col-span-2 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
                    <select value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100">
                      <option value="">{tr('Chọn NCC (tùy chọn)', 'Select supplier (optional)')}</option>
                      {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                    <div className="flex gap-2">
                      <input type="number" value={poQty} onChange={(e) => setPoQty(e.target.value)} placeholder={tr('SL', 'Qty')} className="h-9 w-20 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100" />
                      <input type="number" value={poUnitCost} onChange={(e) => setPoUnitCost(e.target.value)} placeholder={tr('Giá vốn', 'Unit cost')} className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100" />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!poItemName.trim()) return;
                      try {
                        const authHeaders = await getAdminAuthHeaders();
                        const sup = data.suppliers.find((s) => s.id === poSupplierId);
                        const resp = await fetch('/api/features/purchase-orders', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json', ...authHeaders },
                          body: JSON.stringify({
                            itemName: poItemName,
                            supplierId: poSupplierId,
                            supplierName: sup?.name || tr('NCC lẻ', 'Ad-hoc supplier'),
                            quantity: Number(poQty) || 1,
                            unitCost: Number(poUnitCost) || 0,
                          }),
                        });
                        if (!resp.ok) {
                          notify(tr('Không thể tạo đơn nhập hàng (PO).', 'Could not create purchase order (PO).'), 'error');
                          return;
                        }
                        setPoItemName('');
                        notify(tr('Đã tạo đơn nhập hàng (PO).', 'Purchase order (PO) created.'), 'success');
                        await loadAll();
                      } catch {
                        notify(tr('Lỗi kết nối khi tạo đơn nhập hàng.', 'Connection error creating purchase order.'), 'error');
                      }
                    }}
                    className="h-9 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white"
                  >
                    {tr('Tạo đơn nhập PO', 'Create PO')}
                  </button>
                  <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
                    {data.purchaseOrders.map((po) => (
                      <li key={po.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div>
                          <span className="font-mono font-bold text-slate-900 dark:text-zinc-100">{po.poCode}</span> · {po.itemName} (×{po.quantity})
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400">{po.supplierName} · {formatVND(po.totalCost)}</p>
                        </div>
                        {po.status === 'ordered' ? (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const authHeaders = await getAdminAuthHeaders();
                                const resp = await fetch(`/api/features/purchase-orders/${po.id}`, {
                                  method: 'PATCH',
                                  headers: { 'Content-Type': 'application/json', ...authHeaders },
                                  body: JSON.stringify({ status: 'received' }),
                                });
                                if (!resp.ok) {
                                  notify(tr('Không thể cập nhật đơn nhập hàng.', 'Could not update purchase order.'), 'error');
                                  return;
                                }
                                await loadAll();
                              } catch {
                                notify(tr('Lỗi kết nối khi cập nhật đơn nhập hàng.', 'Connection error updating purchase order.'), 'error');
                              }
                            }}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-300"
                          >
                            {tr('Đánh dấu đã nhận', 'Mark received')}
                          </button>
                        ) : (
                          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">{po.status === 'received' ? tr('Đã nhập kho', 'Received') : tr('Đã hủy', 'Cancelled')}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <h3 className="min-w-0 flex-1 font-display text-base font-bold text-slate-900 break-words dark:text-zinc-100">
                    {tr(`Cảnh báo tồn kho chậm (>60 ngày) · ${deadStock.length} sản phẩm`, `Slow-moving stock alert (>60 days) · ${deadStock.length} products`)}
                  </h3>
                  <span className="self-start font-mono text-xs font-bold text-amber-800 sm:shrink-0 dark:text-amber-300">
                    {tr('Vốn đọng:', 'Tied capital:')} {formatVND(slowStockReport.slowStockCapital)}
                  </span>
                </div>
                {deadStock.length === 0 ? (
                  <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">{tr('Tốc độ luân chuyển kho tốt, chưa có mẫu tồn chậm.', 'Healthy inventory turnover, no slow-moving SKUs.')}</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[540px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                          <th className="py-2 pr-3">{tr('Sản phẩm', 'Product')}</th>
                          <th className="py-2 px-3">SKU</th>
                          <th className="py-2 px-3">{tr('Tồn kho', 'Stock')}</th>
                          <th className="py-2 px-3">{tr('Đã bán (60 ngày)', 'Sold (60d)')}</th>
                          <th className="py-2 px-3">{tr('Vốn đọng', 'Tied capital')}</th>
                          <th className="py-2 pl-3">{tr('Gợi ý xử lý', 'Suggested action')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                        {deadStock.map((row) => (
                          <tr key={row.productId}>
                            <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-zinc-100">{row.name}</td>
                            <td className="py-2 px-3 font-mono">{row.sku}</td>
                            <td className="py-2 px-3 font-mono">{row.stock}</td>
                            <td className="py-2 px-3 font-mono">{row.soldInWindow}</td>
                            <td className="py-2 px-3 font-mono text-amber-900 dark:text-amber-300">{formatVND(row.capitalTied)}</td>
                            <td className="py-2 pl-3 text-amber-800 font-medium dark:text-amber-400">{row.recommendedAction}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 5. Community: Q&A only (Reviews & Blog are in dedicated sidebar tabs) */}
          {tab === 'community' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-2.5 text-xs text-slate-700 dark:border-blue-500/30 dark:bg-blue-950/30 dark:text-zinc-200">
                {tr('Quản lý', 'Management for')} <strong>{tr('Đánh giá sản phẩm', 'Product Reviews')}</strong> {tr('và', 'and')} <strong>{tr('Tạp chí & Bài viết', 'Journal & Articles')}</strong> {tr('đã được tách riêng ngoài thanh menu bên trái để tránh trùng lặp.', 'has been separated into dedicated sidebar tabs to avoid duplication.')}
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                  {tr('Hỏi đáp sản phẩm (Q&A)', 'Product Q&A')} · {data.questions.length}
                </h3>
                {data.questions.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-zinc-400">{tr('Chưa có câu hỏi nào từ khách hàng.', 'No customer questions yet.')}</p>
                ) : (
                  <ul className="space-y-3 text-xs">
                    {data.questions.map((q) => (
                      <li key={q.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-zinc-100">{q.productName} · {q.authorName}</p>
                            <p className="mt-0.5 text-slate-700 dark:text-zinc-300">{q.question}</p>
                          </div>
                          <button
                            type="button"
                            aria-label={tr('Xóa câu hỏi', 'Delete question')}
                            onClick={async () => {
                              try {
                                const authHeaders = await getAdminAuthHeaders();
                                const resp = await fetch(`/api/features/questions/${q.id}`, {
                                  method: 'DELETE',
                                  headers: authHeaders,
                                });
                                if (!resp.ok) {
                                  notify(tr('Không thể xóa câu hỏi.', 'Could not delete question.'), 'error');
                                  return;
                                }
                                await loadAll();
                              } catch {
                                notify(tr('Lỗi kết nối khi xóa câu hỏi.', 'Connection error deleting question.'), 'error');
                              }
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 dark:border-rose-500/35 dark:bg-zinc-900 dark:text-rose-400 dark:hover:bg-rose-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {q.answer ? (
                          <p className="rounded bg-white px-2.5 py-1.5 text-emerald-800 dark:bg-zinc-900 dark:text-emerald-400">
                            <strong>{tr('Shop đã trả lời:', 'Shop replied:')}</strong> {q.answer}
                          </p>
                        ) : (
                          <div className="flex gap-2">
                            <input
                              value={qReplyDrafts[q.id] || ''}
                              onChange={(e) => setQReplyDrafts((p) => ({ ...p, [q.id]: e.target.value }))}
                              placeholder={tr('Nhập câu trả lời...', 'Enter your reply...')}
                              className="h-9 flex-1 rounded border border-slate-200 bg-white px-2.5 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const answer = (qReplyDrafts[q.id] || '').trim();
                                if (!answer) return;
                                try {
                                  const authHeaders = await getAdminAuthHeaders();
                                  const resp = await fetch(`/api/features/questions/${q.id}/reply`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json', ...authHeaders },
                                    body: JSON.stringify({ answer, answeredBy: brandDisplayName }),
                                  });
                                  if (!resp.ok) {
                                    notify(tr('Không thể gửi câu trả lời.', 'Could not send reply.'), 'error');
                                    return;
                                  }
                                  notify(tr('Đã trả lời câu hỏi.', 'Reply sent.'), 'success');
                                  await loadAll();
                                } catch {
                                  notify(tr('Lỗi kết nối khi trả lời câu hỏi.', 'Connection error sending reply.'), 'error');
                                }
                              }}
                              className="inline-flex h-9 items-center gap-1 rounded bg-[#1D4ED8] px-3 text-xs font-semibold text-white"
                            >
                              <Send className="h-3 w-3" /> {tr('Gửi', 'Send')}
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* 6. VAT Invoices only (Gift Cards live in dedicated AdminGiftCardsTab) */}
          {tab === 'gift_vat' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-2.5 text-xs text-slate-700 dark:border-blue-500/30 dark:bg-blue-950/30 dark:text-zinc-200">
                {tr('Phát hành & tra cứu', 'Issuing & tracking')} <strong>{tr('Thẻ quà tặng (E-Gift Card)', 'E-Gift Cards')}</strong> {tr('được quản lý tập trung tại mục', 'is managed under')} <strong>{tr('Thẻ quà tặng', 'Gift Cards')}</strong> {tr('ngoài thanh menu bên trái.', 'in the left sidebar.')}
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                  <Receipt className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
                  {tr(`Yêu cầu xuất hóa đơn VAT (${data.vatInvoices.length})`, `VAT invoice requests (${data.vatInvoices.length})`)}
                </h3>
                {data.vatInvoices.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-zinc-400">{tr('Chưa có yêu cầu xuất hóa đơn đỏ nào.', 'No VAT invoice requests yet.')}</p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
                    {data.vatInvoices.map((v) => (
                      <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-zinc-100">{v.orderCode} · {v.companyName}</p>
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('MST:', 'Tax ID:')} {v.taxCode} · {v.invoiceEmail} · {formatVND(v.amount)}</p>
                        </div>
                        {v.status === 'pending' ? (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const authHeaders = await getAdminAuthHeaders();
                                const resp = await fetch(`/api/features/vat-invoices/${v.id}`, {
                                  method: 'PATCH',
                                  headers: authHeaders,
                                });
                                if (!resp.ok) {
                                  notify(tr('Không thể cập nhật trạng thái hóa đơn VAT.', 'Could not update VAT invoice status.'), 'error');
                                  return;
                                }
                                notify(tr('Đã đánh dấu đã xuất hóa đơn VAT.', 'Marked VAT invoice as issued.'), 'success');
                                await loadAll();
                              } catch {
                                notify(tr('Lỗi kết nối khi cập nhật hóa đơn VAT.', 'Connection error updating VAT invoice.'), 'error');
                              }
                            }}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-300"
                          >
                            {tr('Đánh dấu đã xuất', 'Mark issued')}
                          </button>
                        ) : (
                          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">{tr('Đã xuất', 'Issued')}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* 7. Cohort Analytics, Executive Analysis & Shift KPIs */}
          {tab === 'insights' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('Khách duy nhất', 'Unique customers')}</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-slate-900 dark:text-zinc-100">{cohort.uniqueCustomers}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('Khách quay lại', 'Returning customers')}</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-[#1D4ED8] dark:text-blue-400">{cohort.repeatCustomers} ({cohort.repeatRatePct}%)</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('Giá trị đơn TB (AOV)', 'Avg order value (AOV)')}</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-slate-900 dark:text-zinc-100">{formatVND(cohort.averageOrderValue)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('Tỷ lệ hủy đơn', 'Cancellation rate')}</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-amber-700 dark:text-amber-400">{cohort.cancelledRatePct}%</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('Đăng ký Web Push', 'Web Push subscribers')}</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-emerald-700 dark:text-emerald-400">{data.pushSubscribers.length}</p>
                </div>
              </div>

              <div className="rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF]/60 p-5 space-y-3 dark:border-blue-500/30 dark:bg-blue-950/30">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#1D4ED8] dark:text-blue-300">
                  <FileBarChart2 className="h-4 w-4" />
                  {tr('Phân tích Báo cáo Quản trị', 'Executive Report Analysis')}
                </h3>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void handleAskAiInsights()}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                  >
                    {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileBarChart2 className="h-3.5 w-3.5" />}
                    {aiLoading ? tr('Đang phân tích...', 'Analyzing...') : tr('Phân tích số liệu', 'Analyze data')}
                  </button>
                </div>
                {aiError && <p className="text-xs text-rose-600 dark:text-rose-400">{aiError}</p>}
                {aiResult && (
                  <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs space-y-2 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                    <p className="leading-relaxed text-slate-800 dark:text-zinc-200">{aiResult.answer}</p>
                    {aiResult.actions.length > 0 && (
                      <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-zinc-300">
                        {aiResult.actions.map((act, i) => <li key={i}>{act}</li>)}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">{tr('KPI ca trực nhân viên', 'Staff shift KPIs')}</h3>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <input value={kpiStaff} onChange={(e) => setKpiStaff(e.target.value)} placeholder={tr('Tên NV *', 'Staff name *')} className="h-9 rounded border border-slate-200 bg-white px-2 text-xs sm:col-span-2 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
                    <select value={kpiShift} onChange={(e) => setKpiShift(e.target.value as 'morning' | 'afternoon' | 'evening')} className="h-9 rounded border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100">
                      <option value="morning">{tr('Ca sáng', 'Morning shift')}</option>
                      <option value="afternoon">{tr('Ca chiều', 'Afternoon shift')}</option>
                      <option value="evening">{tr('Ca tối', 'Evening shift')}</option>
                    </select>
                    <input type="number" value={kpiOrders} onChange={(e) => setKpiOrders(e.target.value)} placeholder={tr('Số đơn', 'Orders')} className="h-9 rounded border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100" />
                    <input type="number" value={kpiChats} onChange={(e) => setKpiChats(e.target.value)} placeholder={tr('Số chat', 'Chats')} className="h-9 rounded border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100" />
                  </div>
                  <div className="flex gap-2">
                    <input type="number" value={kpiRevenue} onChange={(e) => setKpiRevenue(e.target.value)} placeholder={tr('Doanh thu chốt (₫)', 'Closed revenue (₫)')} className="h-9 flex-1 rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!kpiStaff.trim()) return;
                        try {
                          const authHeaders = await getAdminAuthHeaders();
                          const resp = await fetch('/api/features/shift-kpis', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', ...authHeaders },
                            body: JSON.stringify({
                              staffName: kpiStaff,
                              shift: kpiShift,
                              ordersHandled: Number(kpiOrders) || 0,
                              revenueClosed: Number(kpiRevenue) || 0,
                              chatsAnswered: Number(kpiChats) || 0,
                            }),
                          });
                          if (!resp.ok) {
                            notify(tr('Không thể ghi nhận KPI ca trực.', 'Could not record shift KPI.'), 'error');
                            return;
                          }
                          setKpiStaff('');
                          notify(tr('Đã ghi nhận KPI ca trực.', 'Shift KPI recorded.'), 'success');
                          await loadAll();
                        } catch {
                          notify(tr('Lỗi kết nối khi ghi KPI.', 'Connection error saving KPI.'), 'error');
                        }
                      }}
                      className="h-9 rounded bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white"
                    >
                      {tr('Ghi KPI', 'Log KPI')}
                    </button>
                  </div>
                  <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
                    {data.shiftKpis.slice(0, 8).map((k) => (
                      <li key={k.id} className="flex justify-between py-2">
                        <span><strong>{k.staffName}</strong> ({k.shift} · {k.date})</span>
                        <span className="font-mono">{k.ordersHandled} {tr('đơn', 'orders')} · {k.chatsAnswered} {tr('chat', 'chats')} · {formatVND(k.revenueClosed)}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">{tr('Thống kê lượt click Affiliate (?ref= / ?aff=)', 'Affiliate click tracking (?ref= / ?aff=)')}</h3>
                  {Object.keys(data.affiliates).length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-zinc-400">{tr('Chưa ghi nhận lượt nhấp qua liên kết giới thiệu nào.', 'No referral link clicks recorded yet.')}</p>
                  ) : (
                    <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
                      {Object.values(data.affiliates).map((af) => (
                        <li key={af.code} className="flex items-center justify-between py-2">
                          <span className="font-mono font-bold text-[#1D4ED8] dark:text-blue-400">{af.code}</span>
                          <span className="font-mono">{af.clicks} {tr('lượt click', 'clicks')} · {af.orders} {tr('đơn', 'orders')}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 9. Pre-Order Drops & Reservations */}
          {tab === 'preorders' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                    <Flame className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
                    {tr('Tạo đợt Pre-Order Drop mới', 'Create new Pre-Order Drop')}
                  </h3>
                  <input
                    value={dropTitle}
                    onChange={(e) => setDropTitle(e.target.value)}
                    placeholder={tr('Tên đợt Drop (VD: Boxy Waffle 320GSM Đợt 05) *', 'Drop title (e.g. Boxy Waffle 320GSM Batch 05) *')}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <input
                    value={dropSubtitle}
                    onChange={(e) => setDropSubtitle(e.target.value)}
                    placeholder={tr('Mô tả ngắn đợt mở bán', 'Short drop description')}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <input
                    value={dropImageUrl}
                    onChange={(e) => setDropImageUrl(e.target.value)}
                    placeholder={tr('URL ảnh mẫu Drop (để trống dùng ảnh mặc định)', 'Drop image URL (leave blank for default)')}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input value={dropMaterial} onChange={(e) => setDropMaterial(e.target.value)} placeholder={tr('Chất liệu', 'Material')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100" />
                    <input value={dropFit} onChange={(e) => setDropFit(e.target.value)} placeholder={tr('Phom áo', 'Fit')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100" />
                    <input type="number" value={dropPrice} onChange={(e) => setDropPrice(e.target.value)} placeholder={tr('Giá bán (₫)', 'Retail price (₫)')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100" />
                    <input type="number" value={dropDeposit} onChange={(e) => setDropDeposit(e.target.value)} placeholder={tr('Tiền cọc/áo (₫)', 'Deposit/item (₫)')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100" />
                    <input value={dropColors} onChange={(e) => setDropColors(e.target.value)} placeholder={tr('Màu sắc (cách dấu phẩy)', 'Colors (comma-separated)')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100" />
                    <input value={dropShipDate} onChange={(e) => setDropShipDate(e.target.value)} placeholder={tr('Dự kiến giao', 'Est. ship date')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100" />
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">{tr('Giới hạn suất từng size', 'Slot quota per size')}</p>
                    <div className="grid grid-cols-5 gap-1.5">
                      {(['S', 'M', 'L', 'XL', 'XXL'] as SizeOption[]).map((sz) => (
                        <div key={sz} className="text-center">
                          <span className="block font-mono text-[10px] font-bold text-slate-600 dark:text-zinc-400">{sz}</span>
                          <input
                            type="number"
                            min={0}
                            value={dropQuotas[sz]}
                            onChange={(e) => setDropQuotas((p) => ({ ...p, [sz]: e.target.value }))}
                            className="mt-0.5 h-8 w-full rounded border border-slate-200 bg-white text-center font-mono text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={savingDrop}
                    onClick={async () => {
                      if (!dropTitle.trim()) {
                        notify(tr('Vui lòng nhập tên đợt Drop.', 'Please enter a Drop title.'), 'error');
                        return;
                      }
                      setSavingDrop(true);
                      try {
                        const authHeaders = await getAdminAuthHeaders();
                        const resp = await fetch('/api/features/drops', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json', ...authHeaders },
                          body: JSON.stringify({
                            title: dropTitle.trim(),
                            subtitle: dropSubtitle.trim(),
                            imageUrl: dropImageUrl.trim(),
                            material: dropMaterial.trim(),
                            fit: dropFit.trim(),
                            colors: dropColors,
                            retailPrice: Number(dropPrice) || 389000,
                            depositAmount: Number(dropDeposit) || 150000,
                            estimatedShipDate: dropShipDate.trim(),
                            sizeQuotas: {
                              S: Number(dropQuotas.S) || 0,
                              M: Number(dropQuotas.M) || 0,
                              L: Number(dropQuotas.L) || 0,
                              XL: Number(dropQuotas.XL) || 0,
                              XXL: Number(dropQuotas.XXL) || 0,
                            },
                          }),
                        });
                        if (!resp.ok) {
                          const j = (await resp.json().catch(() => ({}))) as { error?: string };
                          throw new Error(j.error || tr('Không thể tạo Drop.', 'Could not create Drop.'));
                        }
                        setDropTitle('');
                        setDropSubtitle('');
                        setDropImageUrl('');
                        notify(tr('Đã mở đợt Pre-Order Drop mới trên trang chủ!', 'New Pre-Order Drop published on homepage!'), 'success');
                        await loadAll();
                      } catch (err) {
                        notify(err instanceof Error ? err.message : tr('Lỗi tạo Drop.', 'Error creating Drop.'), 'error');
                      } finally {
                        setSavingDrop(false);
                      }
                    }}
                    className="h-10 w-full rounded-lg bg-[#1D4ED8] text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                  >
                    {savingDrop ? tr('Đang tạo...', 'Creating...') : tr('Mở bán Pre-Order Drop', 'Launch Pre-Order Drop')}
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-7 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                    {tr('Các đợt Pre-Order Drop', 'Pre-Order Drops')} ({(data.preOrderDrops || []).length})
                  </h3>
                  {(data.preOrderDrops || []).length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-zinc-400">{tr('Chưa có đợt Pre-Order Drop nào.', 'No Pre-Order Drops yet.')}</p>
                  ) : (
                    <ul className="space-y-3 text-xs">
                      {(data.preOrderDrops || []).map((dr) => (
                        <li key={dr.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-slate-900 dark:text-zinc-100">{dr.title}</p>
                              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                                {tr('Giá:', 'Price:')} <strong className="font-mono">{formatVND(dr.retailPrice)}</strong> · {tr('Cọc:', 'Deposit:')} <strong className="font-mono">{formatVND(dr.depositAmount)}</strong> · {tr('Giao:', 'Ship:')} {dr.estimatedShipDate}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={async () => {
                                  const authHeaders = await getAdminAuthHeaders();
                                  const resp = await fetch(`/api/features/drops/${dr.id}`, {
                                    method: 'PATCH',
                                    headers: { 'Content-Type': 'application/json', ...authHeaders },
                                    body: JSON.stringify({ active: !dr.active }),
                                  });
                                  if (resp.ok) await loadAll();
                                }}
                                className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                                  dr.active
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-300'
                                    : 'border-slate-300 bg-white text-slate-600 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-300'
                                }`}
                              >
                                {dr.active ? tr('Đang mở', 'Open') : tr('Đang ẩn', 'Hidden')}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const authHeaders = await getAdminAuthHeaders();
                                  const resp = await fetch(`/api/features/drops/${dr.id}`, {
                                    method: 'DELETE',
                                    headers: authHeaders,
                                  });
                                  if (resp.ok) {
                                    notify(tr('Đã xóa đợt Pre-Order Drop.', 'Pre-Order Drop deleted.'), 'info');
                                    await loadAll();
                                  }
                                }}
                                aria-label={tr('Xóa Drop', 'Delete Drop')}
                                className="rounded border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50 dark:border-rose-500/35 dark:bg-zinc-900 dark:text-rose-400 dark:hover:bg-rose-950/50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                            {(['S', 'M', 'L', 'XL', 'XXL'] as SizeOption[]).map((sz) => (
                              <span key={sz} className="rounded border border-slate-200 bg-white px-2 py-0.5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-200">
                                {sz}: {dr.sizeReserved?.[sz] || 0}/{dr.sizeQuotas?.[sz] || 0}
                              </span>
                            ))}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                  {tr('Phiếu giữ chỗ & Đặt cọc Pre-Order', 'Pre-Order Reservations & Deposits')} ({(data.preOrderReservations || []).length})
                </h3>
                {(data.preOrderReservations || []).length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-zinc-400">{tr('Chưa có khách nào đặt giữ size Pre-Order.', 'No customer Pre-Order reservations yet.')}</p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
                    {(data.preOrderReservations || []).map((resv) => (
                      <li key={resv.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-zinc-100">
                            <span className="font-mono text-[#1D4ED8] dark:text-blue-400">{resv.reservationCode}</span> · {resv.customerName} ({resv.customerPhone})
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                            {resv.dropTitle} · {tr('Màu', 'Color')} {resv.color} · Size <strong>{resv.size}</strong> ×{resv.quantity} ·{' '}
                            {resv.paymentMethod === 'hold_cod' ? tr('Giữ COD 0₫', 'COD hold 0₫') : `${tr('Cọc', 'Deposit')} ${formatVND(resv.depositTotal)}`}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-800 dark:bg-zinc-800 dark:text-zinc-200">
                            {resv.status === 'deposit_paid'
                              ? tr('Đã nhận cọc', 'Deposit paid')
                              : resv.status === 'fulfilled'
                                ? tr('Đã giao hàng', 'Fulfilled')
                                : resv.status === 'cancelled'
                                  ? tr('Đã hủy', 'Cancelled')
                                  : tr('Đang giữ chỗ', 'Reserved')}
                          </span>
                          {resv.status === 'reserved' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const authHeaders = await getAdminAuthHeaders();
                                const resp = await fetch(`/api/features/pre-orders/${resv.id}`, {
                                  method: 'PATCH',
                                  headers: { 'Content-Type': 'application/json', ...authHeaders },
                                  body: JSON.stringify({ status: 'deposit_paid' }),
                                });
                                if (resp.ok) await loadAll();
                              }}
                              className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] dark:border-blue-500/35 dark:bg-blue-950/40 dark:text-blue-300"
                            >
                              {tr('Xác nhận cọc', 'Confirm deposit')}
                            </button>
                          )}
                          {(resv.status === 'reserved' || resv.status === 'deposit_paid') && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  const authHeaders = await getAdminAuthHeaders();
                                  const resp = await fetch(`/api/features/pre-orders/${resv.id}`, {
                                    method: 'PATCH',
                                    headers: { 'Content-Type': 'application/json', ...authHeaders },
                                    body: JSON.stringify({ status: 'fulfilled' }),
                                  });
                                  if (resp.ok) await loadAll();
                                }}
                                className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-300"
                              >
                                {tr('Đã giao', 'Mark fulfilled')}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const authHeaders = await getAdminAuthHeaders();
                                  const resp = await fetch(`/api/features/pre-orders/${resv.id}`, {
                                    method: 'PATCH',
                                    headers: { 'Content-Type': 'application/json', ...authHeaders },
                                    body: JSON.stringify({ status: 'cancelled' }),
                                  });
                                  if (resp.ok) await loadAll();
                                }}
                                className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/40 dark:text-rose-300"
                              >
                                {tr('Hủy & trả suất', 'Cancel & release')}
                              </button>
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
