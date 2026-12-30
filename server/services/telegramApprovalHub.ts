import type {
  Order,
  Product,
  RealtimeEvent,
  ReturnRequest,
  Review,
  StaffAuditAction,
  UniformRequest,
} from '../../src/types';
import { summarizeOrderItems } from '../../src/utils/commerce';
import {
  decideHrAdvanceRequest,
  decideHrLeaveSwapRequest,
  decideHrOtRequest,
  decideHrRoleKpi,
  getHrPendingApprovalsSnapshot,
} from '../../serverHrWorkforce';
import {
  decideKolPayout,
  decideShiftKpi,
  getExtensionsPendingApprovalsSnapshot,
} from '../../serverExtensions';
import {
  getAuthoritativeShopInfo,
  getCollectionDoc,
  getCollectionDocs,
  getFirestoreOrderDoc,
  isFirestoreConnected,
  setCollectionDoc,
  updateFirestoreOrderFields,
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
  findStaffAuditAction,
  saveStaffAuditActions,
  staffAuditActionsStore,
} from '../repositories/staffAuditRepository';
import { syncAffiliateOrderStatus } from './affiliateService';
import { isValidCustomerEmail } from './emailService';
import {
  persistGuestOrderMirror,
  resolveOrderByIdOrPayload,
  triggerOrderStatusEmailIfNeeded,
} from './orderService';
import { updateOrderStatus } from './orderStateService';
import {
  buildOrderApprovalTelegramPayload,
  buildReturnApprovalTelegramPayload,
  buildReviewApprovalTelegramPayload,
  buildStaffAuditAlertTelegramPayload,
  buildUniformApprovalTelegramPayload,
  editTelegramMessageText,
  formatVietnamTimeHHmm,
  type TelegramApprovalKind,
} from './telegramService';

export interface UnifiedApprovalResult {
  ok: boolean;
  notFound?: boolean;
  alreadyProcessed?: boolean;
  currentStatus?: string;
  toastText: string;
  telegramFooter?: string;
  telegramChatId?: string;
  telegramMessageId?: number;
  telegramBaseText?: string;
  item?: unknown;
}

async function recomputeProductRatingStats(productId: string): Promise<void> {
  if (!productId || !isFirestoreConnected()) return;
  try {
    const allReviews = (await getCollectionDocs<Review>('reviews', 500)).map((d) => ({ ...d.data, id: d.data.id || d.id }));
    const visibleForProduct = allReviews.filter(
      (r) => r.productId === productId && r.visible === true,
    );
    const count = visibleForProduct.length;
    const avg =
      count > 0
        ? Math.round(
            (visibleForProduct.reduce((s, r) => s + (Number(r.rating) || 5), 0) / count) * 10,
          ) / 10
        : 0;
    await setCollectionDoc(
      'products',
      productId,
      { ratingAvg: avg, ratingCount: count },
      true,
    );
  } catch {
    // non-fatal rating cache sync
  }
}

