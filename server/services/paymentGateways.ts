import crypto from 'crypto';
import type { IncomingHttpHeaders } from 'http';
import { Timestamp } from 'firebase-admin/firestore';
import {
  ActorChannelEnum,
  PaymentStatusEnum,
  type Order,
  type OrderStatusHistoryEntry,
  type RealtimeEvent,
} from '../../src/types';
import {
  DEFAULT_USD_EXCHANGE_RATE,
  normalizeUsdExchangeRate,
} from '../../src/utils/currency';
import { env } from '../config/env';
import { logger } from '../middleware/logger';
import {
  getAdminFirestore,
  getAuthoritativeShopInfo,
  getFirestoreOrderByCode,
  getFirestoreOrderDoc,
  isFirestoreConnected,
  setCollectionDoc,
  stripUndefinedDeep,
} from '../repositories/firestoreRepository';
import { guestOrdersStore, saveGuestOrders } from '../repositories/orderRepository';
import type { PaymentAuditLogEntry } from '../types';
import { isValidCustomerEmail } from './emailService';
import { persistGuestOrderMirror, triggerOrderStatusEmailIfNeeded } from './orderService';
import { formatVietnamTimestamp } from './orderStateService';
import { paymentRecords } from './paymentService';
import { dispatchShopAlert } from './telegramService';

export interface VietQrTransferEvent {
  provider: 'sepay' | 'casso';
  transactionId: string;
  amountVnd: number;
  description: string;
  accountNumber: string;
  orderCode: string | null;
  paymentRef: string | null;
}

export interface VietQrReconcileOutcome {
  matched: boolean;
  updated: boolean;
  alreadyPaid: boolean;
  underpaid: boolean;
  orderCode: string | null;
  orderId: string | null;
  transactionId: string;
  emailTriggered: boolean;
}

export interface StripeCheckoutLineItem {
  name: string;
  unitAmountCents: number;
  quantity: number;
}

export interface CreateStripeSessionInput {
  orderCode: string;
  orderId?: string;
  totalVnd: number;
  usdExchangeRate: number;
  customerEmail?: string;
  origin: string;
  description?: string;
}

export interface CreateStripeSessionResult {
  ok: boolean;
  sessionId?: string;
  url?: string;
  amountUsdCents?: number;
  error?: string;
}

export interface StripeSignatureVerificationResult {
  valid: boolean;
  timestamp?: number;
  reason?: string;
}

export interface StripeWebhookReconcileOutcome {
  handled: boolean;
  eventType: string;
  updated: boolean;
  alreadyPaid: boolean;
  underpaid: boolean;
  orderCode: string | null;
  orderId: string | null;
  emailTriggered: boolean;
}

function timingSafeStringEqual(candidate: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function readHeaderString(
  headers: IncomingHttpHeaders | Record<string, string | string[] | undefined>,
  name: string,
): string {
  const raw = headers[name] ?? headers[name.toLowerCase()];
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === 'string') return raw[0].trim();
  return '';
}

/**
 * Verifies VietQR webhook authentication using timing-safe comparison.
 * Accepts Authorization: Bearer <secret>, Authorization: Apikey <secret>,
 * secure-token: <secret>, x-api-key: <secret>, or x-webhook-secret: <secret>.
 */
export function verifyVietQrWebhookSecret(
  headers: IncomingHttpHeaders | Record<string, string | string[] | undefined>,
  expectedSecret: string,
): boolean {
  const secret = expectedSecret.trim();
  if (!secret) return false;

  const authHeader = readHeaderString(headers, 'authorization');
  if (authHeader) {
    const stripped = authHeader.replace(/^(Bearer|Apikey)\s+/i, '').trim();
    if (stripped && timingSafeStringEqual(stripped, secret)) {
      return true;
    }
  }

  const headerCandidates = [
    readHeaderString(headers, 'secure-token'),
    readHeaderString(headers, 'x-api-key'),
    readHeaderString(headers, 'x-webhook-secret'),
  ];

  for (const candidate of headerCandidates) {
    if (candidate && timingSafeStringEqual(candidate, secret)) {
      return true;
    }
  }

  return false;
}

