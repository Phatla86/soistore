import crypto from 'crypto';
import { Router } from 'express';
import type {
  LoyaltyTier,
  Order,
  OrderAttribution,
  PublicOrderLookupItem,
  RealtimeEvent,
  ReturnRequest,
  ShippingCarrier,
  SizeOption,
  UniformPrintPosition,
  UniformRequest,
  Voucher,
} from '../../src/types';
import {
  calculateOrderTotals,
  computeComboDiscount,
  computePhoneLookupHash,
  evaluateVoucher,
  generateOrderCode,
  maskCustomerName,
  maskPhoneTail,
  normalizePhoneForLookup,
  summarizeOrderItems,
} from '../../src/utils/commerce';
import { calculateCarrierShippingQuote, generateWaybillCode } from '../../src/utils/shipping';
import {
  mapOrderToTrackingStep,
  maskAddress,
  maskEmail,
  normalizeContactForTracking,
  type VerifiedOrderTrackingResponse,
} from '../../src/utils/orderTracking';
import { assessCodRisk } from '../../src/utils/crm';
import {
  canOperateOrders,
  canPerformPrivilegedOperation,
  normalizePortalRole,
  verifyAdminRequest,
  verifyCustomerFirebaseToken,
} from '../middleware/authGuard';
import {
  getAuthoritativeShopInfo,
  getFirestoreOrderByCode,
  getFirestoreOrderDoc,
  getFirestoreOrderViaRestWithToken,
  isFirestoreConnected,
  lookupFirestoreOrderIndexByCode,
} from '../repositories/firestoreRepository';
import {
  guestOrdersStore,
  guestReturnRequestsStore,
  saveGuestOrders,
  saveReturnRequests,
  saveUniformRequests,
  uniformRequestsStore,
} from '../repositories/orderRepository';
import {
  syncAffiliateOrderStatus,
  trackAffiliateOrderConversion,
} from '../services/affiliateService';
import {
  resolveAuthoritativeCartItems,
  resolveAuthoritativeVoucher,
} from '../services/authoritativePricing';
import { dispatchCustomerNotification, isValidCustomerEmail } from '../services/emailService';
import {
  createCarrierWaybill,
  createOrderId,
  deleteGuestOrderMirror,
  isSafeImageUrl,
  normalizeCarrier,
  persistGuestOrderMirror,
  resolveOrderByIdOrPayload,
  sanitizeAttributionField,
  syncCarrierTrackingStatus,
  triggerOrderStatusEmailIfNeeded,
} from '../services/orderService';
import {
  CUSTOMER_CANCEL_LOCKED_ERROR,
  evaluateCustomerCancelEligibility,
  isValidOrderStatus,
  isValidPaymentStatus,
  updateOrderStatus,
} from '../services/orderStateService';
import { paymentRecords, verifyPaymentSession } from '../services/paymentService';
import {
  CarrierApiError,
  CarrierNotConfiguredError,
  createShipmentOrder,
  type SupportedLiveCarrier,
} from '../services/shippingCarrier';
import {
  buildOrderApprovalTelegramPayload,
  buildReturnApprovalTelegramPayload,
  buildUniformApprovalTelegramPayload,
  dispatchShopAlert,
  editTelegramMessageText,
  formatVietnamTimeHHmm,
  sendTelegramApprovalMessage,
} from '../services/telegramService';

