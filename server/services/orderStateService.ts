import { Timestamp } from 'firebase-admin/firestore';
import {
  ActorChannelEnum,
  OrderStatusEnum,
  PaymentStatusEnum,
  type ActorChannel,
  type InAppNotification,
  type Order,
  type OrderEmailType,
  type OrderItem,
  type OrderStatus,
  type OrderStatusHistoryEntry,
  type PaymentMethod,
  type PaymentStatus,
  type RealtimeEvent,
  type ShippingCarrier,
} from '../../src/types';
import { computePhoneLookupHash, variantStockKey } from '../../src/utils/commerce';
import {
  getAdminFirestore,
  getAuthoritativeShopInfo,
  getCollectionDocs,
  getFirestoreOrderByCode,
  getFirestoreOrderDoc,
  isFirestoreConnected,
  registerFirestoreHydrator,
  setCollectionDoc,
  stripUndefinedDeep,
  toFirestoreTimestamp,
} from '../repositories/firestoreRepository';
import {
  guestOrdersStore,
  saveGuestOrders,
} from '../repositories/orderRepository';
import { syncAffiliateOrderStatus } from './affiliateService';
import { isValidCustomerEmail } from './emailService';
import { persistGuestOrderMirror, triggerOrderStatusEmailIfNeeded } from './orderService';
import {
  editTelegramMessageText,
  escapeTelegramHtml,
  formatVietnamTimeHHmm,
  sendTelegramMessage,
} from './telegramService';

export const ORDER_STATUS_VI: Record<OrderStatus, string> = {
  [OrderStatusEnum.Pending]: 'Chờ xác nhận',
  [OrderStatusEnum.Confirmed]: 'Đã xác nhận',
  [OrderStatusEnum.Shipping]: 'Đang giao hàng',
  [OrderStatusEnum.Delivered]: 'Hoàn thành',
  [OrderStatusEnum.Cancelled]: 'Đã hủy',
};

export const PAYMENT_STATUS_VI: Record<PaymentStatus, string> = {
  [PaymentStatusEnum.Unpaid]: 'Chưa thanh toán',
  [PaymentStatusEnum.Paid]: 'Đã thanh toán',
  [PaymentStatusEnum.Refunded]: 'Đã hoàn tiền',
};

export const VALID_ORDER_TRANSITIONS: Record<OrderStatus, ReadonlyArray<OrderStatus>> = {
  [OrderStatusEnum.Pending]: [
    OrderStatusEnum.Pending,
    OrderStatusEnum.Confirmed,
    OrderStatusEnum.Shipping,
    OrderStatusEnum.Delivered,
    OrderStatusEnum.Cancelled,
  ],
  [OrderStatusEnum.Confirmed]: [
    OrderStatusEnum.Confirmed,
    OrderStatusEnum.Pending,
    OrderStatusEnum.Shipping,
    OrderStatusEnum.Delivered,
    OrderStatusEnum.Cancelled,
  ],
  [OrderStatusEnum.Shipping]: [
    OrderStatusEnum.Shipping,
    OrderStatusEnum.Confirmed,
    OrderStatusEnum.Delivered,
    OrderStatusEnum.Cancelled,
  ],
  [OrderStatusEnum.Delivered]: [
    OrderStatusEnum.Delivered,
    OrderStatusEnum.Cancelled,
  ],
  [OrderStatusEnum.Cancelled]: [
    OrderStatusEnum.Cancelled,
    OrderStatusEnum.Pending,
    OrderStatusEnum.Confirmed,
  ],
};

export function isValidOrderStatus(val: unknown): val is OrderStatus {
  return (
    val === OrderStatusEnum.Pending ||
    val === OrderStatusEnum.Confirmed ||
    val === OrderStatusEnum.Shipping ||
    val === OrderStatusEnum.Delivered ||
    val === OrderStatusEnum.Cancelled
  );
}

export function isValidPaymentStatus(val: unknown): val is PaymentStatus {
  return (
    val === PaymentStatusEnum.Unpaid ||
    val === PaymentStatusEnum.Paid ||
    val === PaymentStatusEnum.Refunded
  );
}

export const CUSTOMER_CANCEL_LOCKED_ERROR =
  'Đơn hàng đã được xác nhận nên không thể tự hủy. Vui lòng liên hệ SỢI STORE để được hỗ trợ.';

export const CUSTOMER_CANCEL_ALREADY_CANCELLED_ERROR = 'Đơn hàng này đã được hủy trước đó.';

export const OWNER_ONLY_CANCEL_CONFIRMED_ERROR =
  'Chỉ tài khoản Chủ shop (/admin) mới có quyền hủy đơn đã xác nhận.';

export interface CancelEligibilityDecision {
  allowed: boolean;
  httpStatus?: number;
  error?: string;
  currentStatus: string;
}

export function evaluateCustomerCancelEligibility(
  currentStatus: unknown,
): CancelEligibilityDecision {
  const normalized = typeof currentStatus === 'string' ? currentStatus.trim().toLowerCase() : '';
  if (normalized === OrderStatusEnum.Pending) {
    return { allowed: true, currentStatus: OrderStatusEnum.Pending };
  }
  if (normalized === OrderStatusEnum.Cancelled) {
    return {
      allowed: false,
      httpStatus: 403,
      error: CUSTOMER_CANCEL_ALREADY_CANCELLED_ERROR,
      currentStatus: OrderStatusEnum.Cancelled,
    };
  }
  return {
    allowed: false,
    httpStatus: 403,
    error: CUSTOMER_CANCEL_LOCKED_ERROR,
    currentStatus: normalized || OrderStatusEnum.Confirmed,
  };
}