/**
 * Extracts normalized SỢI STORE order code (`SOI-...`) and optional payment ref (`SOI-PAY-...`)
 * from Vietnamese bank transfer descriptions.
 */
export function extractOrderCodeFromTransferText(text: string): {
  orderCode: string | null;
  paymentRef: string | null;
} {
  const upper = text.toUpperCase();

  const payMatch = /\bSOI-?PAY-?([A-Z0-9]{6,12})\b/.exec(upper);
  const paymentRef = payMatch ? `SOI-PAY-${payMatch[1]}` : null;

  const strippedForOrder = upper.replace(/\bSOI-?PAY-?[A-Z0-9]{6,12}\b/g, ' ');
  const orderMatch = /\bSOI-?([A-Z0-9]{4,14})\b/.exec(strippedForOrder);
  const orderCode = orderMatch ? `SOI-${orderMatch[1]}` : null;

  return { orderCode, paymentRef };
}

/**
 * Parses both SePay single-object webhook payloads and Casso array webhook payloads
 * into normalized incoming transfer events.
 */
export function parseVietQrWebhookPayload(body: unknown): VietQrTransferEvent[] {
  if (!body || typeof body !== 'object') return [];
  const root = body as Record<string, unknown>;

  if (Array.isArray(root.data)) {
    const events: VietQrTransferEvent[] = [];
    for (const item of root.data) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const amount = Number(row.amount ?? 0);
      if (!Number.isFinite(amount) || amount <= 0) continue;

      const description = String(row.description ?? row.content ?? '').trim();
      const { orderCode, paymentRef } = extractOrderCodeFromTransferText(description);
      const transactionId = String(row.id ?? row.tid ?? `CASSO-${Date.now()}`).slice(0, 64);
      const accountNumber = String(row.bank_sub_acc_id ?? row.subAccId ?? row.accountNumber ?? '').replace(
        /[^0-9A-Za-z]/g,
        '',
      );

      events.push({
        provider: 'casso',
        transactionId,
        amountVnd: Math.round(amount),
        description,
        accountNumber,
        orderCode,
        paymentRef,
      });
    }
    return events;
  }

  const transferType = typeof root.transferType === 'string' ? root.transferType.toLowerCase() : 'in';
  if (transferType !== 'in') return [];

  const amount = Number(root.transferAmount ?? root.amount ?? 0);
  if (!Number.isFinite(amount) || amount <= 0) return [];

  const description = String(root.content ?? root.description ?? root.code ?? '').trim();
  const combinedSearch = `${String(root.code ?? '')} ${description}`.trim();
  const { orderCode, paymentRef } = extractOrderCodeFromTransferText(combinedSearch);
  const transactionId = String(root.id ?? root.referenceCode ?? `SEPAY-${Date.now()}`).slice(0, 64);
  const accountNumber = String(root.accountNumber ?? '').replace(/[^0-9A-Za-z]/g, '');

  return [
    {
      provider: 'sepay',
      transactionId,
      amountVnd: Math.round(amount),
      description,
      accountNumber,
      orderCode,
      paymentRef,
    },
  ];
}

/**
 * Converts a VND order total into Stripe USD cents on the server.
 * Stripe enforces a $0.50 (50 cents) minimum charge for USD checkout sessions.
 */
export function convertVndToStripeUsdCents(
  totalVnd: number,
  usdExchangeRate: number = DEFAULT_USD_EXCHANGE_RATE,
): number {
  const safeVnd = Number.isFinite(totalVnd) && totalVnd > 0 ? totalVnd : 0;
  const safeRate = normalizeUsdExchangeRate(usdExchangeRate, DEFAULT_USD_EXCHANGE_RATE);
  const rawCents = Math.round((safeVnd / safeRate) * 100);
  return Math.max(50, rawCents);
}

/**
 * Verifies Stripe's `Stripe-Signature` header (`t=<unix>,v1=<hex>[,v1=<hex>]`)
 * using HMAC-SHA256 over `${timestamp}.${rawBody}` with timing-safe equality
 * and replay window enforcement.
 */
