import crypto from 'crypto';
import { Router } from 'express';
import type { OrderStatus, PaymentStatus, RealtimeEvent, StaffAuditAction } from '../../src/types';
import { verifyAdminRequest, verifyCustomerFirebaseToken } from '../middleware/authGuard';
import { notifyRateLimiter } from '../middleware/rateLimiter';
import {
  getAuthoritativeShopInfo,
  getCollectionDoc,
  isFirestoreConnected,
  setCollectionDoc,
} from '../repositories/firestoreRepository';
import { saveStaffAuditActions, staffAuditActionsStore } from '../repositories/staffAuditRepository';
import { decideApprovalItem, getPendingApprovalsBundle } from '../services/telegramApprovalHub';
import {
  answerTelegramCallbackQuery,
  buildReviewApprovalTelegramPayload,
  buildStaffAuditAlertTelegramPayload,
  editTelegramMessageText,
  isAuthorizedTelegramApprover,
  parseTelegramCallbackData,
  sendTelegramApprovalMessage,
  verifyTelegramWebhookSecret,
  type TelegramApprovalKind,
} from '../services/telegramService';

const ALLOWED_KINDS = new Set<TelegramApprovalKind>([
  'ot',
  'order',
  'return',
  'leave',
  'kpi',
  'advance',
  'payout',
  'review',
  'uniform',
  'stock',
]);

