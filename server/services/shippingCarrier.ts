import { Timestamp } from 'firebase-admin/firestore';
import type { Order, RealtimeEvent, ShippingCarrier, ShopInfo, Voucher } from '../../src/types';
import {
  FREESHIP_THRESHOLD_VND,
  normalizePhoneForLookup,
  STANDARD_SHIPPING_FEE,
} from '../../src/utils/commerce';
import { calculateCarrierShippingQuote } from '../../src/utils/shipping';
import { env } from '../config/env';
import { logger } from '../middleware/logger';
import {
  getAuthoritativeShopInfo,
  isFirestoreConnected,
  setCollectionDoc,
  stripUndefinedDeep,
} from '../repositories/firestoreRepository';
import { guestOrdersStore, saveGuestOrders } from '../repositories/orderRepository';
import { persistGuestOrderMirror } from './orderService';

export type SupportedLiveCarrier = 'ghn' | 'ghtk';

export interface CarrierAvailability {
  ghnEnabled: boolean;
  ghtkEnabled: boolean;
  anyEnabled: boolean;
}

export interface CalculateShippingFeeInput {
  subtotalVnd: number;
  carrier?: ShippingCarrier;
  province?: string;
  district?: string;
  toDistrictId?: number;
  toWardCode?: string;
  weightGrams?: number;
  baseShippingFee?: number;
  freeShipThreshold?: number;
  voucher?: Voucher | null;
}

export interface CalculateShippingFeeResult {
  feeVnd: number;
  rawFeeVnd: number;
  freeShipApplied: boolean;
  carrier: ShippingCarrier;
  source: 'ghn_live' | 'ghtk_live' | 'flat_fallback';
  etaText: string;
}

export interface CreateShipmentOrderInput {
  order: Order;
  carrier: SupportedLiveCarrier;
  shopInfo?: ShopInfo;
  toDistrictId?: number;
  toWardCode?: string;
  weightGrams?: number;
  broadcast?: (event: RealtimeEvent) => void;
}

export interface CreateShipmentOrderResult {
  trackingCode: string;
  carrier: SupportedLiveCarrier;
  expectedDelivery: string;
  labelUrl: string;
  feeVnd: number;
}

export class CarrierNotConfiguredError extends Error {
  public readonly carrier: SupportedLiveCarrier;

  constructor(carrier: SupportedLiveCarrier, message?: string) {
    super(
      message ||
        `Carrier ${carrier.toUpperCase()} API credentials are not configured in environment variables.`,
    );
    this.name = 'CarrierNotConfiguredError';
    this.carrier = carrier;
  }
}

export class CarrierApiError extends Error {
  public readonly carrier: SupportedLiveCarrier;
  public readonly statusCode: number;

  constructor(carrier: SupportedLiveCarrier, message: string, statusCode = 502) {
    super(message);
    this.name = 'CarrierApiError';
    this.carrier = carrier;
    this.statusCode = statusCode;
  }
}

function readLiveEnv(key: string, fallback: string): string {
  const runtimeVal = process.env[key];
  if (typeof runtimeVal === 'string') {
    return runtimeVal.trim();
  }
  return fallback.trim();
}

export function getCarrierAvailability(): CarrierAvailability {
  const ghnToken = readLiveEnv('GHN_API_TOKEN', env.ghnApiToken);
  const ghnShopId = readLiveEnv('GHN_SHOP_ID', env.ghnShopId);
  const ghtkToken = readLiveEnv('GHTK_API_TOKEN', env.ghtkApiToken);
  const ghnEnabled = Boolean(ghnToken && ghnShopId);
  const ghtkEnabled = Boolean(ghtkToken);
  return {
    ghnEnabled,
    ghtkEnabled,
    anyEnabled: ghnEnabled || ghtkEnabled,
  };
}

