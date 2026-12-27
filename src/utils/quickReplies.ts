import type { QuickReplyTemplate, ShopInfo } from '../types';
import { formatVND } from './commerce';

export const QUICK_REPLY_CATEGORIES = [
  'Tư vấn',
  'Giao hàng',
  'Đổi trả',
  'Ưu đãi',
  'Thanh toán',
  'Khác',
] as const;

export const MAX_QUICK_REPLIES = 30;

export function normalizeShortcut(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9/_-]/g, '');
  if (!clean) return '';
  return (clean.startsWith('/') ? clean : `/${clean}`).slice(0, 20);
}

export function sanitizeQuickReplies(items: unknown): QuickReplyTemplate[] {
  if (!Array.isArray(items)) return [];
  const out: QuickReplyTemplate[] = [];
  const seenIds = new Set<string>();

  for (const raw of items) {
    if (out.length >= MAX_QUICK_REPLIES) break;
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 40) : '';
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 500) : '';
    if (!label || !text) continue;

    let id =
      typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(obj.id.trim())
        ? obj.id.trim()
        : `qr_${Date.now()}_${out.length}`;
    while (seenIds.has(id)) {
      id = `${id}_${out.length}`;
    }
    seenIds.add(id);

    const category =
      typeof obj.category === 'string' && obj.category.trim()
        ? obj.category.trim().slice(0, 30)
        : 'Khác';
    const shortcut = typeof obj.shortcut === 'string' ? normalizeShortcut(obj.shortcut) : '';

    out.push({ id, label, text, category, shortcut });
  }
  return out;
}

export function buildDefaultQuickReplies(shopInfo: ShopInfo): QuickReplyTemplate[] {
  const brand = shopInfo.brandName || 'SỢI STORE';
  const shipLine =
    shopInfo.freeShipThreshold > 0
      ? `đồng giá ship ${formatVND(shopInfo.shippingFee)} toàn quốc và miễn phí vận chuyển cho đơn từ ${formatVND(shopInfo.freeShipThreshold)}`
      : `phí vận chuyển ${formatVND(shopInfo.shippingFee)} toàn quốc`;
  const comboParts: string[] = [];
  if (shopInfo.combo2DiscountPct > 0) comboParts.push(`2 áo giảm ngay ${shopInfo.combo2DiscountPct}%`);
  if (shopInfo.combo3DiscountPct > 0) comboParts.push(`từ 3 áo giảm ${shopInfo.combo3DiscountPct}%`);

  return [
    {
      id: 'qr_size',
      label: 'Tư vấn size',
      shortcut: '/size',
      category: 'Tư vấn',
      text: `Dạ chào bạn! Bạn cho ${brand} xin chiều cao và cân nặng để mình tư vấn size áo chuẩn dáng nhất nhé.`,
    },
    {
      id: 'qr_ship',
      label: 'Phí ship & Freeship',
      shortcut: '/ship',
      category: 'Giao hàng',
      text: `Dạ ${brand} ${shipLine} ạ.`,
    },
    {
      id: 'qr_return',
      label: `Đổi size ${shopInfo.returnDays} ngày`,
      shortcut: '/doi',
      category: 'Đổi trả',
      text: `Dạ shop hỗ trợ đổi size miễn phí trong ${shopInfo.returnDays} ngày kể từ khi nhận hàng (áo còn nguyên tem mác). Bạn có thể tạo yêu cầu trong mục Tài khoản nhé.`,
    },
    {
      id: 'qr_combo',
      label: 'Ưu đãi Combo',
      shortcut: '/combo',
      category: 'Ưu đãi',
      text:
        comboParts.length > 0
          ? `Dạ khi mua tự chọn ${comboParts.join(', ')} trực tiếp trong giỏ hàng ạ!`
          : `Dạ bạn xem các mã giảm giá mới nhất trong mục Voucher trên website nhé.`,
    },
    {
      id: 'qr_pay',
      label: 'Hướng dẫn thanh toán',
      shortcut: '/tt',
      category: 'Thanh toán',
      text: `Dạ bạn có thể thanh toán qua ${shopInfo.bankName} (STK: ${shopInfo.accountNumber} - ${shopInfo.accountName}) hoặc chọn COD kiểm tra hàng trước khi trả tiền ạ.`,
    },
  ];
}

export function resolveQuickReplyText(item: QuickReplyTemplate, shopInfo: ShopInfo): string {
  const brand = shopInfo.brandName || 'SỢI STORE';
  let text = item.text.replace(/SỢI Studio|Sợi Studio|SOI STUDIO/g, brand);
  if (item.shortcut === '/ship' && shopInfo.freeShipThreshold > 0) {
    const thresholdStr = formatVND(shopInfo.freeShipThreshold);
    const feeStr = formatVND(shopInfo.shippingFee);
    if (/\d{2,3}[.,]\d{3}\s*₫/.test(text) && /miễn phí|freeship/i.test(text)) {
      text = `Dạ ${brand} đồng giá ship ${feeStr} toàn quốc và miễn phí vận chuyển cho đơn từ ${thresholdStr} ạ.`;
    }
  }
  return text;
}