function cleanStr(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

export function createApprovalsRouter(broadcast: (event: RealtimeEvent) => void): Router {
  const router = Router();

  // Unified 9-Workflow 1-Tap Telegram Bot Webhook
  router.post('/api/telegram/webhook', async (req, res) => {
    if (!verifyTelegramWebhookSecret(req.headers['x-telegram-bot-api-secret-token'])) {
      res.status(403).json({ ok: false, error: 'Invalid Telegram webhook secret token.' });
      return;
    }

    const body = (req.body || {}) as {
      callback_query?: {
        id?: string;
        data?: string;
        from?: { id?: number | string; first_name?: string; username?: string };
        message?: {
          message_id?: number;
          text?: string;
          chat?: { id?: number | string };
        };
      };
    };

    const cb = body.callback_query;
    if (!cb || !cb.id) {
      res.json({ ok: true });
      return;
    }

    const shopInfo = await getAuthoritativeShopInfo();
    const chatId = cb.message?.chat?.id ?? cb.from?.id;
    const fromId = cb.from?.id;
    const isAllowed =
      isAuthorizedTelegramApprover(chatId, shopInfo) ||
      isAuthorizedTelegramApprover(fromId, shopInfo);

    if (!isAllowed) {
      await answerTelegramCallbackQuery(
        cb.id,
        'Bạn không có quyền thực hiện phê duyệt này.',
        true,
        shopInfo,
      );
      res.json({ ok: true, ignored: 'unauthorized' });
      return;
    }

    const parsed = parseTelegramCallbackData(cb.data);
    if (!parsed) {
      await answerTelegramCallbackQuery(cb.id, 'Yêu cầu nút bấm không hợp lệ.', false, shopInfo);
      res.json({ ok: true, ignored: 'unknown_callback' });
      return;
    }

    const actorLabel = cb.from?.first_name
      ? `${cb.from.first_name} (Telegram)`
      : 'Chủ shop (Telegram)';

    const result = await decideApprovalItem({
      kind: parsed.kind,
      decision: parsed.decision,
      targetId: parsed.targetId,
      actorLabel,
      broadcast,
      incomingChatId: cb.message?.chat?.id,
      incomingMessageId: cb.message?.message_id,
      incomingBaseText: cb.message?.text,
    });

    await answerTelegramCallbackQuery(
      cb.id,
      result.toastText,
      Boolean(result.notFound),
      shopInfo,
    );

    // Ensure Telegram message buttons are stripped even if stored telegramMessageId was missing
    if (result.ok && cb.message?.chat?.id && cb.message?.message_id && result.telegramFooter) {
      const baseText = (cb.message.text || result.telegramBaseText || '').trim();
      if (baseText) {
        await editTelegramMessageText(
          cb.message.chat.id,
          cb.message.message_id,
          `${baseText}\n\n${result.telegramFooter}`,
          shopInfo,
        );
      }
    }

    res.json({
      ok: true,
      kind: parsed.kind,
      targetId: parsed.targetId,
      decision: parsed.decision,
      alreadyProcessed: Boolean(result.alreadyProcessed),
      notFound: Boolean(result.notFound),
    });
  });

  // Admin Parallel Approval Center — Fetch all 9 pending queues
  router.get('/api/admin/approvals/pending', async (req, res) => {
    const adminCheck = await verifyAdminRequest(
      req.headers.authorization,
      req.headers['x-admin-gate-token'],
    );
    if (!adminCheck.ok || adminCheck.roleTitle === 'staff') {
      res.status(403).json({
        ok: false,
        error: adminCheck.error || 'Chỉ Chủ shop hoặc Quản lý mới được xem trung tâm phê duyệt.',
      });
      return;
    }
    const bundle = await getPendingApprovalsBundle();
    res.json({ ok: true, ...bundle });
  });

  // Admin Parallel Approval Center — Unified 1-click decision
  router.post('/api/admin/approvals/decide', async (req, res) => {
    const adminCheck = await verifyAdminRequest(
      req.headers.authorization,
      req.headers['x-admin-gate-token'],
    );
    if (!adminCheck.ok || adminCheck.roleTitle === 'staff') {
      res.status(403).json({
        ok: false,
        error: adminCheck.error || 'Chỉ Chủ shop hoặc Quản lý mới có quyền phê duyệt.',
      });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const kind = cleanStr(b.kind, 24) as TelegramApprovalKind;
    const targetId = cleanStr(b.targetId, 120);
    const decision = b.decision === 'reject' || b.decision === 'rejected' ? 'reject' : 'approve';
    const rejectedReason = cleanStr(b.rejectedReason, 240);

    if (!ALLOWED_KINDS.has(kind) || !targetId) {
      res.status(400).json({ ok: false, error: 'Thiếu thông tin loại phê duyệt hoặc mã mục.' });
      return;
    }

    const result = await decideApprovalItem({
      kind,
      decision,
      targetId,
      actorLabel: adminCheck.email || 'Quản lý',
      rejectedReason: rejectedReason || undefined,
      broadcast,
    });

    if (result.notFound) {
      res.status(404).json({ ok: false, error: result.toastText });
      return;
    }
    if (result.alreadyProcessed) {
      res.status(409).json({ ok: false, error: result.toastText, alreadyProcessed: true });
      return;
    }

    res.json({ ok: true, message: result.toastText, item: result.item });
  });

  // (9b) Staff Manual Stock Edit / Paid Order Cancel Alert — Save snapshot + Notify Telegram
  router.post('/api/staff/audit-alert', async (req, res) => {
    const auth = await verifyAdminRequest(
      req.headers.authorization,
      req.headers['x-admin-gate-token'],
    );
    if (!auth.ok) {
      res.status(401).json({ ok: false, error: auth.error || 'Yêu cầu đăng nhập nhân sự.' });
      return;
    }

    const b = (req.body || {}) as Record<string, unknown>;
    const actionType =
      b.actionType === 'paid_order_cancel' ? 'paid_order_cancel' : 'manual_stock_edit';
    const targetId = cleanStr(b.targetId, 120);
    const targetLabel = cleanStr(b.targetLabel, 140);
    const summary = cleanStr(b.summary, 300);
    const reason = cleanStr(b.reason, 240);

    if (!targetId || !targetLabel || !summary) {
      res.status(400).json({ ok: false, error: 'Thiếu dữ liệu cảnh báo thao tác nhân sự.' });
      return;
    }

    const rawBefore = (b.beforeSnapshot && typeof b.beforeSnapshot === 'object'
      ? b.beforeSnapshot
      : {}) as Record<string, unknown>;
    const rawAfter = (b.afterSnapshot && typeof b.afterSnapshot === 'object'
      ? b.afterSnapshot
      : {}) as Record<string, unknown>;

    const sanitizeVariantStock = (v: unknown): Record<string, number> | undefined => {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
      const out: Record<string, number> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>).slice(0, 100)) {
        const n = Number(val);
        if (Number.isFinite(n) && n >= 0) out[String(k).slice(0, 80)] = Math.round(n);
      }
      return out;
    };

    const allowedStatuses = new Set(['pending', 'confirmed', 'packing', 'shipping', 'delivered', 'cancelled']);
    const allowedPayStatuses = new Set(['unpaid', 'paid', 'refunded']);

    const beforeSnapshot: StaffAuditAction['beforeSnapshot'] = {
      ...(typeof rawBefore.stock === 'number' && Number.isFinite(rawBefore.stock)
        ? { stock: Math.max(0, Math.round(rawBefore.stock)) }
        : {}),
      ...(sanitizeVariantStock(rawBefore.variantStock)
        ? { variantStock: sanitizeVariantStock(rawBefore.variantStock) }
        : {}),
      ...(typeof rawBefore.orderStatus === 'string' && allowedStatuses.has(rawBefore.orderStatus)
        ? { orderStatus: rawBefore.orderStatus as OrderStatus }
        : {}),
      ...(typeof rawBefore.paymentStatus === 'string' && allowedPayStatuses.has(rawBefore.paymentStatus)
        ? { paymentStatus: rawBefore.paymentStatus as PaymentStatus }
        : {}),
      ...(typeof rawBefore.trackingNote === 'string'
        ? { trackingNote: rawBefore.trackingNote.slice(0, 240) }
        : {}),
    };

    const afterSnapshot: StaffAuditAction['afterSnapshot'] = {
      ...(typeof rawAfter.stock === 'number' && Number.isFinite(rawAfter.stock)
        ? { stock: Math.max(0, Math.round(rawAfter.stock)) }
        : {}),
      ...(sanitizeVariantStock(rawAfter.variantStock)
        ? { variantStock: sanitizeVariantStock(rawAfter.variantStock) }
        : {}),
      ...(typeof rawAfter.orderStatus === 'string' && allowedStatuses.has(rawAfter.orderStatus)
        ? { orderStatus: rawAfter.orderStatus as OrderStatus }
        : {}),
      ...(typeof rawAfter.paymentStatus === 'string' && allowedPayStatuses.has(rawAfter.paymentStatus)
        ? { paymentStatus: rawAfter.paymentStatus as PaymentStatus }
        : {}),
      ...(typeof rawAfter.trackingNote === 'string'
        ? { trackingNote: rawAfter.trackingNote.slice(0, 240) }
        : {}),
    };

    const actorEmail = auth.email || cleanStr(b.actorEmail, 120) || 'staff@soistore.id.vn';
    const actorName = cleanStr(b.actorName, 80) || actorEmail.split('@')[0] || 'Nhân viên';

    const action: StaffAuditAction = {
      id: `audit-${crypto.randomBytes(5).toString('hex')}`,
      actionType,
      actorEmail,
      actorName,
      targetId,
      targetLabel,
      summary,
      reason: reason || undefined,
      beforeSnapshot,
      afterSnapshot,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    staffAuditActionsStore.unshift(action);
    await saveStaffAuditActions(action);

    try {
      const shopInfo = await getAuthoritativeShopInfo();
      const payload = buildStaffAuditAlertTelegramPayload({
        id: action.id,
        actionType: action.actionType,
        actorName: action.actorName,
        actorEmail: action.actorEmail,
        targetLabel: action.targetLabel,
        summary: action.summary,
        reason: action.reason,
        brandName: shopInfo.brandName || 'SỢI STORE',
      });
      const sent = await sendTelegramApprovalMessage(payload.text, payload.replyMarkup, shopInfo);
      if (sent.sent) {
        action.telegramChatId = sent.chatId;
        action.telegramMessageId = sent.messageId;
        await saveStaffAuditActions(action);
      }
    } catch {
      // non-blocking telegram notify
    }

    res.status(201).json({ ok: true, action });
  });

  // (8) Product Review Pending Notification -> Telegram 1-Tap Moderation
  router.post('/api/reviews/notify-pending', notifyRateLimiter, async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    const customerCheck = adminCheck.ok
      ? { ok: false as const }
      : await verifyCustomerFirebaseToken(req.headers.authorization);
    if (!adminCheck.ok && !customerCheck.ok) {
      res.status(401).json({ ok: false, error: 'Yêu cầu đăng nhập để gửi thông báo duyệt đánh giá.' });
      return;
    }

    const b = (req.body || {}) as Record<string, unknown>;
    const reviewId = cleanStr(b.reviewId, 120);
    const productName = cleanStr(b.productName, 140) || cleanStr(b.productId, 80) || 'Sản phẩm';
    const userName = cleanStr(b.userName, 80) || 'Khách hàng';
    const rating = Math.max(1, Math.min(5, Math.round(Number(b.rating) || 5)));
    const sizePurchased = cleanStr(b.sizePurchased, 16);
    const comment = cleanStr(b.comment, 500);

    if (!reviewId || !comment) {
      res.status(400).json({ ok: false, error: 'Thiếu thông tin đánh giá cần duyệt.' });
      return;
    }

    let verifiedReview: { userId?: string; productName?: string } | null = null;
    if (isFirestoreConnected()) {
      verifiedReview = await getCollectionDoc<{ userId?: string; productName?: string }>('reviews', reviewId);
      if (!verifiedReview && !adminCheck.ok) {
        res.status(404).json({ ok: false, error: 'Không tìm thấy đánh giá hợp lệ.' });
        return;
      }
      if (verifiedReview && !adminCheck.ok && verifiedReview.userId !== customerCheck.uid) {
        res.status(403).json({ ok: false, error: 'Bạn không có quyền gửi thông báo cho đánh giá này.' });
        return;
      }
    }

    const shopInfo = await getAuthoritativeShopInfo();
    const payload = buildReviewApprovalTelegramPayload({
      id: reviewId,
      productName: verifiedReview?.productName || productName,
      userName,
      rating,
      sizePurchased: sizePurchased || undefined,
      comment,
      brandName: shopInfo.brandName || 'SỢI STORE',
    });

    const sent = await sendTelegramApprovalMessage(payload.text, payload.replyMarkup, shopInfo);
    if (sent.sent && isFirestoreConnected() && verifiedReview) {
      void setCollectionDoc(
        'reviews',
        reviewId,
        {
          telegramChatId: sent.chatId,
          telegramMessageId: sent.messageId,
          productName: verifiedReview.productName || productName,
        },
        true,
      );
    }

    res.json({ ok: true, sent: sent.sent, warning: sent.warning });
  });

  return router;
}
