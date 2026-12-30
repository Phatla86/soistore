import crypto from 'crypto';
import type { Order, OrderEmailType, ShippingCarrier, ShopInfo } from '../../src/types';
import {
  generateOrderCode,
  normalizePhoneForLookup,
} from '../../src/utils/commerce';
import { calculateCarrierShippingQuote, generateWaybillCode } from '../../src/utils/shipping';
import { computeNextSimulatedCarrierCheckpoint } from '../../src/utils/growthAutomation';
import { env } from '../config/env';
import {
  deleteCollectionDoc,
  getAuthoritativeShopInfo,
  getFirestoreOrderDoc,
  isFirestoreConnected,
  setCollectionDoc,
} from '../repositories/firestoreRepository';
import { guestOrdersStore, saveGuestOrders } from '../repositories/orderRepository';
import { sendOrderLifecycleEmail } from './emailService';

export function normalizeCarrier(raw: unknown): ShippingCarrier {
  if (raw === 'ghn' || raw === 'ghtk' || raw === 'vtp' || raw === 'standard') return raw;
  return 'standard';
}

export function sanitizeAttributionField(raw: unknown, maxLen = 64): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^\w\-./:@ ]+/g, '').slice(0, maxLen);
}

export function isSafeImageUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 600) return false;
  if (trimmed.startsWith('/uploads/')) return true;
  if (trimmed.startsWith('/api/media/drive-proxy?')) return true;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function detectImageExtension(buffer: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export async function createCarrierWaybill(params: {
  shopInfo: ShopInfo;
  orderCode?: string;
  carrier: ShippingCarrier;
  provinceText: string;
  recipientName: string;
  recipientPhone: string;
  shippingAddress: string;
  codAmount: number;
  subtotal: number;
}): Promise<{
  carrier: ShippingCarrier;
  orderCode: string;
  waybillCode: string;
  actualShippingFee: number;
  mode: 'live' | 'simulated';
  simulatedWarning: string;
  trackingNote: string;
}> {
  const orderCode = params.orderCode || generateOrderCode();
  const tariffQuote = calculateCarrierShippingQuote({
    subtotal: params.subtotal,
    carrier: params.carrier,
    province: params.provinceText,
    baseShippingFee: params.shopInfo.shippingFee,
    freeShipThreshold: params.shopInfo.freeShipThreshold,
  });

  let waybillCode = generateWaybillCode(params.carrier, orderCode);
  let actualShippingFee = tariffQuote.shippingFee;
  let mode: 'live' | 'simulated' = 'simulated';
  let simulatedWarning = `Chế độ mô phỏng (${params.carrier.toUpperCase()} chưa cấu hình API token — đã tạo mã vận đơn mẫu).`;

  if (params.carrier === 'ghn' && env.ghnApiToken && env.ghnShopId) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const ghnResp = await fetch('https://online-gateway.ghn.vn/shiip/public-api/v2/shipping-order/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Token: env.ghnApiToken,
          ShopId: env.ghnShopId,
        },
        body: JSON.stringify({
          payment_type_id: params.codAmount > 0 ? 2 : 1,
          note: `Đơn ${orderCode} - ${params.shopInfo.brandName}`,
          required_note: 'CHOXEMHANGKHONGTHU',
          client_order_code: orderCode,
          to_name: params.recipientName,
          to_phone: normalizePhoneForLookup(params.recipientPhone) || params.recipientPhone,
          to_address: params.shippingAddress || params.provinceText,
          cod_amount: params.codAmount,
          weight: 450,
          length: 30,
          width: 24,
          height: 6,
          service_type_id: 2,
        }),
        signal: controller.signal,
      });
      const ghnJson = (await ghnResp.json().catch(() => ({}))) as {
        data?: { order_code?: string; total_fee?: number };
      };
      if (ghnResp.ok && ghnJson.data?.order_code) {
        waybillCode = String(ghnJson.data.order_code).trim();
        if (typeof ghnJson.data.total_fee === 'number' && ghnJson.data.total_fee >= 0) {
          actualShippingFee = Math.round(ghnJson.data.total_fee);
        }
        mode = 'live';
        simulatedWarning = '';
      } else {
        simulatedWarning = 'Chế độ mô phỏng (GHN API chưa đủ thông tin quận/phường chuẩn, đã tạo mã mẫu).';
      }
    } catch {
      simulatedWarning = 'Chế độ mô phỏng (không kết nối được GHN API, đã tạo mã mẫu).';
    } finally {
      clearTimeout(timer);
    }
  } else if (params.carrier === 'ghtk' && env.ghtkApiToken) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const ghtkResp = await fetch('https://services.giaohangtietkiem.vn/services/shipment/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Token: env.ghtkApiToken },
        body: JSON.stringify({
          products: [{ name: `Đơn áo thun ${orderCode}`, weight: 0.45, quantity: 1 }],
          order: {
            id: orderCode,
            pick_name: params.shopInfo.brandName || 'SỢI STORE',
            pick_address: params.shopInfo.address || 'TP. Hồ Chí Minh',
            pick_province: 'TP. Hồ Chí Minh',
            pick_district: 'Quận 1',
            pick_tel: normalizePhoneForLookup(params.shopInfo.hotline || '') || '0901234567',
            tel: normalizePhoneForLookup(params.recipientPhone) || params.recipientPhone,
            name: params.recipientName,
            address: params.shippingAddress || params.provinceText,
            province: params.provinceText,
            district: 'Quận 1',
            hamlet: 'Khác',
            is_freeship: params.codAmount > 0 ? '0' : '1',
            pick_money: params.codAmount,
            value: Math.max(100000, params.subtotal),
          },
        }),
        signal: controller.signal,
      });
      const ghtkJson = (await ghtkResp.json().catch(() => ({}))) as {
        success?: boolean;
        order?: { label?: string; fee?: number };
      };
      if (ghtkResp.ok && ghtkJson.success && ghtkJson.order?.label) {
        waybillCode = String(ghtkJson.order.label).trim();
        if (typeof ghtkJson.order.fee === 'number' && ghtkJson.order.fee >= 0) {
          actualShippingFee = Math.round(ghtkJson.order.fee);
        }
        mode = 'live';
        simulatedWarning = '';
      } else {
        simulatedWarning = 'Chế độ mô phỏng (GHTK API cần đủ địa chỉ xã/phường, đã tạo mã mẫu).';
      }
    } catch {
      simulatedWarning = 'Chế độ mô phỏng (không kết nối được GHTK API, đã tạo mã mẫu).';
    } finally {
      clearTimeout(timer);
    }
  } else if (params.carrier === 'vtp' && env.vtpApiToken) {
    simulatedWarning = 'Chế độ mô phỏng (Viettel Post đã nhận token, sử dụng mã vận đơn chuẩn hóa theo bảng cước).';
  }

  const trackingNote =
    mode === 'live'
      ? `[${params.carrier.toUpperCase()} ${waybillCode}] Đã đẩy vận đơn thực tế — Chờ shipper lấy hàng`
      : `[${params.carrier.toUpperCase()} ${waybillCode}] Đã đẩy vận đơn (Chế độ mô phỏng) — Chờ lấy hàng`;

  return {
    carrier: params.carrier,
    orderCode,
    waybillCode,
    actualShippingFee,
    mode,
    simulatedWarning,
    trackingNote,
  };
}

