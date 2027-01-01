import { useEffect, useRef, useState } from 'react';
import { Download, Palette, RotateCcw, Save, Upload } from 'lucide-react';
import { useBranding } from '../contexts/BrandingContext';
import { useI18n } from '../contexts/LanguageContext';
import {
  DEFAULT_BRANDING,
  normalizeBrandingConfig,
  normalizeExchangeDays,
  type BrandingConfig,
} from '../utils/branding';
import { normalizeBankCode } from '../utils/shopInfo';

interface WhiteLabelBrandingCardProps {
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export function WhiteLabelBrandingCard({ onNotify }: WhiteLabelBrandingCardProps) {
  const { branding, hasRemoteBranding, saveBranding } = useBranding();
  const { tr } = useI18n();
  const [form, setForm] = useState<BrandingConfig>(() => ({ ...branding }));
  const [saving, setSaving] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm({ ...branding });
  }, [branding]);

  const updateField = <K extends keyof BrandingConfig>(key: K, value: BrandingConfig[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveBranding(form);
      onNotify(
        tr(
          'Đã lưu cấu hình Thương hiệu & White-Label lên Firestore.',
          'Brand & White-Label configuration saved to Firestore.',
        ),
        'success',
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : tr('Không thể lưu cấu hình White-Label.', 'Unable to save White-Label settings.'),
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setForm({ ...DEFAULT_BRANDING });
    onNotify(
      tr(
        'Đã nạp lại cấu hình mặc định SỢI STORE. Nhấn Lưu để áp dụng.',
        'Loaded default SỢI STORE settings. Click Save to apply.',
      ),
      'info',
    );
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(form, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `white-label-branding-${(form.brandName || 'store').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify(
      tr('Đã xuất file JSON cấu hình White-Label.', 'Exported White-Label JSON configuration.'),
      'success',
    );
  };

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<BrandingConfig>;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid JSON');
      }
      const normalized = normalizeBrandingConfig(parsed, form);
      setForm(normalized);
      onNotify(
        tr(
          'Đã nạp cấu hình White-Label từ JSON. Nhấn Lưu để đồng bộ Firestore.',
          'Loaded White-Label JSON preset. Click Save to apply to Firestore.',
        ),
        'info',
      );
    } catch {
      onNotify(
        tr('File JSON không hợp lệ. Vui lòng kiểm tra định dạng.', 'Invalid JSON file. Please check the structure.'),
        'error',
      );
    } finally {
      if (importInputRef.current) {
        importInputRef.current.value = '';
      }
    }
  };

  const inputClass =
    'mt-1.5 h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-950';
  const labelClass = 'block text-xs font-semibold text-slate-700 dark:text-zinc-300';

  return (
    <section
      className="min-w-0 max-w-full overflow-x-clip rounded-xl border border-slate-200 bg-white p-4 sm:p-6 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
      aria-label={tr('Cấu hình Thương hiệu và White-Label', 'Brand and White-Label settings')}
    >
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-zinc-800">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-white dark:border-zinc-700"
            style={{ backgroundColor: form.accentColor || DEFAULT_BRANDING.accentColor }}
          >
            <Palette className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-slate-900 break-words dark:text-zinc-100">
              {tr('Thương hiệu & White-Label (siteConfig/branding)', 'Brand & White-Label (siteConfig/branding)')}
            </h3>
            <p className="text-xs text-slate-500 break-words dark:text-zinc-400">
              {tr(
                'Đồng bộ tức thì tên thương hiệu, hotline, địa chỉ, số ngày đổi size, logo, màu nhấn và thông tin VietQR trên Header, Footer, Bill K80/K58 và Tem A6.',
                'Instantly sync brand name, hotline, address, size exchange window, logo, accent color, and VietQR details across Header, Footer, K80/K58 receipts, and A6 shipping labels.',
              )}{' '}
              {hasRemoteBranding
                ? tr('Đang dùng cấu hình từ Firestore.', 'Using Firestore configuration.')
                : tr('Đang dùng mặc định SỢI STORE.', 'Using default SỢI STORE config.')}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => void handleImportJson(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            {tr('Xuất JSON', 'Export JSON')}
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <Upload className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            {tr('Nhập JSON', 'Import JSON')}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            {tr('Mặc định', 'Reset')}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-black disabled:opacity-50 whitespace-nowrap dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
          >
            <Save className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            {saving ? tr('Đang lưu...', 'Saving...') : tr('Lưu White-Label', 'Save White-Label')}
          </button>
        </div>
      </div>

      <div className="mt-5 grid min-w-0 max-w-full grid-cols-1 gap-4 md:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor="wl-brand-name" className={labelClass}>
            {tr('Tên thương hiệu', 'Brand Name')}
          </label>
          <input
            id="wl-brand-name"
            type="text"
            value={form.brandName}
            onChange={(e) => updateField('brandName', e.target.value)}
            maxLength={60}
            placeholder="SỢI STORE"
            className={inputClass}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="wl-hotline" className={labelClass}>
            {tr('Hotline', 'Hotline')}
          </label>
          <input
            id="wl-hotline"
            type="text"
            value={form.hotline}
            onChange={(e) => updateField('hotline', e.target.value)}
            maxLength={30}
            placeholder="0938 906 681"
            className={`${inputClass} tabular-nums`}
          />
        </div>
        <div className="min-w-0 md:col-span-2">
          <label htmlFor="wl-address" className={labelClass}>
            {tr('Địa chỉ cửa hàng / kho gửi hàng', 'Store / Warehouse Address')}
          </label>
          <input
            id="wl-address"
            type="text"
            value={form.address}
            onChange={(e) => updateField('address', e.target.value)}
            maxLength={240}
            placeholder={tr('TP. Hồ Chí Minh', 'Ho Chi Minh City')}
            className={inputClass}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="wl-exchange-days" className={labelClass}>
            {tr('Số ngày đổi size miễn phí', 'Free Size Exchange Window (days)')}
          </label>
          <input
            id="wl-exchange-days"
            type="number"
            min={1}
            max={90}
            value={form.exchangeDays}
            onChange={(e) =>
              updateField('exchangeDays', normalizeExchangeDays(e.target.value, 7))
            }
            className={`${inputClass} font-mono tabular-nums`}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="wl-accent-color" className={labelClass}>
            {tr('Màu nhấn thương hiệu (Hex)', 'Brand Accent Color (Hex)')}
          </label>
          <div className="mt-1.5 flex min-w-0 items-center gap-2">
            <input
              type="color"
              aria-label={tr('Chọn màu nhấn thương hiệu', 'Pick brand accent color')}
              value={/^#[0-9a-fA-F]{6}$/.test(form.accentColor) ? form.accentColor : '#8C5A3C'}
              onChange={(e) => updateField('accentColor', e.target.value.toUpperCase())}
              className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-white p-1 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
            />
            <input
              id="wl-accent-color"
              type="text"
              value={form.accentColor}
              onChange={(e) => updateField('accentColor', e.target.value)}
              maxLength={7}
              placeholder="#8C5A3C"
              className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-sm uppercase text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:focus:bg-zinc-900"
            />
          </div>
        </div>
        <div className="min-w-0 md:col-span-2">
          <label htmlFor="wl-logo-url" className={labelClass}>
            {tr('Logo URL (tuỳ chọn cho bản White-Label)', 'Logo URL (optional for White-Label)')}
          </label>
          <div className="mt-1.5 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
            <input
              id="wl-logo-url"
              type="url"
              value={form.logoUrl}
              onChange={(e) => updateField('logoUrl', e.target.value)}
              maxLength={400}
              placeholder="https://soistore.id.vn/assets/branding/icon-vintage.png"
              className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:focus:bg-zinc-900"
            />
            {form.logoUrl ? (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <img
                  src={form.logoUrl}
                  alt={form.brandName || 'Logo'}
                  className="h-full w-full object-contain"
                />
              </div>
            ) : null}
          </div>
        </div>
        <div className="min-w-0">
          <label htmlFor="wl-bank-code" className={labelClass}>
            {tr('Mã ngân hàng VietQR', 'VietQR Bank Code')}
          </label>
          <input
            id="wl-bank-code"
            type="text"
            value={form.bankCode}
            onChange={(e) => updateField('bankCode', normalizeBankCode(e.target.value))}
            maxLength={16}
            placeholder="VCB"
            className={`${inputClass} font-mono uppercase`}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="wl-bank-no" className={labelClass}>
            {tr('Số tài khoản ngân hàng', 'Bank Account Number')}
          </label>
          <input
            id="wl-bank-no"
            type="text"
            value={form.bankAccountNo}
            onChange={(e) => updateField('bankAccountNo', e.target.value.replace(/[^0-9A-Za-z]/g, ''))}
            maxLength={40}
            placeholder="1042888999"
            className={`${inputClass} font-mono tabular-nums`}
          />
        </div>
        <div className="min-w-0 md:col-span-2">
          <label htmlFor="wl-bank-name" className={labelClass}>
            {tr('Tên chủ tài khoản (IN HOA không dấu)', 'Account Holder Name (UPPERCASE, no accents)')}
          </label>
          <input
            id="wl-bank-name"
            type="text"
            value={form.bankAccountName}
            onChange={(e) => updateField('bankAccountName', e.target.value.toUpperCase())}
            maxLength={100}
            placeholder="SOI STORE"
            className={`${inputClass} uppercase`}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="wl-usd-rate" className={labelClass}>
            {tr('Tỷ giá quy đổi USD (VND cho 1 USD)', 'USD Exchange Rate (VND per 1 USD)')}
          </label>
          <input
            id="wl-usd-rate"
            type="number"
            min={1000}
            max={100000}
            step={100}
            value={form.usdExchangeRate}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              updateField(
                'usdExchangeRate',
                Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 25500,
              );
            }}
            className={`${inputClass} font-mono tabular-nums`}
          />
          <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
            {tr(
              'Mặc định 25500. Dùng để hiển thị giá USD toàn trang.',
              'Default 25500. Used for live USD display across the storefront.',
            )}
          </p>
        </div>
        <div className="min-w-0 flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
          <div className="min-w-0">
            <label htmlFor="wl-demo-mode" className="block text-xs font-semibold text-slate-800 dark:text-zinc-100">
              {tr('Cho phép chế độ Interactive Demo (?demo=1)', 'Allow Interactive Demo Mode (?demo=1)')}
            </label>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
              {tr(
                'Cho phép khách xem thử cả 6 cổng bằng dữ liệu mô phỏng an toàn.',
                'Let buyers preview all 6 portals using safe simulated data.',
              )}
            </p>
          </div>
          <input
            id="wl-demo-mode"
            type="checkbox"
            checked={Boolean(form.demoModeEnabled)}
            onChange={(e) => updateField('demoModeEnabled', e.target.checked)}
            className="h-4 w-4 shrink-0 accent-slate-900"
          />
        </div>
      </div>
    </section>
  );
}