export function canActorCancelOrder(params: {
  currentStatus: unknown;
  actorRole: string;
  channel: ActorChannel;
}): CancelEligibilityDecision {
  const normalizedStatus =
    typeof params.currentStatus === 'string' ? params.currentStatus.trim().toLowerCase() : '';
  const role = (params.actorRole || '').trim().toLowerCase();
  const isCustomer = role === 'customer' || params.channel === ActorChannelEnum.CustomerWeb;

  if (isCustomer) {
    return evaluateCustomerCancelEligibility(normalizedStatus);
  }

  const isOwner =
    (role === 'owner' || role === 'admin' || role === 'superadmin' || role === 'telegram') &&
    params.channel !== ActorChannelEnum.StaffWeb;

  if (normalizedStatus === OrderStatusEnum.Pending) {
    return { allowed: true, currentStatus: OrderStatusEnum.Pending };
  }

  if (isOwner) {
    return { allowed: true, currentStatus: normalizedStatus || OrderStatusEnum.Confirmed };
  }

  return {
    allowed: false,
    httpStatus: 403,
    error: OWNER_ONLY_CANCEL_CONFIRMED_ERROR,
    currentStatus: normalizedStatus || OrderStatusEnum.Confirmed,
  };
}

export function isValidOrderTransition(fromStatus: OrderStatus, toStatus: OrderStatus): boolean {
  const allowed = VALID_ORDER_TRANSITIONS[fromStatus];
  return Array.isArray(allowed) && allowed.includes(toStatus);
}

export function resolveAutoPaymentStatus(params: {
  currentPaymentStatus: PaymentStatus;
  requestedPaymentStatus?: PaymentStatus;
  nextStatus: OrderStatus;
  paymentMethod: PaymentMethod;
}): PaymentStatus {
  const candidate = params.requestedPaymentStatus ?? params.currentPaymentStatus;
  if (
    params.nextStatus === OrderStatusEnum.Delivered &&
    params.paymentMethod === 'cod' &&
    candidate !== PaymentStatusEnum.Refunded
  ) {
    return PaymentStatusEnum.Paid;
  }
  return candidate;
}

export function computeInventoryAction(params: {
  prevInventoryApplied: boolean;
  prevStockRestored: boolean;
  prevStatus: OrderStatus;
  nextStatus: OrderStatus;
}): 'deduct' | 'restore' | 'none' {
  const activeStatuses: OrderStatus[] = [
    OrderStatusEnum.Confirmed,
    OrderStatusEnum.Shipping,
    OrderStatusEnum.Delivered,
  ];
  const isTargetActive = activeStatuses.includes(params.nextStatus);
  const isTargetCancelled = params.nextStatus === OrderStatusEnum.Cancelled;

  if (isTargetCancelled) {
    if (params.prevInventoryApplied && !params.prevStockRestored) {
      return 'restore';
    }
    return 'none';
  }

  if (isTargetActive) {
    if (!params.prevInventoryApplied || params.prevStockRestored) {
      return 'deduct';
    }
    return 'none';
  }

  return 'none';
}

export function formatVietnamTimestamp(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour12: false,
    }).format(safe);
  } catch {
    const vn = new Date(safe.getTime() + 7 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())} ${pad(vn.getUTCDate())}/${pad(vn.getUTCMonth() + 1)}/${vn.getUTCFullYear()}`;
  }
}

export function formatActorRoleLabel(role: string): string {
  const r = (role || '').trim().toLowerCase();
  if (r === 'owner' || r === 'admin') return 'Chủ shop';
  if (r === 'manager') return 'Quản lý';
  if (r === 'staff') return 'Nhân viên';
  if (r === 'customer') return 'Khách hàng';
  if (r === 'telegram') return 'Chủ shop (Telegram)';
  return 'Hệ thống';
}

export function buildOrderTransitionTelegramText(params: {
  brandName: string;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  total: number;
  fromStatus: OrderStatus;
  toStatus: OrderStatus;
  fromPaymentStatus: PaymentStatus;
  toPaymentStatus: PaymentStatus;
  actorName: string;
  actorRole: string;
  note?: string;
  timestampVn: string;
}): string {
  const statusChanged = params.fromStatus !== params.toStatus;
  const paymentChanged = params.fromPaymentStatus !== params.toPaymentStatus;
  const lines = [
    `<b>${escapeTelegramHtml(params.brandName)} — CẬP NHẬT ĐƠN HÀNG</b>`,
    `Mã đơn: <b>${escapeTelegramHtml(params.orderCode)}</b>`,
    `Khách hàng: <b>${escapeTelegramHtml(params.customerName)}</b> · <code>${escapeTelegramHtml(params.customerPhone)}</code>`,
    `Tổng tiền: <b>${Math.round(params.total || 0).toLocaleString('vi-VN')}đ</b>`,
  ];
  if (statusChanged) {
    lines.push(
      `Trạng thái: ${escapeTelegramHtml(ORDER_STATUS_VI[params.fromStatus])} → <b>${escapeTelegramHtml(ORDER_STATUS_VI[params.toStatus])}</b>`,
    );
  } else {
    lines.push(`Trạng thái: <b>${escapeTelegramHtml(ORDER_STATUS_VI[params.toStatus])}</b> (lưu cập nhật)`);
  }
  if (paymentChanged) {
    lines.push(
      `Thanh toán: ${escapeTelegramHtml(PAYMENT_STATUS_VI[params.fromPaymentStatus])} → <b>${escapeTelegramHtml(PAYMENT_STATUS_VI[params.toPaymentStatus])}</b>`,
    );
  }
  if (params.note && params.note.trim()) {
    lines.push(`Ghi chú: <i>${escapeTelegramHtml(params.note.trim().slice(0, 220))}</i>`);
  }
  lines.push(
    `Thao tác bởi: <b>${escapeTelegramHtml(params.actorName)}</b> (${escapeTelegramHtml(formatActorRoleLabel(params.actorRole))})`,
    `Thời gian: <code>${escapeTelegramHtml(params.timestampVn)}</code>`,
  );
  return lines.join('\n');
}

export function buildProcessedOnWebTelegramText(params: {
  brandName: string;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  total: number;
  toStatus: OrderStatus;
  actorName: string;
  actorRole: string;
  timestampVn: string;
}): string {
  return [
    `<b>${escapeTelegramHtml(params.brandName)} — ĐƠN HÀNG ${escapeTelegramHtml(params.orderCode)}</b>`,
    `Khách: <b>${escapeTelegramHtml(params.customerName)}</b> (${escapeTelegramHtml(params.customerPhone)})`,
    `Tổng tiền: <b>${Math.round(params.total || 0).toLocaleString('vi-VN')}đ</b>`,
    `Trạng thái hiện tại: <b>${escapeTelegramHtml(ORDER_STATUS_VI[params.toStatus])}</b>`,
    ``,
    `Đã xử lý trên Web bởi <b>${escapeTelegramHtml(params.actorName)}</b> (${escapeTelegramHtml(formatActorRoleLabel(params.actorRole))}) lúc <code>${escapeTelegramHtml(params.timestampVn)}</code>`,
  ].join('\n');
}

export const inAppNotificationsStore: InAppNotification[] = [];

export async function createInAppNotification(
  input: Omit<InAppNotification, 'id' | 'read' | 'createdAt'>,
  broadcast?: (event: RealtimeEvent) => void,
): Promise<InAppNotification> {
  const nowIso = new Date().toISOString();
  const notif: InAppNotification = {
    id: `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    ...input,
    read: false,
    createdAt: nowIso,
  };
  inAppNotificationsStore.unshift(notif);
  if (inAppNotificationsStore.length > 200) {
    inAppNotificationsStore.length = 200;
  }

  if (isFirestoreConnected()) {
    await setCollectionDoc(
      'notifications',
      notif.id,
      {
        ...notif,
        createdAtTs: toFirestoreTimestamp(nowIso),
      },
      true,
    ).catch((err) => {
      console.error('[orderStateService] Failed to persist notification:', err);
    });
  }

  if (broadcast) {
    broadcast({
      type: 'order:status_changed',
      payload: { orderCode: notif.orderCode, notification: notif },
      timestamp: Date.now(),
    });
  }
  return notif;
}