export async function syncCarrierTrackingStatus(params: {
  carrier: ShippingCarrier;
  waybillCode: string;
  currentTrackingNote: string;
}): Promise<{
  mode: 'live' | 'simulated';
  carrierStatusCode: string;
  trackingNote: string;
  nextStatus: 'shipping' | 'delivered';
}> {
  let mode: 'live' | 'simulated' = 'simulated';
  let carrierStatusCode = '';
  let trackingNote = '';
  let nextStatus: 'shipping' | 'delivered' = 'shipping';

  const isSimulatedCode = /^(GHN|GHTK|VTP|STD)-/i.test(params.waybillCode);

  if (params.carrier === 'ghn' && env.ghnApiToken && !isSimulatedCode) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch('https://online-gateway.ghn.vn/shiip/public-api/v2/shipping-order/detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Token: env.ghnApiToken },
        body: JSON.stringify({ order_code: params.waybillCode }),
        signal: controller.signal,
      });
      const json = (await resp.json().catch(() => ({}))) as { data?: { status?: string } };
      if (resp.ok && json.data?.status) {
        mode = 'live';
        carrierStatusCode = String(json.data.status);
        nextStatus = carrierStatusCode === 'delivered' ? 'delivered' : 'shipping';
        trackingNote = `[GHN ${params.waybillCode}] Trạng thái thực tế: ${carrierStatusCode}`;
      }
    } catch {
      // Fall through to simulated progression
    } finally {
      clearTimeout(timer);
    }
  } else if (params.carrier === 'ghtk' && env.ghtkApiToken && !isSimulatedCode) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(
        `https://services.giaohangtietkiem.vn/services/shipment/v2/${encodeURIComponent(params.waybillCode)}`,
        {
          method: 'GET',
          headers: { Token: env.ghtkApiToken },
          signal: controller.signal,
        },
      );
      const json = (await resp.json().catch(() => ({}))) as { order?: { status?: number; status_text?: string } };
      if (resp.ok && json.order?.status_text) {
        mode = 'live';
        carrierStatusCode = String(json.order.status ?? '');
        nextStatus = json.order.status === 5 || json.order.status === 6 ? 'delivered' : 'shipping';
        trackingNote = `[GHTK ${params.waybillCode}] ${json.order.status_text}`;
      }
    } catch {
      // Fall through to simulated progression
    } finally {
      clearTimeout(timer);
    }
  }

  if (!trackingNote) {
    const cp = computeNextSimulatedCarrierCheckpoint(params.carrier, params.waybillCode, params.currentTrackingNote);
    carrierStatusCode = cp.carrierStatusCode;
    trackingNote = cp.label;
    nextStatus = cp.orderStatus;
  }

  return { mode, carrierStatusCode, trackingNote, nextStatus };
}