function buildFlatRateFallback(input: CalculateShippingFeeInput): CalculateShippingFeeResult {
  const threshold =
    typeof input.freeShipThreshold === 'number' && Number.isFinite(input.freeShipThreshold)
      ? input.freeShipThreshold
      : FREESHIP_THRESHOLD_VND;
  const baseFee =
    typeof input.baseShippingFee === 'number' && Number.isFinite(input.baseShippingFee)
      ? input.baseShippingFee
      : STANDARD_SHIPPING_FEE;

  const quote = calculateCarrierShippingQuote({
    subtotal: Math.max(0, Math.round(input.subtotalVnd || 0)),
    carrier: input.carrier || 'standard',
    province: input.province || 'HCM',
    baseShippingFee: baseFee,
    freeShipThreshold: threshold,
    voucher: input.voucher || null,
  });

  return {
    feeVnd: quote.shippingFee,
    rawFeeVnd: quote.rawFee,
    freeShipApplied: quote.freeShipApplied,
    carrier: quote.carrier,
    source: 'flat_fallback',
    etaText: quote.etaText,
  };
}

/**
 * Calculates shipping fee via live GHN / GHTK APIs when configured,
 * falling back cleanly to the existing FREESHIP_THRESHOLD_VND = 499000
 * flat-rate logic whenever carrier env vars are absent or unreachable.
 */
