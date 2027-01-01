import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Banknote,
  Barcode,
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
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useBranding } from '../contexts/BrandingContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useDemoMode } from '../contexts/DemoContext';
import { useI18n } from '../contexts/LanguageContext';
import { computeDisplayPricingBreakdown, formatUsdAmount } from '../utils/currency';
import type { Product, ShopInfo, SizeOption } from '../types';
import type { PosReceiptRecord } from '../utils/features';
import {
  buildLocalPosReceipt,
  consumeBarcodeKeyEvent,
  countOfflinePosOrders,
  createBarcodeKeyBuffer,
  enqueueOfflinePosOrder,
  findProductByBarcodeOrSku,
  generatePosIdempotencyKey,
  listOfflinePosOrders,
  removeOfflinePosOrder,
  updateOfflinePosOrderError,
  type OfflinePosOrder,
} from '../utils/posOfflineQueue';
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
import { PosBarcodeScannerModal } from './PosBarcodeScannerModal';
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
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-500/35';
    case 'card':
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200';
    case 'gift_card':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-500/35';
    case 'cash':
    default:
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-500/35';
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
  const { branding } = useBranding();
  const { isDemoMode, notifyDemoSimulated } = useDemoMode();
  const { language, tr } = useI18n();
  const brandedShopInfo = useMemo(
    () => ({
      brandName: branding.brandName || shopInfo.brandName,
      address: branding.address || shopInfo.address,
      hotline: branding.hotline || shopInfo.hotline,
      exchangeDays: branding.exchangeDays,
      website: branding.website,
    }),
    [branding, shopInfo],
  );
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
  const [scannerOpen, setScannerOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const usbBufferRef = useRef(createBarcodeKeyBuffer());

  const refreshQueueCount = useCallback(async () => {
    try {
      const count = await countOfflinePosOrders();
      setPendingQueueCount(count);
    } catch {
      // ignore IndexedDB count read failure
    }
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    if (syncingQueue) return;
    const pending = await listOfflinePosOrders().catch(() => [] as OfflinePosOrder[]);
    if (pending.length === 0) {
      setPendingQueueCount(0);
      return;
    }

    if (isDemoMode) {
      for (const order of pending) {
        await removeOfflinePosOrder(order.idempotencyKey);
      }
      setPendingQueueCount(0);
      notifyDemoSimulated(
        tr(
          `Mô phỏng đồng bộ ${pending.length} hóa đơn ngoại tuyến (idempotency keys).`,
          `Simulated syncing ${pending.length} offline receipts (idempotency keys).`,
        ),
      );
      notify(
        tr(
          `Demo Mode: đã đồng bộ cục bộ ${pending.length} hóa đơn.`,
          `Demo Mode: locally synced ${pending.length} queued receipts.`,
        ),
        'success',
      );
      return;
    }

    setSyncingQueue(true);
    let synced = 0;
    let failed = 0;
    try {
      const headers = await getAdminAuthHeaders();
      for (const order of pending) {
        try {
          const resp = await fetch('/api/features/pos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: JSON.stringify({
              idempotencyKey: order.idempotencyKey,
              receiptCode: order.receiptCode,
              items: order.items,
              discount: order.discount,
              paymentMethod: order.paymentMethod,
              customerPhone: order.customerPhone,
              note: order.note,
              cashierName: order.cashierName,
            }),
          });
          const data = (await resp.json().catch(() => ({}))) as {
            receipt?: PosReceiptRecord;
            error?: string;
          };
          if (resp.ok && data.receipt) {
            await removeOfflinePosOrder(order.idempotencyKey);
            setReceipts((prev) => {
              const withoutLocal = prev.filter((r) => r.idempotencyKey !== order.idempotencyKey);
              return [data.receipt!, ...withoutLocal];
            });
            synced += 1;
          } else {
            await updateOfflinePosOrderError(order.idempotencyKey, data.error || `HTTP ${resp.status}`);
            failed += 1;
          }
        } catch {
          await updateOfflinePosOrderError(order.idempotencyKey, 'Network error');
          failed += 1;
        }
      }
      await refreshQueueCount();
      if (synced > 0) {
        notify(
          tr(
            `Đã đồng bộ ${synced} hóa đơn ngoại tuyến lên máy chủ${failed > 0 ? ` (${failed} lỗi)` : ''}.`,
            `Synced ${synced} offline receipt(s) to server${failed > 0 ? ` (${failed} failed)` : ''}.`,
          ),
          failed > 0 ? 'info' : 'success',
        );
      } else if (failed > 0) {
        notify(
          tr(
            `Chưa thể đồng bộ ${failed} hóa đơn ngoại tuyến. Hệ thống sẽ thử lại khi có mạng.`,
            `Failed to sync ${failed} offline receipt(s). Will retry when online.`,
          ),
          'error',
        );
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [getAdminAuthHeaders, isDemoMode, notify, notifyDemoSimulated, refreshQueueCount, syncingQueue, tr]);

  useEffect(() => {
    void refreshQueueCount();
  }, [refreshQueueCount]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncOfflineQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineQueue]);

  useEffect(() => {
    if (posMode !== 'pos' || scannerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;
      if (isTyping) return;
      const { nextState, scannedCode } = consumeBarcodeKeyEvent(
        usbBufferRef.current,
        event.key,
        Date.now(),
      );
      usbBufferRef.current = nextState;
      if (!scannedCode) return;
      const matched = findProductByBarcodeOrSku(products, scannedCode);
      if (matched) {
        event.preventDefault();
        const fallbackSize: SizeOption = matched.sizes?.[0] || 'M';
        handleQuickAdd(matched, fallbackSize);
      } else {
        notify(
          tr(`Không tìm thấy sản phẩm mã ${scannedCode}.`, `No product found for barcode ${scannedCode}.`),
          'error',
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    let active = true;
    if (isDemoMode) return;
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
  }, [getAdminAuthHeaders, isDemoMode]);

  const { currency, exchangeRate, formatPrice } = useCurrency();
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
  const posBreakdown = useMemo(
    () =>
      computeDisplayPricingBreakdown({
        subtotalVnd: subtotal,
        discountVnd: totalDiscount,
        currency,
        lang: language,
        exchangeRate,
      }),
    [subtotal, totalDiscount, currency, language, exchangeRate],
  );
  const cashNum = Number(cashGiven) || 0;
  const cashGivenVnd = currency === 'USD' ? Math.round(cashNum * exchangeRate) : cashNum;
  const changeDue = Math.max(0, cashGivenVnd - total);
  const changeDueDisplay = useMemo(() => {
    if (currency === 'USD') {
      const diffUsd = Math.max(0, Math.round((cashNum - posBreakdown.total) * 100) / 100);
      return formatUsdAmount(diffUsd);
    }
    return formatPrice(Math.max(0, cashNum - total));
  }, [currency, cashNum, posBreakdown.total, total, formatPrice]);

  const handleApplyVoucher = () => {
    const code = voucherInput.trim().toUpperCase();
    if (!code) {
      setAppliedVoucherCode('');
      setVoucherDiscount(0);
      return;
    }
    const found = adminVouchers.find((v) => v.code.toUpperCase() === code);
    if (!found) {
      notify(tr(`Không tìm thấy mã voucher ${code}.`, `Voucher code ${code} not found.`), 'error');
      return;
    }
    const res = evaluateVoucher(found, subtotal);
    if (!res.valid) {
      notify(res.reason || tr('Voucher chưa đủ điều kiện áp dụng.', 'Voucher is not eligible for this order.'), 'error');
      return;
    }
    setAppliedVoucherCode(found.code);
    setVoucherDiscount(res.discount);
    notify(tr(`Đã áp dụng voucher ${found.code} (-${formatVND(res.discount)}).`, `Applied voucher ${found.code} (-${formatVND(res.discount)}).`), 'success');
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
        notify(data.error || tr('Mã thẻ quà tặng không hợp lệ hoặc đã hết số dư.', 'Gift card code is invalid or has zero balance.'), 'error');
        return;
      }
      setAppliedGiftCard({
        code: data.giftCard.code,
        balance: Number(data.giftCard.balance) || 0,
      });
      notify(
        tr(
          `Đã áp thẻ quà tặng ${data.giftCard.code} (Số dư: ${formatVND(Number(data.giftCard.balance) || 0)}).`,
          `Applied gift card ${data.giftCard.code} (Balance: ${formatVND(Number(data.giftCard.balance) || 0)}).`,
        ),
        'success',
      );
    } catch {
      notify(tr('Không thể kiểm tra thẻ quà tặng lúc này.', 'Unable to verify gift card right now.'), 'error');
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
      notify(tr('Hóa đơn tại quầy đang trống.', 'Current bill is empty.'), 'error');
      return;
    }
    if (
      paymentMethod === 'cash' &&
      cashGiven.trim() !== '' &&
      total > 0 &&
      (currency === 'USD' ? cashNum + 0.001 < posBreakdown.total : cashNum < total)
    ) {
      const tenderedLabel = currency === 'USD' ? formatUsdAmount(cashNum) : formatPrice(cashNum);
      const shortLabel =
        currency === 'USD'
          ? formatUsdAmount(Math.max(0, Math.round((posBreakdown.total - cashNum) * 100) / 100))
          : formatPrice(Math.max(0, total - cashNum));
      notify(
        tr(
          `Khách đưa ${tenderedLabel}, còn thiếu ${shortLabel}.`,
          `Cash tendered ${tenderedLabel}, short by ${shortLabel}.`,
        ),
        'error',
      );
      return;
    }
    if (paymentMethod === 'gift_card' && (!appliedGiftCard || giftCardDeduct <= 0)) {
      notify(
        tr(
          'Vui lòng nhập và kiểm tra mã thẻ quà tặng trước khi thanh toán.',
          'Please enter and verify a gift card code before checkout.',
        ),
        'error',
      );
      return;
    }
    setSubmitting(true);
    const idempotencyKey = generatePosIdempotencyKey();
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

    const localPayload: OfflinePosOrder = {
      idempotencyKey,
      receiptCode: `POS-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      items: cart.map(({ imageUrl: _img, ...rest }) => rest),
      subtotal,
      discount: totalDiscount,
      total,
      paymentMethod: apiPaymentMethod,
      customerPhone: normalizePhoneForLookup(customerPhone),
      note: noteCombined,
      cashierName: adminName || 'Thu ngân',
      createdAt: new Date().toISOString(),
      attempts: 0,
    };

    const queueOrderOffline = async (toastMsg: string) => {
      await enqueueOfflinePosOrder(localPayload);
      await refreshQueueCount();
      const localReceipt = buildLocalPosReceipt(localPayload);
      setReceipts((prev) => [localReceipt, ...prev]);
      setLastReceipt(localReceipt);
      setLastReceiptMeta({
        receiptId: localReceipt.id,
        customerName: customerName.trim() || undefined,
        cashGiven: paymentMethod === 'cash' && cashGivenVnd > 0 ? cashGivenVnd : undefined,
        changeDue: paymentMethod === 'cash' && cashGivenVnd > 0 ? changeDue : undefined,
      });
      setMobileCartOpen(false);
      setShowPrintModal(true);
      handleClearCart();
      notify(toastMsg, 'info');
    };

    try {
      if (isDemoMode) {
        const demoReceipt = buildLocalPosReceipt(localPayload);
        setReceipts((prev) => [demoReceipt, ...prev]);
        setLastReceipt(demoReceipt);
        setLastReceiptMeta({
          receiptId: demoReceipt.id,
          customerName: customerName.trim() || undefined,
          cashGiven: paymentMethod === 'cash' && cashGivenVnd > 0 ? cashGivenVnd : undefined,
          changeDue: paymentMethod === 'cash' && cashGivenVnd > 0 ? changeDue : undefined,
        });
        setMobileCartOpen(false);
        setShowPrintModal(true);
        handleClearCart();
        notifyDemoSimulated(
          tr(
            `Mô phỏng thanh toán POS #${demoReceipt.receiptCode} (không ghi Firestore).`,
            `Simulated POS sale #${demoReceipt.receiptCode} (no Firestore write).`,
          ),
        );
        return;
      }

      if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await queueOrderOffline(
          tr(
            `Đang ngoại tuyến: đã lưu tạm #${localPayload.receiptCode} vào hàng đợi. Có thể in bill K80/K58 ngay.`,
            `Offline: queued #${localPayload.receiptCode} locally. You can print the K80/K58 receipt now.`,
          ),
        );
        return;
      }

      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/pos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          idempotencyKey,
          receiptCode: localPayload.receiptCode,
          items: localPayload.items,
          discount: totalDiscount,
          paymentMethod: apiPaymentMethod,
          customerPhone: localPayload.customerPhone,
          note: noteCombined,
          cashierName: localPayload.cashierName,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.receipt) {
        notify(data.error || tr('Không thể lưu hóa đơn bán tại quầy.', 'Failed to save POS receipt.'), 'error');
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
            tr(
              `Đã lưu đơn #${savedReceipt.receiptCode} nhưng chưa trừ được số dư thẻ ${appliedGiftCard.code}.`,
              `Saved order #${savedReceipt.receiptCode} but could not deduct gift card ${appliedGiftCard.code}.`,
            ),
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
        cashGiven: paymentMethod === 'cash' && cashGivenVnd > 0 ? cashGivenVnd : undefined,
        changeDue: paymentMethod === 'cash' && cashGivenVnd > 0 ? changeDue : undefined,
      });
      setMobileCartOpen(false);
      setShowPrintModal(true);
      handleClearCart();
      if (failedItems.length > 0) {
        notify(
          tr(
            `Đã lưu hóa đơn #${savedReceipt.receiptCode}, nhưng chưa trừ kho tự động cho: ${failedItems.join(', ')}.`,
            `Saved receipt #${savedReceipt.receiptCode}, but stock deduction failed for: ${failedItems.join(', ')}.`,
          ),
          'info',
        );
      } else {
        notify(
          tr(
            `Thanh toán hóa đơn #${savedReceipt.receiptCode} & trừ kho thành công!`,
            `Completed sale #${savedReceipt.receiptCode} & updated stock!`,
          ),
          'success',
        );
      }
    } catch {
      await queueOrderOffline(
        tr(
          `Mất kết nối: đã lưu tạm #${localPayload.receiptCode} vào IndexedDB để tự đồng bộ sau.`,
          `Connection lost: queued #${localPayload.receiptCode} in IndexedDB for auto-sync.`,
        ),
      );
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
    const receiptData = toThermalReceiptData(targetReceipt, brandedShopInfo, {
      ...extra,
      language,
    });
    const html = buildThermalReceiptHtml(receiptData, resolvedSize, language);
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
          bankCode: branding.bankCode || shopInfo.bankCode || 'MB',
          accountNumber: branding.bankAccountNo || shopInfo.accountNumber || '',
          accountName: branding.bankAccountName || shopInfo.accountName || branding.brandName || shopInfo.brandName,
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
      <div className="max-h-[260px] divide-y divide-slate-100 overflow-y-auto overscroll-contain pr-1 lg:max-h-[280px] dark:divide-zinc-800">
        {cart.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-8 text-center dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
            <ShoppingBag className="h-7 w-7 text-slate-300 dark:text-zinc-600" aria-hidden="true" />
            <p className="mt-2 text-xs font-semibold text-slate-500 dark:text-zinc-300">{tr('Hóa đơn đang trống', 'Current bill is empty')}</p>
            <p className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500">{tr('Chạm nhanh nút Size trên thẻ áo để thêm.', 'Tap a size button on any product card to add.')}</p>
          </div>
        ) : (
          cart.map((item, idx) => (
            <div
              key={`${item.productId}-${item.color}-${item.size}`}
              className="flex items-center justify-between gap-2.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-slate-900 dark:text-zinc-100">{item.name}</p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                  {item.color} · Size <strong className="text-slate-800 dark:text-zinc-200">{item.size}</strong> ·{' '}
                  {formatVND(item.unitPrice)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleUpdateQty(idx, -1)}
                  aria-label={tr(`Giảm số lượng ${item.name} size ${item.size}`, `Decrease quantity of ${item.name} size ${item.size}`)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-6 text-center font-mono text-xs font-extrabold tabular-nums dark:text-zinc-100">
                  {item.quantity}
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdateQty(idx, 1)}
                  aria-label={tr(`Tăng số lượng ${item.name} size ${item.size}`, `Increase quantity of ${item.name} size ${item.size}`)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveItem(idx)}
                  aria-label={tr(`Xóa ${item.name} size ${item.size}`, `Remove ${item.name} size ${item.size}`)}
                  className="ml-0.5 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-zinc-500 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Optional customer info & discounts */}
      <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-zinc-800">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder={tr('Tên khách (tùy chọn)', 'Customer name (optional)')}
            className="h-10 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:bg-white focus:outline-none md:h-9 md:text-xs dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-950"
          />
          <input
            type="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder={tr('SĐT tích điểm', 'Loyalty phone')}
            className="h-10 rounded-xl border border-slate-200 bg-slate-50/70 px-3 font-mono text-base text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:bg-white focus:outline-none md:h-9 md:text-xs dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-950"
          />
        </div>

        <div className="flex items-center gap-2">
          <label className="shrink-0 whitespace-nowrap text-xs font-medium text-slate-600 dark:text-zinc-300">
            {tr('Giảm trực tiếp (₫):', 'Direct discount (₫):')}
          </label>
          <input
            type="number"
            min={0}
            value={discountAmount || ''}
            onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value) || 0))}
            placeholder="0"
            className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-right font-mono text-base text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:bg-white focus:outline-none md:h-9 md:text-xs dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-950"
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={voucherInput}
            onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
            placeholder={tr('Mã voucher...', 'Voucher code...')}
            className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 font-mono text-base uppercase text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none md:h-9 md:text-xs dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
          <button
            type="button"
            onClick={handleApplyVoucher}
            className="h-10 shrink-0 whitespace-nowrap rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-100 md:h-9 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            {tr('Áp mã', 'Apply')}
          </button>
        </div>

        {(appliedVoucherCode || appliedGiftCard) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {appliedVoucherCode && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-300">
                Voucher {appliedVoucherCode}: -{formatVND(voucherDiscount)}
                <button
                  type="button"
                  onClick={() => {
                    setAppliedVoucherCode('');
                    setVoucherDiscount(0);
                    setVoucherInput('');
                  }}
                  aria-label={tr('Gỡ mã voucher', 'Remove voucher')}
                  className="ml-0.5 font-bold text-emerald-900 hover:underline dark:text-emerald-200"
                >
                  ×
                </button>
              </span>
            )}
            {appliedGiftCard && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-[#1D4ED8] dark:border-blue-500/35 dark:bg-blue-950/50 dark:text-blue-300">
                {tr('Thẻ', 'Card')} {appliedGiftCard.code}: -{formatVND(giftCardDeduct)}
                <button
                  type="button"
                  onClick={() => {
                    setAppliedGiftCard(null);
                    setGiftCardInput('');
                  }}
                  aria-label={tr('Gỡ thẻ quà tặng', 'Remove gift card')}
                  className="ml-0.5 font-bold text-blue-900 hover:underline dark:text-blue-200"
                >
                  ×
                </button>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Payment Methods — large tactile buttons */}
      <div className="border-t border-slate-100 pt-3 dark:border-zinc-800">
        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
          {tr('Phương thức thanh toán', 'Payment Method')}
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {([
            { id: 'cash', label: tr('Tiền mặt', 'Cash'), icon: Banknote },
            { id: 'vietqr', label: tr('Chuyển khoản', 'Bank Transfer'), icon: QrCode },
            { id: 'card', label: tr('Quẹt thẻ', 'Card'), icon: CreditCard },
            { id: 'gift_card', label: tr('Thẻ quà tặng', 'Gift Card'), icon: Gift },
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
                    ? 'border-[#141413] bg-[#141413] text-[#D9FF00] shadow-xs dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-600'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{m.label}</span>
              </button>
            );
          })}
        </div>

        {paymentMethod === 'cash' && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-zinc-700 dark:bg-zinc-950">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {currency === 'USD'
                  ? tr('Khách đưa (USD):', 'Cash received (USD):')
                  : tr('Khách đưa (₫):', 'Cash received (VND):')}
              </span>
              <input
                type="number"
                step={currency === 'USD' ? '0.01' : '1000'}
                min={0}
                value={cashGiven}
                onChange={(e) => setCashGiven(e.target.value)}
                placeholder={
                  currency === 'USD'
                    ? posBreakdown.total.toFixed(2)
                    : total > 0
                      ? total.toString()
                      : '0'
                }
                className="h-10 w-36 rounded-lg border border-slate-300 bg-white px-2.5 text-right font-mono text-base font-bold text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50 dark:placeholder:text-zinc-500 md:h-9 md:text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(currency === 'USD'
                ? [
                    { label: '$20', value: '20' },
                    { label: '$50', value: '50' },
                    { label: tr('Đủ tiền', 'Exact'), value: posBreakdown.total.toFixed(2) },
                  ]
                : [
                    { label: '200K', value: '200000' },
                    { label: '500K', value: '500000' },
                    { label: tr('Đủ tiền', 'Exact'), value: String(total) },
                  ]
              ).map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setCashGiven(preset.value)}
                  className="h-8 rounded-lg border border-slate-300 bg-white px-2 font-mono text-[11px] font-bold text-slate-800 transition-colors hover:border-[#141413] hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-400"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-xs dark:border-zinc-800">
              <span className="text-slate-600 dark:text-zinc-400">{tr('Tiền thừa trả khách:', 'Change due:')}</span>
              <span className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {changeDueDisplay}
              </span>
            </div>
          </div>
        )}

        {paymentMethod === 'vietqr' && total > 0 && (
          <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3 text-center dark:border-blue-500/35 dark:bg-blue-950/30">
            <p className="text-xs font-bold text-blue-900 dark:text-blue-200">{tr('Quét mã VietQR thanh toán', 'Scan VietQR to pay')}</p>
            {qrSrc ? (
              <img
                src={qrSrc}
                alt="VietQR POS"
                className="mx-auto mt-2 h-40 w-40 rounded-lg border border-slate-200 bg-white p-1 dark:border-zinc-700 dark:bg-white"
              />
            ) : (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200">
                {tr(
                  'Chưa cấu hình số tài khoản ngân hàng trong mục Thông tin shop.',
                  'Bank account is not configured in Shop Settings yet.',
                )}
              </p>
            )}
            <p className="mt-1 font-mono text-sm font-extrabold text-[#1D4ED8] dark:text-blue-300 tabular-nums">
              {posBreakdown.formattedTotal}
            </p>
          </div>
        )}

        {paymentMethod === 'gift_card' && (
          <div className="mt-3 space-y-2 rounded-xl border border-blue-200 bg-blue-50/40 p-3 dark:border-blue-500/35 dark:bg-blue-950/30">
            <p className="text-xs font-semibold text-slate-700 dark:text-zinc-200">{tr('Nhập mã thẻ quà tặng để trừ trực tiếp:', 'Enter gift card code to redeem:')}</p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={giftCardInput}
                onChange={(e) => setGiftCardInput(e.target.value.toUpperCase())}
                placeholder="VD: GIFT-XXXX"
                className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 font-mono text-base uppercase focus:border-[#1D4ED8] focus:outline-none md:h-9 md:text-xs dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
              />
              <button
                type="button"
                disabled={checkingGiftCard}
                onClick={() => void handleApplyGiftCard()}
                className="h-10 shrink-0 whitespace-nowrap rounded-lg bg-[#1D4ED8] px-3.5 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50 md:h-9"
              >
                {checkingGiftCard ? tr('Đang kiểm...', 'Checking...') : tr('Áp thẻ', 'Apply')}
              </button>
            </div>
            {appliedGiftCard && (
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                {tr(
                  `Số dư thẻ: ${formatVND(appliedGiftCard.balance)} · Sẽ trừ: ${formatVND(giftCardDeduct)}`,
                  `Balance: ${formatVND(appliedGiftCard.balance)} · Deducting: ${formatVND(giftCardDeduct)}`,
                )}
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
        placeholder={tr('Ghi chú hóa đơn (nếu có)...', 'Receipt note (optional)...')}
        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none md:h-9 md:text-xs dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
      />
    </div>
  );

  const renderCartFooter = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
        <span>{tr(`Tạm tính (${itemCount} món):`, `Subtotal (${itemCount} items):`)}</span>
        <span className="font-mono font-semibold text-slate-800 dark:text-zinc-200 tabular-nums">
          {posBreakdown.formattedSubtotal}
        </span>
      </div>
      {totalDiscount > 0 && (
        <div className="flex items-center justify-between text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <span>{tr('Giảm giá:', 'Discount:')}</span>
          <span className="font-mono tabular-nums">-{posBreakdown.formattedDiscountTotal}</span>
        </div>
      )}
      <div className="flex items-center justify-between border-t border-slate-200 pt-2 dark:border-zinc-800">
        <span className="text-sm font-extrabold text-slate-900 dark:text-zinc-100">{tr('Tổng phải thu', 'Total')}</span>
        <span className="font-mono text-lg font-extrabold text-[#1D4ED8] dark:text-blue-400 tabular-nums">
          {posBreakdown.formattedTotal}
        </span>
      </div>
      <button
        type="button"
        onClick={() => void handleCheckout()}
        disabled={cart.length === 0 || submitting}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50"
      >
        <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
        {submitting
          ? tr('Đang xử lý...', 'Processing...')
          : tr(
              `Thanh toán & Xuất HĐ (${posBreakdown.formattedTotal})`,
              `Complete Sale (${posBreakdown.formattedTotal})`,
            )}
      </button>
    </div>
  );

  return (
    <div className={`space-y-5 ${standalone ? 'pb-24 lg:pb-0' : 'pb-32 lg:pb-0'}`}>
      {/* Top Toolbar: Mode switcher + Standalone link + Today Revenue */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <button
              type="button"
              onClick={() => setPosMode('pos')}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold whitespace-nowrap transition-colors ${
                posMode === 'pos'
                  ? 'bg-[#141413] text-[#D9FF00] dark:bg-zinc-800 dark:ring-1 dark:ring-zinc-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Bán tại quầy (POS)', 'POS Register')}
            </button>
            <button
              type="button"
              onClick={() => setPosMode('live')}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold whitespace-nowrap transition-colors ${
                posMode === 'live'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-600 hover:bg-rose-50 hover:text-rose-700 dark:text-zinc-300 dark:hover:bg-rose-950/50 dark:hover:text-rose-300'
              }`}
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Chốt đơn Live', 'Live Orders')}
            </button>
          </div>

          {posMode === 'pos' && (
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#141413] px-3.5 text-xs font-bold text-[#D9FF00] transition-colors hover:bg-stone-800 dark:border dark:border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700"
            >
              <Barcode className="h-4 w-4" aria-hidden="true" />
              {tr('Quét mã vạch / QR', 'Scan Barcode / QR')}
            </button>
          )}

          <span
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
              isOnline
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-200'
            }`}
          >
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            )}
            {isOnline ? tr('Trực tuyến', 'Online') : tr('Ngoại tuyến', 'Offline')}
          </span>

          {pendingQueueCount > 0 && (
            <button
              type="button"
              disabled={syncingQueue}
              onClick={() => void syncOfflineQueue()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-100 px-3 text-xs font-bold text-amber-900 transition hover:bg-amber-200 disabled:opacity-50 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingQueue ? 'animate-spin' : ''}`} aria-hidden="true" />
              {tr(`Chờ đồng bộ: ${pendingQueueCount} · Đồng bộ ngay`, `Queued: ${pendingQueueCount} · Sync Now`)}
            </button>
          )}

          {!standalone && (
            <button
              type="button"
              onClick={openStandalonePos}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#141413] bg-white px-3.5 text-xs font-bold text-[#141413] transition-colors hover:bg-[#141413] hover:text-[#D9FF00] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-950"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Mở cổng POS toàn màn hình (/pos)', 'Open Fullscreen POS (/pos)')}
            </button>
          )}
        </div>

        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 sm:text-right dark:border-blue-500/30 dark:bg-blue-950/30">
          <p className="text-[11px] font-semibold text-blue-800 dark:text-blue-200">{tr('Doanh thu POS hôm nay', "Today's POS Revenue")}</p>
          <p className="font-mono text-sm font-extrabold text-[#1D4ED8] tabular-nums sm:text-base dark:text-blue-300">
            {formatVND(totalPosToday)} · {todayReceipts.length} {tr('HĐ', 'orders')}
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
                  placeholder={tr('Tìm nhanh theo tên áo, SKU, chất liệu...', 'Quick search by name, SKU, fabric...')}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-base font-medium shadow-xs focus:border-[#1D4ED8] focus:outline-none md:text-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                />
              </div>

              {filteredProducts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  {tr(`Không tìm thấy sản phẩm khớp với "${searchQuery}".`, `No products match "${searchQuery}".`)}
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
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-zinc-800">
                  <h3 className="flex items-center gap-2 font-display text-sm font-extrabold text-slate-900 dark:text-zinc-100">
                    <Receipt className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                    {tr(`Hóa đơn hiện tại (${itemCount} món)`, `Current Bill (${itemCount})`)}
                  </h3>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearCart}
                      className="text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-400"
                    >
                      {tr('Xóa hết', 'Clear')}
                    </button>
                  )}
                </div>
                <div className="mt-3">{renderCartBody()}</div>
                <div className="mt-4 border-t border-slate-200 pt-3 dark:border-zinc-800">{renderCartFooter()}</div>
              </div>
            </aside>
          </div>

          {/* Mobile Fixed Bottom Floating Cart Bar */}
          <div
            className={`fixed inset-x-0 z-40 border-t border-slate-200 bg-white/95 px-3 py-2 backdrop-blur-md lg:hidden dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 ${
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
                  {itemCount} {tr('món', 'items')} ·{' '}
                  <span className="font-mono text-[#D9FF00] tabular-nums">
                    {formatReceiptVnd(total)}
                  </span>
                </span>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-extrabold text-[#D9FF00]">
                {tr('Thanh toán', 'Checkout')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </button>
          </div>

          {/* Mobile Cart Bottom Sheet */}
          <MobileSheet
            open={mobileCartOpen}
            onClose={() => setMobileCartOpen(false)}
            title={tr(`Hóa đơn tại quầy (${itemCount} món)`, `Current Bill (${itemCount})`)}
            subtitle={tr('Chỉnh số lượng, chọn phương thức thanh toán và xuất hóa đơn', 'Adjust quantities, select payment method, and complete sale')}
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
                    {tr('Xóa toàn bộ hóa đơn', 'Clear entire bill')}
                  </button>
                </div>
              )}
              {renderCartBody()}
            </div>
          </MobileSheet>

          {/* POS Receipt History — Cards on Mobile (< md), Table on Desktop (>= md) */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3 sm:px-5 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                {tr(`Lịch sử hóa đơn POS (${receipts.length})`, `POS Order History (${receipts.length})`)}
              </h3>
            </div>

            {/* Mobile Vertical Cards (< md) */}
            <div className="space-y-2.5 p-3 md:hidden">
              {receipts.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400 dark:text-zinc-500">
                  {tr('Chưa có hóa đơn POS nào được lưu.', 'No POS receipts recorded yet.')}
                </p>
              ) : (
                receipts.slice(0, 20).map((r) => {
                  const totalItems = countReceiptItems(r);
                  return (
                    <article
                      key={r.id}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-baseline gap-2">
                          <span className="shrink-0 font-mono text-sm font-bold text-slate-900 dark:text-zinc-100">
                            {r.receiptCode}
                          </span>
                          <span className="truncate text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
                            {formatShortReceiptDateTime(r.createdAt)}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${getPaymentBadgeClass(r.paymentMethod)}`}
                        >
                          {formatReceiptPaymentLabel(r.paymentMethod, language)}
                        </span>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-zinc-800">
                        <div className="min-w-0">
                          <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                            {r.cashierName || tr('Thu ngân', 'Cashier')} · {totalItems} {tr('món', 'items')}
                          </p>
                          <p className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-zinc-100">
                            {formatReceiptVnd(r.total)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openReceiptPreview(r)}
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-700"
                        >
                          <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {tr('In bill', 'Print Receipt')}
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
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:bg-zinc-800 dark:border-zinc-800 dark:text-zinc-300">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">{tr('Mã hóa đơn', 'Receipt')}</th>
                    <th className="px-4 py-2.5 font-semibold">{tr('Thu ngân', 'Cashier')}</th>
                    <th className="px-4 py-2.5 font-semibold">{tr('Phương thức', 'Payment')}</th>
                    <th className="px-4 py-2.5 text-right font-semibold">{tr('Tổng thu', 'Total')}</th>
                    <th className="px-4 py-2.5 text-center font-semibold">{tr('In lại', 'Receipt')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {receipts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400 dark:text-zinc-500">
                        {tr('Chưa có hóa đơn POS nào được lưu.', 'No POS receipts recorded yet.')}
                      </td>
                    </tr>
                  ) : (
                    receipts.slice(0, 20).map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/50 dark:hover:bg-zinc-800/50">
                        <td className="px-4 py-2.5">
                          <span className="font-mono font-bold text-slate-900 dark:text-zinc-100">{r.receiptCode}</span>
                          <p className="text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
                            {formatShortReceiptDateTime(r.createdAt)} · {countReceiptItems(r)} {tr('món', 'items')}
                          </p>
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-zinc-300">{r.cashierName}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${getPaymentBadgeClass(r.paymentMethod)}`}
                          >
                            {formatReceiptPaymentLabel(r.paymentMethod, language)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 tabular-nums dark:text-zinc-100">
                          {formatReceiptVnd(r.total)}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => openReceiptPreview(r)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-700"
                          >
                            <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            {tr('In bill', 'Print Receipt')}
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
                    brandedShopInfo,
                    lastReceiptMeta && lastReceiptMeta.receiptId === lastReceipt.id
                      ? {
                          customerName: lastReceiptMeta.customerName,
                          cashGiven: lastReceiptMeta.cashGiven,
                          changeDue: lastReceiptMeta.changeDue,
                          language,
                        }
                      : { language },
                  )
                : null
            }
            onClose={() => setShowPrintModal(false)}
            onPrint={(paperSize) => handlePrintReceipt(lastReceipt, paperSize)}
          />
          <PosBarcodeScannerModal
            open={scannerOpen}
            onClose={() => setScannerOpen(false)}
            products={products}
            onProductScanned={(product) => {
              const fallbackSize: SizeOption = product.sizes?.[0] || 'M';
              handleQuickAdd(product, fallbackSize);
            }}
          />
        </>
      )}
    </div>
  );
}