export async function resolveOrderByIdOrPayload(
  orderId: string,
  fallbackOrder?: Partial<Order>,
): Promise<Order | null> {
  const guestMatch = guestOrdersStore.find((g) => g.order.id === orderId || g.order.orderCode === orderId);
  if (guestMatch) return guestMatch.order;

  const firestoreOrder = await getFirestoreOrderDoc(orderId);
  if (firestoreOrder) return firestoreOrder;

  if (fallbackOrder && (fallbackOrder.orderCode || fallbackOrder.customerEmail)) {
    return {
      id: orderId,
      orderCode: String(fallbackOrder.orderCode || orderId),
      userId: String(fallbackOrder.userId || ''),
      customerName: String(fallbackOrder.customerName || 'Quý khách'),
      customerEmail: String(fallbackOrder.customerEmail || ''),
      customerPhone: String(fallbackOrder.customerPhone || ''),
      shippingAddress: String(fallbackOrder.shippingAddress || ''),
      note: String(fallbackOrder.note || ''),
      items: Array.isArray(fallbackOrder.items) ? fallbackOrder.items : [],
      subtotal: Number(fallbackOrder.subtotal || 0),
      discount: Number(fallbackOrder.discount || 0),
      shippingFee: Number(fallbackOrder.shippingFee || 0),
      total: Number(fallbackOrder.total || 0),
      voucherCode: String(fallbackOrder.voucherCode || ''),
      paymentMethod: fallbackOrder.paymentMethod || 'cod',
      paymentStatus: fallbackOrder.paymentStatus || 'unpaid',
      paymentRef: String(fallbackOrder.paymentRef || ''),
      status: fallbackOrder.status || 'pending',
      trackingNote: String(fallbackOrder.trackingNote || ''),
      shippingCarrier: fallbackOrder.shippingCarrier,
      waybillCode: fallbackOrder.waybillCode,
      emailLogs: Array.isArray(fallbackOrder.emailLogs) ? fallbackOrder.emailLogs : [],
    };
  }

  return null;
}

export function mapStatusToEmailType(status: Order['status']): OrderEmailType | null {
  if (status === 'confirmed') return 'order_confirmed';
  if (status === 'shipping') return 'shipping_waybill';
  if (status === 'delivered') return 'order_completed';
  if (status === 'cancelled') return 'order_cancelled';
  return null;
}

export async function triggerOrderStatusEmailIfNeeded(
  order: Order,
  type: OrderEmailType,
  options?: { force?: boolean; adminNote?: string; requestedSize?: string; returnType?: 'exchange' | 'return'; cancelReason?: string },
) {
  const shopInfo = await getAuthoritativeShopInfo();
  return sendOrderLifecycleEmail({
    orderId: order.id,
    orderCode: order.orderCode,
    type,
    customerName: order.customerName,
    customerEmail: order.customerEmail,
    shippingAddress: order.shippingAddress,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    total: order.total,
    items: (order.items || []).map((it) => ({
      name: it.name,
      color: it.color,
      size: it.size,
      quantity: it.quantity,
      price: it.price,
    })),
    shippingCarrier: order.shippingCarrier,
    waybillCode: order.waybillCode,
    shopInfo,
    force: options?.force,
    adminNote: options?.adminNote,
    requestedSize: options?.requestedSize,
    returnType: options?.returnType,
    cancelReason: options?.cancelReason,
  });
}

export async function persistGuestOrderMirror(order: Order, phoneHash: string): Promise<void> {
  saveGuestOrders();
  if (isFirestoreConnected() && order.id) {
    await setCollectionDoc(
      'orders',
      order.id,
      {
        ...order,
        isGuest: true,
        guestPhoneHash: phoneHash,
      } as unknown as Record<string, unknown>,
      true,
    );
  }
}

export async function deleteGuestOrderMirror(orderId: string): Promise<void> {
  saveGuestOrders();
  if (isFirestoreConnected() && orderId) {
    await deleteCollectionDoc('orders', orderId);
  }
}

export function createOrderId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}