export function createOrdersRouter(broadcast: (event: RealtimeEvent) => void): Router {
  const router = Router();

  router.post('/api/shipping/quote', async (req, res) => {
    const body = req.body as {
      subtotal?: unknown;
      carrier?: unknown;
      province?: unknown;
      voucher?: Voucher | null;
    };
    const subtotal = Math.max(0, Number(body.subtotal || 0));
    const shopInfo = await getAuthoritativeShopInfo();
    const quote = calculateCarrierShippingQuote({
      subtotal,
      carrier: normalizeCarrier(body.carrier || shopInfo.defaultCarrier),
      province: typeof body.province === 'string' ? body.province : 'HCM',
      baseShippingFee: shopInfo.shippingFee,
      freeShipThreshold: shopInfo.freeShipThreshold,
      voucher: body.voucher || null,
    });
    res.json(quote);
  });

  router.post('/api/shipping/create-waybill', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền tạo vận đơn.' });
      return;
    }

    const body = req.body as {
      orderId?: unknown;
      orderCode?: unknown;
      carrier?: unknown;
      province?: unknown;
      customerName?: unknown;
      customerPhone?: unknown;
      customerEmail?: unknown;
      shippingAddress?: unknown;
      codAmount?: unknown;
      subtotal?: unknown;
    };

    const shopInfo = await getAuthoritativeShopInfo();
    const orderCode = typeof body.orderCode === 'string' ? body.orderCode.trim().slice(0, 32) : generateOrderCode();
    const carrier = normalizeCarrier(body.carrier || shopInfo.defaultCarrier);
    const provinceText = typeof body.province === 'string' && body.province.trim() ? body.province.trim().slice(0, 80) : 'HCM';
    const recipientName = typeof body.customerName === 'string' && body.customerName.trim() ? body.customerName.trim().slice(0, 80) : 'Khách hàng';
    const recipientPhone = typeof body.customerPhone === 'string' && body.customerPhone.trim() ? body.customerPhone.trim().slice(0, 20) : '';
    const shippingAddress = typeof body.shippingAddress === 'string' ? body.shippingAddress.trim().slice(0, 240) : '';
    const codAmount = Math.max(0, Math.round(Number(body.codAmount || 0)));
    const subtotal = Math.max(0, Math.round(Number(body.subtotal || codAmount || 0)));

    const result = await createCarrierWaybill({
      shopInfo,
      orderCode,
      carrier,
      provinceText,
      recipientName,
      recipientPhone,
      shippingAddress,
      codAmount,
      subtotal,
    });

    if (typeof body.orderId === 'string' && body.orderId.trim()) {
      const role = normalizePortalRole(adminCheck.roleTitle);
      await updateOrderStatus({
        orderId: body.orderId.trim(),
        nextStatus: 'shipping',
        trackingNote: result.trackingNote,
        shippingCarrier: carrier,
        waybillCode: result.waybillCode,
        shippingFee: result.actualShippingFee,
        actorId: adminCheck.uid || adminCheck.email || 'admin',
        actorName: adminCheck.displayName || adminCheck.email || 'Quản trị viên',
        actorRole: role,
        channel: role === 'staff' ? 'staff_web' : 'admin_web',
        note: result.trackingNote,
        broadcast,
      });
    }

    res.json({
      ok: true,
      success: true,
      carrier: result.carrier,
      waybillCode: result.waybillCode,
      shippingFee: result.actualShippingFee,
      status: 'shipping',
      trackingNote: result.trackingNote,
      mode: result.mode,
      simulatedWarning: result.simulatedWarning,
    });
  });

  router.post('/api/admin/shipping/create-label', async (req, res) => {
    const adminCheck = await verifyAdminRequest(
      req.headers.authorization,
      req.headers['x-admin-gate-token'],
    );
    if (!adminCheck.ok || !canOperateOrders(adminCheck)) {
      res.status(403).json({
        success: false,
        error: adminCheck.error || 'Admin order management permission required.',
      });
      return;
    }

    const body = req.body as {
      orderId?: unknown;
      orderCode?: unknown;
      carrier?: unknown;
      toDistrictId?: unknown;
      toWardCode?: unknown;
      weightGrams?: unknown;
      fallbackOrder?: Partial<Order>;
    };

    const carrierRaw = typeof body.carrier === 'string' ? body.carrier.trim().toLowerCase() : '';
    if (carrierRaw !== 'ghn' && carrierRaw !== 'ghtk') {
      res.status(400).json({
        success: false,
        error: 'Carrier must be either "ghn" or "ghtk".',
      });
      return;
    }
    const carrier: SupportedLiveCarrier = carrierRaw;

    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const orderCode = typeof body.orderCode === 'string' ? body.orderCode.trim().toUpperCase() : '';

    let order: Order | null = null;
    if (orderId) {
      order = await resolveOrderByIdOrPayload(orderId, body.fallbackOrder);
    }
    if (!order && orderCode) {
      order = await getFirestoreOrderByCode(orderCode);
    }
    if (!order) {
      res.status(404).json({ success: false, error: 'Order not found.' });
      return;
    }
    if (order.status === 'cancelled') {
      res.status(400).json({ success: false, error: 'Cannot create shipping label for a cancelled order.' });
      return;
    }

    try {
      const shopInfo = await getAuthoritativeShopInfo();
      const shipment = await createShipmentOrder({
        order,
        carrier,
        shopInfo,
        toDistrictId:
          typeof body.toDistrictId === 'number' && Number.isInteger(body.toDistrictId)
            ? body.toDistrictId
            : undefined,
        toWardCode: typeof body.toWardCode === 'string' ? body.toWardCode.trim() : undefined,
        weightGrams:
          typeof body.weightGrams === 'number' && Number.isFinite(body.weightGrams)
            ? body.weightGrams
            : undefined,
        broadcast,
      });

      res.json({
        success: true,
        ok: true,
        trackingCode: shipment.trackingCode,
        waybillCode: shipment.trackingCode,
        carrier: shipment.carrier,
        expectedDelivery: shipment.expectedDelivery,
        labelUrl: shipment.labelUrl,
        feeVnd: shipment.feeVnd,
      });
    } catch (err) {
      if (err instanceof CarrierNotConfiguredError) {
        res.status(503).json({ success: false, error: err.message, carrier: err.carrier });
        return;
      }
      if (err instanceof CarrierApiError) {
        res.status(err.statusCode).json({ success: false, error: err.message, carrier: err.carrier });
        return;
      }
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : 'Failed to create carrier shipment label.',
      });
    }
  });

  router.post('/api/shipping/sync-status', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok || !canOperateOrders(adminCheck)) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền đồng bộ vận đơn.' });
      return;
    }

    const body = req.body as {
      orderId?: unknown;
      orderCode?: unknown;
      carrier?: unknown;
      waybillCode?: unknown;
      currentTrackingNote?: unknown;
    };

    const carrier = normalizeCarrier(body.carrier);
    const waybillCode = typeof body.waybillCode === 'string' ? body.waybillCode.trim().slice(0, 48) : '';
    const currentTrackingNote = typeof body.currentTrackingNote === 'string' ? body.currentTrackingNote.slice(0, 240) : '';

    if (!waybillCode) {
      res.status(400).json({ success: false, data: null, error: 'Đơn hàng chưa có mã vận đơn để đồng bộ.' });
      return;
    }

    const synced = await syncCarrierTrackingStatus({ carrier, waybillCode, currentTrackingNote });

    if (typeof body.orderId === 'string' && body.orderId.trim()) {
      const role = normalizePortalRole(adminCheck.roleTitle);
      await updateOrderStatus({
        orderId: body.orderId.trim(),
        nextStatus: synced.nextStatus,
        trackingNote: synced.trackingNote,
        actorId: adminCheck.uid || adminCheck.email || 'admin',
        actorName: adminCheck.displayName || adminCheck.email || 'Quản trị viên',
        actorRole: role,
        channel: role === 'staff' ? 'staff_web' : 'admin_web',
        note: synced.trackingNote,
        broadcast,
      });
    }

    res.json({
      ok: true,
      success: true,
      mode: synced.mode,
      carrierStatusCode: synced.carrierStatusCode,
      trackingNote: synced.trackingNote,
      nextStatus: synced.nextStatus,
    });
  });

  router.post('/api/orders/guest', async (req, res) => {
    const body = req.body as {
      customerName?: unknown;
      customerPhone?: unknown;
      shippingAddress?: unknown;
      shippingProvince?: unknown;
      shippingDistrict?: unknown;
      shippingCarrier?: unknown;
      note?: unknown;
      items?: Array<{
        productId?: unknown;
        name?: unknown;
        price?: unknown;
        costPrice?: unknown;
        imageUrl?: unknown;
        size?: unknown;
        color?: unknown;
        quantity?: unknown;
      }>;
      customerEmail?: unknown;
      voucher?: Voucher | null;
      referralCode?: unknown;
      paymentMethod?: unknown;
      sessionToken?: unknown;
      orderCode?: unknown;
      giftWrap?: unknown;
      giftMessage?: unknown;
      memberTier?: unknown;
      memberDiscountPct?: unknown;
      memberFreeship?: unknown;
      attribution?: Partial<OrderAttribution> | null;
    };

    const customerName = typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 80) : '';
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.replace(/\s+/g, '').slice(0, 20) : '';
    const customerEmail =
      typeof body.customerEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.customerEmail.trim())
        ? body.customerEmail.trim().slice(0, 160)
        : 'guest@soistudio.vn';
    const shippingAddress = typeof body.shippingAddress === 'string' ? body.shippingAddress.trim().slice(0, 280) : '';

    if (customerName.length < 2 || !/^(0|\+84)[0-9]{8,10}$/.test(customerPhone) || shippingAddress.length < 5) {
      res.status(400).json({ success: false, data: null, error: 'Vui lòng nhập đầy đủ họ tên, số điện thoại và địa chỉ hợp lệ.' });
      return;
    }
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 20) {
      res.status(400).json({ success: false, data: null, error: 'Giỏ hàng không hợp lệ.' });
      return;
    }

    const rawItems = body.items
      .map((i) => ({
        productId: String(i.productId || 'item').slice(0, 64),
        name: String(i.name || 'Áo thun').slice(0, 120),
        price: Math.max(1000, Math.round(Number(i.price || 0))),
        ...(typeof i.costPrice === 'number' && Number.isFinite(i.costPrice) && i.costPrice >= 0
          ? { costPrice: Math.round(i.costPrice) }
          : {}),
        imageUrl: String(i.imageUrl || '/uploads/placeholder.jpg').slice(0, 500),
        size: (['S', 'M', 'L', 'XL', 'XXL'].includes(String(i.size)) ? String(i.size) : 'M') as SizeOption,
        color: String(i.color || 'Mặc định').slice(0, 40),
        quantity: Math.min(200, Math.max(1, Math.floor(Number(i.quantity || 1)))),
      }))
      .filter((i) => Number.isFinite(i.price) && Number.isFinite(i.quantity));

    if (rawItems.length === 0) {
      res.status(400).json({ success: false, data: null, error: 'Không có sản phẩm hợp lệ trong đơn hàng.' });
      return;
    }

    const authoritativePricing = await resolveAuthoritativeCartItems(rawItems);
    if (!authoritativePricing.ok || authoritativePricing.items.length === 0) {
      res.status(400).json({
        success: false,
        data: null,
        error: authoritativePricing.error || 'Không có sản phẩm hợp lệ trong đơn hàng.',
      });
      return;
    }
    const items = authoritativePricing.items;

    const shopInfo = await getAuthoritativeShopInfo();
    const paymentMethod =
      body.paymentMethod === 'vietqr' || body.paymentMethod === 'bank2' || body.paymentMethod === 'card'
        ? body.paymentMethod
        : 'cod';
    const carrier: ShippingCarrier = normalizeCarrier(body.shippingCarrier || shopInfo.defaultCarrier);
    const shippingProvince = typeof body.shippingProvince === 'string' ? body.shippingProvince.trim().slice(0, 80) : 'TP. Hồ Chí Minh';
    const shippingDistrict = typeof body.shippingDistrict === 'string' ? body.shippingDistrict.trim().slice(0, 80) : '';

    const rawSubtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
    let validVoucher: Voucher | null = null;
    if (body.voucher && typeof body.voucher === 'object' && typeof body.voucher.code === 'string') {
      const candidateVoucher = await resolveAuthoritativeVoucher(body.voucher);
      if (candidateVoucher) {
        const check = evaluateVoucher(candidateVoucher, rawSubtotal, Date.now(), shopInfo.shippingFee);
        if (check.valid) validVoucher = candidateVoucher;
      }
    }

    let shippingFeeOverride: number | undefined;
    let carrierEta = '';
    if (shopInfo.enableCarrierShipping) {
      const quote = calculateCarrierShippingQuote({
        subtotal: rawSubtotal,
        carrier,
        province: shippingProvince,
        baseShippingFee: shopInfo.shippingFee,
        freeShipThreshold: shopInfo.freeShipThreshold,
        voucher: validVoucher,
      });
      shippingFeeOverride = quote.rawFee;
      carrierEta = quote.etaText;
    }

    const giftWrap = body.giftWrap === true;
    const giftMessage = typeof body.giftMessage === 'string' ? body.giftMessage.trim().slice(0, 200) : '';
    const memberTierRaw = typeof body.memberTier === 'string' ? body.memberTier : undefined;
    const memberTier: LoyaltyTier | undefined =
      memberTierRaw === 'Bạc' || memberTierRaw === 'Vàng' || memberTierRaw === 'Kim cương' || memberTierRaw === 'Thành viên'
        ? memberTierRaw
        : undefined;
    const memberDiscountPct =
      typeof body.memberDiscountPct === 'number' && Number.isFinite(body.memberDiscountPct)
        ? Math.min(8, Math.max(0, body.memberDiscountPct))
        : 0;
    const memberFreeship = body.memberFreeship === true;

    const totals = calculateOrderTotals(items, validVoucher, Date.now(), {
      shippingFee: shopInfo.shippingFee,
      ...(shippingFeeOverride !== undefined ? { shippingFeeOverride } : {}),
      freeShipThreshold: shopInfo.freeShipThreshold,
      combo2DiscountPct: shopInfo.combo2DiscountPct,
      combo3DiscountPct: shopInfo.combo3DiscountPct,
      wholesale5DiscountPct: shopInfo.wholesale5DiscountPct,
      wholesale10DiscountPct: shopInfo.wholesale10DiscountPct,
      wholesale20DiscountPct: shopInfo.wholesale20DiscountPct,
      ...(memberTier ? { memberTier } : {}),
      memberDiscountPct,
      memberFreeship,
      giftWrap,
    });

    let verifiedPaymentRef = '';
    let isServerVerifiedLivePayment = false;
    if (paymentMethod !== 'cod') {
      const sessionCandidate = typeof body.sessionToken === 'string' ? body.sessionToken.trim() : '';
      const sessionVerified = sessionCandidate ? verifyPaymentSession(sessionCandidate) : null;
      if (!sessionVerified || !sessionVerified.paymentRef) {
        res.status(402).json({ success: false, data: null, error: 'Thiếu xác thực thanh toán trực tuyến cho đơn khách vãng lai.' });
        return;
      }
      const payRecord = paymentRecords.get(sessionVerified.paymentRef);
      if (
        payRecord &&
        (payRecord.provider === 'payos' || payRecord.provider === 'sepay' || payRecord.provider === 'casso') &&
        payRecord.status !== 'paid'
      ) {
        res.status(402).json({ success: false, data: null, error: 'Hệ thống chưa ghi nhận tiền chuyển khoản cho phiên thanh toán này.' });
        return;
      }
      isServerVerifiedLivePayment = Boolean(
        payRecord &&
          payRecord.provider !== 'manual' &&
          payRecord.status === 'paid',
      );
      verifiedPaymentRef = sessionVerified.paymentRef;
    }

    const orderCode =
      typeof body.orderCode === 'string' && /^SOI-[A-Z0-9]{4,16}$/.test(body.orderCode.trim().toUpperCase())
        ? body.orderCode.trim().toUpperCase()
        : generateOrderCode();
    const orderId = createOrderId('guest');
    const waybillCode = shopInfo.enableCarrierShipping ? generateWaybillCode(carrier, orderCode) : '';
    const attribution: OrderAttribution | undefined =
      body.attribution && typeof body.attribution === 'object'
        ? {
            utmSource: sanitizeAttributionField(body.attribution.utmSource) || 'direct',
            utmMedium: sanitizeAttributionField(body.attribution.utmMedium) || 'none',
            utmCampaign: sanitizeAttributionField(body.attribution.utmCampaign, 80),
            referrer: sanitizeAttributionField(body.attribution.referrer),
          }
        : undefined;

    const nowIso = new Date().toISOString();
    const order: Order = {
      id: orderId,
      orderCode,
      userId: `guest_${orderCode}`,
      customerName,
      customerEmail,
      customerPhone,
      shippingAddress: shippingDistrict
        ? `${shippingAddress} (${shippingDistrict}, ${shippingProvince})`
        : `${shippingAddress} (${shippingProvince})`,
      note: typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '',
      items,
      subtotal: totals.subtotal,
      comboDiscount: totals.comboDiscount,
      wholesaleDiscount: totals.wholesaleDiscount,
      ...(memberTier ? { memberTier } : {}),
      ...(totals.memberDiscount > 0 ? { memberDiscount: totals.memberDiscount } : {}),
      discount: totals.discount,
      shippingFee: totals.shippingFee,
      total: totals.total,
      voucherCode: validVoucher && !totals.voucherError ? validVoucher.code : '',
      ...(typeof body.referralCode === 'string' && body.referralCode.trim()
        ? { referralCode: body.referralCode.trim().toUpperCase().slice(0, 32) }
        : {}),
      paymentMethod,
      paymentStatus: isServerVerifiedLivePayment ? 'paid' : 'unpaid',
      paymentRef: verifiedPaymentRef,
      status: 'pending',
      trackingNote:
        paymentMethod === 'cod'
          ? `Đơn khách vãng lai (COD)${waybillCode ? ` · Mã vận đơn ${waybillCode}` : ''}`
          : isServerVerifiedLivePayment
            ? `Đã xác nhận thanh toán trực tuyến${waybillCode ? ` · Mã vận đơn ${waybillCode}` : ''}`
            : `Chờ đối soát chuyển khoản${waybillCode ? ` · Mã vận đơn ${waybillCode}` : ''}`,
      isGuest: true,
      shippingCarrier: carrier,
      shippingProvince,
      shippingDistrict,
      waybillCode,
      ...(giftWrap ? { giftWrap: true, giftFee: totals.giftFee, ...(giftMessage ? { giftMessage } : {}) } : {}),
      ...(attribution ? { attribution } : {}),
      emailLogs: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const phoneHash = await computePhoneLookupHash(customerPhone);
    guestOrdersStore.unshift({ order, phoneHash, createdAtMs: Date.now() });
    await persistGuestOrderMirror(order, phoneHash);
    trackAffiliateOrderConversion(broadcast, order);

    broadcast({
      type: 'order:created',
      payload: { orderCode: order.orderCode, total: order.total, isGuest: true },
      timestamp: Date.now(),
    });

    void (async () => {
      try {
        const orderPayload = buildOrderApprovalTelegramPayload({
          orderId: order.id,
          orderCode: order.orderCode,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          customerEmail: order.customerEmail,
          total: order.total,
          paymentMethod: order.paymentMethod,
          paymentStatus: order.paymentStatus,
          itemsSummary: summarizeOrderItems(order.items),
          shippingAddress: order.shippingAddress,
          brandName: shopInfo.brandName || 'SỢI STORE',
        });
        const sent = await sendTelegramApprovalMessage(orderPayload.text, orderPayload.replyMarkup, shopInfo);
        if (sent.sent) {
          order.telegramChatId = sent.chatId;
          order.telegramMessageId = sent.messageId;
          await persistGuestOrderMirror(order, phoneHash);
        } else {
          await dispatchShopAlert(shopInfo, 'new_order', `Đơn khách vãng lai mới: ${order.orderCode}`, [
            `Khách: ${order.customerName} (${order.customerPhone})`,
            `Giá trị: ${order.total.toLocaleString('vi-VN')}đ · ${paymentMethod.toUpperCase()}`,
            `Vận chuyển: ${carrier.toUpperCase()}${waybillCode ? ` (${waybillCode})` : ''}${carrierEta ? ` · ${carrierEta}` : ''}`,
            attribution?.utmSource ? `Nguồn: ${attribution.utmSource}${attribution.utmCampaign ? ` / ${attribution.utmCampaign}` : ''}` : '',
          ]);
        }
      } catch {
        // non-blocking telegram notify
      }
    })();

    if (shopInfo.enableAutoCustomerNotify && isValidCustomerEmail(order.customerEmail)) {
      void dispatchCustomerNotification({
        shopInfo,
        event: 'order_confirmed',
        recipientPhone: order.customerPhone,
        recipientEmail: order.customerEmail,
        recipientName: order.customerName,
        orderCode: order.orderCode,
        waybillCode: order.waybillCode,
        shippingCarrier: order.shippingCarrier,
        shippingAddress: order.shippingAddress,
        paymentMethodLabel: paymentMethod === 'cod' ? 'Thanh toán khi nhận hàng (COD)' : paymentMethod.toUpperCase(),
        total: order.total,
        items: order.items.map((it) => ({
          name: it.name,
          color: it.color,
          size: it.size,
          quantity: it.quantity,
          price: it.price,
        })),
        subject: `[${shopInfo.brandName || 'SỢI STORE'}] Đã tiếp nhận đơn hàng ${order.orderCode}`,
        message: `Cảm ơn ${order.customerName} đã đặt đơn ${order.orderCode} (${order.total.toLocaleString('vi-VN')}đ). Shop đang kiểm tra và sẽ xác nhận đơn hàng sớm nhất.`,
      });
    }

    res.status(201).json({ success: true, data: { order }, order });
  });

  router.post('/api/orders/cod-risk-check', (req, res) => {
    const body = req.body as { customerPhone?: unknown; paymentMethod?: unknown };
    const phone = typeof body.customerPhone === 'string' ? body.customerPhone : '';
    const pm =
      body.paymentMethod === 'vietqr' || body.paymentMethod === 'bank2' || body.paymentMethod === 'card'
        ? body.paymentMethod
        : 'cod';
    const assessment = assessCodRisk(
      guestOrdersStore.map((g) => g.order),
      phone,
      pm,
    );
    res.json({
      level: assessment.level,
      openCodOrdersCount: assessment.openCodOrdersCount,
      cancelledOrders: assessment.cancelledOrders,
      requiresConfirmation: assessment.requiresConfirmation,
      reasons: assessment.reasons.map((r) => r.replace(/SOI-[A-Z0-9]+/g, 'đơn trước')),
    });
  });

  router.get('/api/orders/guest-lookup', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const codeNorm = typeof req.query.orderCode === 'string' ? req.query.orderCode.trim().toUpperCase() : '';
    const phoneNorm = typeof req.query.phone === 'string' ? normalizePhoneForLookup(req.query.phone) : '';
    if ((!codeNorm || codeNorm.length < 6) && phoneNorm.length < 8) {
      res.json({ items: [] });
      return;
    }
    const targetHash = phoneNorm.length >= 8 ? await computePhoneLookupHash(phoneNorm) : '';
    const items: PublicOrderLookupItem[] = guestOrdersStore
      .filter(({ order, phoneHash }) => {
        const orderCodeUpper = order.orderCode.trim().toUpperCase();
        const matchesCode = !codeNorm
          ? true
          : targetHash
            ? orderCodeUpper === codeNorm || (codeNorm.length >= 4 && orderCodeUpper.endsWith(codeNorm))
            : orderCodeUpper === codeNorm;
        const matchesPhone = !targetHash || phoneHash === targetHash;
        return matchesCode && matchesPhone;
      })
      .slice(0, 20)
      .map(({ order, phoneHash, createdAtMs }) => ({
        orderId: order.id,
        orderCode: order.orderCode,
        userId: order.userId,
        phoneHash,
        maskedName: maskCustomerName(order.customerName),
        maskedPhone: maskPhoneTail(order.customerPhone),
        itemSummary: summarizeOrderItems(order.items),
        total: order.total,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        status: order.status,
        trackingNote: order.trackingNote,
        shippingCarrier: order.shippingCarrier,
        waybillCode: order.waybillCode,
        ...(order.packingProofUrl ? { packingProofUrl: order.packingProofUrl } : {}),
        ...(order.packingProofAt ? { packingProofAt: order.packingProofAt } : {}),
        ...(order.packedBy ? { packedBy: order.packedBy } : {}),
        createdAtMs,
      }));
    res.json({ items });
  });

  router.get('/api/orders/track', async (req, res) => {
    const rawCode = typeof req.query.orderCode === 'string' ? req.query.orderCode.trim().toUpperCase() : '';
    const rawContact = typeof req.query.contact === 'string' ? req.query.contact.trim() : '';

    if (!rawCode || rawCode.length < 4 || rawCode.length > 32 || !/^[A-Z0-9-]+$/.test(rawCode)) {
      res.status(400).json({
        ok: false,
        error: 'Please enter a valid order code.',
        errorVi: 'Vui lòng nhập mã đơn hàng hợp lệ.',
      });
      return;
    }

    const parsedContact = normalizeContactForTracking(rawContact);
    if (parsedContact.kind === 'invalid') {
      res.status(400).json({
        ok: false,
        error: 'Please enter the phone number or email used for this order.',
        errorVi: 'Vui lòng nhập số điện thoại hoặc email đã dùng khi đặt đơn.',
      });
      return;
    }

    let matchedOrder: Order | null = null;
    const guestMatch = guestOrdersStore.find(
      ({ order }) => order.orderCode.trim().toUpperCase() === rawCode,
    );
    if (guestMatch) {
      matchedOrder = guestMatch.order;
    }

    if (isFirestoreConnected()) {
      const liveFsOrder = await getFirestoreOrderByCode(rawCode);
      if (liveFsOrder) {
        matchedOrder = liveFsOrder;
      }
    }

    if (!matchedOrder) {
      res.status(404).json({
        ok: false,
        error: 'Order not found or verification details do not match.',
        errorVi: 'Không tìm thấy đơn hàng hoặc thông tin xác minh chưa khớp.',
      });
      return;
    }

    let verified = false;
    if (parsedContact.kind === 'phone') {
      const storedPhone = normalizePhoneForLookup(matchedOrder.customerPhone);
      verified = Boolean(storedPhone && storedPhone === parsedContact.normalized);
    } else if (parsedContact.kind === 'email') {
      const storedEmail = String(matchedOrder.customerEmail || '').trim().toLowerCase();
      verified = Boolean(storedEmail && storedEmail === parsedContact.normalized);
    }

    if (!verified) {
      res.status(404).json({
        ok: false,
        error: 'Order not found or verification details do not match.',
        errorVi: 'Không tìm thấy đơn hàng hoặc thông tin xác minh chưa khớp.',
      });
      return;
    }

    const createdAtIso =
      typeof matchedOrder.createdAt === 'string'
        ? matchedOrder.createdAt
        : matchedOrder.createdAt &&
            typeof matchedOrder.createdAt === 'object' &&
            'toDate' in matchedOrder.createdAt &&
            typeof (matchedOrder.createdAt as { toDate: () => Date }).toDate === 'function'
          ? (matchedOrder.createdAt as { toDate: () => Date }).toDate().toISOString()
          : new Date().toISOString();

    const updatedAtIso =
      typeof matchedOrder.updatedAt === 'string'
        ? matchedOrder.updatedAt
        : matchedOrder.updatedAt &&
            typeof matchedOrder.updatedAt === 'object' &&
            'toDate' in matchedOrder.updatedAt &&
            typeof (matchedOrder.updatedAt as { toDate: () => Date }).toDate === 'function'
          ? (matchedOrder.updatedAt as { toDate: () => Date }).toDate().toISOString()
          : createdAtIso;

    const trackingStep = mapOrderToTrackingStep({
      status: matchedOrder.status,
      waybillCode: matchedOrder.waybillCode,
      trackingNote: matchedOrder.trackingNote,
      packingProofUrl: matchedOrder.packingProofUrl,
    });

    const payload: VerifiedOrderTrackingResponse = {
      orderCode: matchedOrder.orderCode,
      status: matchedOrder.status,
      trackingStep,
      paymentMethod: matchedOrder.paymentMethod,
      paymentStatus: matchedOrder.paymentStatus,
      maskedName: maskCustomerName(matchedOrder.customerName),
      maskedPhone: maskPhoneTail(matchedOrder.customerPhone),
      maskedEmail: maskEmail(matchedOrder.customerEmail),
      maskedAddress: maskAddress(matchedOrder.shippingAddress),
      items: (matchedOrder.items || []).map((it) => ({
        productId: it.productId,
        name: it.name,
        price: it.price,
        imageUrl: it.imageUrl,
        size: it.size,
        color: it.color,
        quantity: it.quantity,
      })),
      subtotal: matchedOrder.subtotal,
      comboDiscount: matchedOrder.comboDiscount || 0,
      wholesaleDiscount: matchedOrder.wholesaleDiscount || 0,
      memberDiscount: matchedOrder.memberDiscount || 0,
      voucherDiscount: matchedOrder.discount || 0,
      voucherCode: matchedOrder.voucherCode || '',
      giftFee: matchedOrder.giftFee || 0,
      shippingFee: matchedOrder.shippingFee,
      total: matchedOrder.total,
      ...(matchedOrder.shippingCarrier ? { shippingCarrier: matchedOrder.shippingCarrier } : {}),
      waybillCode: matchedOrder.waybillCode || '',
      trackingNote: matchedOrder.trackingNote || '',
      ...(matchedOrder.packingProofUrl ? { packingProofUrl: matchedOrder.packingProofUrl } : {}),
      ...(matchedOrder.packingProofAt ? { packingProofAt: matchedOrder.packingProofAt } : {}),
      createdAtIso,
      updatedAtIso,
    };

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, order: payload });
  });

  router.post('/api/orders/guest-self-service', async (req, res) => {
    const body = req.body as {
      orderCode?: unknown;
      customerPhone?: unknown;
      action?: unknown;
      shippingAddress?: unknown;
      note?: unknown;
      cancelReason?: unknown;
    };
    const orderCode = typeof body.orderCode === 'string' ? body.orderCode.trim().toUpperCase() : '';
    const phoneNorm = typeof body.customerPhone === 'string' ? normalizePhoneForLookup(body.customerPhone) : '';
    const action = body.action === 'cancel' || body.action === 'update_shipping' ? body.action : '';

    if (!orderCode || phoneNorm.length < 8 || !action) {
      res.status(400).json({ success: false, data: null, error: 'Vui lòng nhập đầy đủ mã đơn và số điện thoại đặt hàng (tối thiểu 8 số).' });
      return;
    }

    const record = guestOrdersStore.find(({ order }) => order.orderCode.trim().toUpperCase() === orderCode);

    // Mandatory live read directly from Cloud Firestore before any customer mutation
    let liveFsOrder: Order | null = null;
    if (isFirestoreConnected()) {
      if (record?.order.id) {
        liveFsOrder = await getFirestoreOrderDoc(record.order.id);
      }
      if (!liveFsOrder) {
        liveFsOrder = await getFirestoreOrderByCode(orderCode);
      }
    }
    const liveIndexDoc = !liveFsOrder ? await lookupFirestoreOrderIndexByCode(orderCode) : null;

    if (!liveFsOrder && !record && !liveIndexDoc) {
      res.status(404).json({
        success: false,
        data: null,
        notInGuestStore: true,
        error: 'Không tìm thấy đơn hàng khớp với mã đơn này.',
      });
      return;
    }

    // Sync any newer Cloud Firestore state into in-memory guest record immediately
    if (record && liveFsOrder) {
      record.order.status = liveFsOrder.status;
      record.order.paymentStatus = liveFsOrder.paymentStatus;
      record.order.trackingNote = liveFsOrder.trackingNote || record.order.trackingNote;
    } else if (record && liveIndexDoc && isValidOrderStatus(liveIndexDoc.status)) {
      record.order.status = liveIndexDoc.status;
      if (liveIndexDoc.trackingNote) record.order.trackingNote = liveIndexDoc.trackingNote;
    }

    // Verify customer phone ownership against authoritative order or phoneHash index
    let phoneVerified = false;
    if (liveFsOrder?.customerPhone) {
      phoneVerified = normalizePhoneForLookup(liveFsOrder.customerPhone) === phoneNorm;
    } else if (record?.order.customerPhone) {
      phoneVerified = normalizePhoneForLookup(record.order.customerPhone) === phoneNorm;
    } else if (liveIndexDoc?.phoneHash) {
      const candidateHash = await computePhoneLookupHash(phoneNorm);
      phoneVerified = candidateHash === liveIndexDoc.phoneHash;
    }

    if (!phoneVerified) {
      res.status(403).json({ success: false, data: null, error: 'Số điện thoại xác minh không khớp với đơn hàng.' });
      return;
    }

    const freshStatus =
      liveFsOrder?.status ||
      (liveIndexDoc?.status && isValidOrderStatus(liveIndexDoc.status) ? liveIndexDoc.status : '') ||
      record?.order.status ||
      'pending';
    const freshTrackingNote =
      liveFsOrder?.trackingNote ||
      liveIndexDoc?.trackingNote ||
      record?.order.trackingNote ||
      '';
    const freshPaymentStatus =
      liveFsOrder?.paymentStatus ||
      liveIndexDoc?.paymentStatus ||
      record?.order.paymentStatus ||
      'unpaid';

    if (action === 'update_shipping') {
      if (freshStatus !== 'pending') {
        res.status(403).json({
          ok: false,
          success: false,
          data: { status: freshStatus, currentStatus: freshStatus, trackingNote: freshTrackingNote },
          status: freshStatus,
          currentStatus: freshStatus,
          trackingNote: freshTrackingNote,
          error: 'Đơn hàng đã được xác nhận nên không thể tự chỉnh sửa địa chỉ. Vui lòng liên hệ SỢI STORE để được hỗ trợ.',
        });
        return;
      }
      if (!record) {
        res.status(404).json({
          success: false,
          data: null,
          notInGuestStore: true,
          currentStatus: freshStatus,
          error: 'Không tìm thấy đơn khách vãng lai khớp với mã đơn này.',
        });
        return;
      }
      const nextAddress = typeof body.shippingAddress === 'string' ? body.shippingAddress.trim().slice(0, 260) : '';
      if (nextAddress.length < 8) {
        res.status(400).json({ success: false, data: null, error: 'Vui lòng nhập địa chỉ nhận hàng đầy đủ (ít nhất 8 ký tự).' });
        return;
      }
      const nowIso = new Date().toISOString();
      record.order.shippingAddress = nextAddress;
      if (typeof body.note === 'string') {
        record.order.note = body.note.trim().slice(0, 240);
      }
      record.order.trackingNote = 'Khách đã cập nhật địa chỉ giao hàng trước khi xác nhận';
      record.order.updatedAt = nowIso;
      await persistGuestOrderMirror(record.order, record.phoneHash);
      broadcast({
        type: 'order:status_changed',
        payload: { orderCode: record.order.orderCode, status: record.order.status },
        timestamp: Date.now(),
      });
      res.json({ ok: true, success: true, status: record.order.status, currentStatus: record.order.status, trackingNote: record.order.trackingNote });
      return;
    }

    // Strict customer cancellation lock: ONLY allowed when live Firestore status is strictly "pending"
    const cancelEligibility = evaluateCustomerCancelEligibility(freshStatus);
    if (!cancelEligibility.allowed) {
      res.status(403).json({
        ok: false,
        success: false,
        data: {
          status: cancelEligibility.currentStatus,
          currentStatus: cancelEligibility.currentStatus,
          trackingNote: freshTrackingNote,
        },
        status: cancelEligibility.currentStatus,
        currentStatus: cancelEligibility.currentStatus,
        trackingNote: freshTrackingNote,
        error: cancelEligibility.error || CUSTOMER_CANCEL_LOCKED_ERROR,
      });
      return;
    }

    if (freshPaymentStatus === 'paid') {
      res.status(400).json({
        ok: false,
        success: false,
        data: { status: freshStatus, currentStatus: freshStatus, trackingNote: freshTrackingNote },
        status: freshStatus,
        currentStatus: freshStatus,
        trackingNote: freshTrackingNote,
        error: 'Đơn đã thanh toán trước không thể tự hủy online. Vui lòng liên hệ shop để hủy và hoàn tiền ngay.',
      });
      return;
    }

    // Non-guest order in local-fallback mode (without Admin SDK): ask logged-in account flow to cancel via /api/orders/:orderId/cancel
    if (!record && !liveFsOrder) {
      res.status(404).json({
        ok: false,
        success: false,
        data: null,
        notInGuestStore: true,
        currentStatus: freshStatus,
        orderId: liveIndexDoc?.orderId || '',
        userId: liveIndexDoc?.userId || '',
        error: 'Vui lòng đăng nhập tài khoản đã đặt đơn để hủy đơn hàng này.',
      });
      return;
    }

    const reason = typeof body.cancelReason === 'string' ? body.cancelReason.trim().slice(0, 140) : '';
    const cancelNote = reason ? `Khách tự hủy đơn (${reason})` : 'Khách tự hủy đơn khi đang chờ xác nhận';
    const targetOrderId = liveFsOrder?.id || record?.order.id || orderCode;
    const customerName = liveFsOrder?.customerName || record?.order.customerName || 'Khách hàng';

    const stateRes = await updateOrderStatus({
      orderId: targetOrderId,
      nextStatus: 'cancelled',
      trackingNote: cancelNote,
      actorId: liveFsOrder?.userId || record?.order.userId || `guest_${orderCode}`,
      actorName: customerName,
      actorRole: 'customer',
      channel: 'customer_web',
      note: cancelNote,
      broadcast,
      fallbackOrderSnapshot: liveFsOrder || record?.order,
    });

    if (!stateRes.ok) {
      const latestSt = stateRes.currentStatus || stateRes.order?.status || freshStatus;
      res.status(stateRes.httpStatus || 403).json({
        ok: false,
        success: false,
        data: {
          status: latestSt,
          currentStatus: latestSt,
          trackingNote: stateRes.order?.trackingNote || freshTrackingNote,
        },
        status: latestSt,
        currentStatus: latestSt,
        trackingNote: stateRes.order?.trackingNote || freshTrackingNote,
        error: stateRes.error || CUSTOMER_CANCEL_LOCKED_ERROR,
      });
      return;
    }

    res.json({
      ok: true,
      success: true,
      status: 'cancelled',
      currentStatus: 'cancelled',
      trackingNote: stateRes.order?.trackingNote || cancelNote,
      order: stateRes.order,
    });
  });

  // Authenticated customer order cancellation endpoint (used by Account & logged-in Order Lookup)
  router.post('/api/orders/:orderId/cancel', async (req, res) => {
    const authCheck = await verifyCustomerFirebaseToken(req.headers.authorization);
    if (!authCheck.ok || !authCheck.uid) {
      res.status(401).json({
        ok: false,
        success: false,
        data: null,
        error: authCheck.error || 'Vui lòng đăng nhập tài khoản để hủy đơn hàng.',
      });
      return;
    }

    const orderId = (req.params.orderId || '').trim();
    if (!orderId) {
      res.status(400).json({ ok: false, success: false, data: null, error: 'Thiếu mã đơn hàng.' });
      return;
    }

    const body = (req.body || {}) as { orderCode?: unknown; cancelReason?: unknown };
    const orderCodeHint = typeof body.orderCode === 'string' ? body.orderCode.trim().toUpperCase() : '';
    const cancelReason = typeof body.cancelReason === 'string' ? body.cancelReason.trim().slice(0, 140) : '';

    // Mandatory live read directly from Cloud Firestore (Admin SDK or REST with customer's verified token)
    let liveFsOrder: Order | null = null;
    if (isFirestoreConnected()) {
      liveFsOrder = await getFirestoreOrderDoc(orderId);
      if (!liveFsOrder && orderCodeHint) {
        liveFsOrder = await getFirestoreOrderByCode(orderCodeHint);
      }
    }
    const restOrder =
      !liveFsOrder && authCheck.idToken
        ? await getFirestoreOrderViaRestWithToken(orderId, authCheck.idToken)
        : null;
    const guestRec = guestOrdersStore.find(
      (g) =>
        g.order.id === orderId ||
        (orderCodeHint && g.order.orderCode.trim().toUpperCase() === orderCodeHint),
    );
    const liveIndexDoc =
      !liveFsOrder && !restOrder && orderCodeHint
        ? await lookupFirestoreOrderIndexByCode(orderCodeHint)
        : null;

    if (!liveFsOrder && !restOrder && !guestRec && !liveIndexDoc) {
      res.status(404).json({
        ok: false,
        success: false,
        data: null,
        error: 'Không tìm thấy đơn hàng.',
      });
      return;
    }

    const ownerUid =
      liveFsOrder?.userId ||
      restOrder?.userId ||
      liveIndexDoc?.userId ||
      guestRec?.order.userId ||
      '';

    if (!ownerUid || ownerUid !== authCheck.uid) {
      res.status(403).json({
        ok: false,
        success: false,
        data: null,
        error: 'Bạn chỉ có thể thao tác trên đơn hàng thuộc tài khoản của mình.',
      });
      return;
    }

    const latestStatus =
      liveFsOrder?.status ||
      restOrder?.status ||
      (liveIndexDoc?.status && isValidOrderStatus(liveIndexDoc.status) ? liveIndexDoc.status : '') ||
      guestRec?.order.status ||
      '';
    const latestTrackingNote =
      liveFsOrder?.trackingNote ||
      restOrder?.trackingNote ||
      liveIndexDoc?.trackingNote ||
      guestRec?.order.trackingNote ||
      '';

    const cancelEligibility = evaluateCustomerCancelEligibility(latestStatus);
    if (!cancelEligibility.allowed) {
      res.status(403).json({
        ok: false,
        success: false,
        data: {
          status: cancelEligibility.currentStatus,
          currentStatus: cancelEligibility.currentStatus,
          trackingNote: latestTrackingNote,
          order: liveFsOrder || guestRec?.order || null,
        },
        status: cancelEligibility.currentStatus,
        currentStatus: cancelEligibility.currentStatus,
        trackingNote: latestTrackingNote,
        error: cancelEligibility.error || CUSTOMER_CANCEL_LOCKED_ERROR,
      });
      return;
    }

    const cancelNote = cancelReason
      ? `Khách tự hủy đơn (${cancelReason})`
      : 'Khách tự hủy đơn khi đang chờ xác nhận';

    if (liveFsOrder || guestRec) {
      const stateRes = await updateOrderStatus({
        orderId: liveFsOrder?.id || guestRec?.order.id || orderId,
        nextStatus: 'cancelled',
        trackingNote: cancelNote,
        actorId: authCheck.uid,
        actorName: authCheck.displayName || authCheck.email || 'Khách hàng',
        actorRole: 'customer',
        channel: 'customer_web',
        note: cancelNote,
        broadcast,
        fallbackOrderSnapshot: liveFsOrder || guestRec?.order,
      });

      if (!stateRes.ok) {
        const currentSt = stateRes.currentStatus || stateRes.order?.status || latestStatus;
        res.status(stateRes.httpStatus || 403).json({
          ok: false,
          success: false,
          data: {
            status: currentSt,
            currentStatus: currentSt,
            trackingNote: stateRes.order?.trackingNote || latestTrackingNote,
            order: stateRes.order || null,
          },
          status: currentSt,
          currentStatus: currentSt,
          trackingNote: stateRes.order?.trackingNote || latestTrackingNote,
          error: stateRes.error || CUSTOMER_CANCEL_LOCKED_ERROR,
        });
        return;
      }

      res.json({
        ok: true,
        success: true,
        persistedToFirestore: isFirestoreConnected(),
        status: 'cancelled',
        currentStatus: 'cancelled',
        trackingNote: stateRes.order?.trackingNote || cancelNote,
        order: stateRes.order,
      });
      return;
    }

    // Verified pending in Cloud Firestore REST while server runs without Admin SDK:
    // client will finalize Firestore updateDoc (also guarded by firestore.rules existing().status == 'pending').
    const resolvedOrderCode = restOrder?.orderCode || liveIndexDoc?.orderCode || orderCodeHint || orderId;
    broadcast({
      type: 'order:status_changed',
      payload: {
        orderId,
        orderCode: resolvedOrderCode,
        status: 'cancelled',
        trackingNote: cancelNote,
        channel: 'customer_web',
      },
      timestamp: Date.now(),
    });
    res.json({
      ok: true,
      success: true,
      persistedToFirestore: false,
      status: 'cancelled',
      currentStatus: 'cancelled',
      trackingNote: cancelNote,
    });
  });

  router.get('/api/admin/guest-orders', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền truy cập.' });
      return;
    }
    res.json({ success: true, data: { orders: guestOrdersStore.map((g) => g.order) }, orders: guestOrdersStore.map((g) => g.order) });
  });

  const handleUnifiedOrderMutation = async (
    req: import('express').Request,
    res: import('express').Response,
  ) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok || !canOperateOrders(adminCheck)) {
      res.status(403).json({
        success: false,
        data: null,
        error: adminCheck.error || 'Tài khoản không có quyền xử lý đơn hàng.',
      });
      return;
    }

    const body = req.body as {
      status?: unknown;
      paymentStatus?: unknown;
      trackingNote?: unknown;
      waybillCode?: unknown;
      shippingCarrier?: unknown;
      packingProofUrl?: unknown;
      packingProofAt?: unknown;
      packedBy?: unknown;
      channel?: unknown;
      note?: unknown;
      orderSnapshot?: Partial<Order>;
    };

    const role = normalizePortalRole(adminCheck.roleTitle);
    const channel =
      body.channel === 'staff_web' || role === 'staff' ? 'staff_web' : 'admin_web';

    const packingProofUrl =
      typeof body.packingProofUrl === 'string' && isSafeImageUrl(body.packingProofUrl)
        ? body.packingProofUrl.trim().slice(0, 500)
        : undefined;
    const packingProofAt = packingProofUrl
      ? typeof body.packingProofAt === 'string' && body.packingProofAt.trim()
        ? body.packingProofAt.trim().slice(0, 40)
        : new Date().toISOString()
      : undefined;
    const packedBy = packingProofUrl
      ? typeof body.packedBy === 'string' && body.packedBy.trim()
        ? body.packedBy.trim().slice(0, 80)
        : adminCheck.displayName || adminCheck.email || 'Nhân viên'
      : undefined;

    const result = await updateOrderStatus({
      orderId: req.params.orderId,
      nextStatus: isValidOrderStatus(body.status) ? body.status : undefined,
      nextPaymentStatus: isValidPaymentStatus(body.paymentStatus) ? body.paymentStatus : undefined,
      trackingNote: typeof body.trackingNote === 'string' ? body.trackingNote : undefined,
      shippingCarrier: body.shippingCarrier ? normalizeCarrier(body.shippingCarrier) : undefined,
      waybillCode: typeof body.waybillCode === 'string' ? body.waybillCode.slice(0, 48) : undefined,
      packingProofUrl,
      packingProofAt,
      packedBy,
      actorId: adminCheck.uid || adminCheck.email || 'admin',
      actorName: adminCheck.displayName || adminCheck.email || 'Quản trị viên',
      actorRole: role,
      channel,
      note: typeof body.note === 'string' ? body.note : undefined,
      broadcast,
      fallbackOrderSnapshot:
        body.orderSnapshot && typeof body.orderSnapshot === 'object' ? body.orderSnapshot : undefined,
    });

    if (!result.ok) {
      res.status(result.httpStatus || 400).json({
        ok: false,
        success: false,
        data: result.order ? { order: result.order, currentStatus: result.currentStatus } : null,
        ...(result.currentStatus ? { currentStatus: result.currentStatus, status: result.currentStatus } : {}),
        ...(result.order ? { order: result.order } : {}),
        error: result.error || 'Không thể cập nhật đơn hàng.',
      });
      return;
    }

    res.json({
      ok: true,
      success: true,
      data: { order: result.order },
      order: result.order,
      statusChanged: result.statusChanged,
      paymentChanged: result.paymentChanged,
      inventoryAction: result.inventoryAction,
      toastText: result.toastText,
    });
  };

  router.patch('/api/orders/:orderId/status', handleUnifiedOrderMutation);
  router.patch('/api/admin/guest-orders/:orderId', handleUnifiedOrderMutation);

  router.delete('/api/admin/guest-orders/:orderId', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok || !canPerformPrivilegedOperation(adminCheck, 'delete_order')) {
      res.status(403).json({
        success: false,
        data: null,
        error: 'Chỉ Chủ shop hoặc Quản lý được cấp quyền mới có thể xóa đơn hàng.',
      });
      return;
    }
    const idx = guestOrdersStore.findIndex((g) => g.order.id === req.params.orderId);
    if (idx === -1) {
      res.status(404).json({ success: false, data: null, error: 'Không tìm thấy đơn khách vãng lai.' });
      return;
    }
    const [removed] = guestOrdersStore.splice(idx, 1);
    await deleteGuestOrderMirror(removed.order.id);
    syncAffiliateOrderStatus(broadcast, { ...removed.order, status: 'cancelled', paymentStatus: 'refunded' });
    broadcast({
      type: 'order:deleted',
      payload: { orderId: removed.order.id, orderCode: removed.order.orderCode, isGuest: true },
      timestamp: Date.now(),
    });
    res.json({ ok: true, success: true, deletedId: removed.order.id, orderCode: removed.order.orderCode });
  });

  router.post('/api/uniform-requests', async (req, res) => {
    const body = req.body as {
      requestType?: unknown;
      productId?: unknown;
      productName?: unknown;
      color?: unknown;
      printPosition?: unknown;
      customText?: unknown;
      customTextColor?: unknown;
      customPrintScale?: unknown;
      sizeBreakdown?: Partial<Record<SizeOption, unknown>>;
      unitPrice?: unknown;
      logoUrl?: unknown;
      customerName?: unknown;
      customerPhone?: unknown;
      customerEmail?: unknown;
      organizationName?: unknown;
      note?: unknown;
    };

    const requestType = body.requestType === 'custom_print' ? 'custom_print' : 'uniform';
    const customerName = typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 80) : '';
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.replace(/\s+/g, '').slice(0, 20) : '';
    const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim().slice(0, 160) : '';
    const organizationName = typeof body.organizationName === 'string' ? body.organizationName.trim().slice(0, 120) : '';

    if (customerName.length < 2 || !/^(0|\+84)[0-9]{8,10}$/.test(customerPhone)) {
      res.status(400).json({ success: false, data: null, error: 'Vui lòng nhập họ tên và số điện thoại liên hệ hợp lệ.' });
      return;
    }

    const sizes: SizeOption[] = ['S', 'M', 'L', 'XL', 'XXL'];
    const breakdown: Record<SizeOption, number> = { S: 0, M: 0, L: 0, XL: 0, XXL: 0 };
    let totalQty = 0;
    for (const sz of sizes) {
      const n = Math.min(500, Math.max(0, Math.floor(Number(body.sizeBreakdown?.[sz] || 0))));
      breakdown[sz] = n;
      totalQty += n;
    }
    const minQty = requestType === 'custom_print' ? 1 : 5;
    if (totalQty < minQty) {
      res.status(400).json({
        success: false,
        data: null,
        error:
          requestType === 'custom_print'
            ? 'Vui lòng chọn ít nhất 1 áo cho thiết kế in riêng.'
            : 'Đơn đặt đồng phục / giá sỉ yêu cầu tối thiểu 5 áo.',
      });
      return;
    }

    const rawLogoUrl = typeof body.logoUrl === 'string' ? body.logoUrl.trim() : '';
    if (rawLogoUrl && !isSafeImageUrl(rawLogoUrl)) {
      res.status(400).json({ success: false, data: null, error: 'Đường dẫn ảnh logo không hợp lệ.' });
      return;
    }

    const customText = typeof body.customText === 'string' ? body.customText.trim().slice(0, 80) : '';
    const customTextColor =
      typeof body.customTextColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(body.customTextColor.trim())
        ? body.customTextColor.trim()
        : '#141413';
    const customPrintScale =
      typeof body.customPrintScale === 'number' && Number.isFinite(body.customPrintScale)
        ? Math.min(180, Math.max(40, Math.round(body.customPrintScale)))
        : 100;

    if (requestType === 'custom_print' && !customText && !rawLogoUrl) {
      res.status(400).json({ success: false, data: null, error: 'Vui lòng nhập dòng chữ in hoặc tải lên hình ảnh thiết kế.' });
      return;
    }

    const shopInfo = await getAuthoritativeShopInfo();
    const baseUnitPrice = Math.max(100000, Math.min(5000000, Math.round(Number(body.unitPrice || 320000))));
    const tier = computeComboDiscount([{ price: baseUnitPrice, quantity: totalQty }], shopInfo);
    const estimatedUnitPrice = Math.round(baseUnitPrice * (1 - tier.discountPct / 100));
    const estimatedTotal = Math.max(0, baseUnitPrice * totalQty - tier.discount);
    const printPosition: UniformPrintPosition =
      body.printPosition === 'back' || body.printPosition === 'both' ? body.printPosition : 'front';

    const nowIso = new Date().toISOString();
    const prefix = requestType === 'custom_print' ? 'IN' : 'DP';
    const item: UniformRequest = {
      id: createOrderId('uni'),
      requestCode: `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      requestType,
      productId: typeof body.productId === 'string' ? body.productId.slice(0, 64) : 'custom',
      productName:
        typeof body.productName === 'string' && body.productName.trim()
          ? body.productName.trim().slice(0, 120)
          : requestType === 'custom_print'
            ? 'Áo thiết kế in riêng SỢI STORE'
            : 'Áo thun đồng phục SỢI STORE',
      color: typeof body.color === 'string' && body.color.trim() ? body.color.trim().slice(0, 40) : 'Đen / Trắng',
      printPosition,
      ...(customText ? { customText } : {}),
      ...(requestType === 'custom_print' ? { customTextColor, customPrintScale } : {}),
      sizeBreakdown: breakdown,
      totalQty,
      estimatedUnitPrice,
      estimatedDiscountPct: tier.discountPct,
      estimatedTotal,
      ...(rawLogoUrl ? { logoUrl: rawLogoUrl } : {}),
      customerName,
      customerPhone,
      customerEmail,
      organizationName,
      note: typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '',
      status: 'pending',
      adminNote: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    uniformRequestsStore.unshift(item);
    saveUniformRequests();

    broadcast({
      type: 'uniform:created',
      payload: { requestCode: item.requestCode, productName: item.productName, totalQty, requestType },
      timestamp: Date.now(),
    });

    void (async () => {
      try {
        const payload = buildUniformApprovalTelegramPayload({
          id: item.id,
          requestCode: item.requestCode,
          requestType: item.requestType,
          customerName,
          customerPhone,
          organizationName,
          productName: `${item.productName} (${item.color})`,
          totalQty,
          estimatedTotal,
          note: item.note || (customText ? `Chữ in: "${customText}"` : undefined),
          brandName: shopInfo.brandName || 'SỢI STORE',
        });
        const sent = await sendTelegramApprovalMessage(payload.text, payload.replyMarkup, shopInfo);
        if (sent.sent) {
          item.telegramChatId = sent.chatId;
          item.telegramMessageId = sent.messageId;
          saveUniformRequests();
        } else {
          await dispatchShopAlert(
            shopInfo,
            'new_order',
            requestType === 'custom_print'
              ? `Yêu cầu áo thiết kế in riêng mới: ${item.requestCode}`
              : `Yêu cầu đặt đồng phục / sỉ mới: ${item.requestCode}`,
            [
              `Khách/Đơn vị: ${customerName}${organizationName ? ` (${organizationName})` : ''} · ${customerPhone}`,
              `Mẫu áo: ${item.productName} (${item.color}) · SL: ${totalQty} áo`,
              customText ? `Chữ in: "${customText}"` : '',
              `Ước tính: ${estimatedTotal.toLocaleString('vi-VN')}đ${tier.discountPct > 0 ? ` (Giảm ${tier.discountPct}%)` : ''}`,
            ],
          );
        }
      } catch {
        // non-blocking telegram notify
      }
    })();

    res.status(201).json({ success: true, data: { request: item }, request: item });
  });

  router.get('/api/uniform-requests', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền truy cập.' });
      return;
    }
    res.json({ items: uniformRequestsStore });
  });

  router.patch('/api/uniform-requests/:id', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền cập nhật.' });
      return;
    }
    const idx = uniformRequestsStore.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ success: false, data: null, error: 'Không tìm thấy yêu cầu đồng phục.' });
      return;
    }
    const body = req.body as { status?: unknown; adminNote?: unknown };
    if (
      body.status === 'pending' ||
      body.status === 'quoted' ||
      body.status === 'approved' ||
      body.status === 'completed' ||
      body.status === 'cancelled'
    ) {
      uniformRequestsStore[idx].status = body.status;
    }
    if (typeof body.adminNote === 'string') {
      uniformRequestsStore[idx].adminNote = body.adminNote.trim().slice(0, 300);
    }
    uniformRequestsStore[idx].updatedAt = new Date().toISOString();
    saveUniformRequests();
    res.json({ ok: true, request: uniformRequestsStore[idx] });
  });

  router.post('/api/return-requests', async (req, res) => {
    const body = req.body as {
      orderCode?: unknown;
      customerPhone?: unknown;
      customerName?: unknown;
      type?: unknown;
      reason?: unknown;
      requestedSize?: unknown;
      itemSummary?: unknown;
      imageUrl?: unknown;
    };

    const orderCode = typeof body.orderCode === 'string' ? body.orderCode.trim().toUpperCase().slice(0, 32) : '';
    const phoneNorm = normalizePhoneForLookup(typeof body.customerPhone === 'string' ? body.customerPhone : '');
    const rmaType = body.type === 'return' ? 'return' : 'exchange';
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    const requestedSize = typeof body.requestedSize === 'string' ? body.requestedSize.trim().slice(0, 16) : '';
    const rawImageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';

    if (!orderCode || phoneNorm.length < 8) {
      res.status(400).json({ success: false, data: null, error: 'Vui lòng nhập đầy đủ mã đơn hàng và số điện thoại đặt hàng để xác minh.' });
      return;
    }
    if (reason.length < 5) {
      res.status(400).json({ success: false, data: null, error: 'Vui lòng mô tả lý do đổi size / trả hàng (tối thiểu 5 ký tự).' });
      return;
    }
    if (rawImageUrl && !isSafeImageUrl(rawImageUrl)) {
      res.status(400).json({ success: false, data: null, error: 'Đường dẫn ảnh minh họa không hợp lệ.' });
      return;
    }

    const guestMatch = guestOrdersStore.find(
      ({ order }) =>
        order.orderCode.trim().toUpperCase() === orderCode &&
        normalizePhoneForLookup(order.customerPhone) === phoneNorm,
    );

    let verifiedOrderId = guestMatch?.order.id || '';
    let verifiedUserId = guestMatch?.order.userId || `guest_${orderCode}`;
    let verifiedName = guestMatch?.order.customerName || '';
    let verifiedItemSummary = guestMatch ? summarizeOrderItems(guestMatch.order.items) : '';
    let verifiedStatus = guestMatch?.order.status || '';

    if (!guestMatch) {
      const idxDoc = await lookupFirestoreOrderIndexByCode(orderCode);
      const inputPhoneHash = await computePhoneLookupHash(phoneNorm);
      if (!idxDoc || !idxDoc.phoneHash || idxDoc.phoneHash !== inputPhoneHash) {
        res.status(404).json({
          success: false,
          data: null,
          error: 'Không tìm thấy đơn hàng khớp với mã đơn và số điện thoại đã nhập.',
        });
        return;
      }
      verifiedOrderId = idxDoc.orderId || orderCode;
      verifiedUserId = idxDoc.userId || `guest_${orderCode}`;
      verifiedName =
        typeof body.customerName === 'string' && body.customerName.trim().length >= 2
          ? body.customerName.trim().slice(0, 80)
          : idxDoc.maskedName;
      verifiedItemSummary = idxDoc.itemSummary;
      verifiedStatus = idxDoc.status;
    }

    if (verifiedStatus === 'cancelled') {
      res.status(400).json({ success: false, data: null, error: 'Đơn hàng đã hủy không thể gửi yêu cầu đổi trả.' });
      return;
    }

    const existingPending = guestReturnRequestsStore.find(
      (r) => r.orderCode.toUpperCase() === orderCode && r.status === 'pending',
    );
    if (existingPending) {
      res.status(409).json({
        success: false,
        data: null,
        error: `Đơn ${orderCode} đang có yêu cầu đổi/trả chờ duyệt. Shop sẽ liên hệ xử lý sớm nhất.`,
      });
      return;
    }

    const itemSummary =
      typeof body.itemSummary === 'string' && body.itemSummary.trim()
        ? body.itemSummary.trim().slice(0, 200)
        : verifiedItemSummary.slice(0, 200);

    const nowIso = new Date().toISOString();
    const record: ReturnRequest = {
      id: createOrderId('rma-guest'),
      orderId: verifiedOrderId,
      orderCode,
      userId: verifiedUserId,
      customerName: verifiedName || 'Khách hàng',
      customerPhone: phoneNorm,
      type: rmaType,
      reason,
      ...(rmaType === 'exchange' && requestedSize ? { requestedSize } : {}),
      ...(itemSummary ? { itemSummary } : {}),
      ...(rawImageUrl ? { imageUrl: rawImageUrl } : {}),
      isGuest: true,
      status: 'pending',
      adminNote: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    guestReturnRequestsStore.unshift(record);
    saveReturnRequests();

    broadcast({
      type: 'rma:created',
      payload: {
        requestId: record.id,
        orderCode: record.orderCode,
        type: record.type,
        customerName: record.customerName,
      },
      timestamp: Date.now(),
    });

    const shopInfo = await getAuthoritativeShopInfo();
    void (async () => {
      try {
        const payload = buildReturnApprovalTelegramPayload({
          id: record.id,
          orderCode: record.orderCode,
          customerName: record.customerName,
          customerPhone: record.customerPhone,
          type: record.type,
          requestedSize: record.requestedSize,
          itemSummary: record.itemSummary,
          reason: record.reason,
          brandName: shopInfo.brandName || 'SỢI STORE',
        });
        const sent = await sendTelegramApprovalMessage(payload.text, payload.replyMarkup, shopInfo);
        if (sent.sent) {
          record.telegramChatId = sent.chatId;
          record.telegramMessageId = sent.messageId;
          saveReturnRequests();
        } else {
          await dispatchShopAlert(shopInfo, 'return_request', `Yêu cầu đổi/trả mới: ${record.orderCode}`, [
            `Khách: ${record.customerName} (${record.customerPhone})`,
            `Loại: ${record.type === 'exchange' ? `Đổi size ${record.requestedSize || ''}` : 'Trả hàng / Hoàn tiền'}`,
            `Lý do: ${record.reason}`,
          ]);
        }
      } catch {
        // non-blocking telegram notify
      }
    })();

    res.status(201).json({ success: true, data: { request: record }, request: record });
  });

  router.get('/api/return-requests/lookup', (req, res) => {
    const orderCode = typeof req.query.orderCode === 'string' ? req.query.orderCode.trim().toUpperCase() : '';
    const phoneNorm = normalizePhoneForLookup(typeof req.query.phone === 'string' ? req.query.phone : '');
    if (!orderCode || phoneNorm.length < 8) {
      res.json({ items: [] });
      return;
    }
    const items = guestReturnRequestsStore
      .filter(
        (r) =>
          r.orderCode.trim().toUpperCase() === orderCode &&
          normalizePhoneForLookup(r.customerPhone) === phoneNorm,
      )
      .map((r) => ({
        id: r.id,
        orderCode: r.orderCode,
        type: r.type,
        requestedSize: r.requestedSize,
        status: r.status,
        adminNote: r.adminNote,
        createdAt: r.createdAt,
      }));
    res.json({ items });
  });

  router.get('/api/return-requests', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền truy cập.' });
      return;
    }
    res.json({ items: guestReturnRequestsStore });
  });

  router.patch('/api/return-requests/:id', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền cập nhật yêu cầu đổi trả.' });
      return;
    }
    const idx = guestReturnRequestsStore.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ success: false, data: null, error: 'Không tìm thấy yêu cầu đổi/trả.' });
      return;
    }
    const body = req.body as { status?: unknown; adminNote?: unknown };
    const prevStatus = guestReturnRequestsStore[idx].status;
    if (
      body.status === 'pending' ||
      body.status === 'approved' ||
      body.status === 'rejected' ||
      body.status === 'completed'
    ) {
      guestReturnRequestsStore[idx].status = body.status;
    }
    if (typeof body.adminNote === 'string') {
      guestReturnRequestsStore[idx].adminNote = body.adminNote.trim().slice(0, 300);
    }
    guestReturnRequestsStore[idx].updatedAt = new Date().toISOString();
    saveReturnRequests();

    const updatedReq = guestReturnRequestsStore[idx];
    if ((updatedReq.status === 'approved' || updatedReq.status === 'rejected') && prevStatus !== updatedReq.status) {
      const linkedOrder = await resolveOrderByIdOrPayload(updatedReq.orderId || updatedReq.orderCode);
      if (linkedOrder && isValidCustomerEmail(linkedOrder.customerEmail)) {
        void triggerOrderStatusEmailIfNeeded(
          linkedOrder,
          updatedReq.status === 'approved' ? 'return_approved' : 'return_rejected',
          {
            adminNote: updatedReq.adminNote,
            requestedSize: updatedReq.requestedSize,
            returnType: updatedReq.type,
          },
        );
      }
      if (updatedReq.telegramChatId && updatedReq.telegramMessageId) {
        const shopInfo = await getAuthoritativeShopInfo();
        const hhmm = formatVietnamTimeHHmm(
          typeof updatedReq.updatedAt === 'string' || updatedReq.updatedAt instanceof Date
            ? updatedReq.updatedAt
            : new Date(),
        );
        const baseText = buildReturnApprovalTelegramPayload({
          id: updatedReq.id,
          orderCode: updatedReq.orderCode,
          customerName: updatedReq.customerName,
          customerPhone: updatedReq.customerPhone,
          type: updatedReq.type,
          requestedSize: updatedReq.requestedSize,
          itemSummary: updatedReq.itemSummary,
          reason: updatedReq.reason,
          brandName: shopInfo.brandName || 'SỢI STORE',
        }).text;
        const footer =
          updatedReq.status === 'approved'
            ? `✅ ĐÃ DUYỆT ĐỔI/TRẢ trên cổng quản trị lúc ${hhmm}`
            : `❌ TỪ CHỐI ĐỔI/TRẢ trên cổng quản trị lúc ${hhmm}`;
        void editTelegramMessageText(updatedReq.telegramChatId, updatedReq.telegramMessageId, `${baseText}\n\n${footer}`, shopInfo);
      }
    }

    broadcast({
      type: 'rma:updated',
      payload: {
        requestId: updatedReq.id,
        orderCode: updatedReq.orderCode,
        status: updatedReq.status,
      },
      timestamp: Date.now(),
    });
    res.json({ ok: true, success: true, request: updatedReq });
  });

  return router;
}