export function listInAppNotifications(limit = 50): InAppNotification[] {
  return inAppNotificationsStore.slice(0, Math.max(1, Math.min(200, limit)));
}

export async function markInAppNotificationsRead(ids?: string[]): Promise<number> {
  const targetSet = Array.isArray(ids) && ids.length > 0 ? new Set(ids) : null;
  let updatedCount = 0;
  const changed: InAppNotification[] = [];
  for (const item of inAppNotificationsStore) {
    if (!item.read && (!targetSet || targetSet.has(item.id))) {
      item.read = true;
      updatedCount += 1;
      changed.push(item);
    }
  }
  if (isFirestoreConnected() && changed.length > 0) {
    await Promise.allSettled(
      changed.map((n) => setCollectionDoc('notifications', n.id, { read: true }, true)),
    );
  }
  return updatedCount;
}

registerFirestoreHydrator('notifications', async () => {
  const docs = await getCollectionDocs<InAppNotification>('notifications', 120);
  if (!docs.length) return;
  const byId = new Map<string, InAppNotification>();
  for (const existing of inAppNotificationsStore) {
    byId.set(existing.id, existing);
  }
  for (const d of docs) {
    if (d.data?.id) byId.set(d.data.id, d.data);
  }
  const merged = Array.from(byId.values())
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
    .slice(0, 200);
  inAppNotificationsStore.splice(0, inAppNotificationsStore.length, ...merged);
});

export interface InventoryDeltaItem {
  productId: string;
  name?: string;
  color: string;
  size: string;
  quantity: number;
}

