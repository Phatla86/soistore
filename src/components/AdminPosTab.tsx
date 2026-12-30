import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Gift,
  Minus,
  Plus,
  Printer,
  QrCode,
  Radio,
  Receipt,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { Product, ShopInfo, SizeOption } from '../types';
import type { PosReceiptRecord } from '../utils/features';
import {
  buildThermalReceiptHtml,
  countReceiptItems,
  formatReceiptPaymentLabel,
  formatReceiptVnd,
  formatShortReceiptDateTime,
  loadSavedReceiptPaperSize,
  toThermalReceiptData,
  type ReceiptPaperSize,
} from '../utils/thermalReceipt';
import {
  evaluateVoucher,
  formatVND,
  normalizePhoneForLookup,
  variantStockKey,
} from '../utils/commerce';
import { buildVietQrImageUrl } from '../utils/shopInfo';
import { AdminLiveModePanel } from './AdminLiveModePanel';
import { MobileSheet } from './MobileSheet';
import { PosProductCard } from './PosProductCard';
import { ThermalReceiptPreviewModal } from './ThermalReceiptPreviewModal';

interface AdminPosTabProps {
  products: Product[];
  shopInfo: ShopInfo;
  adminName: string;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  standalone?: boolean;
}

interface PosCartItem {
  productId: string;
  name: string;
  sku: string;
  color: string;
  size: SizeOption;
  quantity: number;
  unitPrice: number;
  imageUrl?: string;
}

type PosPaymentMethod = 'cash' | 'vietqr' | 'card' | 'gift_card';

function getProductColorNames(prod: Product): string[] {
  const names = (prod.colors || []).map((c) => c.name).filter(Boolean);
  return names.length > 0 ? names : ['Tiêu chuẩn'];
}

