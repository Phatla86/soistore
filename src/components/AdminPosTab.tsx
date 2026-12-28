import React, { useEffect, useState } from 'react';
import {
  ShoppingBag,
  Search,
  Plus,
  Minus,
  Trash2,
  Printer,
  CreditCard,
  QrCode,
  Banknote,
  CheckCircle2,
  Receipt,
  Radio,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { Order, Product, ShopInfo, SizeOption } from '../types';
import { buildPrintableOrderHtml, type PosReceiptRecord } from '../utils/features';
import { evaluateVoucher, formatVND, normalizePhoneForLookup, variantStockKey } from '../utils/commerce';
import { buildVietQrImageUrl } from '../utils/shopInfo';
import { AdminLiveModePanel } from './AdminLiveModePanel';

interface AdminPosTabProps {
  products: Product[];
  shopInfo: ShopInfo;
  adminName: string;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface PosCartItem {
  productId: string;
  name: string;
  sku: string;
  color: string;
  size: SizeOption;
  quantity: number;
  unitPrice: number;
}

export function AdminPosTab({ products, shopInfo, adminName, notify }: AdminPosTabProps) {
  const { getAdminAuthHeaders, recordInventoryAdjustment, adminVouchers } = useApp();
  const [posMode, setPosMode] = useState<'pos' | 'live'>('pos');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<SizeOption>('L');

  // Customer & Payment
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'vietqr' | 'card'>('cash');
  const [cashGiven, setCashGiven] = useState<string>('');
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucherCode, setAppliedVoucherCode] = useState('');
  const [voucherDiscount, setVoucherDiscount] = useState(0);
  const [giftCardInput, setGiftCardInput] = useState('');
  const [appliedGiftCard, setAppliedGiftCard] = useState<{ code: string; balance: number } | null>(null);
  const [checkingGiftCard, setCheckingGiftCard] = useState(false);
  const [posNote, setPosNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Completed receipts synced from server
  const [receipts, setReceipts] = useState<PosReceiptRecord[]>([]);
  const [lastReceipt, setLastReceipt] = useState<PosReceiptRecord | null>(null);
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

  const subtotal = cart.reduce((s, item) => s + item.unitPrice * item.quantity, 0);
  const afterVoucherAndManual = Math.max(0, subtotal - discountAmount - voucherDiscount);
  const giftCardDeduct = appliedGiftCard ? Math.min(appliedGiftCard.balance, afterVoucherAndManual) : 0;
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
      setAppliedGiftCard({ code: data.giftCard.code, balance: Number(data.giftCard.balance) || 0 });
      notify(`Đã áp thẻ quà tặng ${data.giftCard.code} (Số dư: ${formatVND(Number(data.giftCard.balance) || 0)}).`, 'success');
    } catch {
      notify('Không thể kiểm tra thẻ quà tặng lúc này.', 'error');
    } finally {
      setCheckingGiftCard(false);
    }
  };

  // Filter products
  const activeProducts = products.filter((p) => p.active !== false);
  const filteredProducts = activeProducts.filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.material.toLowerCase().includes(q) ||
      p.fit.toLowerCase().includes(q)
    );
  });

  const getProductColorNames = (prod: Product): string[] => {
    const names = (prod.colors || []).map((c) => c.name).filter(Boolean);
    return names.length > 0 ? names : ['Tiêu chuẩn'];
  };

  const handleSelectProduct = (prod: Product) => {
    setSelectedProduct(prod);
    const colorNames = getProductColorNames(prod);
    setSelectedColor(colorNames[0]);
    const sizes = prod.sizes && prod.sizes.length > 0 ? prod.sizes : (['L'] as SizeOption[]);
    setSelectedSize(sizes[0]);
  };

  const handleAddToCart = () => {
    if (!selectedProduct) return;
    const existingIndex = cart.findIndex(
      (item) =>
        item.productId === selectedProduct.id &&
        item.color === selectedColor &&
        item.size === selectedSize,
    );

    if (existingIndex >= 0) {
      setCart((prev) =>
        prev.map((item, idx) =>
          idx === existingIndex ? { ...item, quantity: item.quantity + 1 } : item,
        ),
      );
    } else {
      const newItem: PosCartItem = {
        productId: selectedProduct.id,
        name: selectedProduct.name,
        sku: selectedProduct.sku,
        color: selectedColor,
        size: selectedSize,
        quantity: 1,
        unitPrice: selectedProduct.price,
      };
      setCart((prev) => [...prev, newItem]);
    }
    notify(`Đã thêm ${selectedProduct.name} (${selectedColor} - ${selectedSize}) vào hóa đơn.`, 'success');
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
      notify('Giỏ hàng tại quầy đang trống.', 'error');
      return;
    }
    if (paymentMethod === 'cash' && cashNum < total && total > 0) {
      notify(`Khách đưa ${formatVND(cashNum)}, còn thiếu ${formatVND(total - cashNum)}.`, 'error');
      return;
    }
    setSubmitting(true);
    try {
      const headers = await getAdminAuthHeaders();
      const noteCombined = [
        customerName.trim() ? `Khách: ${customerName.trim()}` : '',
        appliedVoucherCode ? `Voucher: ${appliedVoucherCode} (-${formatVND(voucherDiscount)})` : '',
        appliedGiftCard && giftCardDeduct > 0 ? `GiftCard: ${appliedGiftCard.code} (-${formatVND(giftCardDeduct)})` : '',
        posNote.trim(),
      ]
        .filter(Boolean)
        .join(' · ');
      const resp = await fetch('/api/features/pos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          items: cart,
          discount: totalDiscount,
          paymentMethod,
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
          notify(`Đã lưu đơn #${savedReceipt.receiptCode} nhưng chưa trừ được số dư thẻ ${appliedGiftCard.code}.`, 'info');
        }
      }
      // Automatically deduct sold POS items from Firestore inventory & write inventory ledger
      const failedItems: string[] = [];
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
      setReceipts((prev) => [savedReceipt, ...prev]);
      setLastReceipt(savedReceipt);
      setShowPrintModal(true);
      handleClearCart();
      if (failedItems.length > 0) {
        notify(
          `Đã lưu hóa đơn #${savedReceipt.receiptCode}, nhưng chưa trừ kho tự động cho: ${failedItems.join(', ')}. Vui lòng kiểm tra tồn kho.`,
          'info',
        );
      } else {
        notify(`Thanh toán đơn quầy #${savedReceipt.receiptCode} & tự động trừ kho thành công!`, 'success');
      }
    } catch {
      notify('Lỗi kết nối máy chủ khi thanh toán tại quầy.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintReceipt = (targetReceipt: PosReceiptRecord | null = lastReceipt) => {
    if (!targetReceipt) return;
    const noteMatch = (targetReceipt.note || '').match(/^Khách:\s*([^·]+)/);
    const receiptCustomerName = noteMatch?.[1]?.trim() || customerName.trim() || 'Khách tại quầy';
    const pseudoOrder: Order = {
      id: targetReceipt.id,
      orderCode: targetReceipt.receiptCode,
      userId: 'pos',
      customerName: receiptCustomerName,
      customerEmail: '',
      customerPhone: targetReceipt.customerPhone || 'Tại cửa hàng',
      shippingAddress: shopInfo.address || 'Mua trực tiếp tại cửa hàng',
      note: targetReceipt.note || '',
      items: targetReceipt.items.map((item) => ({
        productId: item.productId,
        name: item.name,
        price: item.unitPrice,
        imageUrl: '',
        size: item.size,
        color: item.color,
        quantity: item.quantity,
      })),
      subtotal: targetReceipt.subtotal,
      discount: targetReceipt.discount,
      shippingFee: 0,
      total: targetReceipt.total,
      voucherCode: '',
      paymentMethod: targetReceipt.paymentMethod === 'vietqr' ? 'vietqr' : 'cod',
      paymentStatus: 'paid',
      paymentRef: targetReceipt.receiptCode,
      status: 'delivered',
      trackingNote: `POS · ${targetReceipt.cashierName}`,
    };
    const html = buildPrintableOrderHtml(
      pseudoOrder,
      shopInfo.brandName,
      shopInfo.address || 'Việt Nam',
      shopInfo.hotline || '1900 6868',
      'k80',
    );
    const frame = document.createElement('iframe');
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
      frame.contentWindow?.print();
    }
    setTimeout(() => {
      if (frame.parentNode) frame.parentNode.removeChild(frame);
    }, 1000);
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

  return (
    <div className="space-y-6">
      {/* Sub-mode switcher: Counter POS vs Livestream Live Mode */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 text-xs">
        <button
          type="button"
          onClick={() => setPosMode('pos')}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold transition-colors whitespace-nowrap ${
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
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold transition-colors whitespace-nowrap ${
            posMode === 'live'
              ? 'bg-rose-600 text-white'
              : 'text-slate-600 hover:bg-rose-50 hover:text-rose-700'
          }`}
        >
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
          Chốt đơn Live (Giữ kho 15p)
        </button>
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
      {/* Top Banner */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 sm:text-2xl flex items-center gap-2">
            <ShoppingBag className="h-6 w-6 text-[#1D4ED8]" />
            Bán hàng tại quầy (POS)
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Dành riêng cho nhân viên &amp; quản lý cửa hàng · Tạo đơn nhanh, quét mã vạch &amp; in phiếu thu
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-1.5 text-right shadow-2xs">
            <p className="text-[11px] font-semibold text-blue-800">Doanh thu POS hôm nay</p>
            <p className="font-mono text-base font-bold text-[#1D4ED8] tabular-nums">
              {formatVND(totalPosToday)} ({todayReceipts.length} hóa đơn)
            </p>
          </div>
        </div>
      </div>

      {/* Main 2-column POS Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Product Selection & Catalog (7 cols) */}
        <div className="space-y-4 lg:col-span-7">
          {/* Search bar */}
          <div className="relative">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Quét mã vạch, SKU hoặc gõ tên sản phẩm..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-xs font-medium shadow-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          {/* Product grid / list */}
          <div className="max-h-[380px] space-y-2 overflow-y-auto overscroll-contain pr-1">
            {filteredProducts.slice(0, 30).map((prod) => {
              const isSelected = selectedProduct?.id === prod.id;
              return (
                <div
                  key={prod.id}
                  onClick={() => handleSelectProduct(prod)}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 transition-colors ${
                    isSelected
                      ? 'border-[#1D4ED8] bg-blue-50/40 ring-1 ring-[#1D4ED8]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={prod.imageUrl || 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=100'}
                      alt={prod.name}
                      className="h-12 w-12 rounded-lg object-cover bg-slate-100"
                    />
                    <div>
                      <p className="text-xs font-bold text-slate-900 line-clamp-1">{prod.name}</p>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-mono font-medium text-[#1D4ED8]">{prod.sku}</span>
                        <span>· Tồn: {prod.stock}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {formatVND(prod.price)}
                    </p>
                    <span className="text-[10px] text-blue-600 font-semibold hover:underline">
                      Chọn size/màu
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected Product Variant Picker */}
          {selectedProduct && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-900">{selectedProduct.name}</p>
                  <p className="font-mono text-[11px] text-[#1D4ED8]">{selectedProduct.sku}</p>
                </div>
                <p className="font-mono text-sm font-extrabold text-[#1D4ED8]">
                  {formatVND(selectedProduct.price)}
                </p>
              </div>

              {/* Color picker */}
              <div className="mt-3">
                <label className="text-[11px] font-semibold text-slate-700">Màu sắc:</label>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {getProductColorNames(selectedProduct).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSelectedColor(c)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        selectedColor === c
                          ? 'bg-[#1D4ED8] text-white shadow-xs'
                          : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              {/* Size picker */}
              <div className="mt-2.5">
                <label className="text-[11px] font-semibold text-slate-700">Kích thước (Size):</label>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {(selectedProduct.sizes && selectedProduct.sizes.length > 0
                    ? selectedProduct.sizes
                    : ['S', 'M', 'L', 'XL']
                  ).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSelectedSize(s as SizeOption)}
                      className={`rounded-lg px-2.5 py-1 font-mono text-xs font-bold transition-colors ${
                        selectedSize === s
                          ? 'bg-[#1D4ED8] text-white shadow-xs'
                          : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Add to POS Cart button */}
              <button
                type="button"
                onClick={handleAddToCart}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#1E40AF]"
              >
                <Plus className="h-4 w-4" />
                Thêm vào hóa đơn ({selectedColor} - Size {selectedSize})
              </button>
            </div>
          )}
        </div>

        {/* Right Column: Active POS Order / Cart (5 cols) */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Receipt className="h-4 w-4 text-[#1D4ED8]" />
                Hóa đơn bán tại quầy ({cart.length})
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

            {/* Cart Items List */}
            <div className="mt-3 max-h-[220px] divide-y divide-slate-100 overflow-y-auto pr-1">
              {cart.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  Chưa có sản phẩm trong hóa đơn. Chọn sản phẩm từ danh mục bên trái.
                </p>
              ) : (
                cart.map((item, idx) => (
                  <div key={`${item.productId}-${item.color}-${item.size}`} className="py-2.5 flex items-center justify-between">
                    <div className="flex-1 pr-2">
                      <p className="text-xs font-bold text-slate-900 line-clamp-1">{item.name}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {item.color} · Size {item.size} · {formatVND(item.unitPrice)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleUpdateQty(idx, -1)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center font-mono text-xs font-bold">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQty(idx, 1)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(idx)}
                        className="ml-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Customer Information (optional) */}
            <div className="mt-4 border-t border-slate-100 pt-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Tên khách (nếu có)"
                  className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="SĐT tích điểm"
                  className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs font-mono focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-600 whitespace-nowrap">Giảm trực tiếp (₫):</label>
                <input
                  type="number"
                  min={0}
                  value={discountAmount || ''}
                  onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0"
                  className="h-8 flex-1 rounded-lg border border-slate-200 px-2.5 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={voucherInput}
                    onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                    placeholder="Nhập mã voucher giảm giá..."
                    className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 font-mono text-xs uppercase focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleApplyVoucher}
                    className="h-9 shrink-0 whitespace-nowrap rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Áp mã
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={giftCardInput}
                    onChange={(e) => setGiftCardInput(e.target.value.toUpperCase())}
                    placeholder="Nhập mã thẻ quà tặng..."
                    className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 font-mono text-xs uppercase focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={checkingGiftCard}
                    onClick={() => void handleApplyGiftCard()}
                    className="h-9 shrink-0 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-100 disabled:opacity-50"
                  >
                    {checkingGiftCard ? '...' : 'Trừ thẻ'}
                  </button>
                </div>
              </div>
              {(appliedVoucherCode || appliedGiftCard) && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {appliedVoucherCode && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                      Voucher {appliedVoucherCode}: -{formatVND(voucherDiscount)}
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedVoucherCode('');
                          setVoucherDiscount(0);
                          setVoucherInput('');
                        }}
                        className="ml-0.5 text-emerald-900 hover:underline"
                      >
                        ×
                      </button>
                    </span>
                  )}
                  {appliedGiftCard && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-[#1D4ED8]">
                      Thẻ {appliedGiftCard.code}: -{formatVND(giftCardDeduct)}
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedGiftCard(null);
                          setGiftCardInput('');
                        }}
                        className="ml-0.5 text-blue-900 hover:underline"
                      >
                        ×
                      </button>
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Payment Method Selector */}
            <div className="mt-3 border-t border-slate-100 pt-3">
              <label className="text-[11px] font-semibold text-slate-700">Phương thức thanh toán:</label>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('cash')}
                  className={`flex flex-col items-center justify-center rounded-xl border p-2 text-xs font-semibold transition-colors ${
                    paymentMethod === 'cash'
                      ? 'border-[#1D4ED8] bg-blue-50/70 text-[#1D4ED8]'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Banknote className="h-4 w-4 mb-1" />
                  Tiền mặt
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod('vietqr')}
                  className={`flex flex-col items-center justify-center rounded-xl border p-2 text-xs font-semibold transition-colors ${
                    paymentMethod === 'vietqr'
                      ? 'border-[#1D4ED8] bg-blue-50/70 text-[#1D4ED8]'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <QrCode className="h-4 w-4 mb-1" />
                  VietQR
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod('card')}
                  className={`flex flex-col items-center justify-center rounded-xl border p-2 text-xs font-semibold transition-colors ${
                    paymentMethod === 'card'
                      ? 'border-[#1D4ED8] bg-blue-50/70 text-[#1D4ED8]'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <CreditCard className="h-4 w-4 mb-1" />
                  Quẹt thẻ POS
                </button>
              </div>

              {/* Cash given & change due calculation */}
              {paymentMethod === 'cash' && (
                <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-600 font-medium">Khách đưa (₫):</span>
                    <input
                      type="number"
                      value={cashGiven}
                      onChange={(e) => setCashGiven(e.target.value)}
                      placeholder={total.toString()}
                      className="h-8 w-32 rounded border border-slate-300 bg-white px-2 font-mono text-xs text-right font-bold focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200">
                    <span className="text-slate-600">Tiền thừa trả khách:</span>
                    <span className="font-mono font-bold text-emerald-700">{formatVND(changeDue)}</span>
                  </div>
                </div>
              )}

              {/* Dynamic VietQR display */}
              {paymentMethod === 'vietqr' && total > 0 && (
                <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3 text-center">
                  <p className="text-xs font-bold text-blue-900">Quét mã VietQR thanh toán</p>
                  {qrSrc ? (
                    <img
                      src={qrSrc}
                      alt="VietQR POS"
                      className="mx-auto mt-2 h-36 w-36 rounded-lg border border-slate-200 bg-white p-1"
                    />
                  ) : (
                    <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
                      Chưa cấu hình số tài khoản ngân hàng trong mục Thông tin shop.
                    </p>
                  )}
                  <p className="mt-1 font-mono text-xs font-bold text-[#1D4ED8]">{formatVND(total)}</p>
                </div>
              )}
            </div>

            {/* Totals Summary & Submit Button */}
            <div className="mt-4 border-t border-slate-200 pt-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Tạm tính hàng ({cart.reduce((s, i) => s + i.quantity, 0)} món):</span>
                <span className="font-mono">{formatVND(subtotal)}</span>
              </div>
              {totalDiscount > 0 && (
                <div className="flex items-center justify-between text-xs text-emerald-600 font-semibold">
                  <span>Tổng giảm giá (Chiết khấu / Voucher / Thẻ):</span>
                  <span className="font-mono">-{formatVND(totalDiscount)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-sm font-extrabold text-slate-900 pt-1 border-t border-slate-100">
                <span>Tổng phải thu:</span>
                <span className="font-mono text-base text-[#1D4ED8]">{formatVND(total)}</span>
              </div>

              <button
                type="button"
                onClick={handleCheckout}
                disabled={cart.length === 0 || submitting}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-5 w-5" />
                {submitting ? 'Đang lưu...' : `Thanh toán & Xuất hóa đơn (${formatVND(total)})`}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* POS Receipt History */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 bg-slate-50 px-5 py-3 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Lịch sử hóa đơn bán tại quầy ({receipts.length})
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Mã hóa đơn</th>
                <th className="px-4 py-2.5 font-semibold">Thu ngân</th>
                <th className="px-4 py-2.5 font-semibold">Thanh toán</th>
                <th className="px-4 py-2.5 font-semibold text-right">Tổng thu</th>
                <th className="px-4 py-2.5 font-semibold text-center">In lại</th>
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
                      <span className="font-mono font-bold text-[#1D4ED8]">{r.receiptCode}</span>
                      <p className="text-[10px] text-slate-400">
                        {new Date(r.createdAt).toLocaleString('vi-VN')}
                      </p>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{r.cashierName}</td>
                    <td className="px-4 py-2.5 font-mono uppercase text-slate-600">{r.paymentMethod}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 tabular-nums">
                      {formatVND(r.total)}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => handlePrintReceipt(r)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3 w-3" />
                        In phiếu
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Receipt Preview & Print */}
      {showPrintModal && lastReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            {/* Printable Receipt Area */}
            <div id="pos-print-area" className="border-b border-dashed border-slate-300 pb-4 text-center">
              <h3 className="font-bold text-slate-900 text-base">{shopInfo.brandName}</h3>
              <p className="text-[11px] text-slate-500">{shopInfo.address || 'Hồ Chí Minh, Việt Nam'}</p>
              <p className="text-[11px] text-slate-500">Hotline: {shopInfo.hotline || '1900 6868'}</p>
              <p className="mt-2 font-mono text-xs font-bold text-slate-800">
                PHIẾU THANH TOÁN QUẦY #{lastReceipt.receiptCode}
              </p>
              <p className="text-[10px] text-slate-400">
                {new Date(lastReceipt.createdAt).toLocaleString('vi-VN')} · Thu ngân: {lastReceipt.cashierName}
              </p>
            </div>

            <div className="py-3 text-xs divide-y divide-slate-100">
              {lastReceipt.items.map((i) => (
                <div key={`${i.productId}-${i.color}-${i.size}`} className="py-1.5 flex justify-between">
                  <div>
                    <p className="font-semibold text-slate-800">{i.name}</p>
                    <p className="text-[11px] text-slate-400">{i.color} · Size {i.size} x {i.quantity}</p>
                  </div>
                  <p className="font-mono font-bold text-slate-800 tabular-nums">
                    {formatVND(i.unitPrice * i.quantity)}
                  </p>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-200 pt-2 space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Tạm tính:</span>
                <span className="font-mono">{formatVND(lastReceipt.subtotal)}</span>
              </div>
              {lastReceipt.discount > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>Chiết khấu:</span>
                  <span className="font-mono">-{formatVND(lastReceipt.discount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm text-slate-900 pt-1 border-t border-slate-100">
                <span>Tổng tiền:</span>
                <span className="font-mono text-[#1D4ED8]">{formatVND(lastReceipt.total)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-500 pt-1">
                <span>Phương thức:</span>
                <span className="font-semibold uppercase">{lastReceipt.paymentMethod}</span>
              </div>
            </div>

            <p className="mt-4 text-center text-[10px] text-slate-400">
              Cảm ơn quý khách đã ủng hộ {shopInfo.brandName}!
            </p>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="flex-1 rounded-lg border border-slate-300 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => handlePrintReceipt(lastReceipt)}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] py-2.5 text-xs font-bold text-white hover:bg-[#1E40AF]"
              >
                <Printer className="h-4 w-4" />
                In hóa đơn (K80 / A6)
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