export async function decideApprovalItem(params: {
  kind: TelegramApprovalKind;
  decision: 'approve' | 'reject';
  targetId: string;
  actorLabel: string;
  rejectedReason?: string;
  broadcast: (event: RealtimeEvent) => void;
  incomingChatId?: string | number;
  incomingMessageId?: number;
  incomingBaseText?: string;
}): Promise<UnifiedApprovalResult> {
  const { kind, decision, targetId, actorLabel, rejectedReason, broadcast } = params;
  const shopInfo = await getAuthoritativeShopInfo();
  const brandName = shopInfo.brandName || 'SỢI STORE';
  const nowIso = new Date().toISOString();
  const hhmm = formatVietnamTimeHHmm(nowIso);

  // (1) Overtime OT
  if (kind === 'ot') {
    return decideHrOtRequest(targetId, decision, actorLabel, rejectedReason);
  }

  // (4) Leave / Shift Swap
  if (kind === 'leave') {
    return decideHrLeaveSwapRequest(targetId, decision, actorLabel);
  }

  // (6) Salary Advance
  if (kind === 'advance') {
    return decideHrAdvanceRequest(targetId, decision, actorLabel, rejectedReason);
  }

  // (5) KPI (Shift KPI first, then Role KPI)
  if (kind === 'kpi') {
    const shiftRes = await decideShiftKpi(targetId, decision, actorLabel, rejectedReason);
    if (!shiftRes.notFound) return shiftRes;
    return decideHrRoleKpi(targetId, decision, actorLabel, rejectedReason);
  }

  // (7) KOL / CTV Payout
  if (kind === 'payout') {
    return decideKolPayout(targetId, decision, actorLabel);
  }

  if (kind === 'order') {
    const guestEntry = guestOrdersStore.find(
      (g) => g.order.id === targetId || g.order.orderCode.toUpperCase() === targetId.toUpperCase(),
    );
    let existingOrder: Order | null = guestEntry?.order || null;
    if (!existingOrder && isFirestoreConnected()) {
      existingOrder = await getFirestoreOrderDoc(targetId);
    }
    if (!existingOrder) {
      return { ok: false, notFound: true, toastText: 'Không tìm thấy đơn hàng.' };
    }
    if (existingOrder.status !== 'pending') {
      return {
        ok: false,
        alreadyProcessed: true,
        currentStatus: existingOrder.status,
        item: existingOrder,
        toastText: `Đơn ${existingOrder.orderCode} đã ở trạng thái "${existingOrder.status}" trước đó.`,
      };
    }

    const nextStatus: Order['status'] = decision === 'approve' ? 'confirmed' : 'cancelled';
    const nextTrackingNote =
      decision === 'approve'
        ? `Đã xác nhận bởi ${actorLabel} lúc ${hhmm}`
        : `Không xác nhận / Đã hủy bởi ${actorLabel} lúc ${hhmm}${rejectedReason ? ` (${rejectedReason})` : ''}`;

    const stateRes = await updateOrderStatus({
      orderId: existingOrder.id,
      nextStatus,
      trackingNote: nextTrackingNote,
      actorId: 'telegram',
      actorName: actorLabel,
      actorRole: 'telegram',
      channel: 'telegram',
      note: nextTrackingNote,
      broadcast,
      fallbackOrderSnapshot: existingOrder,
      skipTelegramNotify: true,
    });

    if (!stateRes.ok || !stateRes.order) {
      return {
        ok: false,
        toastText: stateRes.error || 'Không thể cập nhật đơn hàng.',
      };
    }

    const order = stateRes.order;
    const baseText =
      params.incomingBaseText ||
      buildOrderApprovalTelegramPayload({
        orderId: order.id,
        orderCode: order.orderCode,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        customerEmail: order.customerEmail,
        total: order.total,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        itemsSummary: summarizeOrderItems(order.items || []),
        shippingAddress: order.shippingAddress,
        brandName,
      }).text;

    const footer =
      decision === 'approve'
        ? `✅ ĐÃ XÁC NHẬN ĐƠN bởi ${actorLabel} lúc ${hhmm}`
        : `❌ KHÔNG XÁC NHẬN / ĐÃ HỦY bởi ${actorLabel} lúc ${hhmm}`;

    const chatId = params.incomingChatId ?? order.telegramChatId;
    const msgId = params.incomingMessageId ?? order.telegramMessageId;
    if (chatId && msgId) {
      void editTelegramMessageText(chatId, msgId, `${baseText}\n\n${footer}`, shopInfo);
    }

    return {
      ok: true,
      item: order,
      toastText:
        decision === 'approve'
          ? `✅ Đã xác nhận đơn ${order.orderCode}`
          : `❌ Đã hủy đơn ${order.orderCode}`,
      telegramFooter: footer,
      telegramChatId: chatId ? String(chatId) : undefined,
      telegramMessageId: msgId,
      telegramBaseText: baseText,
    };
  }

  // (3) Return / Size Exchange + automatic Resend email
  if (kind === 'return') {
    const guestIdx = guestReturnRequestsStore.findIndex((r) => r.id === targetId);
    let rma: ReturnRequest | null = guestIdx >= 0 ? guestReturnRequestsStore[guestIdx] : null;
    let isFirestoreDoc = false;
    if (!rma && isFirestoreConnected()) {
      rma = await getCollectionDoc<ReturnRequest>('returnRequests', targetId);
      isFirestoreDoc = Boolean(rma);
    }
    if (!rma) {
      return { ok: false, notFound: true, toastText: 'Không tìm thấy yêu cầu đổi/trả.' };
    }
    if (rma.status !== 'pending') {
      return {
        ok: false,
        alreadyProcessed: true,
        currentStatus: rma.status,
        item: rma,
        toastText: `Yêu cầu đổi/trả đơn ${rma.orderCode} đã được xử lý trước đó (${rma.status}).`,
      };
    }

    const nextStatus: ReturnRequest['status'] = decision === 'approve' ? 'approved' : 'rejected';
    const noteText =
      decision === 'approve'
        ? `Đã duyệt bởi ${actorLabel} lúc ${hhmm}`
        : rejectedReason || `Từ chối bởi ${actorLabel} lúc ${hhmm}`;

    rma.status = nextStatus;
    rma.adminNote = noteText;
    rma.updatedAt = nowIso;

    if (guestIdx >= 0) {
      saveReturnRequests();
    }
    if (isFirestoreDoc || isFirestoreConnected()) {
      await setCollectionDoc(
        'returnRequests',
        rma.id,
        { status: nextStatus, adminNote: noteText, updatedAt: nowIso },
        true,
      );
    }

    let emailSent = false;
    const linkedOrder = await resolveOrderByIdOrPayload(rma.orderId || rma.orderCode);
    if (linkedOrder && isValidCustomerEmail(linkedOrder.customerEmail)) {
      const emailRes = await triggerOrderStatusEmailIfNeeded(
        linkedOrder,
        decision === 'approve' ? 'return_approved' : 'return_rejected',
        {
          adminNote: noteText,
          requestedSize: rma.requestedSize,
          returnType: rma.type,
        },
      );
      emailSent = emailRes.sent;
    }

    broadcast({
      type: 'rma:updated',
      payload: { requestId: rma.id, orderCode: rma.orderCode, status: nextStatus },
      timestamp: Date.now(),
    });

    const baseText =
      params.incomingBaseText ||
      buildReturnApprovalTelegramPayload({
        id: rma.id,
        orderCode: rma.orderCode,
        customerName: rma.customerName,
        customerPhone: rma.customerPhone,
        type: rma.type,
        requestedSize: rma.requestedSize,
        itemSummary: rma.itemSummary,
        reason: rma.reason,
        brandName,
      }).text;
    const footer =
      decision === 'approve'
        ? `✅ ĐÃ DUYỆT ĐỔI/TRẢ bởi ${actorLabel} lúc ${hhmm}${emailSent ? ' · Đã gửi email báo khách' : ''}`
        : `❌ TỪ CHỐI ĐỔI/TRẢ bởi ${actorLabel} lúc ${hhmm}${emailSent ? ' · Đã gửi email báo khách' : ''}`;

    const chatId = params.incomingChatId ?? rma.telegramChatId;
    const msgId = params.incomingMessageId ?? rma.telegramMessageId;
    if (chatId && msgId) {
      void editTelegramMessageText(chatId, msgId, `${baseText}\n\n${footer}`, shopInfo);
    }

    return {
      ok: true,
      item: rma,
      toastText: decision === 'approve' ? '✅ Đã duyệt yêu cầu đổi/trả' : '❌ Đã từ chối yêu cầu đổi/trả',
      telegramFooter: footer,
      telegramChatId: chatId ? String(chatId) : undefined,
      telegramMessageId: msgId,
      telegramBaseText: baseText,
    };
  }

  // (8) Product Review Moderation
  if (kind === 'review') {
    if (!isFirestoreConnected()) {
      return { ok: false, notFound: true, toastText: 'Chưa kết nối Firestore để duyệt đánh giá.' };
    }
    const review = await getCollectionDoc<Review>('reviews', targetId);
    if (!review) {
      return { ok: false, notFound: true, toastText: 'Không tìm thấy đánh giá sản phẩm.' };
    }
    const currentStatus = review.status || (review.visible ? 'approved' : 'pending');
    if (currentStatus !== 'pending' && (review.status === 'approved' || review.status === 'hidden')) {
      return {
        ok: false,
        alreadyProcessed: true,
        currentStatus,
        item: review,
        toastText: currentStatus === 'approved' ? 'Đánh giá này đã được duyệt hiển thị trước đó.' : 'Đánh giá này đã được ẩn trước đó.',
      };
    }

    const nextVisible = decision === 'approve';
    const nextStatus: Review['status'] = nextVisible ? 'approved' : 'hidden';
    await setCollectionDoc(
      'reviews',
      targetId,
      {
        visible: nextVisible,
        status: nextStatus,
        moderatedBy: actorLabel,
        moderatedAt: nowIso,
      },
      true,
    );
    if (review.productId) {
      void recomputeProductRatingStats(review.productId);
    }

    const baseText =
      params.incomingBaseText ||
      buildReviewApprovalTelegramPayload({
        id: targetId,
        productName: review.productName || review.productId || 'Sản phẩm',
        userName: review.userName || 'Khách hàng',
        rating: review.rating || 5,
        sizePurchased: review.sizePurchased,
        comment: review.comment || '',
        brandName,
      }).text;
    const footer = nextVisible
      ? `✅ ĐÃ HIỆN LÊN WEB bởi ${actorLabel} lúc ${hhmm}`
      : `🙈 ĐÃ ẨN REVIEW bởi ${actorLabel} lúc ${hhmm}`;

    const chatId = params.incomingChatId ?? review.telegramChatId;
    const msgId = params.incomingMessageId ?? review.telegramMessageId;
    if (chatId && msgId) {
      void editTelegramMessageText(chatId, msgId, `${baseText}\n\n${footer}`, shopInfo);
    }

    return {
      ok: true,
      item: { ...review, id: targetId, visible: nextVisible, status: nextStatus },
      toastText: nextVisible ? '✅ Đã duyệt hiện đánh giá lên web' : '🙈 Đã ẩn đánh giá',
      telegramFooter: footer,
      telegramChatId: chatId ? String(chatId) : undefined,
      telegramMessageId: msgId,
      telegramBaseText: baseText,
    };
  }

  // (9a) Uniform / Wholesale Request
  if (kind === 'uniform') {
    const idx = uniformRequestsStore.findIndex((u) => u.id === targetId);
    if (idx === -1) {
      return { ok: false, notFound: true, toastText: 'Không tìm thấy đơn đồng phục / sỉ.' };
    }
    const target: UniformRequest = uniformRequestsStore[idx];
    if (target.status !== 'pending') {
      return {
        ok: false,
        alreadyProcessed: true,
        currentStatus: target.status,
        item: target,
        toastText: `Đơn ${target.requestCode} đã ở trạng thái "${target.status}" trước đó.`,
      };
    }

    const nextStatus: UniformRequest['status'] = decision === 'approve' ? 'approved' : 'cancelled';
    target.status = nextStatus;
    target.adminNote =
      decision === 'approve'
        ? `Nhận chốt đơn bởi ${actorLabel} lúc ${hhmm}`
        : `Bỏ qua bởi ${actorLabel} lúc ${hhmm}`;
    target.updatedAt = nowIso;
    saveUniformRequests();

    const baseText =
      params.incomingBaseText ||
      buildUniformApprovalTelegramPayload({
        id: target.id,
        requestCode: target.requestCode,
        requestType: target.requestType,
        customerName: target.customerName,
        customerPhone: target.customerPhone,
        organizationName: target.organizationName,
        productName: `${target.productName} (${target.color})`,
        totalQty: target.totalQty,
        estimatedTotal: target.estimatedTotal,
        note: target.note,
        brandName,
      }).text;
    const footer =
      decision === 'approve'
        ? `✅ ĐÃ NHẬN CHỐT ĐƠN bởi ${actorLabel} lúc ${hhmm}`
        : `❌ ĐÃ BỎ QUA ĐƠN bởi ${actorLabel} lúc ${hhmm}`;

    const chatId = params.incomingChatId ?? target.telegramChatId;
    const msgId = params.incomingMessageId ?? target.telegramMessageId;
    if (chatId && msgId) {
      void editTelegramMessageText(chatId, msgId, `${baseText}\n\n${footer}`, shopInfo);
    }

    return {
      ok: true,
      item: target,
      toastText: decision === 'approve' ? `✅ Đã nhận chốt đơn ${target.requestCode}` : `❌ Đã bỏ qua đơn ${target.requestCode}`,
      telegramFooter: footer,
      telegramChatId: chatId ? String(chatId) : undefined,
      telegramMessageId: msgId,
      telegramBaseText: baseText,
    };
  }

  // (9b) Staff Manual Stock Edit / Paid Order Cancel Alert + 1-Tap Revert
  if (kind === 'stock') {
    const action = await findStaffAuditAction(targetId);
    if (!action) {
      return { ok: false, notFound: true, toastText: 'Không tìm thấy bản ghi cảnh báo thao tác.' };
    }
    if (action.status !== 'pending') {
      return {
        ok: false,
        alreadyProcessed: true,
        currentStatus: action.status,
        item: action,
        toastText: action.status === 'reverted' ? 'Thao tác này đã được hoàn tác trước đó.' : 'Thao tác này đã được xác nhận hợp lệ trước đó.',
      };
    }

    let revertDetails = '';
    if (decision === 'reject') {
      // Revert using saved beforeSnapshot!
      if (action.actionType === 'manual_stock_edit' && action.targetId) {
        const restorePayload: Record<string, unknown> = {};
        if (typeof action.beforeSnapshot.stock === 'number') {
          restorePayload.stock = action.beforeSnapshot.stock;
        }
        if (action.beforeSnapshot.variantStock && typeof action.beforeSnapshot.variantStock === 'object') {
          restorePayload.variantStock = action.beforeSnapshot.variantStock;
        }
        if (Object.keys(restorePayload).length > 0 && isFirestoreConnected()) {
          await setCollectionDoc('products', action.targetId, restorePayload, true);
          revertDetails = `Đã khôi phục tồn kho "${action.targetLabel}" về ${action.beforeSnapshot.stock ?? 'trạng thái cũ'}`;
        } else {
          revertDetails = `Đã đánh dấu hoàn tác tồn kho "${action.targetLabel}"`;
        }
        broadcast({
          type: 'product:updated',
          payload: { productId: action.targetId, reverted: true },
          timestamp: Date.now(),
        });
      } else if (action.actionType === 'paid_order_cancel' && action.targetId) {
        const prevStatus = action.beforeSnapshot.orderStatus || 'confirmed';
        const prevPayment = action.beforeSnapshot.paymentStatus || 'paid';
        const prevNote = action.beforeSnapshot.trackingNote || `Khôi phục đơn bởi ${actorLabel} lúc ${hhmm}`;
        const guestEntry = guestOrdersStore.find((g) => g.order.id === action.targetId);
        if (guestEntry) {
          guestEntry.order.status = prevStatus;
          guestEntry.order.paymentStatus = prevPayment;
          guestEntry.order.trackingNote = prevNote;
          guestEntry.order.updatedAt = nowIso;
          await persistGuestOrderMirror(guestEntry.order, guestEntry.phoneHash);
          saveGuestOrders();
        }
        if (isFirestoreConnected()) {
          await updateFirestoreOrderFields(action.targetId, {
            status: prevStatus,
            paymentStatus: prevPayment,
            trackingNote: prevNote,
            updatedAt: nowIso,
          });
          const restoredOrder = await getFirestoreOrderDoc(action.targetId);
          if (restoredOrder?.orderCode) {
            await setCollectionDoc('orderCodeIndex', restoredOrder.orderCode, { status: prevStatus }, true);
          }
        }
        revertDetails = `Đã khôi phục đơn ${action.targetLabel} về trạng thái "${prevStatus}"`;
        broadcast({
          type: 'order:status_changed',
          payload: { orderId: action.targetId, status: prevStatus, reverted: true },
          timestamp: Date.now(),
        });
      }
      action.status = 'reverted';
    } else {
      action.status = 'approved';
    }

    action.reviewedBy = actorLabel;
    action.reviewedAt = nowIso;
    await saveStaffAuditActions(action);

    const baseText =
      params.incomingBaseText ||
      buildStaffAuditAlertTelegramPayload({
        id: action.id,
        actionType: action.actionType,
        actorName: action.actorName,
        actorEmail: action.actorEmail,
        targetLabel: action.targetLabel,
        summary: action.summary,
        reason: action.reason,
        brandName,
      }).text;
    const footer =
      decision === 'approve'
        ? `✅ ĐÃ XÁC NHẬN HỢP LỆ bởi ${actorLabel} lúc ${hhmm}`
        : `↩️ ĐÃ HOÀN TÁC bởi ${actorLabel} lúc ${hhmm}${revertDetails ? ` · ${revertDetails}` : ''}`;

    const chatId = params.incomingChatId ?? action.telegramChatId;
    const msgId = params.incomingMessageId ?? action.telegramMessageId;
    if (chatId && msgId) {
      void editTelegramMessageText(chatId, msgId, `${baseText}\n\n${footer}`, shopInfo);
    }

    return {
      ok: true,
      item: action,
      toastText: decision === 'approve' ? '✅ Đã xác nhận thao tác hợp lệ' : `↩️ ${revertDetails || 'Đã hoàn tác thành công'}`,
      telegramFooter: footer,
      telegramChatId: chatId ? String(chatId) : undefined,
      telegramMessageId: msgId,
      telegramBaseText: baseText,
    };
  }

  return { ok: false, notFound: true, toastText: 'Loại yêu cầu duyệt không được hỗ trợ.' };
}

