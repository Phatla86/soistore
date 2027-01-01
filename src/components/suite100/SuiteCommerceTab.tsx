import { useEffect, useState } from 'react';
import { Download, Link2, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useI18n } from '../../contexts/LanguageContext';
import { formatVND } from '../../utils/commerce';
import { buildFacebookCatalogCsv } from '../../utils/suite100';
import type { SuiteTabProps } from './types';

export function SuiteCommerceTab({
  state,
  onSaveSettings,
  onAddRecord,
  onPatchRecord,
  onDeleteRecord,
}: SuiteTabProps) {
  const { adminProducts, notify } = useApp();
  const { tr } = useI18n();

  // Mystery box draft (#4)
  const [mbTitle, setMbTitle] = useState('');
  const [mbPrice, setMbPrice] = useState('399000');
  const [mbVal, setMbVal] = useState('650000');
  const [mbQty, setMbQty] = useState('20');

  // Buy X Get Y (#3)
  const [bxTitle, setBxTitle] = useState('');
  const [bxMin, setBxMin] = useState('3');
  const [bxVal, setBxVal] = useState('20');

  // Short link (#64)
  const [slSlug, setSlSlug] = useState('');
  const [slTarget, setSlTarget] = useState('/');
  const [slUtm, setSlUtm] = useState('facebook');

  // Ad campaign ROAS (#59)
  const [adChannel, setAdChannel] = useState('Facebook Ads');
  const [adName, setAdName] = useState('');
  const [adSpend, setAdSpend] = useState('3000000');
  const [adRev, setAdRev] = useState('12000000');

  // Marketing Calendar (#62)
  const [mcDate, setMcDate] = useState('2027-02-14');
  const [mcTitle, setMcTitle] = useState('');

  // Popup & Social Proof (#7, #24)
  const [popupTitle, setPopupTitle] = useState(state.settings.popupTitle);
  const [popupCode, setPopupCode] = useState(state.settings.popupCode);
  const [socialNames, setSocialNames] = useState(state.settings.socialProofNames);
  const [prepayPct, setPrepayPct] = useState(String(state.settings.paymentIncentivePct));

  useEffect(() => {
    setPopupTitle(state.settings.popupTitle);
    setPopupCode(state.settings.popupCode);
    setSocialNames(state.settings.socialProofNames);
    setPrepayPct(String(state.settings.paymentIncentivePct));
  }, [
    state.settings.popupTitle,
    state.settings.popupCode,
    state.settings.socialProofNames,
    state.settings.paymentIncentivePct,
    state.updatedAt,
  ]);

  const exportCatalog = () => {
    const csv = buildFacebookCatalogCsv(adminProducts, window.location.origin);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'soi-facebook-google-catalog.csv';
    a.click();
    URL.revokeObjectURL(url);
    notify(tr('Đã xuất file Catalog chuẩn Facebook / Google Merchant.', 'Exported Facebook / Google Merchant Catalog CSV.'), 'success');
  };

  const convRateA = state.settings.abViewsA > 0 ? ((state.settings.abConvA / state.settings.abViewsA) * 100).toFixed(1) : '0';
  const convRateB = state.settings.abViewsB > 0 ? ((state.settings.abConvB / state.settings.abViewsB) * 100).toFixed(1) : '0';

  return (
    <div className="space-y-6">
      {/* #1, #2, #7, #24, #52, #53 Quick Storefront Conversion Controls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#7 Social Proof & #24 Popup chào mừng & #53 Ưu đãi CK', '#7 Social Proof, #24 Welcome Popup & #53 Transfer Perk')}
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={state.settings.socialProofEnabled}
                onChange={(e) => void onSaveSettings({ socialProofEnabled: e.target.checked })}
              />
              {tr('Bật thông báo khách vừa đặt (#7)', 'Enable recent-order popup (#7)')}
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={state.settings.popupEnabled}
                onChange={(e) => void onSaveSettings({ popupEnabled: e.target.checked })}
              />
              {tr('Bật Popup ưu đãi chào mừng (#24)', 'Enable welcome offer popup (#24)')}
            </label>
          </div>
          <input
            value={socialNames}
            onChange={(e) => setSocialNames(e.target.value)}
            placeholder={tr('Danh sách tên khách Social Proof (cách nhau dấu phẩy)', 'Social Proof customer names (comma-separated)')}
            className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              value={popupTitle}
              onChange={(e) => setPopupTitle(e.target.value)}
              placeholder={tr('Tiêu đề popup', 'Popup title')}
              className="h-9 rounded-lg border border-slate-200 px-3 text-xs sm:col-span-2 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <input
              value={popupCode}
              onChange={(e) => setPopupCode(e.target.value.toUpperCase())}
              placeholder={tr('Mã popup', 'Popup code')}
              className="h-9 rounded-lg border border-slate-200 px-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-600 dark:text-zinc-400">{tr('Giảm thêm CK trước (%):', 'Prepay extra discount (%):')}</span>
            <input
              type="number"
              min={0}
              max={15}
              value={prepayPct}
              onChange={(e) => setPrepayPct(e.target.value)}
              className="h-9 w-20 rounded-lg border border-slate-200 px-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <button
              type="button"
              onClick={() =>
                void onSaveSettings({
                  socialProofNames: socialNames,
                  popupTitle,
                  popupCode,
                  paymentIncentivePct: Math.max(0, Math.min(15, Number(prepayPct) || 0)),
                  prepayBadgeText: tr(
                    `Giảm thêm ${Math.max(0, Math.min(15, Number(prepayPct) || 0))}% khi chuyển khoản trước`,
                    `Extra ${Math.max(0, Math.min(15, Number(prepayPct) || 0))}% off when paying via bank transfer`,
                  ),
                })
              }
              className="ml-auto h-9 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              {tr('Lưu cấu hình', 'Save Settings')}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#58 A/B Testing tiêu đề & #61 Xuất Catalog FB/Google', '#58 Headline A/B Test & #61 FB/Google Catalog Export')}
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
              <p className="font-semibold text-slate-800 dark:text-zinc-200">{tr('Biến thể A', 'Variant A')}</p>
              <p className="mt-1 text-slate-500 dark:text-zinc-400">{state.settings.abVariantA}</p>
              <p className="mt-2 font-mono text-slate-900 dark:text-zinc-100">
                {state.settings.abConvA}/{state.settings.abViewsA} ({convRateA}%)
              </p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/30">
              <p className="font-semibold text-emerald-900 dark:text-emerald-200">{tr('Biến thể B (Thắng)', 'Variant B (Winner)')}</p>
              <p className="mt-1 text-emerald-800 dark:text-emerald-300">{state.settings.abVariantB}</p>
              <p className="mt-2 font-mono text-emerald-900 dark:text-emerald-200">
                {state.settings.abConvB}/{state.settings.abViewsB} ({convRateB}%)
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Happy Hour: <strong className="font-mono text-slate-800 dark:text-zinc-200">{state.settings.happyHourStart}–{state.settings.happyHourEnd}</strong> · {tr('Mã', 'Code')}{' '}
              <strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{state.settings.happyHourCode}</strong>
            </p>
            <button
              type="button"
              onClick={exportCatalog}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <Download className="h-3.5 w-3.5" />
              {tr('Xuất Catalog CSV', 'Export Catalog CSV')}
            </button>
          </div>
        </div>
      </div>

      {/* #3 Buy X Get Y & #4 Mystery Box */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#3 Quy tắc Mua X tặng Y / Deal kèm', '#3 Buy X Get Y / Bundle Rules')}
          </h3>
          <div className="flex flex-wrap gap-2">
            <input
              value={bxTitle}
              onChange={(e) => setBxTitle(e.target.value)}
              placeholder={tr('Ví dụ: Mua 3 áo giảm 20%', 'E.g. Buy 3 tees, get 20% off')}
              className="h-9 flex-1 min-w-[160px] rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <input
              type="number"
              value={bxMin}
              onChange={(e) => setBxMin(e.target.value)}
              placeholder={tr('SL', 'Qty')}
              className="h-9 w-16 rounded-lg border border-slate-200 px-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <input
              type="number"
              value={bxVal}
              onChange={(e) => setBxVal(e.target.value)}
              placeholder="%"
              className="h-9 w-16 rounded-lg border border-slate-200 px-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <button
              type="button"
              onClick={() => {
                if (!bxTitle.trim()) return;
                void onAddRecord('buyXGetYRules', {
                  title: bxTitle.trim(),
                  minQty: Math.max(2, Number(bxMin) || 2),
                  discountType: 'pct_nth',
                  discountValue: Math.max(1, Math.min(100, Number(bxVal) || 10)),
                  active: true,
                });
                setBxTitle('');
              }}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <Plus className="h-3.5 w-3.5" /> {tr('Thêm', 'Add')}
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
            {state.buyXGetYRules.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100">{r.title}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {tr(`Từ ${r.minQty} sp`, `From ${r.minQty} items`)} ·{' '}
                    {r.discountType === 'fixed'
                      ? formatVND(r.discountValue)
                      : tr(`${r.discountValue}% áo rẻ nhất`, `${r.discountValue}% off cheapest item`)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void onPatchRecord('buyXGetYRules', r.id, { active: !r.active })}
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      r.active
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400'
                    }`}
                  >
                    {r.active ? tr('Đang chạy', 'Active') : tr('Tắt', 'Off')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteRecord('buyXGetYRules', r.id)}
                    className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    aria-label={tr(`Xóa quy tắc ${r.title}`, `Delete rule ${r.title}`)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#4 Túi mù (Mystery Box)', '#4 Mystery Box')}
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <input
              value={mbTitle}
              onChange={(e) => setMbTitle(e.target.value)}
              placeholder={tr('Tên hộp', 'Box name')}
              className="col-span-2 h-9 rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <input
              type="number"
              value={mbPrice}
              onChange={(e) => setMbPrice(e.target.value)}
              placeholder={tr('Giá bán', 'Sale price')}
              className="h-9 rounded-lg border border-slate-200 px-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <input
              type="number"
              value={mbQty}
              onChange={(e) => setMbQty(e.target.value)}
              placeholder={tr('SL', 'Qty')}
              className="h-9 rounded-lg border border-slate-200 px-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="number"
              value={mbVal}
              onChange={(e) => setMbVal(e.target.value)}
              placeholder={tr('Tổng trị giá thực', 'Total retail value')}
              className="h-9 flex-1 rounded-lg border border-slate-200 px-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <button
              type="button"
              onClick={() => {
                if (!mbTitle.trim()) return;
                void onAddRecord('mysteryBoxes', {
                  title: mbTitle.trim(),
                  description: tr('Sản phẩm chọn lọc đúng size ngẫu nhiên từ kho SỢI.', 'Selected surprise pieces matched to your size from SỢI warehouse.'),
                  price: Number(mbPrice) || 399000,
                  retailValue: Number(mbVal) || 650000,
                  sizes: ['S', 'M', 'L', 'XL'],
                  remaining: Number(mbQty) || 15,
                  active: true,
                });
                setMbTitle('');
              }}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {tr('Thêm hộp', 'Add Box')}
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
            {state.mysteryBoxes.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100">{m.title}</p>
                  <p className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                    {formatVND(m.price)} ({tr('trị giá', 'value')} {formatVND(m.retailValue)}) · {tr('Còn', 'Left')} {m.remaining}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onDeleteRecord('mysteryBoxes', m.id)}
                  className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  aria-label={tr(`Xóa túi mù ${m.title}`, `Delete mystery box ${m.title}`)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* #59 Ads ROAS + #64 Short Links + #62 Calendar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#59 Ngân sách Ads & ROAS', '#59 Ad Budget & ROAS')}
          </h3>
          <input
            value={adName}
            onChange={(e) => setAdName(e.target.value)}
            placeholder={tr('Tên chiến dịch', 'Campaign name')}
            className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />
          <div className="grid grid-cols-3 gap-1.5">
            <select
              value={adChannel}
              onChange={(e) => setAdChannel(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-[11px] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option>TikTok Ads</option>
              <option>Facebook Ads</option>
              <option>Google Ads</option>
            </select>
            <input type="number" value={adSpend} onChange={(e) => setAdSpend(e.target.value)} placeholder={tr('Chi', 'Spend')} className="h-9 rounded-lg border border-slate-200 px-2 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <input type="number" value={adRev} onChange={(e) => setAdRev(e.target.value)} placeholder={tr('Thu', 'Rev')} className="h-9 rounded-lg border border-slate-200 px-2 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!adName.trim()) return;
              void onAddRecord('adCampaigns', {
                channel: adChannel,
                name: adName.trim(),
                spend: Number(adSpend) || 0,
                revenue: Number(adRev) || 0,
                orders: 0,
              });
              setAdName('');
            }}
            className="h-8 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {tr('Thêm chiến dịch', 'Add Campaign')}
          </button>
          <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
            {state.adCampaigns.map((ad) => {
              const spend = Number(ad.spend) || 0;
              const rev = Number(ad.revenue) || 0;
              const roas = spend > 0 ? (rev / spend).toFixed(2) : '0';
              return (
                <li key={ad.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-zinc-100">{String(ad.name)}</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {String(ad.channel)} · ROAS <strong className="font-mono text-emerald-700 dark:text-emerald-400">{roas}x</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteRecord('adCampaigns', ad.id)}
                    className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    aria-label={tr('Xóa chiến dịch', 'Delete campaign')}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-1.5">
            <Link2 className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('#64 Link rút gọn UTM', '#64 Branded UTM Short Links')}
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input value={slSlug} onChange={(e) => setSlSlug(e.target.value)} placeholder={tr('slug (vd: sale83)', 'slug (e.g. sale83)')} className="h-9 rounded-lg border border-slate-200 px-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <input value={slUtm} onChange={(e) => setSlUtm(e.target.value)} placeholder={tr('nguồn UTM', 'UTM source')} className="h-9 rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
          </div>
          <div className="flex gap-2">
            <input value={slTarget} onChange={(e) => setSlTarget(e.target.value)} placeholder={tr('URL đích (/)', 'Target URL (/)')} className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <button
              type="button"
              onClick={() => {
                const cleanSlug = slSlug.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
                if (!cleanSlug) {
                  notify(tr('Slug chỉ được chứa chữ không dấu, số, "-" hoặc "_".', 'Slug may only contain letters, digits, "-" or "_".'), 'error');
                  return;
                }
                void onAddRecord('shortLinks', {
                  slug: cleanSlug,
                  targetUrl: slTarget.trim() || '/',
                  utmSource: slUtm.trim() || 'social',
                  clicks: 0,
                });
                setSlSlug('');
              }}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {tr('Tạo', 'Create')}
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
            {state.shortLinks.map((sl) => (
              <li key={sl.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-mono font-bold text-[#1D4ED8] dark:text-blue-400">/s/{sl.slug}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">UTM: {sl.utmSource} · {sl.clicks} {tr('click', 'clicks')}</p>
                </div>
                <button type="button" onClick={() => void onDeleteRecord('shortLinks', sl.id)} className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40" aria-label={tr('Xóa link', 'Delete link')}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#62 Lịch chiến dịch năm', '#62 Annual Marketing Calendar')}
          </h3>
          <div className="flex gap-2">
            <input type="date" value={mcDate} onChange={(e) => setMcDate(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <input value={mcTitle} onChange={(e) => setMcTitle(e.target.value)} placeholder={tr('Tên sự kiện', 'Event name')} className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!mcTitle.trim()) return;
              void onAddRecord('marketingCalendar', { date: mcDate, title: mcTitle.trim(), channel: 'All Channels', status: 'planned' });
              setMcTitle('');
            }}
            className="h-8 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {tr('Thêm sự kiện', 'Add Event')}
          </button>
          <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
            {state.marketingCalendar.map((mc) => (
              <li key={mc.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100">{String(mc.title)}</p>
                  <p className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">{String(mc.date)} · {String(mc.channel)}</p>
                </div>
                <button type="button" onClick={() => void onDeleteRecord('marketingCalendar', mc.id)} className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40" aria-label={tr('Xóa sự kiện', 'Delete event')}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