export async function applyInventoryTransaction(params: {
  items: InventoryDeltaItem[];
  direction: 'deduct' | 'restore';
  reason: string;
  actorUid: string;
  actorName: string;
  enforceAvailability?: boolean;
}): Promise<{ ok: boolean; error?: string; appliedCount: number }> {
  if (!Array.isArray(params.items) || params.items.length === 0) {
    return { ok: true, appliedCount: 0 };
  }
  const db = getAdminFirestore();
  if (!db || !isFirestoreConnected()) {
    return { ok: true, appliedCount: 0 };
  }

  const sign = params.direction === 'deduct' ? -1 : 1;
  const groupedByProduct = new Map<string, InventoryDeltaItem[]>();
  for (const item of params.items) {
    if (!item.productId) continue;
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const bucket = groupedByProduct.get(item.productId) || [];
    bucket.push({ ...item, quantity: qty });
    groupedByProduct.set(item.productId, bucket);
  }

  if (groupedByProduct.size === 0) {
    return { ok: true, appliedCount: 0 };
  }

  try {
    let appliedCount = 0;
    await db.runTransaction(async (tx) => {
      const productEntries = Array.from(groupedByProduct.entries());
      const snaps = await Promise.all(
        productEntries.map(([productId]) => tx.get(db.collection('products').doc(productId))),
      );

      for (let i = 0; i < productEntries.length; i += 1) {
        const [productId, lineItems] = productEntries[i];
        const snap = snaps[i];
        if (!snap.exists) continue;
        const pData = snap.data() as {
          name?: string;
          stock?: number;
          variantStock?: Record<string, number>;
        };
        const prevTotal = Math.max(0, Math.floor(Number(pData.stock) || 0));
        const nextVariant: Record<string, number> = {
          ...(pData.variantStock && typeof pData.variantStock === 'object' ? pData.variantStock : {}),
        };
        const hasVariantMap = Object.keys(nextVariant).length > 0;
        let totalDelta = 0;

        const enforceStock = params.enforceAvailability ?? params.direction === 'deduct';
        for (const line of lineItems) {
          const delta = sign * line.quantity;
          totalDelta += delta;
          if (hasVariantMap && line.size) {
            const vKey = variantStockKey(line.color || '', line.size);
            const curVar = Math.max(0, Math.floor(Number(nextVariant[vKey] ?? 0)));
            if (enforceStock && delta < 0 && curVar < line.quantity) {
              throw new Error(
                `INSUFFICIENT_STOCK:${pData.name || line.name || productId} (${line.color} · ${line.size}) chỉ còn ${curVar} sản phẩm.`,
              );
            }
            nextVariant[vKey] = Math.max(0, curVar + delta);
          }
        }

        if (enforceStock && totalDelta < 0 && prevTotal < Math.abs(totalDelta)) {
          throw new Error(
            `INSUFFICIENT_STOCK:${pData.name || productId} chỉ còn ${prevTotal} sản phẩm trong kho.`,
          );
        }

        const nextStock = hasVariantMap
          ? Object.values(nextVariant).reduce((s, n) => s + Math.max(0, Math.floor(Number(n) || 0)), 0)
          : Math.max(0, prevTotal + totalDelta);

        tx.update(db.collection('products').doc(productId), {
          stock: nextStock,
          ...(hasVariantMap ? { variantStock: nextVariant } : {}),
          updatedAt: Timestamp.now(),
        });

        const logId = `inv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
        const sizeList = Array.from(
          new Set(
            lineItems
              .map((line) => (typeof line.size === 'string' ? line.size.trim() : ''))
              .filter(Boolean),
          ),
        ).join(', ');
        const skuLabel = typeof (pData as { sku?: unknown }).sku === 'string'
          ? String((pData as { sku?: unknown }).sku).slice(0, 40)
          : productId.slice(0, 40);
        const nowTs = Timestamp.now();
        tx.set(db.collection('inventoryLogs').doc(logId), {
          id: logId,
          productId,
          productName: (pData.name || lineItems[0]?.name || productId).slice(0, 140),
          sku: skuLabel,
          size: sizeList.slice(0, 40) || 'ALL',
          type: params.direction === 'deduct' ? 'sale' : 'return',
          delta: totalDelta,
          previousStock: prevTotal,
          newStock: nextStock,
          afterStock: nextStock,
          reason: params.reason.slice(0, 200),
          actor: params.actorName.slice(0, 80),
          actorName: params.actorName.slice(0, 80),
          adminUid: params.actorUid || 'system',
          adminEmail: params.actorName.slice(0, 120),
          timestamp: nowTs,
          createdAt: nowTs,
        });
        appliedCount += 1;
      }
    });
    return { ok: true, appliedCount };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Lỗi giao dịch tồn kho Firestore.';
    if (msg.startsWith('INSUFFICIENT_STOCK:')) {
      return { ok: false, error: msg.slice('INSUFFICIENT_STOCK:'.length), appliedCount: 0 };
    }
    console.error('[orderStateService] Inventory transaction failed:', err);
    return { ok: false, error: 'Không thể cập nhật tồn kho an toàn lúc này.', appliedCount: 0 };
  }
}

export interface UpdateOrderStatusInput {
  orderId: string;
  nextStatus?: OrderStatus;
  nextPaymentStatus?: PaymentStatus;
  trackingNote?: string;
  shippingCarrier?: ShippingCarrier;
  waybillCode?: string;
  shippingFee?: number;
  packingProofUrl?: string;
  packingProofAt?: string;
  packedBy?: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  channel: ActorChannel;
  note?: string;
  broadcast?: (event: RealtimeEvent) => void;
  fallbackOrderSnapshot?: Partial<Order>;
  skipTelegramNotify?: boolean;
}

export interface UpdateOrderStatusResult {
  ok: boolean;
  httpStatus?: number;
  error?: string;
  alreadyProcessed?: boolean;
  currentStatus?: OrderStatus;
  order?: Order;
  statusChanged?: boolean;
  paymentChanged?: boolean;
  inventoryAction?: 'deduct' | 'restore' | 'none';
  historyEntry?: OrderStatusHistoryEntry;
  toastText?: string;
}

function mapStatusToEmailType(status: OrderStatus): OrderEmailType | null {
  if (status === OrderStatusEnum.Confirmed) return 'order_confirmed';
  if (status === OrderStatusEnum.Shipping) return 'shipping_waybill';
  if (status === OrderStatusEnum.Delivered) return 'order_completed';
  if (status === OrderStatusEnum.Cancelled) return 'order_cancelled';
  return null;
}

export async function updateOrderStatus(
  input: UpdateOrderStatusInput,
): Promise<UpdateOrderStatusResult> {
  const orderId = (input.orderId || '').trim();
  if (!orderId) {
    return { ok: false, httpStatus: 400, error: 'Thiếu mã đơn hàng.' };
  }

  const guestIdx = guestOrdersStore.findIndex(
    (g) => g.order.id === orderId || g.order.orderCode.toUpperCase() === orderId.toUpperCase(),
  );
  const guestRecord = guestIdx >= 0 ? guestOrdersStore[guestIdx] : undefined;
  let firestoreOrder: Order | null = null;
  if (isFirestoreConnected()) {
    firestoreOrder = await getFirestoreOrderDoc(guestRecord?.order.id || orderId);
    if (!firestoreOrder && (guestRecord?.order.orderCode || /^SOI-/i.test(orderId))) {
      firestoreOrder = await getFirestoreOrderByCode(guestRecord?.order.orderCode || orderId);
    }
  }

  const baseOrder: Order | null =
    firestoreOrder ||
    guestRecord?.order ||
    (input.fallbackOrderSnapshot && (input.fallbackOrderSnapshot.id || input.fallbackOrderSnapshot.orderCode)
      ? ({
          id: input.fallbackOrderSnapshot.id || orderId,
          orderCode: input.fallbackOrderSnapshot.orderCode || orderId,
          userId: input.fallbackOrderSnapshot.userId || '',
          customerName: input.fallbackOrderSnapshot.customerName || 'Khách hàng',
          customerEmail: input.fallbackOrderSnapshot.customerEmail || '',
          customerPhone: input.fallbackOrderSnapshot.customerPhone || '',
          shippingAddress: input.fallbackOrderSnapshot.shippingAddress || '',
          note: input.fallbackOrderSnapshot.note || '',
          items: Array.isArray(input.fallbackOrderSnapshot.items) ? input.fallbackOrderSnapshot.items : [],
          subtotal: Number(input.fallbackOrderSnapshot.subtotal) || 0,
          discount: Number(input.fallbackOrderSnapshot.discount) || 0,
          shippingFee: Number(input.fallbackOrderSnapshot.shippingFee) || 0,
          total: Number(input.fallbackOrderSnapshot.total) || 0,
          voucherCode: input.fallbackOrderSnapshot.voucherCode || '',
          paymentMethod: input.fallbackOrderSnapshot.paymentMethod || 'cod',
          paymentStatus: input.fallbackOrderSnapshot.paymentStatus || 'unpaid',
          paymentRef: input.fallbackOrderSnapshot.paymentRef || '',
          status: input.fallbackOrderSnapshot.status || 'pending',
          trackingNote: input.fallbackOrderSnapshot.trackingNote || '',
          inventoryApplied: input.fallbackOrderSnapshot.inventoryApplied,
          stockRestored: input.fallbackOrderSnapshot.stockRestored,
          statusHistory: input.fallbackOrderSnapshot.statusHistory,
          telegramChatId: input.fallbackOrderSnapshot.telegramChatId,
          telegramMessageId: input.fallbackOrderSnapshot.telegramMessageId,
        } as Order)
      : null);

  if (!baseOrder) {
    return { ok: false, httpStatus: 404, error: 'Không tìm thấy đơn hàng.' };
  }

  const resolvedId = baseOrder.id || orderId;
  const prevStatus: OrderStatus = isValidOrderStatus(baseOrder.status) ? baseOrder.status : 'pending';
  const prevPayment: PaymentStatus = isValidPaymentStatus(baseOrder.paymentStatus)
    ? baseOrder.paymentStatus
    : 'unpaid';

  const targetStatus: OrderStatus =
    input.nextStatus !== undefined ? input.nextStatus : prevStatus;

  if (!isValidOrderStatus(targetStatus)) {
    return { ok: false, httpStatus: 400, error: 'Trạng thái đơn hàng không hợp lệ.' };
  }
  if (input.nextPaymentStatus !== undefined && !isValidPaymentStatus(input.nextPaymentStatus)) {
    return { ok: false, httpStatus: 400, error: 'Trạng thái thanh toán không hợp lệ.' };
  }

  if (targetStatus === OrderStatusEnum.Cancelled) {
    const cancelGate = canActorCancelOrder({
      currentStatus: prevStatus,
      actorRole: input.actorRole,
      channel: input.channel,
    });
    if (!cancelGate.allowed) {
      return {
        ok: false,
        httpStatus: cancelGate.httpStatus || 403,
        error: cancelGate.error || CUSTOMER_CANCEL_LOCKED_ERROR,
        currentStatus: prevStatus,
        order: baseOrder,
      };
    }
  }

  if (!isValidOrderTransition(prevStatus, targetStatus)) {
    return {
      ok: false,
      httpStatus: 400,
      currentStatus: prevStatus,
      order: baseOrder,
      error: `Không thể chuyển trạng thái từ "${ORDER_STATUS_VI[prevStatus]}" sang "${ORDER_STATUS_VI[targetStatus]}".`,
    };
  }

  const nextPayment = resolveAutoPaymentStatus({
    currentPaymentStatus: prevPayment,
    requestedPaymentStatus: input.nextPaymentStatus,
    nextStatus: targetStatus,
    paymentMethod: baseOrder.paymentMethod || 'cod',
  });

  const nextTrackingNote =
    input.trackingNote !== undefined
      ? String(input.trackingNote).trim().slice(0, 240)
      : baseOrder.trackingNote || '';
  const statusChanged = targetStatus !== prevStatus;
  const paymentChanged = nextPayment !== prevPayment;
  const noteChanged = nextTrackingNote !== (baseOrder.trackingNote || '');

  const prevInventoryApplied = Boolean(baseOrder.inventoryApplied);
  const prevStockRestored = Boolean(baseOrder.stockRestored);
  let inventoryAction = computeInventoryAction({
    prevInventoryApplied,
    prevStockRestored,
    prevStatus,
    nextStatus: targetStatus,
  });

  let nextInventoryApplied = prevInventoryApplied;
  let nextStockRestored = prevStockRestored;
  if (inventoryAction === 'deduct') {
    nextInventoryApplied = true;
    nextStockRestored = false;
  } else if (inventoryAction === 'restore') {
    nextInventoryApplied = false;
    nextStockRestored = true;
  }

  const nowIso = new Date().toISOString();
  const timestampVn = formatVietnamTimestamp(nowIso);
  const historyEntry: OrderStatusHistoryEntry = {
    fromStatus: prevStatus,
    toStatus: targetStatus,
    fromPaymentStatus: prevPayment,
    toPaymentStatus: nextPayment,
    actorId: input.actorId || 'system',
    actorName: input.actorName || 'Hệ thống',
    actorRole: input.actorRole || 'system',
    channel: input.channel,
    note: (input.note ?? (noteChanged ? nextTrackingNote : '')).trim().slice(0, 240) || undefined,
    timestamp: nowIso,
    timestampVn,
  };

  const prevHistory = Array.isArray(baseOrder.statusHistory) ? baseOrder.statusHistory : [];
  let nextHistory = [...prevHistory, historyEntry].slice(-50);

  const adminDb = getAdminFirestore();
  if (adminDb && isFirestoreConnected()) {
    const orderRef = adminDb.collection('orders').doc(resolvedId);
    const itemsList = Array.isArray(baseOrder.items) ? baseOrder.items : [];
    const groupedByProduct = new Map<string, InventoryDeltaItem[]>();
    for (const it of itemsList) {
      if (!it.productId) continue;
      const qty = Math.max(1, Math.floor(Number(it.quantity) || 1));
      const bucket = groupedByProduct.get(it.productId) || [];
      bucket.push({
        productId: it.productId,
        name: it.name,
        color: it.color || '',
        size: it.size || '',
        quantity: qty,
      });
      groupedByProduct.set(it.productId, bucket);
    }

    try {
      await adminDb.runTransaction(async (tx) => {
        const orderSnap = await tx.get(orderRef);
        const liveData = orderSnap.exists ? (orderSnap.data() as Partial<Order>) : null;
        const livePrevStatus: OrderStatus =
          liveData && isValidOrderStatus(liveData.status) ? liveData.status : prevStatus;
        const livePrevPayment: PaymentStatus =
          liveData && isValidPaymentStatus(liveData.paymentStatus) ? liveData.paymentStatus : prevPayment;

        if (targetStatus === OrderStatusEnum.Cancelled) {
          const liveCancelGate = canActorCancelOrder({
            currentStatus: livePrevStatus,
            actorRole: input.actorRole,
            channel: input.channel,
          });
          if (!liveCancelGate.allowed) {
            throw new Error(`CANCEL_LOCKED:${liveCancelGate.error || CUSTOMER_CANCEL_LOCKED_ERROR}`);
          }
        }
        if (!isValidOrderTransition(livePrevStatus, targetStatus)) {
          throw new Error(
            `INVALID_TRANSITION:Không thể chuyển trạng thái từ "${ORDER_STATUS_VI[livePrevStatus]}" sang "${ORDER_STATUS_VI[targetStatus]}".`,
          );
        }

        const livePrevInvApplied = liveData ? Boolean(liveData.inventoryApplied) : prevInventoryApplied;
        const livePrevStockRestored = liveData ? Boolean(liveData.stockRestored) : prevStockRestored;
        const txInvAction = computeInventoryAction({
          prevInventoryApplied: livePrevInvApplied,
          prevStockRestored: livePrevStockRestored,
          prevStatus: livePrevStatus,
          nextStatus: targetStatus,
        });
        inventoryAction = txInvAction;

        const productEntries = txInvAction !== 'none' ? Array.from(groupedByProduct.entries()) : [];
        const productSnaps = await Promise.all(
          productEntries.map(([productId]) => tx.get(adminDb.collection('products').doc(productId))),
        );

        if (txInvAction !== 'none' && productEntries.length > 0) {
          const sign = txInvAction === 'deduct' ? -1 : 1;
          const nowTs = Timestamp.now();
          for (let i = 0; i < productEntries.length; i += 1) {
            const [productId, lineItems] = productEntries[i];
            const snap = productSnaps[i];
            if (!snap.exists) continue;
            const pData = snap.data() as {
              name?: string;
              sku?: string;
              stock?: number;
              variantStock?: Record<string, number>;
            };
            const prevTotal = Math.max(0, Math.floor(Number(pData.stock) || 0));
            const nextVariant: Record<string, number> = {
              ...(pData.variantStock && typeof pData.variantStock === 'object' ? pData.variantStock : {}),
            };
            const hasVariantMap = Object.keys(nextVariant).length > 0;
            let totalDelta = 0;

            for (const line of lineItems) {
              const delta = sign * line.quantity;
              totalDelta += delta;
              if (hasVariantMap && line.size) {
                const vKey = variantStockKey(line.color || '', line.size);
                const curVar = Math.max(0, Math.floor(Number(nextVariant[vKey] ?? 0)));
                if (delta < 0 && curVar < line.quantity) {
                  throw new Error(
                    `INSUFFICIENT_STOCK:${pData.name || line.name || productId} (${line.color} · ${line.size}) chỉ còn ${curVar} sản phẩm.`,
                  );
                }
                nextVariant[vKey] = Math.max(0, curVar + delta);
              }
            }

            if (totalDelta < 0 && prevTotal < Math.abs(totalDelta)) {
              throw new Error(
                `INSUFFICIENT_STOCK:${pData.name || productId} chỉ còn ${prevTotal} sản phẩm trong kho.`,
              );
            }

            const nextStock = hasVariantMap
              ? Object.values(nextVariant).reduce((s, n) => s + Math.max(0, Math.floor(Number(n) || 0)), 0)
              : Math.max(0, prevTotal + totalDelta);

            tx.update(adminDb.collection('products').doc(productId), {
              stock: nextStock,
              ...(hasVariantMap ? { variantStock: nextVariant } : {}),
              updatedAt: nowTs,
            });

            const logId = `inv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
            const sizeList = Array.from(
              new Set(
                lineItems
                  .map((line) => (typeof line.size === 'string' ? line.size.trim() : ''))
                  .filter(Boolean),
              ),
            ).join(', ');
            const skuLabel = typeof pData.sku === 'string' ? pData.sku.slice(0, 40) : productId.slice(0, 40);
            const invReason =
              txInvAction === 'deduct'
                ? `Xuất kho đơn ${baseOrder.orderCode}`
                : `Hoàn kho đơn ${baseOrder.orderCode} (${ORDER_STATUS_VI[targetStatus]})`;
            tx.set(adminDb.collection('inventoryLogs').doc(logId), {
              id: logId,
              productId,
              productName: (pData.name || lineItems[0]?.name || productId).slice(0, 140),
              sku: skuLabel,
              size: sizeList.slice(0, 40) || 'ALL',
              type: txInvAction === 'deduct' ? 'sale' : 'return',
              delta: totalDelta,
              previousStock: prevTotal,
              newStock: nextStock,
              afterStock: nextStock,
              reason: invReason.slice(0, 200),
              actor: input.actorName.slice(0, 80),
              actorName: input.actorName.slice(0, 80),
              adminUid: input.actorId || 'system',
              adminEmail: input.actorName.slice(0, 120),
              timestamp: nowTs,
              createdAt: nowTs,
            });
          }
        }

        if (txInvAction === 'deduct') {
          nextInventoryApplied = true;
          nextStockRestored = false;
        } else if (txInvAction === 'restore') {
          nextInventoryApplied = false;
          nextStockRestored = true;
        } else {
          nextInventoryApplied = livePrevInvApplied;
          nextStockRestored = livePrevStockRestored;
        }

        const liveHistory = Array.isArray(liveData?.statusHistory) ? liveData.statusHistory : prevHistory;
        const txHistoryEntry: OrderStatusHistoryEntry = {
          ...historyEntry,
          fromStatus: livePrevStatus,
          fromPaymentStatus: livePrevPayment,
        };
        nextHistory = [...liveHistory, txHistoryEntry].slice(-50);

        const fsPayload: Record<string, unknown> = stripUndefinedDeep({
          status: targetStatus,
          paymentStatus: nextPayment,
          trackingNote: nextTrackingNote,
          inventoryApplied: nextInventoryApplied,
          stockRestored: nextStockRestored,
          statusHistory: nextHistory,
          updatedBy: input.actorName,
          updatedAt: Timestamp.now(),
          ...(input.shippingCarrier ? { shippingCarrier: input.shippingCarrier } : {}),
          ...(input.waybillCode !== undefined ? { waybillCode: input.waybillCode } : {}),
          ...(typeof input.shippingFee === 'number' && Number.isFinite(input.shippingFee)
            ? { shippingFee: Math.max(0, Math.round(input.shippingFee)) }
            : {}),
          ...(input.packingProofUrl !== undefined ? { packingProofUrl: input.packingProofUrl } : {}),
          ...(input.packingProofAt !== undefined ? { packingProofAt: input.packingProofAt } : {}),
          ...(input.packedBy !== undefined ? { packedBy: input.packedBy } : {}),
        });
        tx.set(orderRef, fsPayload, { merge: true });
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('CANCEL_LOCKED:')) {
        return { ok: false, httpStatus: 403, error: msg.slice('CANCEL_LOCKED:'.length), currentStatus: prevStatus };
      }
      if (msg.startsWith('INVALID_TRANSITION:')) {
        return { ok: false, httpStatus: 400, error: msg.slice('INVALID_TRANSITION:'.length), currentStatus: prevStatus };
      }
      if (msg.startsWith('INSUFFICIENT_STOCK:')) {
        return { ok: false, httpStatus: 409, error: msg.slice('INSUFFICIENT_STOCK:'.length) };
      }
      console.error('[orderStateService] Atomic order/inventory transaction failed:', err);
      return { ok: false, httpStatus: 500, error: 'Không thể cập nhật trạng thái đơn và tồn kho lúc này.' };
    }
  } else if (inventoryAction !== 'none' && Array.isArray(baseOrder.items) && baseOrder.items.length > 0) {
    const invResult = await applyInventoryTransaction({
      items: baseOrder.items.map((it: OrderItem) => ({
        productId: it.productId,
        name: it.name,
        color: it.color || '',
        size: it.size || '',
        quantity: Math.max(1, Math.floor(Number(it.quantity) || 1)),
      })),
      direction: inventoryAction,
      reason:
        inventoryAction === 'deduct'
          ? `Xuất kho đơn ${baseOrder.orderCode}`
          : `Hoàn kho đơn ${baseOrder.orderCode} (${ORDER_STATUS_VI[targetStatus]})`,
      actorUid: input.actorId,
      actorName: input.actorName,
      enforceAvailability: inventoryAction === 'deduct',
    });
    if (!invResult.ok) {
      return { ok: false, httpStatus: 409, error: invResult.error || 'Không thể cập nhật tồn kho.' };
    }
  }

  const updatedOrder: Order = {
    ...baseOrder,
    id: resolvedId,
    status: targetStatus,
    paymentStatus: nextPayment,
    trackingNote: nextTrackingNote,
    inventoryApplied: nextInventoryApplied,
    stockRestored: nextStockRestored,
    statusHistory: nextHistory,
    updatedBy: input.actorName,
    updatedAt: nowIso,
    ...(input.shippingCarrier ? { shippingCarrier: input.shippingCarrier } : {}),
    ...(input.waybillCode !== undefined ? { waybillCode: input.waybillCode } : {}),
    ...(typeof input.shippingFee === 'number' && Number.isFinite(input.shippingFee)
      ? { shippingFee: Math.max(0, Math.round(input.shippingFee)) }
      : {}),
    ...(input.packingProofUrl !== undefined ? { packingProofUrl: input.packingProofUrl } : {}),
    ...(input.packingProofAt !== undefined ? { packingProofAt: input.packingProofAt } : {}),
    ...(input.packedBy !== undefined ? { packedBy: input.packedBy } : {}),
  };

  if (guestRecord) {
    guestOrdersStore[guestIdx].order = updatedOrder;
    await persistGuestOrderMirror(updatedOrder, guestRecord.phoneHash);
    saveGuestOrders();
  }

  if (isFirestoreConnected()) {
    const jobs: Array<Promise<unknown>> = [
      setCollectionDoc(
        'publicOrderLookup',
        resolvedId,
        stripUndefinedDeep({
          status: targetStatus,
          paymentStatus: nextPayment,
          trackingNote: nextTrackingNote,
          updatedAt: Timestamp.now(),
          ...(input.shippingCarrier ? { shippingCarrier: input.shippingCarrier } : {}),
          ...(input.waybillCode !== undefined ? { waybillCode: input.waybillCode } : {}),
          ...(input.packingProofUrl !== undefined ? { packingProofUrl: input.packingProofUrl } : {}),
          ...(input.packingProofAt !== undefined ? { packingProofAt: input.packingProofAt } : {}),
          ...(input.packedBy !== undefined ? { packedBy: input.packedBy } : {}),
        }),
        true,
      ),
      setCollectionDoc(
        'orderInternalMeta',
        resolvedId,
        {
          orderId: resolvedId,
          processedByUid: input.actorId || 'system',
          processedByName: input.actorName.slice(0, 120),
          updatedAt: Timestamp.now(),
        },
        true,
      ),
    ];

    if (baseOrder.orderCode) {
      jobs.push(
        setCollectionDoc(
          'orderCodeIndex',
          baseOrder.orderCode,
          {
            status: targetStatus,
            paymentStatus: nextPayment,
            trackingNote: nextTrackingNote,
            updatedAt: Timestamp.now(),
          },
          true,
        ),
      );
    }

    const phoneForIndex =
      guestRecord?.phoneHash ||
      (baseOrder.customerPhone ? await computePhoneLookupHash(baseOrder.customerPhone) : '');
    if (phoneForIndex) {
      const adminDb = getAdminFirestore();
      if (adminDb) {
        jobs.push(
          adminDb
            .collection('phoneOrderIndex')
            .doc(phoneForIndex)
            .collection('entries')
            .doc(resolvedId)
            .set(
              {
                status: targetStatus,
                paymentStatus: nextPayment,
                trackingNote: nextTrackingNote,
                updatedAt: Timestamp.now(),
              },
              { merge: true },
            ),
        );
      }
    }

    if (statusChanged || inventoryAction !== 'none') {
      const auditId = `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const auditAction =
        targetStatus === OrderStatusEnum.Cancelled && inventoryAction === 'restore'
          ? 'order.cancel_restock'
          : targetStatus === OrderStatusEnum.Cancelled
            ? 'order.cancel'
            : inventoryAction === 'deduct'
              ? 'order.confirm_inventory'
              : 'order.update';
      jobs.push(
        setCollectionDoc(
          'auditLogs',
          auditId,
          {
            id: auditId,
            actorEmail: String(input.actorId || 'system').slice(0, 160),
            actorName: String(input.actorName || 'Hệ thống').slice(0, 80),
            action: auditAction,
            targetType: 'order',
            targetId: resolvedId.slice(0, 128),
            summary: `Đơn ${updatedOrder.orderCode}: ${ORDER_STATUS_VI[prevStatus]} → ${ORDER_STATUS_VI[targetStatus]} (${formatActorRoleLabel(input.actorRole)} · ${input.channel})${
              inventoryAction === 'restore'
                ? ' [Hoàn kho 1 lần]'
                : inventoryAction === 'deduct'
                  ? ' [Đã trừ kho]'
                  : ''
            }`.slice(0, 300),
            createdAt: Timestamp.now(),
          },
          false,
        ),
      );
    }

    await Promise.allSettled(jobs);
  }

  if (input.broadcast) {
    syncAffiliateOrderStatus(
      input.broadcast,
      updatedOrder,
      targetStatus === OrderStatusEnum.Delivered ? nowIso : undefined,
    );
    input.broadcast({
      type: 'order:status_changed',
      payload: {
        orderId: resolvedId,
        orderCode: updatedOrder.orderCode,
        status: targetStatus,
        paymentStatus: nextPayment,
        trackingNote: nextTrackingNote,
        actorName: input.actorName,
        channel: input.channel,
      },
      timestamp: Date.now(),
    });
  }

  const shopInfo = await getAuthoritativeShopInfo();
  const brandName = shopInfo.brandName || 'SỢI STORE';

  if (statusChanged && isValidCustomerEmail(updatedOrder.customerEmail)) {
    const emailType = mapStatusToEmailType(targetStatus);
    if (emailType) {
      void triggerOrderStatusEmailIfNeeded(updatedOrder, emailType, {
        cancelReason: targetStatus === OrderStatusEnum.Cancelled ? nextTrackingNote || input.note : undefined,
      }).catch((err) => {
        console.error('[orderStateService] Lifecycle email failed:', err);
      });
    }
  }

  const isFromWeb =
    input.channel === ActorChannelEnum.AdminWeb ||
    input.channel === ActorChannelEnum.StaffWeb ||
    input.channel === ActorChannelEnum.CustomerWeb;
  if (isFromWeb && !input.skipTelegramNotify && (statusChanged || paymentChanged || noteChanged)) {
    const notifyText = buildOrderTransitionTelegramText({
      brandName,
      orderCode: updatedOrder.orderCode,
      customerName: updatedOrder.customerName || 'Khách hàng',
      customerPhone: updatedOrder.customerPhone || '',
      total: updatedOrder.total || 0,
      fromStatus: prevStatus,
      toStatus: targetStatus,
      fromPaymentStatus: prevPayment,
      toPaymentStatus: nextPayment,
      actorName: input.actorName,
      actorRole: input.actorRole,
      note: nextTrackingNote,
      timestampVn,
    });
    void sendTelegramMessage(notifyText, shopInfo).catch((err: unknown) => {
      console.error('[orderStateService] Telegram notify failed:', err);
    });

    if (statusChanged && updatedOrder.telegramChatId && updatedOrder.telegramMessageId) {
      const editedText = buildProcessedOnWebTelegramText({
        brandName,
        orderCode: updatedOrder.orderCode,
        customerName: updatedOrder.customerName || 'Khách hàng',
        customerPhone: updatedOrder.customerPhone || '',
        total: updatedOrder.total || 0,
        toStatus: targetStatus,
        actorName: input.actorName,
        actorRole: input.actorRole,
        timestampVn,
      });
      void editTelegramMessageText(
        updatedOrder.telegramChatId,
        updatedOrder.telegramMessageId,
        editedText,
        shopInfo,
        'HTML',
      ).catch((err: unknown) => {
        console.error('[orderStateService] Failed to update Telegram approval message:', err);
      });
    }
  }

  if (input.channel === ActorChannelEnum.Telegram) {
    const hhmm = formatVietnamTimeHHmm(nowIso);
    void createInAppNotification(
      {
        type: 'order_telegram',
        title: `Đơn ${updatedOrder.orderCode}: ${ORDER_STATUS_VI[targetStatus]}`,
        body: `Đã cập nhật qua Telegram bởi ${input.actorName} lúc ${hhmm} (${updatedOrder.customerName} · ${Math.round(updatedOrder.total || 0).toLocaleString('vi-VN')}đ).`,
        orderId: resolvedId,
        orderCode: updatedOrder.orderCode,
        section: 'orders',
        actorName: input.actorName,
        channel: ActorChannelEnum.Telegram,
      },
      input.broadcast,
    );
  }

  return {
    ok: true,
    order: updatedOrder,
    statusChanged,
    paymentChanged,
    inventoryAction,
    historyEntry,
    toastText: statusChanged
      ? `Đã chuyển đơn ${updatedOrder.orderCode} sang "${ORDER_STATUS_VI[targetStatus]}"`
      : `Đã lưu cập nhật đơn ${updatedOrder.orderCode}`,
  };
}