export function verifyStripeWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  webhookSecret: string,
  options?: { toleranceSeconds?: number; nowSeconds?: number },
): StripeSignatureVerificationResult {
  const secret = webhookSecret.trim();
  if (!secret) {
    return { valid: false, reason: 'Webhook secret not configured' };
  }
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, reason: 'Missing Stripe-Signature header' };
  }

  let timestamp: number | null = null;
  const v1Signatures: string[] = [];

  for (const part of signatureHeader.split(',')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key === 't') {
      const parsed = Number(val);
      if (Number.isInteger(parsed) && parsed > 0) {
        timestamp = parsed;
      }
    } else if (key === 'v1' && /^[0-9a-f]{64}$/i.test(val)) {
      v1Signatures.push(val.toLowerCase());
    }
  }

  if (timestamp === null || v1Signatures.length === 0) {
    return { valid: false, reason: 'Malformed Stripe-Signature header' };
  }

  const tolerance = options?.toleranceSeconds ?? 300;
  const nowSeconds = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestamp) > tolerance) {
    return { valid: false, timestamp, reason: 'Stripe webhook timestamp outside tolerance window' };
  }

  const payloadString = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
  const signedPayload = `${timestamp}.${payloadString}`;
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(signedPayload, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  for (const candidateHex of v1Signatures) {
    const candidateBuf = Buffer.from(candidateHex, 'hex');
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return { valid: true, timestamp };
    }
  }

  return { valid: false, timestamp, reason: 'Signature mismatch' };
}

async function writePaymentAuditLog(entry: PaymentAuditLogEntry): Promise<void> {
  if (!isFirestoreConnected()) return;
  await setCollectionDoc(
    'paymentAuditLogs',
    entry.id,
    stripUndefinedDeep({
      ...entry,
      createdAtTimestamp: Timestamp.now(),
    }) as Record<string, unknown>,
    true,
  );
}

async function resolveOrderForPaymentReconciliation(params: {
  orderId?: string | null;
  orderCode?: string | null;
}): Promise<{
  order: Order | null;
  guestIndex: number;
}> {
  const cleanId = (params.orderId || '').trim();
  const cleanCode = (params.orderCode || '').trim().toUpperCase();

  const guestIndex = guestOrdersStore.findIndex(
    (entry) =>
      (cleanId && entry.order.id === cleanId) ||
      (cleanCode && entry.order.orderCode.toUpperCase() === cleanCode),
  );
  if (guestIndex !== -1) {
    return { order: guestOrdersStore[guestIndex].order, guestIndex };
  }

  if (cleanId) {
    const byId = await getFirestoreOrderDoc(cleanId);
    if (byId) return { order: byId, guestIndex: -1 };
  }

  if (cleanCode) {
    const byCode = await getFirestoreOrderByCode(cleanCode);
    if (byCode) return { order: byCode, guestIndex: -1 };
  }

  return { order: null, guestIndex: -1 };
}

const processedWebhookEventsMemory = new Set<string>();

function sanitizeWebhookEventDocId(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex').slice(0, 48);
}

function recordProcessedWebhookInMemory(eventKey: string): void {
  processedWebhookEventsMemory.add(eventKey);
  if (processedWebhookEventsMemory.size > 5000) {
    const first = processedWebhookEventsMemory.values().next().value;
    if (first) processedWebhookEventsMemory.delete(first);
  }
}