export async function getPendingApprovalsBundle(): Promise<{
  counts: {
    total: number;
    ot: number;
    orders: number;
    returns: number;
    leaves: number;
    kpis: number;
    advances: number;
    payouts: number;
    reviews: number;
    uniforms: number;
    stockAlerts: number;
  };
  otRequests: ReturnType<typeof getHrPendingApprovalsSnapshot>['otRequests'];
  orders: Order[];
  returns: ReturnRequest[];
  leaves: ReturnType<typeof getHrPendingApprovalsSnapshot>['leaveSwapRequests'];
  shiftKpis: ReturnType<typeof getExtensionsPendingApprovalsSnapshot>['shiftKpis'];
  roleKpis: ReturnType<typeof getHrPendingApprovalsSnapshot>['roleKpis'];
  advances: ReturnType<typeof getHrPendingApprovalsSnapshot>['advances'];
  payouts: ReturnType<typeof getExtensionsPendingApprovalsSnapshot>['payoutRequests'];
  reviews: Review[];
  uniforms: UniformRequest[];
  stockAlerts: StaffAuditAction[];
  recentStockAlerts: StaffAuditAction[];
}> {
  const hrPending = getHrPendingApprovalsSnapshot();
  const extPending = getExtensionsPendingApprovalsSnapshot();

  // Merge guest + Firestore pending orders
  const orderMap = new Map<string, Order>();
  for (const g of guestOrdersStore) {
    if (g.order.status === 'pending') orderMap.set(g.order.id, g.order);
  }
  if (isFirestoreConnected()) {
    const fsOrders = await getCollectionDocs<Order>('orders', 300);
    for (const entry of fsOrders) {
      const o = { ...entry.data, id: entry.data.id || entry.id };
      if (o.id && o.status === 'pending') orderMap.set(o.id, o);
    }
  }
  const orders = Array.from(orderMap.values()).sort(
    (a, b) => (Date.parse(String(b.createdAt || '')) || 0) - (Date.parse(String(a.createdAt || '')) || 0),
  );

  // Merge guest + Firestore pending return requests
  const returnMap = new Map<string, ReturnRequest>();
  for (const r of guestReturnRequestsStore) {
    if (r.status === 'pending') returnMap.set(r.id, r);
  }
  if (isFirestoreConnected()) {
    const fsReturns = await getCollectionDocs<ReturnRequest>('returnRequests', 200);
    for (const entry of fsReturns) {
      const r = { ...entry.data, id: entry.data.id || entry.id };
      if (r.id && r.status === 'pending') returnMap.set(r.id, r);
    }
  }
  const returns = Array.from(returnMap.values()).sort(
    (a, b) => (Date.parse(String(b.createdAt || '')) || 0) - (Date.parse(String(a.createdAt || '')) || 0),
  );

  // Firestore pending reviews (visible === false && status !== 'hidden')
  let reviews: Review[] = [];
  if (isFirestoreConnected()) {
    const fsReviews = (await getCollectionDocs<Review>('reviews', 300)).map((d) => ({ ...d.data, id: d.data.id || d.id }));
    const fsProducts = (await getCollectionDocs<Product>('products', 200)).map((d) => ({ ...d.data, id: d.data.id || d.id }));
    const prodNameById = new Map(fsProducts.map((p) => [p.id, p.name]));
    reviews = fsReviews
      .filter((r) => r.id && r.visible === false && r.status !== 'hidden')
      .map((r) => ({
        ...r,
        productName: r.productName || prodNameById.get(r.productId) || r.productId,
      }))
      .sort((a, b) => {
        // Prioritize 1-2 star reviews first!
        const aUrgent = (a.rating || 5) <= 2 ? 1 : 0;
        const bUrgent = (b.rating || 5) <= 2 ? 1 : 0;
        if (bUrgent !== aUrgent) return bUrgent - aUrgent;
        return (Date.parse(String(b.createdAt || '')) || 0) - (Date.parse(String(a.createdAt || '')) || 0);
      });
  }

  const uniforms = uniformRequestsStore.filter((u) => u.status === 'pending');
  const stockAlerts = staffAuditActionsStore.filter((a) => a.status === 'pending');
  const recentStockAlerts = staffAuditActionsStore.slice(0, 30);

  const counts = {
    ot: hrPending.otRequests.length,
    orders: orders.length,
    returns: returns.length,
    leaves: hrPending.leaveSwapRequests.length,
    kpis: extPending.shiftKpis.length + hrPending.roleKpis.length,
    advances: hrPending.advances.length,
    payouts: extPending.payoutRequests.length,
    reviews: reviews.length,
    uniforms: uniforms.length,
    stockAlerts: stockAlerts.length,
    total: 0,
  };
  counts.total =
    counts.ot +
    counts.orders +
    counts.returns +
    counts.leaves +
    counts.kpis +
    counts.advances +
    counts.payouts +
    counts.reviews +
    counts.uniforms +
    counts.stockAlerts;

  return {
    counts,
    otRequests: hrPending.otRequests,
    orders,
    returns,
    leaves: hrPending.leaveSwapRequests,
    shiftKpis: extPending.shiftKpis,
    roleKpis: hrPending.roleKpis,
    advances: hrPending.advances,
    payouts: extPending.payoutRequests,
    reviews,
    uniforms,
    stockAlerts,
    recentStockAlerts,
  };
}
