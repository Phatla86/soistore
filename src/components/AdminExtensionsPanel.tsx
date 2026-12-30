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
  Sparkles,
  Store,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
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

const EXT_TABS: Array<{ id: ExtTab; label: string; icon: typeof LayoutTemplate }> = [
  { id: 'cms', label: 'CMS Trang chủ', icon: LayoutTemplate },
  { id: 'preorders', label: 'Pre-Order Drop', icon: Flame },
  { id: 'media_csv', label: 'Ảnh/Video & CSV', icon: Film },
  { id: 'suppliers', label: 'NCC, PO & Tồn chậm', icon: Truck },
  { id: 'community', label: 'Hỏi đáp Q&A', icon: MessageSquare },
  { id: 'gift_vat', label: 'Hóa đơn VAT', icon: Receipt },
  { id: 'insights', label: 'Cohort, AI & KPI', icon: BarChart3 },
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

  // Insights: AI report + Shift KPI
  const [aiQuestion, setAiQuestion] = useState('Phân tích hiệu quả bán hàng và đề xuất hành động tuần này');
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
  const [dropMaterial, setDropMaterial] = useState('100% Cotton Chải Kỹ 300GSM');
  const [dropFit, setDropFit] = useState('Boxy Drop Shoulder');
  const [dropColors, setDropColors] = useState('Than Khoáng, Kem Gạo');
  const [dropPrice, setDropPrice] = useState('389000');
  const [dropDeposit, setDropDeposit] = useState('150000');
  const [dropShipDate, setDropShipDate] = useState('Sau 7 ngày mở bán');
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
      notify('Không thể tải dữ liệu mở rộng từ máy chủ.', 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, notify]);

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
      if (!resp.ok || !json.cms) throw new Error(json.error || 'Lỗi lưu CMS.');
      setData((prev) => ({ ...prev, cms: json.cms! }));
      notify('Đã cập nhật nội dung CMS trang chủ.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi lưu CMS.', 'error');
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
      if (!resp.ok) throw new Error(json.error || 'Lỗi lưu media.');
      notify('Đã lưu gallery ảnh & video cho sản phẩm.', 'success');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi lưu media.', 'error');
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
    notify('Đã xuất danh sách sản phẩm ra CSV.', 'success');
  };

  const handleImportProductsCsv = async (file: File | undefined) => {
    if (!file) return;
    setImportingCsv(true);
    try {
      const text = await file.text();
      const rows = parseProductsCsv(text);
      if (rows.length === 0) {
        notify('Tệp CSV không có dòng sản phẩm hợp lệ.', 'error');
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
      notify(`Đã nhập thành công ${okCount} sản phẩm từ CSV.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi nhập CSV.', 'error');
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
      const resp = await fetch('/api/ai/admin-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: aiQuestion.trim(), metricsSummary: summary }),
      });
      const json = (await resp.json().catch(() => ({}))) as { answer?: string; actions?: string[]; error?: string };
      if (!resp.ok || !json.answer) throw new Error(json.error || 'AI chưa phản hồi.');
      setAiResult({ answer: json.answer, actions: Array.isArray(json.actions) ? json.actions : [] });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Lỗi gọi trợ lý AI.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="w-full min-w-0 flex-1">
          <h2 className="font-display text-xl font-bold text-slate-900 break-words">Tính năng mở rộng &amp; Vận hành</h2>
          <p className="text-xs text-slate-500 break-words">
            CMS trang chủ, Pre-Order Drop, Gallery/Video &amp; CSV, NCC/PO &amp; Tồn chậm, Hỏi đáp Q&amp;A, Hóa đơn VAT, Cohort &amp; AI.
          </p>
        </div>
        {mediaConfig.cloudinaryEnabled ? (
          <span className="self-start rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 sm:shrink-0">
            Cloudinary sẵn sàng ({mediaConfig.cloudName})
          </span>
        ) : (
          <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-800">
            Ảnh CDN: chưa đặt CLOUDINARY_* (tùy chọn)
          </span>
        )}
      </div>

      {/* Sub-navigation */}
      <div className="no-scrollbar flex flex-nowrap gap-2 overflow-x-auto border-b border-slate-200 pb-3 sm:flex-wrap">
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
                  ? 'border-[#141413] bg-[#141413] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16 text-xs text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Đang tải dữ liệu mở rộng...
        </div>
      ) : (
        <>
          {/* 1. CMS */}
          {tab === 'cms' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 md:col-span-2">
                  <input
                    type="checkbox"
                    checked={cmsDraft.announcementEnabled}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, announcementEnabled: e.target.checked }))}
                    className="accent-[#1D4ED8]"
                  />
                  Bật thanh thông báo trên đỉnh trang (Announcement Bar)
                </label>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">Nội dung thanh thông báo</label>
                  <input
                    value={cmsDraft.announcementText}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, announcementText: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Nhãn nhỏ Hero (Badge)</label>
                  <input
                    value={cmsDraft.heroBadge}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, heroBadge: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">URL Ảnh Banner Hero (tùy chọn)</label>
                  <input
                    value={cmsDraft.heroBannerUrl}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, heroBannerUrl: e.target.value }))}
                    placeholder="https://..."
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Tiêu đề Hero</label>
                  <input
                    value={cmsDraft.heroTitle}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, heroTitle: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Từ khóa nhấn màu xanh</label>
                  <input
                    value={cmsDraft.heroHighlight}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, heroHighlight: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">Mô tả phụ Hero</label>
                  <textarea
                    rows={2}
                    value={cmsDraft.heroSubtitle}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, heroSubtitle: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 md:col-span-2">
                  <input
                    type="checkbox"
                    checked={cmsDraft.dropEnabled}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, dropEnabled: e.target.checked }))}
                    className="accent-[#1D4ED8]"
                  />
                  Bật đồng hồ đếm ngược Drop / Pre-order giới hạn
                </label>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Tên đợt mở bán (Drop Title)</label>
                  <input
                    value={cmsDraft.dropTitle}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, dropTitle: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Thời điểm kết thúc (ISO)</label>
                  <input
                    value={cmsDraft.dropEndsAt}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, dropEndsAt: e.target.value }))}
                    placeholder="2026-12-31T15:00:00.000Z"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">Mô tả đợt Drop</label>
                  <input
                    value={cmsDraft.dropSubtitle}
                    onChange={(e) => setCmsDraft((p) => ({ ...p, dropSubtitle: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={cmsDraft.pickupEnabled}
                      onChange={(e) => setCmsDraft((p) => ({ ...p, pickupEnabled: e.target.checked }))}
                      className="accent-[#1D4ED8]"
                    />
                    <Store className="h-3.5 w-3.5 text-[#1D4ED8]" />
                    Bật nhận hàng tại cửa hàng (Click &amp; Collect 0₫)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setCmsDraft((p) => ({
                        ...p,
                        pickupStores: [
                          ...p.pickupStores,
                          { id: `pickup-${Date.now().toString(36)}`, name: 'Chi nhánh mới', address: '', hours: '09:00 – 21:00', phone: '' },
                        ],
                      }))
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" /> Thêm cửa hàng
                  </button>
                </div>
                {cmsDraft.pickupStores.map((st, idx) => (
                  <div key={st.id} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
                    <input
                      value={st.name}
                      placeholder="Tên shop"
                      onChange={(e) =>
                        setCmsDraft((p) => {
                          const copy = [...p.pickupStores];
                          copy[idx] = { ...copy[idx], name: e.target.value };
                          return { ...p, pickupStores: copy };
                        })
                      }
                      className="h-9 rounded border border-slate-200 bg-white px-2.5 text-xs"
                    />
                    <input
                      value={st.address}
                      placeholder="Địa chỉ"
                      onChange={(e) =>
                        setCmsDraft((p) => {
                          const copy = [...p.pickupStores];
                          copy[idx] = { ...copy[idx], address: e.target.value };
                          return { ...p, pickupStores: copy };
                        })
                      }
                      className="h-9 rounded border border-slate-200 bg-white px-2.5 text-xs sm:col-span-2"
                    />
                    <div className="flex gap-1.5">
                      <input
                        value={st.hours}
                        placeholder="Giờ mở cửa"
                        onChange={(e) =>
                          setCmsDraft((p) => {
                            const copy = [...p.pickupStores];
                            copy[idx] = { ...copy[idx], hours: e.target.value };
                            return { ...p, pickupStores: copy };
                          })
                        }
                        className="h-9 flex-1 rounded border border-slate-200 bg-white px-2.5 text-xs"
                      />
                      <button
                        type="button"
                        aria-label="Xóa cửa hàng"
                        onClick={() =>
                          setCmsDraft((p) => ({
                            ...p,
                            pickupStores: p.pickupStores.filter((_, i) => i !== idx),
                          }))
                        }
                        className="h-9 w-9 shrink-0 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2.5 text-xs text-slate-700">
                <strong className="text-slate-900">Logo &amp; Giao diện mặc định:</strong> Cấu hình chọn theme mặc định và bật/tắt quyền khách tự đổi giao diện đã được gộp tập trung tại mục <strong className="text-[#1D4ED8]">Cài đặt shop → Logo &amp; Giao diện mặc định</strong>.
              </div>

              <button
                type="button"
                disabled={savingCms}
                onClick={() => void handleSaveCms()}
                className="h-10 rounded-lg bg-[#1D4ED8] px-5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {savingCms ? 'Đang lưu...' : 'Lưu cấu hình CMS'}
              </button>
            </div>
          )}

          {/* 2. Media & CSV */}
          {tab === 'media_csv' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                  <Film className="h-4 w-4 text-[#1D4ED8]" />
                  Gallery đa góc &amp; Video sản phẩm
                </h3>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Chọn sản phẩm</label>
                  <select
                    value={selectedProdId}
                    onChange={(e) => setSelectedProdId(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold"
                  >
                    {adminProducts.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Danh sách URL ảnh góc chụp phụ (mỗi dòng 1 link)</label>
                  <textarea
                    rows={4}
                    value={galleryText}
                    onChange={(e) => setGalleryText(e.target.value)}
                    placeholder="https://.../front.jpg&#10;https://.../back.jpg&#10;https://.../fabric-closeup.jpg"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">URL Video ngắn (MP4 / WebM)</label>
                  <input
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://.../tee-reel.mp4"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingMedia}
                  onClick={() => void handleSaveMedia()}
                  className="h-10 rounded-lg bg-[#141413] px-5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  {savingMedia ? 'Đang lưu...' : 'Lưu Gallery & Video'}
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                  <FileSpreadsheet className="h-4 w-4 text-[#1D4ED8]" />
                  Nhập / Xuất sản phẩm hàng loạt (CSV)
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Xuất toàn bộ {adminProducts.length} mẫu áo ra tệp Excel/CSV để chỉnh sửa giá, tồn kho hoặc chuẩn bị dữ liệu nhập mới hàng loạt.
                </p>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleExportProductsCsv}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-900 hover:border-slate-900"
                  >
                    <Download className="h-4 w-4" />
                    Xuất CSV sản phẩm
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
                    {importingCsv ? 'Đang nhập...' : 'Nhập CSV thêm mới'}
                  </button>
                </div>
                <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-600">
                  Cột hỗ trợ: sku, name, category, price, costPrice, compareAtPrice, fit, material, stock, sizes (S|M|L), colors (Đen:#141413|Trắng:#FFFFFF), imageUrl, description
                </p>
              </div>
            </div>
          )}



          {/* 4. Suppliers, PO & Dead Stock */}
          {tab === 'suppliers' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="font-display text-base font-bold text-slate-900">Nhà cung cấp (NCC)</h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Tên xưởng / NCC *" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
                    <input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} placeholder="SĐT" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
                    <input value={supSpecialty} onChange={(e) => setSupSpecialty(e.target.value)} placeholder="Chuyên môn vải/in" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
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
                          notify('Không thể thêm nhà cung cấp.', 'error');
                          return;
                        }
                        setSupName('');
                        setSupPhone('');
                        setSupSpecialty('');
                        notify('Đã thêm nhà cung cấp.', 'success');
                        await loadAll();
                      } catch {
                        notify('Lỗi kết nối khi thêm nhà cung cấp.', 'error');
                      }
                    }}
                    className="h-9 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white"
                  >
                    Thêm nhà cung cấp
                  </button>
                  <ul className="divide-y divide-slate-100 text-xs">
                    {data.suppliers.map((s) => (
                      <li key={s.id} className="py-2 flex justify-between">
                        <span className="font-semibold text-slate-900">{s.name}</span>
                        <span className="text-slate-500">{s.phone} · {s.specialty}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="font-display text-base font-bold text-slate-900">Đơn nhập hàng (PO)</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <input value={poItemName} onChange={(e) => setPoItemName(e.target.value)} placeholder="Tên phôi / nguyên liệu *" className="h-9 rounded-lg border border-slate-200 px-3 text-xs col-span-2" />
                    <select value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-xs">
                      <option value="">Chọn NCC (tùy chọn)</option>
                      {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                    <div className="flex gap-2">
                      <input type="number" value={poQty} onChange={(e) => setPoQty(e.target.value)} placeholder="SL" className="h-9 w-20 rounded-lg border border-slate-200 px-2 text-xs" />
                      <input type="number" value={poUnitCost} onChange={(e) => setPoUnitCost(e.target.value)} placeholder="Giá vốn" className="h-9 flex-1 rounded-lg border border-slate-200 px-2 text-xs" />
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
                            supplierName: sup?.name || 'NCC lẻ',
                            quantity: Number(poQty) || 1,
                            unitCost: Number(poUnitCost) || 0,
                          }),
                        });
                        if (!resp.ok) {
                          notify('Không thể tạo đơn nhập hàng (PO).', 'error');
                          return;
                        }
                        setPoItemName('');
                        notify('Đã tạo đơn nhập hàng (PO).', 'success');
                        await loadAll();
                      } catch {
                        notify('Lỗi kết nối khi tạo đơn nhập hàng.', 'error');
                      }
                    }}
                    className="h-9 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white"
                  >
                    Tạo đơn nhập PO
                  </button>
                  <ul className="divide-y divide-slate-100 text-xs">
                    {data.purchaseOrders.map((po) => (
                      <li key={po.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div>
                          <span className="font-mono font-bold">{po.poCode}</span> · {po.itemName} (×{po.quantity})
                          <p className="text-[11px] text-slate-500">{po.supplierName} · {formatVND(po.totalCost)}</p>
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
                                  notify('Không thể cập nhật đơn nhập hàng.', 'error');
                                  return;
                                }
                                await loadAll();
                              } catch {
                                notify('Lỗi kết nối khi cập nhật đơn nhập hàng.', 'error');
                              }
                            }}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700"
                          >
                            Đánh dấu đã nhận
                          </button>
                        ) : (
                          <span className="text-[11px] font-semibold text-emerald-700">{po.status === 'received' ? 'Đã nhập kho' : 'Đã hủy'}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <h3 className="min-w-0 flex-1 font-display text-base font-bold text-slate-900 break-words">
                    Cảnh báo tồn kho chậm (&gt;60 ngày) · {deadStock.length} sản phẩm
                  </h3>
                  <span className="self-start font-mono text-xs font-bold text-amber-800 sm:shrink-0">
                    Vốn đọng: {formatVND(slowStockReport.slowStockCapital)}
                  </span>
                </div>
                {deadStock.length === 0 ? (
                  <p className="mt-2 text-xs text-emerald-700">Tốc độ luân chuyển kho tốt, chưa có mẫu tồn chậm.</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[540px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-3">Sản phẩm</th>
                          <th className="py-2 px-3">SKU</th>
                          <th className="py-2 px-3">Tồn kho</th>
                          <th className="py-2 px-3">Đã bán (60 ngày)</th>
                          <th className="py-2 px-3">Vốn đọng</th>
                          <th className="py-2 pl-3">Gợi ý xử lý</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {deadStock.map((row) => (
                          <tr key={row.productId}>
                            <td className="py-2 pr-3 font-semibold text-slate-900">{row.name}</td>
                            <td className="py-2 px-3 font-mono">{row.sku}</td>
                            <td className="py-2 px-3 font-mono">{row.stock}</td>
                            <td className="py-2 px-3 font-mono">{row.soldInWindow}</td>
                            <td className="py-2 px-3 font-mono text-amber-900">{formatVND(row.capitalTied)}</td>
                            <td className="py-2 pl-3 text-amber-800 font-medium">{row.recommendedAction}</td>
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
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-2.5 text-xs text-slate-700">
                Quản lý <strong>Đánh giá sản phẩm</strong> và <strong>Tạp chí &amp; Bài viết</strong> đã được tách riêng ngoài thanh menu bên trái để tránh trùng lặp.
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Hỏi đáp sản phẩm (Q&amp;A) · {data.questions.length}
                </h3>
                {data.questions.length === 0 ? (
                  <p className="text-xs text-slate-500">Chưa có câu hỏi nào từ khách hàng.</p>
                ) : (
                  <ul className="space-y-3 text-xs">
                    {data.questions.map((q) => (
                      <li key={q.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">{q.productName} · {q.authorName}</p>
                            <p className="mt-0.5 text-slate-700">{q.question}</p>
                          </div>
                          <button
                            type="button"
                            aria-label="Xóa câu hỏi"
                            onClick={async () => {
                              try {
                                const authHeaders = await getAdminAuthHeaders();
                                const resp = await fetch(`/api/features/questions/${q.id}`, {
                                  method: 'DELETE',
                                  headers: authHeaders,
                                });
                                if (!resp.ok) {
                                  notify('Không thể xóa câu hỏi.', 'error');
                                  return;
                                }
                                await loadAll();
                              } catch {
                                notify('Lỗi kết nối khi xóa câu hỏi.', 'error');
                              }
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {q.answer ? (
                          <p className="rounded bg-white px-2.5 py-1.5 text-emerald-800">
                            <strong>Shop đã trả lời:</strong> {q.answer}
                          </p>
                        ) : (
                          <div className="flex gap-2">
                            <input
                              value={qReplyDrafts[q.id] || ''}
                              onChange={(e) => setQReplyDrafts((p) => ({ ...p, [q.id]: e.target.value }))}
                              placeholder="Nhập câu trả lời..."
                              className="h-9 flex-1 rounded border border-slate-200 bg-white px-2.5 text-xs"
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
                                    notify('Không thể gửi câu trả lời.', 'error');
                                    return;
                                  }
                                  notify('Đã trả lời câu hỏi.', 'success');
                                  await loadAll();
                                } catch {
                                  notify('Lỗi kết nối khi trả lời câu hỏi.', 'error');
                                }
                              }}
                              className="inline-flex h-9 items-center gap-1 rounded bg-[#1D4ED8] px-3 text-xs font-semibold text-white"
                            >
                              <Send className="h-3 w-3" /> Gửi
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
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-2.5 text-xs text-slate-700">
                Phát hành &amp; tra cứu <strong>Thẻ quà tặng (E-Gift Card)</strong> được quản lý tập trung tại mục <strong>Thẻ quà tặng</strong> ngoài thanh menu bên trái.
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                  <Receipt className="h-4 w-4 text-[#1D4ED8]" />
                  Yêu cầu xuất hóa đơn VAT ({data.vatInvoices.length})
                </h3>
                {data.vatInvoices.length === 0 ? (
                  <p className="text-xs text-slate-500">Chưa có yêu cầu xuất hóa đơn đỏ nào.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-xs">
                    {data.vatInvoices.map((v) => (
                      <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div>
                          <p className="font-semibold text-slate-900">{v.orderCode} · {v.companyName}</p>
                          <p className="text-[11px] text-slate-500">MST: {v.taxCode} · {v.invoiceEmail} · {formatVND(v.amount)}</p>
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
                                  notify('Không thể cập nhật trạng thái hóa đơn VAT.', 'error');
                                  return;
                                }
                                notify('Đã đánh dấu đã xuất hóa đơn VAT.', 'success');
                                await loadAll();
                              } catch {
                                notify('Lỗi kết nối khi cập nhật hóa đơn VAT.', 'error');
                              }
                            }}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700"
                          >
                            Đánh dấu đã xuất
                          </button>
                        ) : (
                          <span className="text-[11px] font-semibold text-emerald-700">Đã xuất</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* 7. Cohort Analytics, AI Assistant & Shift KPIs */}
          {tab === 'insights' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-[11px] text-slate-500">Khách duy nhất</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-slate-900">{cohort.uniqueCustomers}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-[11px] text-slate-500">Khách quay lại</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-[#1D4ED8]">{cohort.repeatCustomers} ({cohort.repeatRatePct}%)</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-[11px] text-slate-500">Giá trị đơn TB (AOV)</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-slate-900">{formatVND(cohort.averageOrderValue)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-[11px] text-slate-500">Tỷ lệ hủy đơn</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-amber-700">{cohort.cancelledRatePct}%</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-[11px] text-slate-500">Đăng ký Web Push</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-emerald-700">{data.pushSubscribers.length}</p>
                </div>
              </div>

              <div className="rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF]/60 p-5 space-y-3">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#1D4ED8]">
                  <Sparkles className="h-4 w-4" />
                  Trợ lý Báo cáo Quản trị AI
                </h3>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs"
                  />
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void handleAskAiInsights()}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                  >
                    {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    {aiLoading ? 'Đang phân tích...' : 'Phân tích số liệu'}
                  </button>
                </div>
                {aiError && <p className="text-xs text-rose-600">{aiError}</p>}
                {aiResult && (
                  <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs space-y-2">
                    <p className="leading-relaxed text-slate-800">{aiResult.answer}</p>
                    {aiResult.actions.length > 0 && (
                      <ul className="list-disc pl-4 space-y-1 text-slate-700">
                        {aiResult.actions.map((act, i) => <li key={i}>{act}</li>)}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="font-display text-base font-bold text-slate-900">KPI ca trực nhân viên</h3>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <input value={kpiStaff} onChange={(e) => setKpiStaff(e.target.value)} placeholder="Tên NV *" className="h-9 rounded border border-slate-200 px-2 text-xs sm:col-span-2" />
                    <select value={kpiShift} onChange={(e) => setKpiShift(e.target.value as 'morning' | 'afternoon' | 'evening')} className="h-9 rounded border border-slate-200 px-2 text-xs">
                      <option value="morning">Ca sáng</option>
                      <option value="afternoon">Ca chiều</option>
                      <option value="evening">Ca tối</option>
                    </select>
                    <input type="number" value={kpiOrders} onChange={(e) => setKpiOrders(e.target.value)} placeholder="Số đơn" className="h-9 rounded border border-slate-200 px-2 text-xs" />
                    <input type="number" value={kpiChats} onChange={(e) => setKpiChats(e.target.value)} placeholder="Số chat" className="h-9 rounded border border-slate-200 px-2 text-xs" />
                  </div>
                  <div className="flex gap-2">
                    <input type="number" value={kpiRevenue} onChange={(e) => setKpiRevenue(e.target.value)} placeholder="Doanh thu chốt (₫)" className="h-9 flex-1 rounded border border-slate-200 px-3 text-xs" />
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
                            notify('Không thể ghi nhận KPI ca trực.', 'error');
                            return;
                          }
                          setKpiStaff('');
                          notify('Đã ghi nhận KPI ca trực.', 'success');
                          await loadAll();
                        } catch {
                          notify('Lỗi kết nối khi ghi KPI.', 'error');
                        }
                      }}
                      className="h-9 rounded bg-[#141413] px-4 text-xs font-semibold text-white"
                    >
                      Ghi KPI
                    </button>
                  </div>
                  <ul className="divide-y divide-slate-100 text-xs">
                    {data.shiftKpis.slice(0, 8).map((k) => (
                      <li key={k.id} className="flex justify-between py-2">
                        <span><strong>{k.staffName}</strong> ({k.shift} · {k.date})</span>
                        <span className="font-mono">{k.ordersHandled} đơn · {k.chatsAnswered} chat · {formatVND(k.revenueClosed)}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="font-display text-base font-bold text-slate-900">Thống kê lượt click Affiliate (?ref= / ?aff=)</h3>
                  {Object.keys(data.affiliates).length === 0 ? (
                    <p className="text-xs text-slate-500">Chưa ghi nhận lượt nhấp qua liên kết giới thiệu nào.</p>
                  ) : (
                    <ul className="divide-y divide-slate-100 text-xs">
                      {Object.values(data.affiliates).map((af) => (
                        <li key={af.code} className="flex items-center justify-between py-2">
                          <span className="font-mono font-bold text-[#1D4ED8]">{af.code}</span>
                          <span className="font-mono">{af.clicks} lượt click · {af.orders} đơn</span>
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
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-5">
                  <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                    <Flame className="h-4 w-4 text-[#1D4ED8]" />
                    Tạo đợt Pre-Order Drop mới
                  </h3>
                  <input
                    value={dropTitle}
                    onChange={(e) => setDropTitle(e.target.value)}
                    placeholder="Tên đợt Drop (VD: Boxy Waffle 320GSM Đợt 05) *"
                    className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs"
                  />
                  <input
                    value={dropSubtitle}
                    onChange={(e) => setDropSubtitle(e.target.value)}
                    placeholder="Mô tả ngắn đợt mở bán"
                    className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs"
                  />
                  <input
                    value={dropImageUrl}
                    onChange={(e) => setDropImageUrl(e.target.value)}
                    placeholder="URL ảnh mẫu Drop (để trống dùng ảnh mặc định)"
                    className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input value={dropMaterial} onChange={(e) => setDropMaterial(e.target.value)} placeholder="Chất liệu" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
                    <input value={dropFit} onChange={(e) => setDropFit(e.target.value)} placeholder="Phom áo" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
                    <input type="number" value={dropPrice} onChange={(e) => setDropPrice(e.target.value)} placeholder="Giá bán (₫)" className="h-9 rounded-lg border border-slate-200 px-3 font-mono text-xs" />
                    <input type="number" value={dropDeposit} onChange={(e) => setDropDeposit(e.target.value)} placeholder="Tiền cọc/áo (₫)" className="h-9 rounded-lg border border-slate-200 px-3 font-mono text-xs" />
                    <input value={dropColors} onChange={(e) => setDropColors(e.target.value)} placeholder="Màu sắc (cách dấu phẩy)" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
                    <input value={dropShipDate} onChange={(e) => setDropShipDate(e.target.value)} placeholder="Dự kiến giao" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-semibold text-slate-600">Giới hạn suất từng size</p>
                    <div className="grid grid-cols-5 gap-1.5">
                      {(['S', 'M', 'L', 'XL', 'XXL'] as SizeOption[]).map((sz) => (
                        <div key={sz} className="text-center">
                          <span className="block font-mono text-[10px] font-bold text-slate-600">{sz}</span>
                          <input
                            type="number"
                            min={0}
                            value={dropQuotas[sz]}
                            onChange={(e) => setDropQuotas((p) => ({ ...p, [sz]: e.target.value }))}
                            className="mt-0.5 h-8 w-full rounded border border-slate-200 text-center font-mono text-xs"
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
                        notify('Vui lòng nhập tên đợt Drop.', 'error');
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
                          throw new Error(j.error || 'Không thể tạo Drop.');
                        }
                        setDropTitle('');
                        setDropSubtitle('');
                        setDropImageUrl('');
                        notify('Đã mở đợt Pre-Order Drop mới trên trang chủ!', 'success');
                        await loadAll();
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'Lỗi tạo Drop.', 'error');
                      } finally {
                        setSavingDrop(false);
                      }
                    }}
                    className="h-10 w-full rounded-lg bg-[#1D4ED8] text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                  >
                    {savingDrop ? 'Đang tạo...' : 'Mở bán Pre-Order Drop'}
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-7">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Các đợt Pre-Order Drop ({(data.preOrderDrops || []).length})
                  </h3>
                  {(data.preOrderDrops || []).length === 0 ? (
                    <p className="text-xs text-slate-500">Chưa có đợt Pre-Order Drop nào.</p>
                  ) : (
                    <ul className="space-y-3 text-xs">
                      {(data.preOrderDrops || []).map((dr) => (
                        <li key={dr.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-slate-900">{dr.title}</p>
                              <p className="text-[11px] text-slate-500">
                                Giá: <strong className="font-mono">{formatVND(dr.retailPrice)}</strong> · Cọc: <strong className="font-mono">{formatVND(dr.depositAmount)}</strong> · Giao: {dr.estimatedShipDate}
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
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-slate-300 bg-white text-slate-600'
                                }`}
                              >
                                {dr.active ? 'Đang mở' : 'Đang ẩn'}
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
                                    notify('Đã xóa đợt Pre-Order Drop.', 'info');
                                    await loadAll();
                                  }
                                }}
                                aria-label="Xóa Drop"
                                className="rounded border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                            {(['S', 'M', 'L', 'XL', 'XXL'] as SizeOption[]).map((sz) => (
                              <span key={sz} className="rounded border border-slate-200 bg-white px-2 py-0.5">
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

              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Phiếu giữ chỗ &amp; Đặt cọc Pre-Order ({(data.preOrderReservations || []).length})
                </h3>
                {(data.preOrderReservations || []).length === 0 ? (
                  <p className="text-xs text-slate-500">Chưa có khách nào đặt giữ size Pre-Order.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-xs">
                    {(data.preOrderReservations || []).map((resv) => (
                      <li key={resv.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div>
                          <p className="font-semibold text-slate-900">
                            <span className="font-mono text-[#1D4ED8]">{resv.reservationCode}</span> · {resv.customerName} ({resv.customerPhone})
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {resv.dropTitle} · Màu {resv.color} · Size <strong>{resv.size}</strong> ×{resv.quantity} ·{' '}
                            {resv.paymentMethod === 'hold_cod' ? 'Giữ COD 0₫' : `Cọc ${formatVND(resv.depositTotal)}`}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-800">
                            {resv.status === 'deposit_paid'
                              ? 'Đã nhận cọc'
                              : resv.status === 'fulfilled'
                                ? 'Đã giao hàng'
                                : resv.status === 'cancelled'
                                  ? 'Đã hủy'
                                  : 'Đang giữ chỗ'}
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
                              className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8]"
                            >
                              Xác nhận cọc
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
                                className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700"
                              >
                                Đã giao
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
                                className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700"
                              >
                                Hủy &amp; trả suất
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