async function markOrderPaidAtomically(params: {
  order: Order;
  guestIndex: number;
  gateway: PaymentAuditLogEntry['gateway'];
  actorName: string;
  transactionRef: string;
  webhookEventKey?: string;
  stripeSessionId?: string;
  stripePaymentIntentId?: string;
  vietqrEventId?: string;
  amountVnd: number;
  amountUsdCents?: number;
  currency: 'VND' | 'USD';
  note: string;
  broadcast: (event: RealtimeEvent) => void;
}): Promise<{
  updated: boolean;
  alreadyPaid: boolean;
  emailTriggered: boolean;
  updatedOrder: Order;
}> {
  const { order, guestIndex } = params;
  const eventKey = (
    params.webhookEventKey ||
    `${params.gateway}:${params.transactionRef || order.orderCode}`
  ).trim();

  if (order.paymentStatus === PaymentStatusEnum.Paid || (eventKey && processedWebhookEventsMemory.has(eventKey))) {
    await writePaymentAuditLog({
      id: `audit-${params.gateway}-${order.orderCode}-${Date.now()}`,
      gateway: params.gateway,
      orderId: order.id,
      orderCode: order.orderCode,
      transactionRef: params.transactionRef,
      amountVnd: params.amountVnd,
      amountUsdCents: params.amountUsdCents,
      currency: params.currency,
      status: 'ignored_already_paid',
      description: 'Idempotent webhook ignored — order already paid or event already processed',
      createdAt: new Date().toISOString(),
    });
    return { updated: false, alreadyPaid: true, emailTriggered: false, updatedOrder: order };
  }

  const nowIso = new Date().toISOString();
  const timestampVn = formatVietnamTimestamp(nowIso);
  const historyEntry: OrderStatusHistoryEntry = {
    fromStatus: order.status,
    toStatus: order.status,
    fromPaymentStatus: order.paymentStatus,
    toPaymentStatus: PaymentStatusEnum.Paid,
    actorId: `webhook:${params.gateway}`,
    actorName: params.actorName,
    actorRole: 'system',
    channel: ActorChannelEnum.System,
    note: params.note.slice(0, 240),
    timestamp: nowIso,
    timestampVn,
  };

  const prevHistory = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  const nextHistory = [...prevHistory, historyEntry].slice(-50);

  const db = getAdminFirestore();
  if (db && isFirestoreConnected() && order.id) {
    const orderRef = db.collection('orders').doc(order.id);
    const webhookDocRef = eventKey
      ? db.collection('processedWebhooks').doc(sanitizeWebhookEventDocId(eventKey))
      : null;
    const txOutcome = await db.runTransaction(async (tx) => {
      const [snap, webhookSnap] = await Promise.all([
        tx.get(orderRef),
        webhookDocRef ? tx.get(webhookDocRef) : Promise.resolve(null),
      ]);
      if (webhookSnap && webhookSnap.exists) {
        return 'already_paid' as const;
      }
      if (snap.exists) {
        const data = snap.data() as Partial<Order> | undefined;
        if (data?.paymentStatus === PaymentStatusEnum.Paid) {
          return 'already_paid' as const;
        }
        const existingHist = Array.isArray(data?.statusHistory) ? data.statusHistory : prevHistory;
        const mergedHist = [...existingHist, historyEntry].slice(-50);
        tx.set(
          orderRef,
          stripUndefinedDeep({
            paymentStatus: PaymentStatusEnum.Paid,
            paymentRef: params.transactionRef || order.paymentRef,
            paidAt: nowIso,
            ...(params.vietqrEventId ? { vietqrEventId: params.vietqrEventId } : {}),
            ...(params.stripeSessionId ? { stripeSessionId: params.stripeSessionId } : {}),
            ...(params.stripePaymentIntentId ? { stripePaymentIntentId: params.stripePaymentIntentId } : {}),
            statusHistory: mergedHist,
            updatedBy: params.actorName,
            updatedAt: Timestamp.now(),
          }),
          { merge: true },
        );
        if (webhookDocRef) {
          tx.set(webhookDocRef, {
            eventKey,
            gateway: params.gateway,
            orderId: order.id,
            orderCode: order.orderCode,
            transactionRef: params.transactionRef,
            processedAt: Timestamp.now(),
          });
        }
        return 'updated' as const;
      }
      if (webhookDocRef) {
        tx.set(webhookDocRef, {
          eventKey,
          gateway: params.gateway,
          orderId: order.id,
          orderCode: order.orderCode,
          transactionRef: params.transactionRef,
          processedAt: Timestamp.now(),
        });
      }
      return 'not_in_firestore' as const;
    });

    if (txOutcome === 'already_paid') {
      if (eventKey) recordProcessedWebhookInMemory(eventKey);
      await writePaymentAuditLog({
        id: `audit-${params.gateway}-${order.orderCode}-${Date.now()}`,
        gateway: params.gateway,
        orderId: order.id,
        orderCode: order.orderCode,
        transactionRef: params.transactionRef,
        amountVnd: params.amountVnd,
        amountUsdCents: params.amountUsdCents,
        currency: params.currency,
        status: 'ignored_already_paid',
        description: 'Concurrent or replayed webhook ignored inside Firestore transaction',
        createdAt: nowIso,
      });
      return {
        updated: false,
        alreadyPaid: true,
        emailTriggered: false,
        updatedOrder: { ...order, paymentStatus: PaymentStatusEnum.Paid },
      };
    }

    const mirrorJobs: Array<Promise<unknown>> = [
      setCollectionDoc(
        'publicOrderLookup',
        order.id,
        {
          paymentStatus: PaymentStatusEnum.Paid,
          updatedAt: Timestamp.now(),
        },
        true,
      ),
    ];
    if (order.orderCode) {
      mirrorJobs.push(
        setCollectionDoc(
          'orderCodeIndex',
          order.orderCode,
          {
            paymentStatus: PaymentStatusEnum.Paid,
            updatedAt: Timestamp.now(),
          },
          true,
        ),
      );
    }
    await Promise.allSettled(mirrorJobs);
  }

  if (eventKey) recordProcessedWebhookInMemory(eventKey);

  const updatedOrder: Order = {
    ...order,
    paymentStatus: PaymentStatusEnum.Paid,
    paymentRef: params.transactionRef || order.paymentRef,
    statusHistory: nextHistory,
    updatedBy: params.actorName,
    updatedAt: nowIso,
  };

  if (guestIndex !== -1 && guestOrdersStore[guestIndex]) {
    guestOrdersStore[guestIndex].order = updatedOrder;
    await persistGuestOrderMirror(updatedOrder, guestOrdersStore[guestIndex].phoneHash);
    saveGuestOrders();
  }

  await writePaymentAuditLog({
    id: `audit-${params.gateway}-${order.orderCode}-${Date.now()}`,
    gateway: params.gateway,
    orderId: updatedOrder.id,
    orderCode: updatedOrder.orderCode,
    transactionRef: params.transactionRef,
    amountVnd: params.amountVnd,
    amountUsdCents: params.amountUsdCents,
    currency: params.currency,
    status: 'paid',
    description: params.note,
    createdAt: nowIso,
  });

  params.broadcast({
    type: 'order:status_changed',
    payload: {
      orderId: updatedOrder.id,
      orderCode: updatedOrder.orderCode,
      status: updatedOrder.status,
      paymentStatus: PaymentStatusEnum.Paid,
      updatedAt: nowIso,
    },
    timestamp: Date.now(),
  });

  let emailTriggered = false;
  if (isValidCustomerEmail(updatedOrder.customerEmail)) {
    try {
      const emailRes = await triggerOrderStatusEmailIfNeeded(updatedOrder, 'order_confirmed');
      emailTriggered = Boolean(emailRes && emailRes.sent && !emailRes.skippedDuplicate);
    } catch (err) {
      logger.warn('payments', 'Failed to send confirmation email after webhook payment', {
        orderCode: updatedOrder.orderCode,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const shopInfo = await getAuthoritativeShopInfo();
  void dispatchShopAlert(
    shopInfo,
    'payment_paid',
    `${params.actorName} đã đối soát thanh toán đơn ${updatedOrder.orderCode}`,
    [
      `Mã đơn: ${updatedOrder.orderCode}`,
      params.currency === 'USD' && typeof params.amountUsdCents === 'number'
        ? `Số tiền: $${(params.amountUsdCents / 100).toFixed(2)} USD (~${params.amountVnd.toLocaleString('vi-VN')}đ)`
        : `Số tiền: ${params.amountVnd.toLocaleString('vi-VN')}đ`,
      `Mã GD: ${params.transactionRef}`,
    ],
  );

  return { updated: true, alreadyPaid: false, emailTriggered, updatedOrder };
}

export async function reconcileVietQrTransfer(
  transfer: VietQrTransferEvent,
  broadcast: (event: RealtimeEvent) => void,
): Promise<VietQrReconcileOutcome> {
  // 1. Check active in-memory payment sessions (for checkout QR auto-polling)
  for (const rec of paymentRecords.values()) {
    const refMatches = Boolean(transfer.paymentRef && rec.paymentRef === transfer.paymentRef);
    const codeMatches = Boolean(
      transfer.orderCode && rec.orderCode.toUpperCase() === transfer.orderCode.toUpperCase(),
    );
    if ((refMatches || codeMatches) && transfer.amountVnd >= rec.expectedAmount) {
      if (rec.status !== 'paid') {
        rec.status = 'paid';
        rec.paidAmount = transfer.amountVnd;
        rec.paidAt = new Date().toISOString();
        rec.transactionRef = transfer.transactionId;
        broadcast({
          type: 'payment:status',
          payload: {
            paymentRef: rec.paymentRef,
            orderCode: rec.orderCode,
            status: 'paid',
            provider: transfer.provider,
            paidAt: rec.paidAt,
            paidAmount: rec.paidAmount,
            transactionRef: rec.transactionRef,
          },
          timestamp: Date.now(),
        });
      }
    }
  }

  // 2. Match persisted order by orderCode (`SOI-...`)
  if (!transfer.orderCode) {
    return {
      matched: false,
      updated: false,
      alreadyPaid: false,
      underpaid: false,
      orderCode: null,
      orderId: null,
      transactionId: transfer.transactionId,
      emailTriggered: false,
    };
  }

  const { order, guestIndex } = await resolveOrderForPaymentReconciliation({
    orderCode: transfer.orderCode,
  });

  if (!order) {
    return {
      matched: false,
      updated: false,
      alreadyPaid: false,
      underpaid: false,
      orderCode: transfer.orderCode,
      orderId: null,
      transactionId: transfer.transactionId,
      emailTriggered: false,
    };
  }

  const expectedTotalVnd = Math.max(0, Math.round(Number(order.total || 0)));
  if (transfer.amountVnd < expectedTotalVnd) {
    logger.warn('vietqr-webhook', 'Rejected underpaid VietQR transfer', {
      orderCode: order.orderCode,
      receivedVnd: transfer.amountVnd,
      expectedVnd: expectedTotalVnd,
      transactionId: transfer.transactionId,
    });
    await writePaymentAuditLog({
      id: `audit-vietqr-underpaid-${order.orderCode}-${Date.now()}`,
      gateway: transfer.provider === 'casso' ? 'vietqr_casso' : 'vietqr_sepay',
      orderId: order.id,
      orderCode: order.orderCode,
      transactionRef: transfer.transactionId,
      amountVnd: transfer.amountVnd,
      currency: 'VND',
      status: 'rejected_underpaid',
      description: `Received ${transfer.amountVnd} VND < expected ${expectedTotalVnd} VND`,
      createdAt: new Date().toISOString(),
    });
    return {
      matched: true,
      updated: false,
      alreadyPaid: false,
      underpaid: true,
      orderCode: order.orderCode,
      orderId: order.id,
      transactionId: transfer.transactionId,
      emailTriggered: false,
    };
  }

  const outcome = await markOrderPaidAtomically({
    order,
    guestIndex,
    gateway: transfer.provider === 'casso' ? 'vietqr_casso' : 'vietqr_sepay',
    actorName: `VietQR Auto (${transfer.provider.toUpperCase()})`,
    transactionRef: transfer.transactionId,
    webhookEventKey: `vietqr:${transfer.provider}:${transfer.transactionId}`,
    vietqrEventId: transfer.transactionId,
    amountVnd: transfer.amountVnd,
    currency: 'VND',
    note: `Đối soát tự động VietQR (${transfer.provider.toUpperCase()}) · GD ${transfer.transactionId} · ${transfer.amountVnd.toLocaleString('vi-VN')}₫`,
    broadcast,
  });

  return {
    matched: true,
    updated: outcome.updated,
    alreadyPaid: outcome.alreadyPaid,
    underpaid: false,
    orderCode: order.orderCode,
    orderId: order.id,
    transactionId: transfer.transactionId,
    emailTriggered: outcome.emailTriggered,
  };
}

export async function createStripeCheckoutSession(
  input: CreateStripeSessionInput,
): Promise<CreateStripeSessionResult> {
  const stripeKey = (process.env.STRIPE_SECRET_KEY || env.stripeSecretKey || '').trim();
  if (!stripeKey) {
    return { ok: false, error: 'Stripe USD checkout is not configured on this server.' };
  }

  const amountUsdCents = convertVndToStripeUsdCents(input.totalVnd, input.usdExchangeRate);
  const safeOrigin = input.origin.replace(/\/+$/, '');
  const successUrl = `${safeOrigin}/?stripeStatus=paid&orderCode=${encodeURIComponent(input.orderCode)}&session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = `${safeOrigin}/?stripeStatus=cancelled&orderCode=${encodeURIComponent(input.orderCode)}`;

  const form = new URLSearchParams();
  form.set('mode', 'payment');
  form.set('success_url', successUrl);
  form.set('cancel_url', cancelUrl);
  form.set('client_reference_id', input.orderCode);
  form.set('line_items[0][quantity]', '1');
  form.set('line_items[0][price_data][currency]', 'usd');
  form.set('line_items[0][price_data][unit_amount]', String(amountUsdCents));
  form.set(
    'line_items[0][price_data][product_data][name]',
    `SỢI STORE Order ${input.orderCode}`,
  );
  if (input.description) {
    form.set(
      'line_items[0][price_data][product_data][description]',
      input.description.slice(0, 200),
    );
  }
  form.set('metadata[orderCode]', input.orderCode);
  if (input.orderId) {
    form.set('metadata[orderId]', input.orderId);
  }
  form.set('metadata[expectedTotalVnd]', String(Math.round(input.totalVnd)));
  form.set('metadata[expectedUsdCents]', String(amountUsdCents));
  if (input.customerEmail && isValidCustomerEmail(input.customerEmail)) {
    form.set('customer_email', input.customerEmail.trim());
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: controller.signal,
    });

    const json = (await resp.json().catch(() => ({}))) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };

    if (!resp.ok || !json.id || !json.url) {
      logger.warn('stripe', 'Stripe Checkout Session creation failed', {
        status: resp.status,
        orderCode: input.orderCode,
      });
      return {
        ok: false,
        error: json.error?.message || `Stripe Checkout error (${resp.status})`,
      };
    }

    return {
      ok: true,
      sessionId: json.id,
      url: json.url,
      amountUsdCents,
    };
  } catch (err) {
    logger.warn('stripe', 'Stripe API request failed', {
      orderCode: input.orderCode,
      message: err instanceof Error ? err.message : String(err),
    });
    return {
      ok: false,
      error: 'Unable to reach Stripe payment gateway. Please try again shortly.',
    };
  } finally {
    clearTimeout(timer);
  }
}

interface StripeWebhookEventPayload {
  id?: string;
  type?: string;
  data?: {
    object?: {
      id?: string;
      payment_status?: string;
      amount_total?: number;
      currency?: string;
      client_reference_id?: string;
      payment_intent?: string;
      metadata?: Record<string, string>;
    };
  };
}

export async function reconcileStripeWebhookEvent(
  payload: unknown,
  broadcast: (event: RealtimeEvent) => void,
): Promise<StripeWebhookReconcileOutcome> {
  const event = (payload && typeof payload === 'object' ? payload : {}) as StripeWebhookEventPayload;
  const eventType = typeof event.type === 'string' ? event.type : 'unknown';

  if (
    eventType !== 'checkout.session.completed' &&
    eventType !== 'checkout.session.async_payment_succeeded'
  ) {
    return {
      handled: false,
      eventType,
      updated: false,
      alreadyPaid: false,
      underpaid: false,
      orderCode: null,
      orderId: null,
      emailTriggered: false,
    };
  }

  const session = event.data?.object;
  if (!session || session.payment_status !== 'paid') {
    return {
      handled: true,
      eventType,
      updated: false,
      alreadyPaid: false,
      underpaid: false,
      orderCode: null,
      orderId: null,
      emailTriggered: false,
    };
  }

  const orderCode = (session.metadata?.orderCode || session.client_reference_id || '')
    .trim()
    .toUpperCase();
  const orderId = (session.metadata?.orderId || '').trim();
  const amountTotalCents = Number(session.amount_total ?? 0);
  const currency = String(session.currency || '').toLowerCase();
  const transactionRef = String(session.payment_intent || session.id || event.id || `stripe-${Date.now()}`);

  if (currency !== 'usd' || !Number.isFinite(amountTotalCents) || amountTotalCents <= 0) {
    return {
      handled: true,
      eventType,
      updated: false,
      alreadyPaid: false,
      underpaid: true,
      orderCode: orderCode || null,
      orderId: orderId || null,
      emailTriggered: false,
    };
  }

  // Update matching in-memory payment session if present
  for (const rec of paymentRecords.values()) {
    const matchesSession = Boolean(session.id && rec.stripeSessionId === session.id);
    const matchesOrder = Boolean(orderCode && rec.orderCode.toUpperCase() === orderCode);
    if ((matchesSession || matchesOrder) && rec.status !== 'paid') {
      const expectedSessionCents = rec.expectedUsdCents ?? 50;
      if (amountTotalCents === expectedSessionCents) {
        rec.status = 'paid';
        rec.paidAmount = rec.expectedAmount;
        rec.paidAt = new Date().toISOString();
        rec.transactionRef = transactionRef;
        broadcast({
          type: 'payment:status',
          payload: {
            paymentRef: rec.paymentRef,
            orderCode: rec.orderCode,
            status: 'paid',
            provider: 'stripe',
            paidAt: rec.paidAt,
            paidAmount: rec.paidAmount,
            transactionRef,
          },
          timestamp: Date.now(),
        });
      }
    }
  }

  const { order, guestIndex } = await resolveOrderForPaymentReconciliation({
    orderId,
    orderCode,
  });

  if (!order) {
    return {
      handled: true,
      eventType,
      updated: false,
      alreadyPaid: false,
      underpaid: false,
      orderCode: orderCode || null,
      orderId: orderId || null,
      emailTriggered: false,
    };
  }

  const shopInfo = await getAuthoritativeShopInfo();
  const authoritativeRate = normalizeUsdExchangeRate(
    (shopInfo as unknown as { usdExchangeRate?: number }).usdExchangeRate,
    DEFAULT_USD_EXCHANGE_RATE,
  );
  const authoritativeUsdCents = convertVndToStripeUsdCents(order.total, authoritativeRate);

  // Strict exact-cent verification: paid USD cents must exactly match authoritative order total
  if (!Number.isSafeInteger(amountTotalCents) || amountTotalCents !== authoritativeUsdCents) {
    logger.warn('stripe-webhook', 'Rejected mismatched Stripe Checkout USD amount', {
      orderCode: order.orderCode,
      receivedCents: amountTotalCents,
      expectedCents: authoritativeUsdCents,
      transactionRef,
    });
    await writePaymentAuditLog({
      id: `audit-stripe-underpaid-${order.orderCode}-${Date.now()}`,
      gateway: 'stripe_usd',
      orderId: order.id,
      orderCode: order.orderCode,
      transactionRef,
      amountVnd: order.total,
      amountUsdCents: amountTotalCents,
      currency: 'USD',
      status: 'rejected_underpaid',
      description: `Received ${amountTotalCents} USD cents !== expected ${authoritativeUsdCents} USD cents`,
      createdAt: new Date().toISOString(),
    });
    return {
      handled: true,
      eventType,
      updated: false,
      alreadyPaid: false,
      underpaid: true,
      orderCode: order.orderCode,
      orderId: order.id,
      emailTriggered: false,
    };
  }

  const outcome = await markOrderPaidAtomically({
    order,
    guestIndex,
    gateway: 'stripe_usd',
    actorName: 'Stripe USD Checkout',
    transactionRef,
    webhookEventKey: `stripe:${event.id || session.id || transactionRef}`,
    stripeSessionId: typeof session.id === 'string' ? session.id : undefined,
    stripePaymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : undefined,
    amountVnd: order.total,
    amountUsdCents: amountTotalCents,
    currency: 'USD',
    note: `Thanh toán thẻ quốc tế Stripe USD ($${(amountTotalCents / 100).toFixed(2)}) · GD ${transactionRef}`,
    broadcast,
  });

  return {
    handled: true,
    eventType,
    updated: outcome.updated,
    alreadyPaid: outcome.alreadyPaid,
    underpaid: false,
    orderCode: order.orderCode,
    orderId: order.id,
    emailTriggered: outcome.emailTriggered,
  };
}