export async function calculateShippingFee(
  input: CalculateShippingFeeInput,
): Promise<CalculateShippingFeeResult> {
  const fallback = buildFlatRateFallback(input);
  const subtotal = Math.max(0, Math.round(input.subtotalVnd || 0));
  const threshold =
    typeof input.freeShipThreshold === 'number' && Number.isFinite(input.freeShipThreshold)
      ? input.freeShipThreshold
      : FREESHIP_THRESHOLD_VND;

  if (subtotal <= 0 || (threshold > 0 && subtotal >= threshold)) {
    return fallback;
  }

  const availability = getCarrierAvailability();
  const weightGrams = Math.max(100, Math.round(input.weightGrams || 450));

  if (input.carrier === 'ghn' && availability.ghnEnabled && input.toDistrictId && input.toWardCode) {
    const ghnToken = readLiveEnv('GHN_API_TOKEN', env.ghnApiToken);
    const ghnShopId = readLiveEnv('GHN_SHOP_ID', env.ghnShopId);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(
        'https://online-gateway.ghn.vn/shiip/public-api/v2/shipping-order/fee',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Token: ghnToken,
            ShopId: ghnShopId,
          },
          body: JSON.stringify({
            service_type_id: 2,
            insurance_value: Math.min(5_000_000, subtotal),
            to_district_id: input.toDistrictId,
            to_ward_code: input.toWardCode,
            weight: weightGrams,
            length: 30,
            width: 24,
            height: 6,
          }),
          signal: controller.signal,
        },
      );
      const json = (await resp.json().catch(() => ({}))) as {
        code?: number;
        data?: { total?: number };
      };
      if (resp.ok && json.code === 200 && typeof json.data?.total === 'number' && json.data.total >= 0) {
        const rawFeeVnd = Math.round(json.data.total);
        return {
          feeVnd: fallback.freeShipApplied ? 0 : rawFeeVnd,
          rawFeeVnd,
          freeShipApplied: fallback.freeShipApplied,
          carrier: 'ghn',
          source: 'ghn_live',
          etaText: fallback.etaText,
        };
      }
    } catch (err) {
      logger.warn('shipping', 'GHN fee quote failed; falling back to flat rate', {
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      clearTimeout(timer);
    }
  }

  if (input.carrier === 'ghtk' && availability.ghtkEnabled && input.province) {
    const ghtkToken = readLiveEnv('GHTK_API_TOKEN', env.ghtkApiToken);
    const params = new URLSearchParams({
      pick_province: 'TP. Hồ Chí Minh',
      pick_district: 'Quận 1',
      province: input.province,
      district: input.district || 'Quận 1',
      weight: String(weightGrams),
      value: String(Math.max(100_000, subtotal)),
      transport: 'road',
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(
        `https://services.giaohangtietkiem.vn/services/shipment/fee?${params.toString()}`,
        {
          method: 'GET',
          headers: { Token: ghtkToken },
          signal: controller.signal,
        },
      );
      const json = (await resp.json().catch(() => ({}))) as {
        success?: boolean;
        fee?: { fee?: number };
      };
      if (resp.ok && json.success && typeof json.fee?.fee === 'number' && json.fee.fee >= 0) {
        const rawFeeVnd = Math.round(json.fee.fee);
        return {
          feeVnd: fallback.freeShipApplied ? 0 : rawFeeVnd,
          rawFeeVnd,
          freeShipApplied: fallback.freeShipApplied,
          carrier: 'ghtk',
          source: 'ghtk_live',
          etaText: fallback.etaText,
        };
      }
    } catch (err) {
      logger.warn('shipping', 'GHTK fee quote failed; falling back to flat rate', {
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      clearTimeout(timer);
    }
  }

  return fallback;
}

async function persistShipmentTrackingOnOrder(params: {
  order: Order;
  trackingCode: string;
  carrier: SupportedLiveCarrier;
  expectedDelivery: string;
  labelUrl: string;
  feeVnd: number;
  broadcast?: (event: RealtimeEvent) => void;
}): Promise<void> {
  const { order, trackingCode, carrier, expectedDelivery, labelUrl, feeVnd } = params;
  const nowIso = new Date().toISOString();
  const trackingNote = `[${carrier.toUpperCase()} ${trackingCode}] Đã tạo vận đơn thực tế — Chờ bàn giao shipper`;

  const updateFields = stripUndefinedDeep({
    trackingCode,
    waybillCode: trackingCode,
    carrier,
    shippingCarrier: carrier,
    expectedDelivery,
    labelUrl,
    shippingLabelUrl: labelUrl,
    trackingNote,
    status: order.status === 'pending' || order.status === 'confirmed' ? 'shipping' : order.status,
    ...(feeVnd > 0 ? { shippingFee: feeVnd } : {}),
    updatedAt: Timestamp.now(),
  });

  if (isFirestoreConnected() && order.id) {
    const jobs: Array<Promise<unknown>> = [
      setCollectionDoc('orders', order.id, updateFields, true),
      setCollectionDoc(
        'publicOrderLookup',
        order.id,
        stripUndefinedDeep({
          trackingCode,
          waybillCode: trackingCode,
          carrier,
          shippingCarrier: carrier,
          expectedDelivery,
          trackingNote,
          status:
            order.status === 'pending' || order.status === 'confirmed' ? 'shipping' : order.status,
          updatedAt: Timestamp.now(),
        }),
        true,
      ),
    ];

    if (order.orderCode) {
      jobs.push(
        setCollectionDoc(
          'orderCodeIndex',
          order.orderCode,
          stripUndefinedDeep({
            trackingCode,
            waybillCode: trackingCode,
            carrier,
            shippingCarrier: carrier,
            trackingNote,
            status:
              order.status === 'pending' || order.status === 'confirmed'
                ? 'shipping'
                : order.status,
            updatedAt: Timestamp.now(),
          }),
          true,
        ),
      );
    }

    await Promise.allSettled(jobs);
  }

  const guestIdx = guestOrdersStore.findIndex(
    (entry) => entry.order.id === order.id || entry.order.orderCode === order.orderCode,
  );
  if (guestIdx !== -1) {
    const nextOrder: Order = {
      ...guestOrdersStore[guestIdx].order,
      trackingCode,
      waybillCode: trackingCode,
      carrier,
      shippingCarrier: carrier,
      expectedDelivery,
      shippingLabelUrl: labelUrl,
      trackingNote,
      status:
        order.status === 'pending' || order.status === 'confirmed' ? 'shipping' : order.status,
      updatedAt: nowIso,
    };
    guestOrdersStore[guestIdx].order = nextOrder;
    await persistGuestOrderMirror(nextOrder, guestOrdersStore[guestIdx].phoneHash);
    saveGuestOrders();
  }

  params.broadcast?.({
    type: 'order:status_changed',
    payload: {
      orderId: order.id,
      orderCode: order.orderCode,
      status:
        order.status === 'pending' || order.status === 'confirmed' ? 'shipping' : order.status,
      shippingCarrier: carrier,
      waybillCode: trackingCode,
      trackingCode,
      updatedAt: nowIso,
    },
    timestamp: Date.now(),
  });
}

/**
 * Creates a real shipment order with GHN or GHTK and persists `trackingCode` + `carrier`
 * onto the Firestore order document so the A6 shipping label automatically prints the real
 * carrier tracking code and QR/barcode.
 *
 * Strictly throws `CarrierNotConfiguredError` when carrier API keys are absent (zero fake data).
 */
export async function createShipmentOrder(
  input: CreateShipmentOrderInput,
): Promise<CreateShipmentOrderResult> {
  const availability = getCarrierAvailability();
  const shopInfo = input.shopInfo || (await getAuthoritativeShopInfo());
  const { order, carrier } = input;
  const totalWeightGrams = Math.max(
    250,
    Math.round(
      input.weightGrams ||
        (order.items || []).reduce((sum, item) => sum + Math.max(1, item.quantity) * 280, 0) ||
        450,
    ),
  );
  const codAmount = order.paymentStatus === 'paid' ? 0 : Math.max(0, Math.round(order.total || 0));

  if (carrier === 'ghn') {
    if (!availability.ghnEnabled) {
      throw new CarrierNotConfiguredError(
        'ghn',
        'GHN_API_TOKEN and GHN_SHOP_ID must be configured in .env to push shipments to GHN.',
      );
    }

    const ghnToken = readLiveEnv('GHN_API_TOKEN', env.ghnApiToken);
    const ghnShopId = readLiveEnv('GHN_SHOP_ID', env.ghnShopId);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const payload: Record<string, unknown> = {
        payment_type_id: codAmount > 0 ? 2 : 1,
        note: `Đơn ${order.orderCode} - ${shopInfo.brandName}`,
        required_note: 'CHOXEMHANGKHONGTHU',
        client_order_code: order.orderCode,
        to_name: order.customerName || 'Khách hàng',
        to_phone: normalizePhoneForLookup(order.customerPhone) || order.customerPhone,
        to_address: order.shippingAddress || order.shippingProvince || 'TP. Hồ Chí Minh',
        cod_amount: codAmount,
        weight: totalWeightGrams,
        length: 30,
        width: 24,
        height: 6,
        service_type_id: 2,
        items: (order.items || []).slice(0, 20).map((it) => ({
          name: `${it.name} (${it.color}/${it.size})`.slice(0, 120),
          quantity: Math.max(1, Math.round(it.quantity || 1)),
          price: Math.max(0, Math.round(it.price || 0)),
          weight: 280,
        })),
      };
      if (input.toDistrictId) payload.to_district_id = input.toDistrictId;
      if (input.toWardCode) payload.to_ward_code = input.toWardCode;

      const resp = await fetch(
        'https://online-gateway.ghn.vn/shiip/public-api/v2/shipping-order/create',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Token: ghnToken,
            ShopId: ghnShopId,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        },
      );

      const json = (await resp.json().catch(() => ({}))) as {
        code?: number;
        message?: string;
        data?: {
          order_code?: string;
          total_fee?: number;
          expected_delivery_time?: string;
        };
      };

      if (!resp.ok || !json.data?.order_code) {
        throw new CarrierApiError(
          'ghn',
          json.message || `GHN rejected shipment order (${resp.status}).`,
          502,
        );
      }

      const trackingCode = String(json.data.order_code).trim();
      const expectedDelivery =
        typeof json.data.expected_delivery_time === 'string' && json.data.expected_delivery_time
          ? json.data.expected_delivery_time
          : new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
      const feeVnd =
        typeof json.data.total_fee === 'number' && json.data.total_fee >= 0
          ? Math.round(json.data.total_fee)
          : Math.max(0, Math.round(order.shippingFee || 0));

      let labelUrl = `https://donhang.ghn.vn/?order_code=${encodeURIComponent(trackingCode)}`;
      try {
        const tokenResp = await fetch(
          'https://online-gateway.ghn.vn/shiip/public-api/v2/a5/gen-token',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Token: ghnToken,
            },
            body: JSON.stringify({ order_codes: [trackingCode] }),
            signal: controller.signal,
          },
        );
        const tokenJson = (await tokenResp.json().catch(() => ({}))) as {
          data?: { token?: string };
        };
        if (tokenResp.ok && tokenJson.data?.token) {
          labelUrl = `https://online-gateway.ghn.vn/a5/public-api/printA5?token=${encodeURIComponent(tokenJson.data.token)}`;
        }
      } catch {
        // Keep public GHN tracking URL as labelUrl fallback
      }

      await persistShipmentTrackingOnOrder({
        order,
        trackingCode,
        carrier: 'ghn',
        expectedDelivery,
        labelUrl,
        feeVnd,
        broadcast: input.broadcast,
      });

      return {
        trackingCode,
        carrier: 'ghn',
        expectedDelivery,
        labelUrl,
        feeVnd,
      };
    } catch (err) {
      if (err instanceof CarrierNotConfiguredError || err instanceof CarrierApiError) {
        throw err;
      }
      throw new CarrierApiError('ghn', 'Failed to connect to GHN shipping API.', 502);
    } finally {
      clearTimeout(timer);
    }
  }

  // GHTK live carrier
  if (!availability.ghtkEnabled) {
    throw new CarrierNotConfiguredError(
      'ghtk',
      'GHTK_API_TOKEN must be configured in .env to push shipments to GHTK.',
    );
  }

  const ghtkToken = readLiveEnv('GHTK_API_TOKEN', env.ghtkApiToken);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const resp = await fetch('https://services.giaohangtietkiem.vn/services/shipment/order', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Token: ghtkToken,
      },
      body: JSON.stringify({
        products: (order.items || []).slice(0, 20).map((it) => ({
          name: `${it.name} (${it.color}/${it.size})`.slice(0, 120),
          weight: 0.28,
          quantity: Math.max(1, Math.round(it.quantity || 1)),
        })),
        order: {
          id: order.orderCode,
          pick_name: shopInfo.brandName || 'SỢI STORE',
          pick_address: shopInfo.address || 'TP. Hồ Chí Minh',
          pick_province: 'TP. Hồ Chí Minh',
          pick_district: 'Quận 1',
          pick_tel: normalizePhoneForLookup(shopInfo.hotline || '') || '0938906681',
          tel: normalizePhoneForLookup(order.customerPhone) || order.customerPhone,
          name: order.customerName || 'Khách hàng',
          address: order.shippingAddress || order.shippingProvince || 'TP. Hồ Chí Minh',
          province: order.shippingProvince || 'TP. Hồ Chí Minh',
          district: order.shippingDistrict || 'Quận 1',
          hamlet: 'Khác',
          is_freeship: codAmount > 0 ? '0' : '1',
          pick_money: codAmount,
          value: Math.max(100_000, Math.round(order.subtotal || order.total || 0)),
        },
      }),
      signal: controller.signal,
    });

    const json = (await resp.json().catch(() => ({}))) as {
      success?: boolean;
      message?: string;
      order?: {
        label?: string;
        fee?: number;
        estimated_deliver_time?: string;
      };
    };

    if (!resp.ok || !json.success || !json.order?.label) {
      throw new CarrierApiError(
        'ghtk',
        json.message || `GHTK rejected shipment order (${resp.status}).`,
        502,
      );
    }

    const trackingCode = String(json.order.label).trim();
    const expectedDelivery =
      typeof json.order.estimated_deliver_time === 'string' && json.order.estimated_deliver_time
        ? json.order.estimated_deliver_time
        : new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    const feeVnd =
      typeof json.order.fee === 'number' && json.order.fee >= 0
        ? Math.round(json.order.fee)
        : Math.max(0, Math.round(order.shippingFee || 0));
    const labelUrl = `https://i.ghtk.vn/${encodeURIComponent(trackingCode)}`;

    await persistShipmentTrackingOnOrder({
      order,
      trackingCode,
      carrier: 'ghtk',
      expectedDelivery,
      labelUrl,
      feeVnd,
      broadcast: input.broadcast,
    });

    return {
      trackingCode,
      carrier: 'ghtk',
      expectedDelivery,
      labelUrl,
      feeVnd,
    };
  } catch (err) {
    if (err instanceof CarrierNotConfiguredError || err instanceof CarrierApiError) {
      throw err;
    }
    throw new CarrierApiError('ghtk', 'Failed to connect to GHTK shipping API.', 502);
  } finally {
    clearTimeout(timer);
  }
}
