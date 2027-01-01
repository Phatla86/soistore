import type { OrderItem, OrderStatus, PaymentMethod, PaymentStatus, ShippingCarrier } from '../types';
import type { AppLanguage } from './localeDetection';

export type TrackingStepKey = 'placed' | 'confirmed' | 'packing' | 'shipping' | 'delivered';

export interface TrackingTimelineStep {
  key: TrackingStepKey;
  labelVi: string;
  labelEn: string;
  descVi: string;
  descEn: string;
}

export const TRACKING_TIMELINE_STEPS: readonly TrackingTimelineStep[] = [
  {
    key: 'placed',
    labelVi: 'Đã đặt đơn',
    labelEn: 'Placed',
    descVi: 'Hệ thống đã tiếp nhận đơn hàng của bạn.',
    descEn: 'We have received your order.',
  },
  {
    key: 'confirmed',
    labelVi: 'Đã xác nhận',
    labelEn: 'Confirmed',
    descVi: 'Cửa hàng đã xác nhận tồn kho và thông tin giao nhận.',
    descEn: 'Inventory and shipping details are verified.',
  },
  {
    key: 'packing',
    labelVi: 'Đang đóng gói',
    labelEn: 'Packing',
    descVi: 'Đang kiểm tra chất lượng vải, gấp áo và tạo vận đơn.',
    descEn: 'Inspecting quality, folding, and preparing your parcel.',
  },
  {
    key: 'shipping',
    labelVi: 'Đang giao',
    labelEn: 'Shipping',
    descVi: 'Đơn đã bàn giao cho đơn vị vận chuyển.',
    descEn: 'Handed over to the shipping carrier.',
  },
  {
    key: 'delivered',
    labelVi: 'Đã giao',
    labelEn: 'Delivered',
    descVi: 'Giao hàng thành công. Đổi size miễn phí trong 7 ngày.',
    descEn: 'Delivered successfully. 7-day free size exchange applies.',
  },
] as const;

export interface VerifiedOrderTrackingResponse {
  orderCode: string;
  status: OrderStatus;
  trackingStep: TrackingStepKey | 'cancelled';
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  maskedName: string;
  maskedPhone: string;
  maskedEmail: string;
  maskedAddress: string;
  items: Array<Pick<OrderItem, 'productId' | 'name' | 'price' | 'imageUrl' | 'size' | 'color' | 'quantity'>>;
  subtotal: number;
  comboDiscount: number;
  wholesaleDiscount: number;
  memberDiscount: number;
  voucherDiscount: number;
  voucherCode: string;
  giftFee: number;
  shippingFee: number;
  total: number;
  shippingCarrier?: ShippingCarrier;
  waybillCode: string;
  trackingNote: string;
  packingProofUrl?: string;
  packingProofAt?: string;
  createdAtIso: string;
  updatedAtIso: string;
  isDemo?: boolean;
}

export function mapOrderToTrackingStep(input: {
  status: OrderStatus;
  waybillCode?: string;
  trackingNote?: string;
  packingProofUrl?: string;
}): TrackingStepKey | 'cancelled' {
  if (input.status === 'cancelled') return 'cancelled';
  if (input.status === 'delivered') return 'delivered';
  if (input.status === 'shipping') return 'shipping';
  if (input.status === 'confirmed') {
    const noteLower = (input.trackingNote || '').toLowerCase();
    const hasPackingSignal =
      Boolean(input.packingProofUrl) ||
      Boolean(input.waybillCode && input.waybillCode.trim()) ||
      noteLower.includes('đóng gói') ||
      noteLower.includes('soạn hàng') ||
      noteLower.includes('packing') ||
      noteLower.includes('packed');
    return hasPackingSignal ? 'packing' : 'confirmed';
  }
  return 'placed';
}

export function getTrackingStepIndex(step: TrackingStepKey | 'cancelled'): number {
  if (step === 'cancelled') return -1;
  return TRACKING_TIMELINE_STEPS.findIndex((s) => s.key === step);
}

export function maskEmail(email: string | undefined | null): string {
  const clean = String(email || '').trim();
  if (!clean || !clean.includes('@')) return '***';
  const [local, domain] = clean.split('@');
  if (!local || !domain) return '***';
  const visible = local.length <= 2 ? local.charAt(0) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function maskAddress(address: string | undefined | null): string {
  const clean = String(address || '').trim();
  if (!clean) return '***';
  const parenMatch = clean.match(/\(([^)]+)\)\s*$/);
  if (parenMatch) {
    return `*** (${parenMatch[1].trim()})`;
  }
  const parts = clean.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const visibleTail = parts.slice(-2).join(', ');
    return `***, ${visibleTail}`;
  }
  if (clean.length <= 12) return '***';
  return `*** ${clean.slice(-8)}`;
}

export function normalizeContactForTracking(raw: string): {
  kind: 'email' | 'phone' | 'invalid';
  normalized: string;
} {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { kind: 'invalid', normalized: '' };
  if (trimmed.includes('@')) {
    const lower = trimmed.toLowerCase();
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower);
    return validEmail ? { kind: 'email', normalized: lower } : { kind: 'invalid', normalized: '' };
  }
  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('84') && digits.length >= 10) {
    digits = `0${digits.slice(2)}`;
  }
  if (digits.length >= 8 && digits.length <= 12) {
    return { kind: 'phone', normalized: digits };
  }
  return { kind: 'invalid', normalized: '' };
}

export function formatTrackingStepLabel(
  step: TrackingStepKey | 'cancelled',
  lang: AppLanguage,
): string {
  if (step === 'cancelled') {
    return lang === 'en' ? 'Cancelled' : 'Đã hủy';
  }
  const found = TRACKING_TIMELINE_STEPS.find((s) => s.key === step);
  if (!found) return step;
  return lang === 'en' ? found.labelEn : found.labelVi;
}