function getPaymentBadgeClass(method: string): string {
  switch (method) {
    case 'vietqr':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'card':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    case 'gift_card':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'cash':
    default:
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
}

export function AdminPosTab({
  products,
  shopInfo,
  adminName,
  notify,
  standalone = false,
}: AdminPosTabProps) {
  const { getAdminAuthHeaders, recordInventoryAdjustment, adminVouchers } = useApp();
  const [posMode, setPosMode] = useState<'pos' | 'live'>('pos');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [selectedColors, setSelectedColors] = useState<Record<string, string>>({});
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  // Customer & Payment
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>('cash');
  const [cashGiven, setCashGiven] = useState<string>('');
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucherCode, setAppliedVoucherCode] = useState('');
  const [voucherDiscount, setVoucherDiscount] = useState(0);
  const [giftCardInput, setGiftCardInput] = useState('');
  const [appliedGiftCard, setAppliedGiftCard] = useState<{ code: string; balance: number } | null>(
    null,
  );
  const [checkingGiftCard, setCheckingGiftCard] = useState(false);
  const [posNote, setPosNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Completed receipts synced from server
  const [receipts, setReceipts] = useState<PosReceiptRecord[]>([]);
  const [lastReceipt, setLastReceipt] = useState<PosReceiptRecord | null>(null);
  const [lastReceiptMeta, setLastReceiptMeta] = useState<{
    receiptId: string;
    customerName?: string;
    cashGiven?: number;
    changeDue?: number;
  } | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [posQrSeed, setPosQrSeed] = useState(() => Date.now().toString().slice(-6));

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const headers = await getAdminAuthHeaders();
        const r = await fetch('/api/features/admin', { headers });
        if (!r.ok) return;
        const data = await r.json();
        if (active && data && Array.isArray(data.posReceipts)) {
          setReceipts(data.posReceipts);
        }
      } catch {
        // ignore initial load error
      }
    })();
    return () => {
      active = false;
    };
  }, [getAdminAuthHeaders]);

  const itemCount = useMemo(() => cart.reduce((s, item) => s + item.quantity, 0), [cart]);
  const subtotal = useMemo(
    () => cart.reduce((s, item) => s + item.unitPrice * item.quantity, 0),
    [cart],
  );
  const afterVoucherAndManual = Math.max(0, subtotal - discountAmount - voucherDiscount);
  const giftCardDeduct = appliedGiftCard
    ? Math.min(appliedGiftCard.balance, afterVoucherAndManual)
    : 0;
  const totalDiscount = Math.min(subtotal, discountAmount + voucherDiscount + giftCardDeduct);
  const total = Math.max(0, subtotal - totalDiscount);
  const cashNum = Number(cashGiven) || 0;
  const changeDue = Math.max(0, cashNum - total);

  const handleApplyVoucher = () => {
    const code = voucherInput.trim().toUpperCase();
    if (!code) {
      setAppliedVoucherCode('');
      setVoucherDiscount(0);
      return;
    }
    const found = adminVouchers.find((v) => v.code.toUpperCase() === code);
    if (!found) {
      notify(`Không tìm thấy mã voucher ${code}.`, 'error');
      return;
    }
    const res = evaluateVoucher(found, subtotal);
    if (!res.valid) {
      notify(res.reason || 'Voucher chưa đủ điều kiện áp dụng.', 'error');
      return;
    }
    setAppliedVoucherCode(found.code);
    setVoucherDiscount(res.discount);
    notify(`Đã áp dụng voucher ${found.code} (-${formatVND(res.discount)}).`, 'success');
  };

  const handleApplyGiftCard = async () => {
    const code = giftCardInput.trim().toUpperCase();
    if (!code) {
      setAppliedGiftCard(null);
      return;
    }
    setCheckingGiftCard(true);
    try {
      const resp = await fetch('/api/features/gift-cards/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.giftCard) {
        notify(data.error || 'Mã thẻ quà tặng không hợp lệ hoặc đã hết số dư.', 'error');
        return;
      }
      setAppliedGiftCard({
        code: data.giftCard.code,
        balance: Number(data.giftCard.balance) || 0,
      });
      notify(
        `Đã áp thẻ quà tặng ${data.giftCard.code} (Số dư: ${formatVND(Number(data.giftCard.balance) || 0)}).`,
        'success',
      );
    } catch {
      notify('Không thể kiểm tra thẻ quà tặng lúc này.', 'error');
    } finally {
      setCheckingGiftCard(false);
    }
  };

  const activeProducts = useMemo(
    () => products.filter((p) => p.active !== false),
    [products],
  );
  const filteredProducts = useMemo(() => {
    if (!searchQuery.trim()) return activeProducts;
    const q = searchQuery.toLowerCase();
    return activeProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.material.toLowerCase().includes(q) ||
        p.fit.toLowerCase().includes(q),
    );
  }, [activeProducts, searchQuery]);

  const getSelectedColor = (prod: Product): string => {
    const names = getProductColorNames(prod);
    const chosen = selectedColors[prod.id];
    return chosen && names.includes(chosen) ? chosen : names[0];
  };

  const getCartQtyForVariant = (productId: string, color: string, size: SizeOption): number => {
    const found = cart.find(
      (it) => it.productId === productId && it.color === color && it.size === size,
    );
    return found ? found.quantity : 0;
  };

  const handleQuickAdd = (prod: Product, size: SizeOption) => {
    const color = getSelectedColor(prod);
    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (item) => item.productId === prod.id && item.color === color && item.size === size,
      );
      if (existingIndex >= 0) {
        return prev.map((item, idx) =>
          idx === existingIndex ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          sku: prod.sku,
          color,
          size,
          quantity: 1,
          unitPrice: prod.price,
          imageUrl: prod.imageUrl,
        },
      ];
    });
    notify(`+1 ${prod.name} (${color} · Size ${size})`, 'success');
  };

  const handleUpdateQty = (index: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item, idx) => {
          if (idx !== index) return item;
          const nextQty = item.quantity + delta;
          return nextQty > 0 ? { ...item, quantity: nextQty } : null;
        })
        .filter(Boolean) as PosCartItem[],
    );
  };

  const handleRemoveItem = (index: number) => {
    setCart((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleClearCart = () => {
    setCart([]);
    setDiscountAmount(0);
    setVoucherInput('');
    setAppliedVoucherCode('');
    setVoucherDiscount(0);
    setGiftCardInput('');
    setAppliedGiftCard(null);
    setCashGiven('');
    setCustomerName('');
    setCustomerPhone('');
    setPosNote('');
    setPosQrSeed(Date.now().toString().slice(-6));
  };

  const handleCheckout = async () => {
    if (cart.length === 0) {
      notify('Hóa đơn tại quầy đang trống.', 'error');
      return;
    }
    if (paymentMethod === 'cash' && cashGiven.trim() !== '' && cashNum < total && total > 0) {
      notify(`Khách đưa ${formatVND(cashNum)}, còn thiếu ${formatVND(total - cashNum)}.`, 'error');
      return;
    }
    if (paymentMethod === 'gift_card' && (!appliedGiftCard || giftCardDeduct <= 0)) {
      notify('Vui lòng nhập và kiểm tra mã thẻ quà tặng trước khi thanh toán.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const headers = await getAdminAuthHeaders();
      const apiPaymentMethod: 'cash' | 'vietqr' | 'card' =
        paymentMethod === 'gift_card' ? 'cash' : paymentMethod;
      const noteCombined = [
        customerName.trim() ? `Khách: ${customerName.trim()}` : '',
        paymentMethod === 'gift_card' ? 'Thanh toán bằng Thẻ quà tặng' : '',
        appliedVoucherCode ? `Voucher: ${appliedVoucherCode} (-${formatVND(voucherDiscount)})` : '',
        appliedGiftCard && giftCardDeduct > 0
          ? `GiftCard: ${appliedGiftCard.code} (-${formatVND(giftCardDeduct)})`
          : '',
        posNote.trim(),
      ]
        .filter(Boolean)
        .join(' · ');

      const resp = await fetch('/api/features/pos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          items: cart.map(({ imageUrl: _img, ...rest }) => rest),
          discount: totalDiscount,
          paymentMethod: apiPaymentMethod,
          customerPhone: normalizePhoneForLookup(customerPhone),
          note: noteCombined,
          cashierName: adminName || 'Thu ngân',
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.receipt) {
        notify(data.error || 'Không thể lưu hóa đơn bán tại quầy.', 'error');
        return;
      }
      const savedReceipt = data.receipt as PosReceiptRecord;
      if (appliedGiftCard && giftCardDeduct > 0) {
        try {
          await fetch('/api/features/gift-cards/redeem', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              code: appliedGiftCard.code,
              amount: giftCardDeduct,
              note: `Thanh toán quầy POS #${savedReceipt.receiptCode}`,
            }),
          });
        } catch {
          notify(
            `Đã lưu đơn #${savedReceipt.receiptCode} nhưng chưa trừ được số dư thẻ ${appliedGiftCard.code}.`,
            'info',
          );
        }
      }
      const failedItems: string[] = [];
      if (!data.stockDeductedOnServer) {
        for (const item of savedReceipt.items) {
          try {
            await recordInventoryAdjustment({
              productId: item.productId,
              delta: -Math.max(1, Math.floor(item.quantity)),
              type: 'sale',
              reason: `Xuất bán tại quầy (POS) #${savedReceipt.receiptCode}`,
              variantKey: variantStockKey(item.color || '', item.size || ''),
            });
          } catch {
            failedItems.push(`${item.name} (${item.size || ''})`);
          }
        }
      }
      setReceipts((prev) => [savedReceipt, ...prev]);
      setLastReceipt(savedReceipt);
      setLastReceiptMeta({
        receiptId: savedReceipt.id,
        customerName: customerName.trim() || undefined,
        cashGiven: paymentMethod === 'cash' && cashNum > 0 ? cashNum : undefined,
        changeDue: paymentMethod === 'cash' && cashNum > 0 ? changeDue : undefined,
      });
      setMobileCartOpen(false);
      setShowPrintModal(true);
      handleClearCart();
      if (failedItems.length > 0) {
        notify(
          `Đã lưu hóa đơn #${savedReceipt.receiptCode}, nhưng chưa trừ kho tự động cho: ${failedItems.join(', ')}.`,
          'info',
        );
      } else {
        notify(
          `Thanh toán hóa đơn #${savedReceipt.receiptCode} & trừ kho thành công!`,
          'success',
        );
      }
    } catch {
      notify('Lỗi kết nối máy chủ khi thanh toán tại quầy.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openReceiptPreview = (targetReceipt: PosReceiptRecord) => {
    setLastReceipt(targetReceipt);
    setShowPrintModal(true);
  };

  const handlePrintReceipt = (
    targetReceipt: PosReceiptRecord | null = lastReceipt,
    paperSize?: ReceiptPaperSize,
  ) => {
    if (!targetReceipt) return;
    const resolvedSize = paperSize ?? loadSavedReceiptPaperSize();
    const extra =
      lastReceiptMeta && lastReceiptMeta.receiptId === targetReceipt.id
        ? {
            customerName: lastReceiptMeta.customerName,
            cashGiven: lastReceiptMeta.cashGiven,
            changeDue: lastReceiptMeta.changeDue,
          }
        : undefined;
    const receiptData = toThermalReceiptData(targetReceipt, shopInfo, extra);
    const html = buildThermalReceiptHtml(receiptData, resolvedSize);
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      frame.contentWindow?.focus();
      window.setTimeout(() => {
        frame.contentWindow?.print();
      }, 60);
    }
    window.setTimeout(() => {
      if (frame.parentNode) frame.parentNode.removeChild(frame);
    }, 1500);
  };

  const todayKey = new Date().toLocaleDateString('vi-VN');
  const todayReceipts = receipts.filter(
    (r) => new Date(r.createdAt).toLocaleDateString('vi-VN') === todayKey,
  );
  const totalPosToday = todayReceipts.reduce((s, r) => s + r.total, 0);
  const qrSrc =
    paymentMethod === 'vietqr' && total > 0
      ? buildVietQrImageUrl({
          bankCode: shopInfo.bankCode || 'MB',
          accountNumber: shopInfo.accountNumber || '',
          accountName: shopInfo.accountName || shopInfo.brandName,
          amount: total,
          transferContent: `POS ${posQrSeed}`,
        })
      : null;

  const reloadReceipts = async () => {
    try {
      const headers = await getAdminAuthHeaders();
      const r = await fetch('/api/features/admin', { headers });
      if (!r.ok) return;
      const data = await r.json();
      if (data && Array.isArray(data.posReceipts)) {
        setReceipts(data.posReceipts);
      }
    } catch {
      // ignore refresh error
    }
  };

  const openStandalonePos = () => {
    window.history.pushState({}, '', '/pos');
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const renderCartBody = () => (
    <div className="space-y-4">
      {/* Cart Items */}
      <div className="max-h-[260px] divide-y divide-slate-100 overflow-y-auto overscroll-contain pr-1 lg:max-h-[280px]">
        {cart.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-8 text-center">
            <ShoppingBag className="h-7 w-7 text-slate-300" aria-hidden="true" />
            <p className="mt-2 text-xs font-semibold text-slate-500">Hóa đơn đang trống</p>
            <p className="mt-0.5 text-[11px] text-slate-400">Chạm nhanh nút Size trên thẻ áo để thêm.</p>
          </div>
        ) : (
          cart.map((item, idx) => (
            <div
              key={`${item.productId}-${item.color}-${item.size}`}
              className="flex items-center justify-between gap-2.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-slate-900">{item.name}</p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                  {item.color} · Size <strong className="text-slate-800">{item.size}</strong> ·{' '}
                  {formatVND(item.unitPrice)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleUpdateQty(idx, -1)}
                  aria-label={`Giảm số lượng ${item.name} size ${item.size}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-6 text-center font-mono text-xs font-extrabold tabular-nums">
                  {item.quantity}
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdateQty(idx, 1)}
                  aria-label={`Tăng số lượng ${item.name} size ${item.size}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveItem(idx)}
                  aria-label={`Xóa ${item.name} size ${item.size}`}
                  className="ml-0.5 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Optional customer info & discounts */}
      <div className="space-y-2 border-t border-slate-100 pt-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Tên khách (tùy chọn)"
            className="h-10 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-base focus:border-[#1D4ED8] focus:bg-white focus:outline-none md:h-9 md:text-xs"
          />
          <input
            type="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="SĐT tích điểm"
            className="h-10 rounded-xl border border-slate-200 bg-slate-50/70 px-3 font-mono text-base focus:border-[#1D4ED8] focus:bg-white focus:outline-none md:h-9 md:text-xs"
          />
        </div>

        <div className="flex items-center gap-2">
          <label className="shrink-0 whitespace-nowrap text-xs font-medium text-slate-600">
            Giảm trực tiếp (₫):
          </label>
          <input
            type="number"
            min={0}
            value={discountAmount || ''}
            onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value) || 0))}
            placeholder="0"
            className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-right font-mono text-base focus:border-[#1D4ED8] focus:bg-white focus:outline-none md:h-9 md:text-xs"
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={voucherInput}
            onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
            placeholder="Mã voucher..."
            className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 px-3 font-mono text-base uppercase focus:border-[#1D4ED8] focus:outline-none md:h-9 md:text-xs"
          />
          <button
            type="button"
            onClick={handleApplyVoucher}
            className="h-10 shrink-0 whitespace-nowrap rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-100 md:h-9"
          >
            Áp mã
          </button>
        </div>

        {(appliedVoucherCode || appliedGiftCard) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {appliedVoucherCode && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                Voucher {appliedVoucherCode}: -{formatVND(voucherDiscount)}
                <button
                  type="button"
                  onClick={() => {
                    setAppliedVoucherCode('');
                    setVoucherDiscount(0);
                    setVoucherInput('');
                  }}
                  aria-label="Gỡ mã voucher"
                  className="ml-0.5 font-bold text-emerald-900 hover:underline"
                >
                  ×
                </button>
              </span>
            )}
            {appliedGiftCard && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-[#1D4ED8]">
                Thẻ {appliedGiftCard.code}: -{formatVND(giftCardDeduct)}
                <button
                  type="button"
                  onClick={() => {
                    setAppliedGiftCard(null);
                    setGiftCardInput('');
                  }}
                  aria-label="Gỡ thẻ quà tặng"
                  className="ml-0.5 font-bold text-blue-900 hover:underline"
                >
                  ×
                </button>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Payment Methods — large tactile buttons */}
      <div className="border-t border-slate-100 pt-3">
        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
          Phương thức thanh toán
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {([
            { id: 'cash', label: 'Tiền mặt', icon: Banknote },
            { id: 'vietqr', label: 'VietQR', icon: QrCode },
            { id: 'card', label: 'Quẹt thẻ', icon: CreditCard },
            { id: 'gift_card', label: 'Trừ thẻ quà tặng', icon: Gift },
          ] as const).map((m) => {
            const Icon = m.icon;
            const active = paymentMethod === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setPaymentMethod(m.id)}
                className={`flex h-12 items-center justify-center gap-2 rounded-xl border-2 px-3 text-xs font-bold transition-colors ${
                  active
                    ? 'border-[#141413] bg-[#141413] text-[#D9FF00] shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{m.label}</span>
              </button>
            );
          })}
        </div>

        {paymentMethod === 'cash' && (
          <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">Khách đưa (₫):</span>
              <input
                type="number"
                value={cashGiven}
                onChange={(e) => setCashGiven(e.target.value)}
                placeholder={total > 0 ? total.toString() : '0'}
                className="h-10 w-36 rounded-lg border border-slate-300 bg-white px-2.5 text-right font-mono text-base font-bold focus:border-[#1D4ED8] focus:outline-none md:h-9 md:text-xs"
              />
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-xs">
              <span className="text-slate-600">Tiền thừa trả khách:</span>
              <span className="font-mono text-sm font-extrabold text-emerald-700 tabular-nums">
                {formatVND(changeDue)}
              </span>
            </div>
          </div>
        )}

        {paymentMethod === 'vietqr' && total > 0 && (
          <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3 text-center">
            <p className="text-xs font-bold text-blue-900">Quét mã VietQR thanh toán</p>
            {qrSrc ? (
              <img
                src={qrSrc}
                alt="VietQR POS"
                className="mx-auto mt-2 h-40 w-40 rounded-lg border border-slate-200 bg-white p-1"
              />
            ) : (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
                Chưa cấu hình số tài khoản ngân hàng trong mục Thông tin shop.
              </p>
            )}
            <p className="mt-1 font-mono text-sm font-extrabold text-[#1D4ED8] tabular-nums">
              {formatVND(total)}
            </p>
          </div>
        )}

        {paymentMethod === 'gift_card' && (
          <div className="mt-3 space-y-2 rounded-xl border border-blue-200 bg-blue-50/40 p-3">
            <p className="text-xs font-semibold text-slate-700">Nhập mã thẻ quà tặng để trừ trực tiếp:</p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={giftCardInput}
                onChange={(e) => setGiftCardInput(e.target.value.toUpperCase())}
                placeholder="VD: GIFT-XXXX"
                className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 font-mono text-base uppercase focus:border-[#1D4ED8] focus:outline-none md:h-9 md:text-xs"
              />
              <button
                type="button"
                disabled={checkingGiftCard}
                onClick={() => void handleApplyGiftCard()}
                className="h-10 shrink-0 whitespace-nowrap rounded-lg bg-[#1D4ED8] px-3.5 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50 md:h-9"
              >
                {checkingGiftCard ? 'Đang kiểm...' : 'Áp thẻ'}
              </button>
            </div>
            {appliedGiftCard && (
              <p className="text-[11px] font-semibold text-emerald-700">
                Số dư thẻ: {formatVND(appliedGiftCard.balance)} · Sẽ trừ: {formatVND(giftCardDeduct)}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Note */}
      <input
        type="text"
        value={posNote}
        onChange={(e) => setPosNote(e.target.value)}
        placeholder="Ghi chú hóa đơn (nếu có)..."
        className="h-10 w-full rounded-xl border border-slate-200 px-3 text-base focus:border-[#1D4ED8] focus:outline-none md:h-9 md:text-xs"
      />
    </div>
  );

  const renderCartFooter = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>Tạm tính ({itemCount} món):</span>
        <span className="font-mono font-semibold text-slate-800 tabular-nums">
          {formatVND(subtotal)}
        </span>
      </div>
      {totalDiscount > 0 && (
        <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
          <span>Tổng giảm (CK / Voucher / Thẻ):</span>
          <span className="font-mono tabular-nums">-{formatVND(totalDiscount)}</span>
        </div>
      )}
      <div className="flex items-center justify-between border-t border-slate-200 pt-2">
        <span className="text-sm font-extrabold text-slate-900">Tổng phải thu</span>
        <span className="font-mono text-lg font-extrabold text-[#1D4ED8] tabular-nums">
          {formatVND(total)}
        </span>
      </div>
      <button
        type="button"
        onClick={() => void handleCheckout()}
        disabled={cart.length === 0 || submitting}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50"
      >
        <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
        {submitting ? 'Đang xử lý...' : `Thanh toán & Xuất HĐ (${formatVND(total)})`}
      </button>
    </div>
  );

  return (
    <div className={`space-y-5 ${standalone ? 'pb-24 lg:pb-0' : 'pb-32 lg:pb-0'}`}>
      {/* Top Toolbar: Mode switcher + Standalone link + Today Revenue */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 text-xs">
            <button
              type="button"
              onClick={() => setPosMode('pos')}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold whitespace-nowrap transition-colors ${
                posMode === 'pos'
                  ? 'bg-[#141413] text-[#D9FF00]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              Bán tại quầy (POS)
            </button>
            <button
              type="button"
              onClick={() => setPosMode('live')}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold whitespace-nowrap transition-colors ${
                posMode === 'live'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-600 hover:bg-rose-50 hover:text-rose-700'
              }`}
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              Chốt đơn Live
            </button>
          </div>

          {!standalone && (
            <button
              type="button"
              onClick={openStandalonePos}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#141413] bg-white px-3.5 text-xs font-bold text-[#141413] transition-colors hover:bg-[#141413] hover:text-[#D9FF00]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Mở cổng POS toàn màn hình (/pos)
            </button>
          )}
        </div>

        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 sm:text-right">
          <p className="text-[11px] font-semibold text-blue-800">Doanh thu POS hôm nay</p>
          <p className="font-mono text-sm font-extrabold text-[#1D4ED8] tabular-nums sm:text-base">
            {formatVND(totalPosToday)} · {todayReceipts.length} HĐ
          </p>
        </div>
      </div>

      {posMode === 'live' ? (
        <AdminLiveModePanel
          products={products}
          shopInfo={shopInfo}
          adminName={adminName}
          notify={notify}
          onOrderConfirmed={() => void reloadReceipts()}
        />
      ) : (
        <>
          {/* Main 2-column POS Layout */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
            {/* Left: Product Grid with 1-Tap Size Pills */}
            <div className="space-y-4 lg:col-span-7 xl:col-span-8">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm nhanh theo tên áo, SKU, chất liệu..."
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-base font-medium shadow-xs focus:border-[#1D4ED8] focus:outline-none md:text-sm"
                />
              </div>

              {filteredProducts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                  Không tìm thấy sản phẩm khớp với "{searchQuery}".
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
                  {filteredProducts.slice(0, 48).map((prod) => {
                    const colorNames = getProductColorNames(prod);
                    const activeColor = getSelectedColor(prod);
                    return (
                      <PosProductCard
                        key={prod.id}
                        product={prod}
                        colorNames={colorNames}
                        activeColor={activeColor}
                        onSelectColor={(cName) =>
                          setSelectedColors((prev) => ({ ...prev, [prod.id]: cName }))
                        }
                        getCartQty={(size) => getCartQtyForVariant(prod.id, activeColor, size)}
                        onAddSize={(size) => handleQuickAdd(prod, size)}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Desktop/Tablet Sticky Cart & Checkout Panel */}
            <aside className="hidden lg:sticky lg:top-[calc(var(--app-header-offset,56px)+1rem)] lg:col-span-5 lg:block xl:col-span-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="flex items-center gap-2 font-display text-sm font-extrabold text-slate-900">
                    <Receipt className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                    Hóa đơn hiện tại ({itemCount} món)
                  </h3>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearCart}
                      className="text-[11px] font-semibold text-rose-600 hover:underline"
                    >
                      Xóa hết
                    </button>
                  )}
                </div>
                <div className="mt-3">{renderCartBody()}</div>
                <div className="mt-4 border-t border-slate-200 pt-3">{renderCartFooter()}</div>
              </div>
            </aside>
          </div>

          {/* Mobile Fixed Bottom Floating Cart Bar */}
          <div
            className={`fixed inset-x-0 z-40 border-t border-slate-200 bg-white/95 px-3 py-2 backdrop-blur-md lg:hidden ${
              standalone
                ? 'bottom-0 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] shadow-[0_-8px_24px_rgba(15,23,42,0.08)]'
                : 'bottom-[calc(env(safe-area-inset-bottom,0px)+72px)] shadow-[0_-6px_18px_rgba(15,23,42,0.08)]'
            }`}
          >
            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              className="flex h-12 w-full items-center justify-between gap-3 rounded-xl bg-[#141413] px-4 text-white transition-transform active:scale-[0.99]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="inline-flex h-7 min-w-[28px] shrink-0 items-center justify-center rounded-lg bg-[#D9FF00] px-1.5 font-mono text-xs font-extrabold text-[#141413] tabular-nums">
                  {itemCount}
                </span>
                <span className="truncate text-xs font-bold">
                  {itemCount} món ·{' '}
                  <span className="font-mono text-[#D9FF00] tabular-nums">
                    {formatReceiptVnd(total)}
                  </span>
                </span>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-extrabold text-[#D9FF00]">
                Thanh toán
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </button>
          </div>

          {/* Mobile Cart Bottom Sheet */}
          <MobileSheet
            open={mobileCartOpen}
            onClose={() => setMobileCartOpen(false)}
            title={`Hóa đơn tại quầy (${itemCount} món)`}
            subtitle="Chỉnh số lượng, chọn phương thức thanh toán và xuất hóa đơn"
            footer={renderCartFooter()}
          >
            <div className="space-y-3">
              {cart.length > 0 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleClearCart}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Xóa toàn bộ hóa đơn
                  </button>
                </div>
              )}
              {renderCartBody()}
            </div>
          </MobileSheet>

          {/* POS Receipt History — Cards on Mobile (< md), Table on Desktop (>= md) */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3 sm:px-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Lịch sử hóa đơn POS ({receipts.length})
              </h3>
            </div>

            {/* Mobile Vertical Cards (< md) */}
            <div className="space-y-2.5 p-3 md:hidden">
              {receipts.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  Chưa có hóa đơn POS nào được lưu.
                </p>
              ) : (
                receipts.slice(0, 20).map((r) => {
                  const totalItems = countReceiptItems(r);
                  return (
                    <article
                      key={r.id}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-baseline gap-2">
                          <span className="shrink-0 font-mono text-sm font-bold text-slate-900">
                            {r.receiptCode}
                          </span>
                          <span className="truncate text-[11px] text-slate-500 tabular-nums">
                            {formatShortReceiptDateTime(r.createdAt)}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${getPaymentBadgeClass(r.paymentMethod)}`}
                        >
                          {formatReceiptPaymentLabel(r.paymentMethod)}
                        </span>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-[11px] text-slate-500">
                            {r.cashierName || 'Thu ngân'} · {totalItems} món
                          </p>
                          <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                            {formatReceiptVnd(r.total)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openReceiptPreview(r)}
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-50"
                        >
                          <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          In bill
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Mã hóa đơn</th>
                    <th className="px-4 py-2.5 font-semibold">Thu ngân</th>
                    <th className="px-4 py-2.5 font-semibold">Phương thức</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Tổng thu</th>
                    <th className="px-4 py-2.5 text-center font-semibold">In lại</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receipts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        Chưa có hóa đơn POS nào được lưu.
                      </td>
                    </tr>
                  ) : (
                    receipts.slice(0, 20).map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/50">
                        <td className="px-4 py-2.5">
                          <span className="font-mono font-bold text-slate-900">{r.receiptCode}</span>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {formatShortReceiptDateTime(r.createdAt)} · {countReceiptItems(r)} món
                          </p>
                        </td>
                        <td className="px-4 py-2.5 text-slate-700">{r.cashierName}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${getPaymentBadgeClass(r.paymentMethod)}`}
                          >
                            {formatReceiptPaymentLabel(r.paymentMethod)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 tabular-nums">
                          {formatReceiptVnd(r.total)}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => openReceiptPreview(r)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-50"
                          >
                            <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            In bill
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <ThermalReceiptPreviewModal
            open={showPrintModal && Boolean(lastReceipt)}
            data={
              lastReceipt
                ? toThermalReceiptData(
                    lastReceipt,
                    shopInfo,
                    lastReceiptMeta && lastReceiptMeta.receiptId === lastReceipt.id
                      ? {
                          customerName: lastReceiptMeta.customerName,
                          cashGiven: lastReceiptMeta.cashGiven,
                          changeDue: lastReceiptMeta.changeDue,
                        }
                      : undefined,
                  )
                : null
            }
            onClose={() => setShowPrintModal(false)}
            onPrint={(paperSize) => handlePrintReceipt(lastReceipt, paperSize)}
          />
        </>
      )}
    </div>
  );
}
