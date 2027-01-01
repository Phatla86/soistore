import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { GoogleGenAI } from '@google/genai';
import { Router, type Request, type Response } from 'express';
import type {
  CustomerNotificationEvent,
  Order,
  OrderEmailType,
  RealtimeEvent,
  RestockAlert,
  ShopInfo,
  SizeOption,
} from '../../src/types';
import { normalizePhoneForLookup } from '../../src/utils/commerce';
import { env, getIntegrationsConfig, resolvePublicStoreUrl } from '../config/env';
import {
  getPasscodeSource,
  MAX_PASSCODE_ATTEMPTS,
  normalizePortalRole,
  PASSCODE_LOCKOUT_MS,
  passcodeAttempts,
  persistStoredPasscodeRecord,
  signAdminGateToken,
  verifyAdminGateToken,
  verifyAdminRequest,
  verifyCustomerFirebaseToken,
  verifyOwnerFirebaseToken,
  verifyPasscodeCandidate,
  writeStoredPasscode,
} from '../middleware/authGuard';
import { logger } from '../middleware/logger';
import { uploadRateLimiter } from '../middleware/rateLimiter';
import {
  deleteCollectionDoc,
  ensureHydratedFromFirestore,
  getAuthoritativeShopInfo,
  getCollectionDoc,
  getCollectionDocs,
  getFirestoreOrderDoc,
  getStorageHealth,
  invalidateShopInfoCache,
  isFirestoreConnected,
  setCollectionDoc,
  updateFirestoreOrderFields,
} from '../repositories/firestoreRepository';
import { cleanupDemoHrData } from '../../serverHrWorkforce';
import { cleanupDemoExtensionsData } from '../../serverExtensions';
import {
  customerNotificationLogsStore,
  getOrderEmailLogs,
  guestOrdersStore,
  restockAlertsStore,
  saveCustomerNotifications,
  saveRestockAlerts,
} from '../repositories/orderRepository';
import {
  buildSoiStoreEmailHtml,
  dispatchCustomerNotification,
  getServerEmailConfig,
  isValidCustomerEmail,
  resolveDepartmentSender,
  resolveEmailDepartment,
  selectMatchingRestockAlertIds,
  sendRestockAlertEmail,
  sendTransactionalEmail,
} from '../services/emailService';
import { runDailyBirthdayCheck } from '../services/birthdayService';
import {
  getDailySummaryStatus,
  getVietnamClock,
  isValidReportEmail,
  resolveReportTriggerType,
  runDailySummaryReport,
  saveDailySummarySettings,
  verifyCronRequestSecret,
  verifyCronSecretHeader,
  type ReportSettingsPatch,
} from '../services/dailySummaryService';
import {
  getIsoWeekRangeInfo,
  getMonthRangeInfo,
  isLastDayOfMonthInVietnam,
  isSundayInVietnam,
  maybeRunDuePeriodReports,
  runPeriodReport,
  type PeriodReportRunResult,
  type PeriodReportScope,
} from '../services/periodReportService';
import {
  createOrderId,
  detectImageExtension,
  resolveOrderByIdOrPayload,
  triggerOrderStatusEmailIfNeeded,
} from '../services/orderService';
import {
  listInAppNotifications,
  markInAppNotificationsRead,
} from '../services/orderStateService';
import {
  buildOrderApprovalTelegramPayload,
  buildReturnApprovalTelegramPayload,
  dispatchShopAlert,
  sendTelegramApprovalMessage,
} from '../services/telegramService';
import type { EmailDepartment, EmailItemSummary, StoredPasscodeRecord } from '../types';

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ALLOWED_EMAIL_TYPES = new Set<OrderEmailType>([
  'order_confirmed',
  'shipping_waybill',
  'order_completed',
  'payment_qr_reminder',
  'return_approved',
  'return_rejected',
  'order_cancelled',
]);

export function createAdminRouter(params: {
  ai: GoogleGenAI;
  broadcast: (event: RealtimeEvent) => void;
  getActiveClientCount: () => number;
}): Router {
  const router = Router();
  const { ai, broadcast, getActiveClientCount } = params;

  router.get('/api/health', (_req, res) => {
    res.json({ ok: true, success: true, activeClients: getActiveClientCount(), timestamp: Date.now() });
  });

  router.get('/api/public-config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const googleDriveClientId = String(
      process.env.VITE_GOOGLE_DRIVE_CLIENT_ID ||
        process.env.GOOGLE_DRIVE_CLIENT_ID ||
        env.googleDriveClientId ||
        '',
    ).trim();
    res.json({
      googleDriveClientId,
      appUrl: env.appUrl,
    });
  });

  router.get('/api/config/integrations', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json(getIntegrationsConfig());
  });

  router.get('/api/notifications/in-app', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền truy cập.' });
      return;
    }
    const items = listInAppNotifications(60);
    const unreadCount = items.filter((item) => !item.read).length;
    res.json({ ok: true, items, unreadCount });
  });

  router.post('/api/notifications/in-app/read', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền truy cập.' });
      return;
    }
    const body = req.body as { ids?: unknown };
    const ids = Array.isArray(body.ids)
      ? body.ids.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      : undefined;
    const updatedCount = await markInAppNotificationsRead(ids);
    res.json({ ok: true, updatedCount });
  });

  router.get('/api/system/storage-health', async (req, res) => {
    await ensureHydratedFromFirestore();
    const health = getStorageHealth();
    const emailCfg = getServerEmailConfig();
    const shopInfo = await getAuthoritativeShopInfo();
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json({
      storageMode: health.storageMode,
      firestoreConnected: health.firestoreConnected,
      projectId: health.projectId,
      databaseId: health.databaseId,
      resendConfigured: emailCfg.resendConfigured,
      resendFrom: emailCfg.fromHeader,
      resendFromEmail: emailCfg.fromEmail,
      resendReplyTo: emailCfg.replyTo,
      emailDepartments: {
        orders: {
          label: emailCfg.departments.orders.label,
          fromHeader: emailCfg.departments.orders.fromHeader,
          fromEmail: emailCfg.departments.orders.fromEmail,
          replyTo: emailCfg.departments.orders.replyTo,
        },
        hr: {
          label: emailCfg.departments.hr.label,
          fromHeader: emailCfg.departments.hr.fromHeader,
          fromEmail: emailCfg.departments.hr.fromEmail,
          replyTo: emailCfg.departments.hr.replyTo,
        },
        kol: {
          label: emailCfg.departments.kol.label,
          fromHeader: emailCfg.departments.kol.fromHeader,
          fromEmail: emailCfg.departments.kol.fromEmail,
          replyTo: emailCfg.departments.kol.replyTo,
        },
      },
      emailConfigured: emailCfg.emailConfigured,
      emailProvider: emailCfg.emailProvider,
      activeTheme: shopInfo.defaultTheme || 'y2k',
      brandName: shopInfo.brandName || 'SỢI STORE',
      lastError: adminCheck.ok ? health.lastError : null,
    });
  });

  router.post('/api/system/refresh-theme-cache', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Chỉ quản trị viên mới được phép làm mới bộ nhớ đệm theme.' });
      return;
    }
    const body = (req.body || {}) as { shopInfo?: Partial<ShopInfo> };
    const refreshed =
      body.shopInfo && typeof body.shopInfo === 'object'
        ? invalidateShopInfoCache(body.shopInfo) || (await getAuthoritativeShopInfo(true))
        : (invalidateShopInfoCache(), await getAuthoritativeShopInfo(true));
    res.json({
      ok: true,
      success: true,
      activeTheme: refreshed.defaultTheme || 'y2k',
      brandName: refreshed.brandName || 'SỢI STORE',
      allowCustomerThemeSwitch: refreshed.allowCustomerThemeSwitch !== false,
    });
  });

  router.get('/api/admin/passcode/status', (req, res) => {
    const source = getPasscodeSource();
    const configured = source !== 'none';
    const unlocked = configured ? verifyAdminGateToken(req.headers['x-admin-gate-token']) : false;
    res.json({ configured, source, unlocked });
  });

  router.post('/api/admin/passcode/verify', (req, res) => {
    const source = getPasscodeSource();
    if (source === 'none') {
      res.status(409).json({ success: false, data: null, error: 'Chưa thiết lập mật khẩu riêng cho cổng quản lý.' });
      return;
    }
    const ip = (
      req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown'
    ).slice(0, 64);
    const now = Date.now();
    const state = passcodeAttempts.get(ip);
    if (state && state.lockedUntil > now) {
      const minutesLeft = Math.max(1, Math.ceil((state.lockedUntil - now) / 60000));
      res.status(429).json({ success: false, data: null, error: `Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ${minutesLeft} phút.` });
      return;
    }

    const body = req.body as { passcode?: unknown };
    const candidate = typeof body.passcode === 'string' ? body.passcode : '';
    if (!verifyPasscodeCandidate(candidate)) {
      const nextCount = (state && state.lockedUntil <= now ? 0 : state?.count || 0) + 1;
      if (nextCount >= MAX_PASSCODE_ATTEMPTS) {
        passcodeAttempts.set(ip, { count: nextCount, lockedUntil: now + PASSCODE_LOCKOUT_MS });
        res.status(429).json({ success: false, data: null, error: 'Nhập sai 5 lần liên tiếp. Cổng quản lý tạm khóa 10 phút để bảo mật.' });
      } else {
        passcodeAttempts.set(ip, { count: nextCount, lockedUntil: 0 });
        res.status(401).json({ success: false, data: null, error: `Mật khẩu không chính xác. Còn ${MAX_PASSCODE_ATTEMPTS - nextCount} lần thử.` });
      }
      return;
    }

    passcodeAttempts.delete(ip);
    const { token, expiresAt } = signAdminGateToken();
    res.json({ ok: true, gateToken: token, expiresAt });
  });

  router.post('/api/admin/passcode/set', async (req, res) => {
    const ownerCheck = await verifyOwnerFirebaseToken(req.headers.authorization);
    if (!ownerCheck.ok || !ownerCheck.email) {
      res.status(403).json({ success: false, data: null, error: ownerCheck.error || 'Không có quyền thực hiện.' });
      return;
    }
    const source = getPasscodeSource();
    if (source === 'env') {
      res.status(400).json({ success: false, data: null, error: 'Mật khẩu hiện đang quản lý qua biến môi trường ADMIN_PORTAL_PASSCODE.' });
      return;
    }
    const body = req.body as { currentPasscode?: unknown; newPasscode?: unknown };
    const newPasscode = typeof body.newPasscode === 'string' ? body.newPasscode.trim() : '';
    if (newPasscode.length < 6 || newPasscode.length > 64) {
      res.status(400).json({ success: false, data: null, error: 'Mật khẩu cổng quản lý phải từ 6 đến 64 ký tự.' });
      return;
    }
    if (source === 'custom') {
      const currentPasscode = typeof body.currentPasscode === 'string' ? body.currentPasscode : '';
      const hasValidSession = verifyAdminGateToken(req.headers['x-admin-gate-token']);
      if (!hasValidSession && !verifyPasscodeCandidate(currentPasscode)) {
        res.status(401).json({ success: false, data: null, error: 'Vui lòng nhập đúng mật khẩu hiện tại hoặc mở khóa phiên quản trị trước khi đổi.' });
        return;
      }
    }
    const rec = writeStoredPasscode(newPasscode, ownerCheck.email);
    const { token, expiresAt } = signAdminGateToken();
    res.json({
      ok: true,
      gateToken: token,
      expiresAt,
      backup: {
        salt: rec.salt,
        hash: rec.hash,
        updatedAtMs: rec.updatedAt,
        updatedByEmail: rec.updatedByEmail,
      },
    });
  });

  router.post('/api/admin/passcode/restore', async (req, res) => {
    const ownerCheck = await verifyOwnerFirebaseToken(req.headers.authorization);
    if (!ownerCheck.ok || !ownerCheck.email) {
      res.status(403).json({ success: false, data: null, error: ownerCheck.error || 'Không có quyền thực hiện.' });
      return;
    }
    const source = getPasscodeSource();
    if (source !== 'none') {
      res.json({ ok: true, restored: false, source });
      return;
    }
    const body = req.body as {
      salt?: unknown;
      hash?: unknown;
      updatedAtMs?: unknown;
      updatedByEmail?: unknown;
    };
    const salt = typeof body.salt === 'string' ? body.salt.trim() : '';
    const hash = typeof body.hash === 'string' ? body.hash.trim() : '';
    const updatedAtMs = Number(body.updatedAtMs);
    const updatedByEmail = typeof body.updatedByEmail === 'string' ? body.updatedByEmail.trim() : ownerCheck.email;
    if (!/^[a-fA-F0-9]{16,64}$/.test(salt) || !/^[a-fA-F0-9]{64,200}$/.test(hash)) {
      res.status(400).json({ success: false, data: null, error: 'Dữ liệu khôi phục mật khẩu cổng quản trị không hợp lệ.' });
      return;
    }
    const record: StoredPasscodeRecord = {
      salt,
      hash,
      updatedAt: Number.isFinite(updatedAtMs) && updatedAtMs > 0 ? updatedAtMs : Date.now(),
      updatedByEmail: updatedByEmail || ownerCheck.email,
    };
    await persistStoredPasscodeRecord(record);
    const { token, expiresAt } = signAdminGateToken();
    res.json({ ok: true, restored: true, gateToken: token, expiresAt });
  });

  router.get('/api/media/config', (_req, res) => {
    const validCloudName = /^[a-zA-Z0-9_-]{2,80}$/.test(env.cloudinaryCloudName);
    const cloudinaryEnabled = Boolean(validCloudName && env.cloudinaryUploadPreset.length > 0);
    res.json({
      cloudinaryEnabled,
      cloudName: cloudinaryEnabled ? env.cloudinaryCloudName : null,
      uploadPreset: cloudinaryEnabled ? env.cloudinaryUploadPreset : null,
    });
  });

  router.get('/api/media/drive-proxy', async (req, res) => {
    const fileId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!/^[a-zA-Z0-9_-]{10,120}$/.test(fileId)) {
      res.status(400).json({ success: false, data: null, error: 'Mã ảnh Google Drive không hợp lệ.' });
      return;
    }
    const candidates = [
      `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w1600`,
      `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1600`,
    ];
    for (const targetUrl of candidates) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const upstream = await fetch(targetUrl, {
          signal: controller.signal,
          redirect: 'follow',
          headers: { Accept: 'image/*' },
        });
        const rawCt = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        const allowedRasterTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
        if (upstream.ok && allowedRasterTypes.has(rawCt)) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.length > 0 && buf.length <= 10 * 1024 * 1024) {
            res.setHeader('Content-Type', rawCt === 'image/jpg' ? 'image/jpeg' : rawCt);
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            res.send(buf);
            return;
          }
        }
      } catch {
        // Try next candidate
      } finally {
        clearTimeout(timer);
      }
    }
    res.status(404).json({ success: false, data: null, error: 'Không thể tải ảnh từ Google Drive.' });
  });

  router.post('/api/uploads', uploadRateLimiter, (req, res) => {
    const body = req.body as { dataUrl?: unknown };
    if (typeof body.dataUrl !== 'string') {
      res.status(400).json({ success: false, data: null, error: 'Thiếu dữ liệu ảnh tải lên.' });
      return;
    }
    const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl.trim());
    if (!match) {
      res.status(400).json({ success: false, data: null, error: 'Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.' });
      return;
    }
    let buffer: Buffer;
    try {
      buffer = Buffer.from(match[2], 'base64');
    } catch {
      res.status(400).json({ success: false, data: null, error: 'Dữ liệu ảnh không hợp lệ.' });
      return;
    }
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      res.status(400).json({ success: false, data: null, error: 'Dung lượng ảnh tối đa là 4MB.' });
      return;
    }
    const ext = detectImageExtension(buffer);
    if (!ext) {
      res.status(400).json({ success: false, data: null, error: 'Tệp tải lên không phải ảnh JPG, PNG hoặc WebP hợp lệ.' });
      return;
    }
    const filename = `tee-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const targetPath = path.resolve(env.uploadsDir, filename);
    if (!targetPath.startsWith(env.uploadsDir + path.sep)) {
      res.status(400).json({ success: false, data: null, error: 'Đường dẫn lưu tệp không hợp lệ.' });
      return;
    }
    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({ url: `/uploads/${filename}`, size: buffer.length });
  });

  router.post('/api/notifications/order', async (req, res) => {
    const body = req.body as {
      kind?: unknown;
      orderId?: unknown;
      requestId?: unknown;
      orderCode?: unknown;
      customerName?: unknown;
      customerPhone?: unknown;
      customerEmail?: unknown;
      shippingAddress?: unknown;
      itemsSummary?: unknown;
      total?: unknown;
      paymentMethod?: unknown;
      paymentStatus?: unknown;
      carrier?: unknown;
      attributionLabel?: unknown;
      reason?: unknown;
      returnType?: unknown;
      requestedSize?: unknown;
    };
    const shopInfo = await getAuthoritativeShopInfo();
    const kind =
      body.kind === 'payment_paid'
        ? 'payment_paid'
        : body.kind === 'return_request'
          ? 'return_request'
          : 'new_order';
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim().slice(0, 80) : '';
    const requestId = typeof body.requestId === 'string' ? body.requestId.trim().slice(0, 80) : '';
    const orderCode = typeof body.orderCode === 'string' ? body.orderCode.slice(0, 32) : '';
    const customerName = typeof body.customerName === 'string' ? body.customerName.slice(0, 80) : 'Khách hàng';
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.slice(0, 20) : '';
    const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim().slice(0, 120) : '';
    const shippingAddress = typeof body.shippingAddress === 'string' ? body.shippingAddress.trim().slice(0, 200) : '';
    const itemsSummary = typeof body.itemsSummary === 'string' ? body.itemsSummary.trim().slice(0, 200) : '';
    const total = Number(body.total || 0);

    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    const customerCheck = adminCheck.ok
      ? { ok: false as const }
      : await verifyCustomerFirebaseToken(req.headers.authorization);

    if (kind === 'new_order' && orderId) {
      let existingOrder: Order | null = null;
      if (isFirestoreConnected()) {
        existingOrder = await getFirestoreOrderDoc(orderId);
      }
      if (!existingOrder) {
        const guestMatch = guestOrdersStore.find(
          (g) => g.order.id === orderId || (orderCode && g.order.orderCode.toUpperCase() === orderCode.toUpperCase()),
        );
        existingOrder = guestMatch?.order || null;
      }

      if (isFirestoreConnected() && !existingOrder && !adminCheck.ok) {
        res.status(404).json({ ok: false, error: 'Không tìm thấy đơn hàng hợp lệ để gửi thông báo.' });
        return;
      }

      if (existingOrder && !adminCheck.ok) {
        const isOwnerUid = Boolean(customerCheck.ok && customerCheck.uid && existingOrder.userId === customerCheck.uid);
        const matchesGuestContact = Boolean(
          orderCode &&
            existingOrder.orderCode.toUpperCase() === orderCode.toUpperCase() &&
            customerPhone &&
            normalizePhoneForLookup(existingOrder.customerPhone) === normalizePhoneForLookup(customerPhone),
        );
        if (!isOwnerUid && !matchesGuestContact) {
          res.status(403).json({ ok: false, error: 'Không có quyền gửi thông báo cho đơn hàng này.' });
          return;
        }
      }

      const authOrder = existingOrder;
      const payload = buildOrderApprovalTelegramPayload({
        orderId: authOrder?.id || orderId,
        orderCode: authOrder?.orderCode || orderCode || orderId,
        customerName: authOrder?.customerName || customerName,
        customerPhone: authOrder?.customerPhone || customerPhone,
        customerEmail: authOrder?.customerEmail || customerEmail || undefined,
        total: authOrder ? authOrder.total : total,
        paymentMethod: authOrder?.paymentMethod || (typeof body.paymentMethod === 'string' ? body.paymentMethod : 'cod'),
        paymentStatus: authOrder?.paymentStatus || (typeof body.paymentStatus === 'string' ? body.paymentStatus : 'unpaid'),
        itemsSummary: itemsSummary || undefined,
        shippingAddress: authOrder?.shippingAddress || shippingAddress || undefined,
        brandName: shopInfo.brandName || 'SỢI STORE',
      });
      const sent = await sendTelegramApprovalMessage(payload.text, payload.replyMarkup, shopInfo);
      if (sent.sent) {
        if (authOrder) {
          void updateFirestoreOrderFields(authOrder.id || orderId, {
            telegramChatId: sent.chatId,
            telegramMessageId: sent.messageId,
          });
        }
        res.json({ ok: true, sentTelegram: true, sentWebhook: false });
        return;
      }
    }

    if (kind === 'return_request' && requestId) {
      const existingRma = isFirestoreConnected()
        ? await getCollectionDoc<{ id?: string; userId?: string; orderCode?: string; customerPhone?: string }>(
            'returnRequests',
            requestId,
          )
        : null;
      if (isFirestoreConnected() && !existingRma && !adminCheck.ok) {
        res.status(404).json({ ok: false, error: 'Không tìm thấy yêu cầu đổi/trả hợp lệ.' });
        return;
      }
      if (existingRma && !adminCheck.ok) {
        const isOwnerUid = Boolean(customerCheck.ok && customerCheck.uid && existingRma.userId === customerCheck.uid);
        const matchesPhone = Boolean(
          customerPhone &&
            existingRma.customerPhone &&
            normalizePhoneForLookup(existingRma.customerPhone) === normalizePhoneForLookup(customerPhone),
        );
        if (!isOwnerUid && !matchesPhone) {
          res.status(403).json({ ok: false, error: 'Không có quyền gửi thông báo cho yêu cầu đổi/trả này.' });
          return;
        }
      }

      const payload = buildReturnApprovalTelegramPayload({
        id: requestId,
        orderCode: existingRma?.orderCode || orderCode || requestId,
        customerName,
        customerPhone: existingRma?.customerPhone || customerPhone,
        type: body.returnType === 'return' ? 'return' : 'exchange',
        requestedSize: typeof body.requestedSize === 'string' ? body.requestedSize.trim().slice(0, 16) : undefined,
        itemSummary: itemsSummary || undefined,
        reason: typeof body.reason === 'string' ? body.reason.trim().slice(0, 240) : 'Yêu cầu đổi/trả',
        brandName: shopInfo.brandName || 'SỢI STORE',
      });
      const sent = await sendTelegramApprovalMessage(payload.text, payload.replyMarkup, shopInfo);
      if (sent.sent) {
        if (existingRma) {
          void setCollectionDoc('returnRequests', requestId, {
            telegramChatId: sent.chatId,
            telegramMessageId: sent.messageId,
          }, true);
        }
        res.json({ ok: true, sentTelegram: true, sentWebhook: false });
        return;
      }
    }

    if (!adminCheck.ok && !customerCheck.ok && !orderId && !requestId) {
      res.status(401).json({ ok: false, error: 'Yêu cầu xác thực để gửi thông báo đơn hàng.' });
      return;
    }

    const title =
      kind === 'return_request'
        ? `Yêu cầu đổi/trả mới: ${orderCode}`
        : kind === 'payment_paid'
          ? `Đã nhận chuyển khoản: ${orderCode}`
          : `Đơn hàng mới: ${orderCode}`;
    const lines = [
      `Khách: ${customerName} (${customerPhone})`,
      total > 0 ? `Giá trị: ${Math.round(total).toLocaleString('vi-VN')}đ` : '',
      typeof body.paymentMethod === 'string' ? `Thanh toán: ${body.paymentMethod.toUpperCase()}` : '',
      typeof body.carrier === 'string' && body.carrier ? `Vận chuyển: ${body.carrier.toUpperCase()}` : '',
      typeof body.attributionLabel === 'string' && body.attributionLabel ? `Nguồn: ${body.attributionLabel}` : '',
      typeof body.reason === 'string' && body.reason ? `Lý do: ${body.reason.slice(0, 160)}` : '',
    ];
    const result = await dispatchShopAlert(shopInfo, kind, title, lines);
    res.json({ ok: true, ...result });
  });

  router.post('/api/notifications/test', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Chỉ quản trị viên mới được phép gửi tin nhắn thử.' });
      return;
    }
    const body = req.body as { telegramChatId?: unknown };
    const shopInfo = await getAuthoritativeShopInfo();
    const overrideInfo: ShopInfo = {
      ...shopInfo,
      ...(typeof body.telegramChatId === 'string' ? { telegramChatId: body.telegramChatId.trim().slice(0, 64) } : {}),
    };
    const result = await dispatchShopAlert(
      overrideInfo,
      'test',
      'Kiểm tra kết nối thông báo đơn hàng thành công',
      [`Gửi bởi: ${adminCheck.email}`, `Thời gian: ${new Date().toLocaleString('vi-VN')}`],
    );
    res.json({ ok: true, ...result });
  });

  const handleTestEmail = async (req: { headers: Record<string, unknown>; body: unknown }, res: { status: (code: number) => { json: (data: unknown) => void }; json: (data: unknown) => void }) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ ok: false, success: false, error: adminCheck.error || 'Chỉ quản trị viên mới được phép gửi email thử.' });
      return;
    }
    const body = (req.body || {}) as {
      to?: unknown;
      toEmail?: unknown;
      department?: unknown;
      fromDepartment?: unknown;
      senderEmail?: unknown;
    };
    const departmentRaw =
      (typeof body.department === 'string' && body.department) ||
      (typeof body.fromDepartment === 'string' && body.fromDepartment) ||
      (typeof body.senderEmail === 'string' && body.senderEmail) ||
      'orders';
    const department: EmailDepartment = resolveEmailDepartment(departmentRaw);
    const deptSender = resolveDepartmentSender(department);
    const shopInfo = await getAuthoritativeShopInfo();
    const candidate =
      (typeof body.to === 'string' && body.to.trim()) ||
      (typeof body.toEmail === 'string' && body.toEmail.trim()) ||
      (adminCheck.email && adminCheck.email.includes('@') ? adminCheck.email : '') ||
      shopInfo.email ||
      '';
    const toEmail = candidate.trim().slice(0, 160);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      res.status(400).json({ ok: false, success: false, error: 'Vui lòng nhập địa chỉ email người nhận hợp lệ.' });
      return;
    }

    const emailCfg = getServerEmailConfig();
    if (!emailCfg.emailConfigured) {
      res.status(400).json({
        ok: false,
        sent: false,
        provider: 'none',
        providerLabel: 'Chưa cấu hình',
        department,
        from: deptSender.fromHeader,
        fromEmail: deptSender.fromEmail,
        replyTo: deptSender.replyTo,
        toEmail,
        error: 'Chưa cấu hình RESEND_API_KEY hoặc Gmail SMTP trên máy chủ.',
      });
      return;
    }

    const brandLabel = (shopInfo.brandName || 'SỢI STORE').replace(/[\r\n<>"]/g, '');
    const deptSubtitle =
      department === 'hr'
        ? 'Bộ phận Nhân sự & Phiếu lương · soistore.id.vn'
        : department === 'kol'
          ? 'Đối tác KOL / Affiliate · soistore.id.vn'
          : 'Đơn hàng & CSKH · soistore.id.vn';
    const subject = `[${brandLabel}] Kiểm tra Email ${deptSender.label} (${deptSender.fromEmail})`;
    const introText = `Email thử nghiệm gửi lúc ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} bởi ${adminCheck.email || 'Admin'}.\nBộ phận: ${deptSender.label}\nKênh gửi: ${emailCfg.providerLabel}\nNgười gửi (From): ${deptSender.fromHeader}\nTrả lời tới (Reply-To): ${deptSender.replyTo}`;
    const storeUrl = resolvePublicStoreUrl(env.appUrl);
    const ctaUrl =
      department === 'hr' ? `${storeUrl}/staff` : department === 'kol' ? `${storeUrl}/kol` : storeUrl;
    const ctaLabel =
      department === 'hr'
        ? 'Mở Cổng Nhân viên'
        : department === 'kol'
          ? 'Mở Cổng Đối tác KOL'
          : 'Truy cập SỢI STORE';
    const html = buildSoiStoreEmailHtml({
      shopInfo,
      badgeText: `Kiểm tra Email · ${deptSender.label}`,
      headerSubtitle: deptSubtitle,
      headline: subject,
      recipientName: adminCheck.email || 'Quản trị viên',
      introText,
      orderCode: department === 'orders' ? 'TEST-SOI' : undefined,
      paymentStatusLabel: `Kiểm tra (${emailCfg.providerLabel})`,
      total: department === 'orders' ? 299000 : undefined,
      items:
        department === 'orders'
          ? [
              {
                name: 'Áo Thun Heavyweight 280GSM (Mẫu thử)',
                color: 'Đen Obsidian',
                size: 'L',
                quantity: 1,
                price: 299000,
              },
            ]
          : undefined,
      ctaLabel,
      ctaUrl,
      appUrl: storeUrl,
    });

    const result = await sendTransactionalEmail({
      to: toEmail,
      subject,
      text: introText,
      html,
      brandName: brandLabel,
      department,
    });

    const fromFormatted = result.from || deptSender.fromHeader;
    if (!result.ok) {
      res.status(502).json({
        ok: false,
        sent: false,
        id: '',
        department,
        from: fromFormatted,
        replyTo: result.replyTo || deptSender.replyTo,
        provider: result.provider,
        providerLabel: result.providerLabel,
        fromEmail: result.fromEmail || deptSender.fromEmail,
        fromFallbackReason: result.fromFallbackReason,
        to: toEmail,
        toEmail,
        error: result.error || `Không thể gửi email qua ${result.providerLabel}.`,
      });
      return;
    }

    res.json({
      ok: true,
      success: true,
      sent: true,
      department,
      id: result.messageId || '',
      messageId: result.messageId || '',
      resendId: result.provider === 'resend' ? result.messageId || '' : '',
      from: fromFormatted,
      replyTo: result.replyTo || deptSender.replyTo,
      provider: result.provider,
      providerLabel: result.providerLabel,
      fromEmail: result.fromEmail || deptSender.fromEmail,
      fromFallbackReason: result.fromFallbackReason,
      to: toEmail,
      toEmail,
    });
  };

  router.post('/api/notifications/test-email', (req, res) => {
    void handleTestEmail(req, res);
  });

  router.post('/api/admin/test-email', (req, res) => {
    void handleTestEmail(req, res);
  });

  router.post('/api/notifications/daily-digest', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Chỉ quản trị viên mới được phép gửi báo cáo.' });
      return;
    }
    const body = req.body as { title?: unknown; lines?: unknown; kind?: unknown };
    const shopInfo = await getAuthoritativeShopInfo();
    const kind =
      body.kind === 'cod_risk'
        ? 'cod_risk'
        : body.kind === 'low_stock'
          ? 'low_stock'
          : 'daily_digest';
    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 140)
        : `Báo cáo nhanh ngày ${new Date().toLocaleDateString('vi-VN')}`;
    const lines = Array.isArray(body.lines)
      ? body.lines
          .filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
          .slice(0, 20)
          .map((l) => l.trim().slice(0, 220))
      : [];
    const result = await dispatchShopAlert(shopInfo, kind, title, lines);
    res.json({ ok: true, ...result });
  });

  // ── Daily / Weekly / Monthly Revenue Reports (Telegram + Resend Email) ──
  const buildStatusExtras = () => {
    const now = new Date();
    const emailCfg = getServerEmailConfig();
    return {
      emailConfigured: emailCfg.emailConfigured,
      emailProvider: emailCfg.emailProvider,
      currentWeekKey: getIsoWeekRangeInfo(now).key,
      currentMonthKey: getMonthRangeInfo(now).key,
      isSundayVN: isSundayInVietnam(now),
      isMonthEndVN: isLastDayOfMonthInVietnam(now),
    };
  };

  router.get('/api/admin/daily-summary/status', async (req, res) => {
    try {
      const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!adminCheck.ok) {
        res.status(403).json({ ok: false, error: adminCheck.error || 'Chỉ quản trị viên mới được xem trạng thái báo cáo cuối ngày.' });
        return;
      }
      const status = await getDailySummaryStatus();
      res.json({
        ...status,
        ...buildStatusExtras(),
        ok: true,
        dailyReportEnabled: status.enabled,
        dailyReportTime: '22:00',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể tải trạng thái báo cáo cuối ngày.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  router.post('/api/admin/daily-summary/settings', async (req, res) => {
    try {
      const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!adminCheck.ok) {
        res.status(403).json({ ok: false, error: adminCheck.error || 'Chỉ quản trị viên mới được thay đổi cấu hình báo cáo cuối ngày.' });
        return;
      }
      if (normalizePortalRole(adminCheck.roleTitle) !== 'owner') {
        res.status(403).json({ ok: false, error: 'Chỉ tài khoản Admin hoặc Chủ shop mới được thay đổi cấu hình báo cáo tự động.' });
        return;
      }
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        enabled?: unknown;
        dailyReportEnabled?: unknown;
        weeklyEnabled?: unknown;
        monthlyEnabled?: unknown;
        reportEmail?: unknown;
      };

      const patch: ReportSettingsPatch = {};

      if (body.dailyReportEnabled !== undefined || body.enabled !== undefined) {
        const rawEnabled =
          typeof body.dailyReportEnabled === 'boolean'
            ? body.dailyReportEnabled
            : typeof body.enabled === 'boolean'
              ? body.enabled
              : null;
        if (rawEnabled === null) {
          res.status(400).json({ ok: false, error: 'Giá trị dailyReportEnabled phải là true hoặc false.' });
          return;
        }
        patch.enabled = rawEnabled;
      }

      if (body.weeklyEnabled !== undefined) {
        if (typeof body.weeklyEnabled !== 'boolean') {
          res.status(400).json({ ok: false, error: 'Giá trị weeklyEnabled phải là true hoặc false.' });
          return;
        }
        patch.weeklyEnabled = body.weeklyEnabled;
      }

      if (body.monthlyEnabled !== undefined) {
        if (typeof body.monthlyEnabled !== 'boolean') {
          res.status(400).json({ ok: false, error: 'Giá trị monthlyEnabled phải là true hoặc false.' });
          return;
        }
        patch.monthlyEnabled = body.monthlyEnabled;
      }

      if (body.reportEmail !== undefined) {
        if (!isValidReportEmail(body.reportEmail)) {
          res.status(400).json({ ok: false, error: 'Địa chỉ email nhận báo cáo không hợp lệ.' });
          return;
        }
        patch.reportEmail = body.reportEmail.trim().toLowerCase();
      }

      if (Object.keys(patch).length === 0) {
        res.status(400).json({ ok: false, error: 'Giá trị dailyReportEnabled phải là true hoặc false.' });
        return;
      }

      const saved = await saveDailySummarySettings(patch);
      const status = await getDailySummaryStatus();
      res.json({
        ...status,
        ...buildStatusExtras(),
        ok: true,
        enabled: saved.enabled,
        dailyReportEnabled: saved.dailyReportEnabled,
        dailyReportTime: saved.dailyReportTime,
        weeklyEnabled: saved.weeklyEnabled,
        monthlyEnabled: saved.monthlyEnabled,
        reportEmail: saved.reportEmail,
        hour: saved.hour,
        minute: saved.minute,
        lastDailyReportDate: status.lastDailyReportDate,
        lastSentDate: status.lastSentDate,
        lastSentAt: status.lastSentAt,
        lastStatus: status.lastStatus,
        lastError: status.lastError,
        state: saved,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể lưu cấu hình báo cáo tự động.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  const summarizePeriodOutcome = (result?: PeriodReportRunResult) => {
    if (!result) return undefined;
    return {
      ok: result.ok,
      scope: result.scope,
      sent: result.sent,
      periodKey: result.periodKey,
      displayRange: result.displayRange,
      ...(result.skippedReason ? { skipped: result.skippedReason } : {}),
      ...(result.delivery ? { delivery: result.delivery } : {}),
      ...(result.warning ? { warning: result.warning } : {}),
    };
  };

  const resolveScopeParam = (raw: unknown): PeriodReportScope | 'daily' | null => {
    const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (clean === 'daily' || clean === 'weekly' || clean === 'monthly') return clean;
    return null;
  };

  const handleCronDailyReport = async (req: Request, res: Response): Promise<void> => {
    res.setHeader('Cache-Control', 'no-store');
    const authorized = verifyCronRequestSecret({
      querySecret: req.query.secret,
      queryKey: req.query.key,
      cronSecretHeader: req.headers['x-cron-secret'],
      authorizationHeader: req.headers.authorization,
    });
    if (!authorized) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }

    try {
      const bodyObj = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        force?: unknown;
        manual?: unknown;
        test?: unknown;
        scope?: unknown;
      };
      const triggerType = resolveReportTriggerType({
        queryTest: req.query.test,
        queryManual: req.query.manual,
        queryForce: req.query.force,
        bodyTest: bodyObj.test,
        bodyManual: bodyObj.manual,
        bodyForce: bodyObj.force,
      });
      const isManualRun = triggerType === 'manual';
      const rawScope = req.query.scope ?? bodyObj.scope;
      const hasExplicitScope =
        rawScope !== undefined && rawScope !== null && String(rawScope).trim() !== '';
      const requestedScope = resolveScopeParam(rawScope);
      if (hasExplicitScope && !requestedScope) {
        res.status(400).json({ ok: false, error: 'Tham số scope phải là daily, weekly hoặc monthly.' });
        return;
      }
      const vnDate = getVietnamClock().todayVN;

      if (requestedScope === 'weekly' || requestedScope === 'monthly') {
        const result = await runPeriodReport({
          scope: requestedScope,
          trigger: isManualRun ? 'manual' : 'cron',
          triggerType,
          actor: isManualRun
            ? `Manual Test (/api/cron/daily-report?scope=${requestedScope})`
            : `Cloud Scheduler (/api/cron/daily-report?scope=${requestedScope})`,
          force: isManualRun,
          requireScheduleMatch: false,
        });
        const channels = result.delivery
          ? { telegram: result.delivery.telegram, email: result.delivery.email }
          : undefined;
        if (result.skipped) {
          res.status(200).json({
            ok: true,
            scope: requestedScope,
            sent: false,
            skipped: true,
            reason: result.skippedReason || result.reason || 'already_sent_scheduled',
            vnDate,
            triggerType,
            periodKey: result.periodKey,
            displayRange: result.displayRange,
            ...(channels ? { channels } : {}),
          });
          return;
        }
        res.status(result.sent ? 200 : 500).json({
          ok: result.ok,
          scope: requestedScope,
          sent: result.sent,
          skipped: false,
          reason: result.reason || (result.sent ? 'delivered' : 'all_channels_failed'),
          vnDate,
          triggerType,
          periodKey: result.periodKey,
          displayRange: result.displayRange,
          ...(channels ? { channels } : {}),
          ...(result.delivery ? { delivery: result.delivery } : {}),
          ...(result.warning ? { warning: result.warning } : {}),
        });
        return;
      }

      const runDuePeriodsIfScheduled = async () => {
        if (requestedScope === 'daily' || isManualRun) return undefined;
        try {
          const periodResults = await maybeRunDuePeriodReports({
            trigger: 'cron',
            actor: 'Cloud Scheduler (/api/cron/daily-report)',
          });
          const weekly = summarizePeriodOutcome(periodResults.weekly);
          const monthly = summarizePeriodOutcome(periodResults.monthly);
          if (!weekly && !monthly) return undefined;
          return { ...(weekly ? { weekly } : {}), ...(monthly ? { monthly } : {}) };
        } catch {
          return undefined;
        }
      };

      const [outcome, periodReports] = await Promise.all([
        runDailySummaryReport({
          trigger: isManualRun ? 'manual' : 'cron',
          triggerType,
          actor: isManualRun
            ? 'Manual Test (/api/cron/daily-report)'
            : 'Cloud Scheduler (/api/cron/daily-report)',
          force: isManualRun,
        }),
        runDuePeriodsIfScheduled(),
      ]);

      const extra = periodReports ? { periodReports } : {};
      if (outcome.skipped) {
        res.status(200).json({
          ok: true,
          sent: false,
          skipped: true,
          reason: outcome.skippedReason || outcome.reason,
          vnDate: outcome.vnDate,
          date: outcome.vnDate,
          triggerType: outcome.triggerType,
          channels: outcome.channels,
          ...extra,
        });
        return;
      }
      if (outcome.sent) {
        res.status(200).json({
          ok: true,
          sent: true,
          skipped: false,
          reason: outcome.reason,
          vnDate: outcome.vnDate,
          date: outcome.vnDate,
          triggerType: outcome.triggerType,
          channels: outcome.channels,
          ...(outcome.warning ? { warning: outcome.warning } : {}),
          ...extra,
        });
        return;
      }
      res.status(500).json({
        ok: false,
        sent: false,
        skipped: false,
        reason: outcome.reason,
        vnDate: outcome.vnDate,
        date: outcome.vnDate,
        triggerType: outcome.triggerType,
        channels: outcome.channels,
        error: outcome.warning || outcome.reason || 'Daily report delivery failed',
        ...extra,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Internal error running daily report';
      res.status(500).json({ ok: false, sent: false, skipped: false, error: message });
    }
  };

  router.get('/api/cron/daily-report', (req, res) => {
    void handleCronDailyReport(req, res);
  });

  router.post('/api/cron/daily-report', (req, res) => {
    void handleCronDailyReport(req, res);
  });

  router.post('/api/cron/daily-summary', async (req, res) => {
    try {
      const cronAuthorized = verifyCronRequestSecret({
        querySecret: req.query.secret,
        queryKey: req.query.key,
        cronSecretHeader: req.headers['x-cron-secret'],
        authorizationHeader: req.headers.authorization,
        configuredSecret: env.cronSecret || undefined,
      });
      let actor = 'Cloud Scheduler / Cron';
      let trigger: 'cron' | 'manual' = 'cron';

      if (!cronAuthorized) {
        const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
        if (!adminCheck.ok) {
          res.status(403).json({
            ok: false,
            error: 'Yêu cầu xác thực quản trị viên hoặc mã CRON_SECRET hợp lệ.',
          });
          return;
        }
        actor = adminCheck.email || 'Quản trị viên';
        trigger = 'manual';
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        force?: unknown;
        manual?: unknown;
        test?: unknown;
        scope?: unknown;
      };
      const triggerType = resolveReportTriggerType({
        trigger,
        queryTest: req.query.test,
        queryManual: req.query.manual,
        queryForce: req.query.force,
        bodyTest: body.test,
        bodyManual: body.manual,
        bodyForce: body.force,
      });
      const force = triggerType === 'manual';
      const scope = resolveScopeParam(body.scope);

      if (scope === 'weekly' || scope === 'monthly') {
        const outcome = await runPeriodReport({
          scope,
          trigger: force ? 'manual' : trigger,
          triggerType,
          actor,
          force,
          requireScheduleMatch: false,
        });
        const statusCode = outcome.sent || outcome.skipped ? 200 : 502;
        res.status(statusCode).json(outcome);
        return;
      }

      const outcome = await runDailySummaryReport({
        trigger: force ? 'manual' : trigger,
        triggerType,
        actor,
        force,
      });
      const statusCode = outcome.sent || outcome.skipped ? 200 : 502;
      res.status(statusCode).json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Lỗi hệ thống khi gửi báo cáo cuối ngày.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  router.post('/api/admin/reports/send', async (req, res) => {
    try {
      const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!adminCheck.ok) {
        res.status(403).json({ ok: false, error: adminCheck.error || 'Chỉ quản trị viên mới được phép gửi báo cáo.' });
        return;
      }
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        scope?: unknown;
        force?: unknown;
      };
      const scope = resolveScopeParam(body.scope);
      if (!scope) {
        res.status(400).json({ ok: false, error: 'Tham số scope phải là daily, weekly hoặc monthly.' });
        return;
      }
      const actor = adminCheck.email || 'Quản trị viên';

      if (scope === 'daily') {
        const outcome = await runDailySummaryReport({
          trigger: 'manual',
          triggerType: 'manual',
          actor,
          force: true,
        });
        res.status(outcome.sent || outcome.skipped ? 200 : 502).json({
          ...outcome,
          scope: 'daily',
        });
        return;
      }

      const outcome = await runPeriodReport({
        scope,
        trigger: 'manual',
        triggerType: 'manual',
        actor,
        force: true,
        requireScheduleMatch: false,
      });
      res.status(outcome.sent || outcome.skipped ? 200 : 502).json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Lỗi hệ thống khi gửi báo cáo.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  router.get('/api/admin/orders/:orderId/email-logs', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền xem lịch sử email.' });
      return;
    }
    const emailLogs = await getOrderEmailLogs(req.params.orderId);
    res.json({ ok: true, success: true, data: { emailLogs }, emailLogs });
  });

  router.post('/api/admin/orders/:orderId/send-email', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền gửi email đơn hàng.' });
      return;
    }
    const body = (req.body || {}) as {
      type?: unknown;
      force?: unknown;
      adminNote?: unknown;
      requestedSize?: unknown;
      returnType?: unknown;
      cancelReason?: unknown;
      order?: Partial<Order>;
    };

    const emailType = typeof body.type === 'string' && ALLOWED_EMAIL_TYPES.has(body.type as OrderEmailType)
      ? (body.type as OrderEmailType)
      : null;
    if (!emailType) {
      res.status(400).json({ success: false, data: null, error: 'Loại email đơn hàng không hợp lệ.' });
      return;
    }

    const order = await resolveOrderByIdOrPayload(req.params.orderId, body.order);
    if (!order) {
      res.status(404).json({ success: false, data: null, error: 'Không tìm thấy đơn hàng để gửi email.' });
      return;
    }

    const result = await triggerOrderStatusEmailIfNeeded(order, emailType, {
      force: body.force === true,
      adminNote: typeof body.adminNote === 'string' ? body.adminNote.trim().slice(0, 300) : undefined,
      requestedSize: typeof body.requestedSize === 'string' ? body.requestedSize.trim().slice(0, 16) : undefined,
      returnType: body.returnType === 'return' ? 'return' : body.returnType === 'exchange' ? 'exchange' : undefined,
      cancelReason: typeof body.cancelReason === 'string' ? body.cancelReason.trim().slice(0, 200) : undefined,
    });

    res.json({
      ok: result.sent || result.skippedDuplicate,
      success: result.sent || result.skippedDuplicate,
      data: {
        sent: result.sent,
        skippedDuplicate: result.skippedDuplicate,
        log: result.log,
        emailLogs: result.emailLogs,
      },
      sent: result.sent,
      skippedDuplicate: result.skippedDuplicate,
      log: result.log,
      emailLogs: result.emailLogs,
      ...(result.error ? { error: result.error } : {}),
    });
  });

  router.post('/api/restock-alerts', (req, res) => {
    const body = req.body as {
      productId?: unknown;
      productName?: unknown;
      color?: unknown;
      size?: unknown;
      customerPhone?: unknown;
      customerEmail?: unknown;
      channel?: unknown;
    };

    const productId = typeof body.productId === 'string' ? body.productId.trim().slice(0, 64) : '';
    const productName = typeof body.productName === 'string' ? body.productName.trim().slice(0, 120) : '';
    const color = typeof body.color === 'string' ? body.color.trim().slice(0, 40) : 'Mặc định';
    const size = (['S', 'M', 'L', 'XL', 'XXL'].includes(String(body.size)) ? String(body.size) : 'M') as SizeOption;
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.replace(/\s+/g, '').slice(0, 20) : '';
    const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim().slice(0, 160) : '';

    if (!productId || !productName) {
      res.status(400).json({ success: false, data: null, error: 'Thiếu thông tin sản phẩm đăng ký báo hàng.' });
      return;
    }
    const validPhone = /^(0|\+84)[0-9]{8,10}$/.test(customerPhone);
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail);
    if (!validPhone && !validEmail) {
      res.status(400).json({ success: false, data: null, error: 'Vui lòng nhập số điện thoại hoặc email hợp lệ để nhận thông báo.' });
      return;
    }

    const existing = restockAlertsStore.find(
      (a) =>
        a.status === 'waiting' &&
        a.productId === productId &&
        a.size === size &&
        a.color === color &&
        ((validPhone && normalizePhoneForLookup(a.customerPhone) === normalizePhoneForLookup(customerPhone)) ||
          (validEmail && a.customerEmail.toLowerCase() === customerEmail.toLowerCase())),
    );
    if (existing) {
      res.json({ alert: existing, duplicate: true });
      return;
    }

    const channel =
      body.channel === 'email' || body.channel === 'zalo_zns' || body.channel === 'both'
        ? body.channel
        : validPhone && validEmail
          ? 'both'
          : validEmail
            ? 'email'
            : 'zalo_zns';

    const alert: RestockAlert = {
      id: createOrderId('rst'),
      productId,
      productName,
      color,
      size,
      customerPhone: validPhone ? customerPhone : '',
      customerEmail: validEmail ? customerEmail : '',
      channel,
      status: 'waiting',
      createdAt: new Date().toISOString(),
    };
    restockAlertsStore.unshift(alert);
    saveRestockAlerts();
    broadcast({
      type: 'restock:updated',
      payload: { productId, productName, size, waitingCount: restockAlertsStore.filter((a) => a.status === 'waiting').length },
      timestamp: Date.now(),
    });
    res.status(201).json({ alert });
  });

  router.get('/api/restock-alerts', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền truy cập.' });
      return;
    }
    res.json({ items: restockAlertsStore });
  });

  const inFlightRestockAlertIds = new Set<string>();

  router.post('/api/restock-alerts/notify', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền gửi thông báo.' });
      return;
    }

    const body = req.body as {
      alertId?: unknown;
      productId?: unknown;
      size?: unknown;
      color?: unknown;
      variants?: unknown;
      allWaiting?: unknown;
      productImageUrl?: unknown;
      productPrice?: unknown;
      productMap?: Record<string, { imageUrl?: string; price?: number }>;
    };

    const shopInfo = await getAuthoritativeShopInfo();
    const targetIds = selectMatchingRestockAlertIds(restockAlertsStore, body);

    let notifiedCount = 0;
    let emailedCount = 0;
    let skippedDuplicateCount = 0;
    const errors: string[] = [];
    const nowIso = new Date().toISOString();
    const batchEmailKeys = new Map<string, boolean>();

    for (const alert of restockAlertsStore) {
      if (!targetIds.has(alert.id)) continue;
      if (inFlightRestockAlertIds.has(alert.id)) {
        skippedDuplicateCount += 1;
        continue;
      }
      // For bulk/auto triggers, skip alerts that transitioned to notified while awaiting earlier sends
      if (!(typeof body.alertId === 'string' && body.alertId.trim()) && alert.status === 'notified') {
        skippedDuplicateCount += 1;
        continue;
      }

      inFlightRestockAlertIds.add(alert.id);
      try {
        const metaFromMap =
          body.productMap && typeof body.productMap === 'object' ? body.productMap[alert.productId] : undefined;
        const imageUrl =
          typeof body.productImageUrl === 'string' && body.productImageUrl.trim()
            ? body.productImageUrl.trim()
            : typeof metaFromMap?.imageUrl === 'string'
              ? metaFromMap.imageUrl
              : undefined;
        const price =
          typeof body.productPrice === 'number' && Number.isFinite(body.productPrice)
            ? body.productPrice
            : typeof metaFromMap?.price === 'number'
              ? metaFromMap.price
              : undefined;

        let shouldMarkNotified = false;

        if (isValidCustomerEmail(alert.customerEmail)) {
          const dedupeKey = `${alert.customerEmail.trim().toLowerCase()}|${alert.productId}|${(alert.color || '').trim().toLowerCase()}|${(alert.size || '').trim().toLowerCase()}`;
          if (batchEmailKeys.has(dedupeKey)) {
            skippedDuplicateCount += 1;
            shouldMarkNotified = batchEmailKeys.get(dedupeKey) === true;
          } else {
            const resEmail = await sendRestockAlertEmail({
              shopInfo,
              productId: alert.productId,
              productName: alert.productName,
              color: alert.color,
              size: alert.size,
              price,
              imageUrl,
              customerEmail: alert.customerEmail,
              customerPhone: alert.customerPhone,
            });
            if (resEmail.sent) {
              emailedCount += 1;
              shouldMarkNotified = true;
            } else if (resEmail.provider === 'none') {
              // Unconfigured SMTP/Resend environment: keep recorded-mode behavior without blocking workflow
              shouldMarkNotified = true;
              if (resEmail.error) errors.push(`${alert.customerEmail}: ${resEmail.error}`);
            } else {
              // Live provider configured but delivery failed: keep status 'waiting' so admin can retry
              shouldMarkNotified = false;
              if (resEmail.error) errors.push(`${alert.customerEmail}: ${resEmail.error}`);
            }
            batchEmailKeys.set(dedupeKey, shouldMarkNotified);
          }
        } else {
          await dispatchCustomerNotification({
            shopInfo,
            event: 'back_in_stock',
            recipientPhone: alert.customerPhone,
            recipientEmail: alert.customerEmail,
            recipientName: 'Khách đăng ký báo có hàng',
            productName: `${alert.productName} (${alert.color} · ${alert.size})`,
            subject: `[${shopInfo.brandName}] ${alert.productName} size ${alert.size} đã về hàng!`,
            message: `Mẫu ${alert.productName} màu ${alert.color} size ${alert.size} bạn chờ đã về kho.`,
          });
          shouldMarkNotified = true;
        }

        if (shouldMarkNotified) {
          alert.status = 'notified';
          alert.notifiedAt = nowIso;
          notifiedCount += 1;
        }
      } finally {
        inFlightRestockAlertIds.delete(alert.id);
      }
    }

    saveRestockAlerts();
    if (notifiedCount > 0) {
      broadcast({ type: 'restock:notified', payload: { notifiedCount, emailedCount }, timestamp: Date.now() });
    }
    res.json({
      ok: true,
      success: true,
      notifiedCount,
      emailedCount,
      liveSentCount: emailedCount,
      recordedCount: Math.max(0, notifiedCount - emailedCount),
      skippedDuplicateCount,
      items: restockAlertsStore,
      ...(errors.length > 0 ? { warning: errors.slice(0, 3).join(' | ') } : {}),
    });
  });

  router.delete('/api/restock-alerts/:id', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền xóa mục nhắc hàng.' });
      return;
    }
    const idx = restockAlertsStore.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ success: false, data: null, error: 'Không tìm thấy mục nhắc hàng.' });
      return;
    }
    restockAlertsStore.splice(idx, 1);
    saveRestockAlerts();
    res.json({ ok: true, success: true });
  });

  router.get('/api/customer-notifications', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ success: false, data: null, error: adminCheck.error || 'Không có quyền xem lịch sử thông báo.' });
      return;
    }
    res.json({ items: customerNotificationLogsStore.slice(0, 120) });
  });

  const handleCustomerNotificationSend = async (
    req: Request,
    res: Response,
  ) => {
    const body = (req.body || {}) as {
      event?: unknown;
      recipientPhone?: unknown;
      recipientEmail?: unknown;
      recipientName?: unknown;
      orderCode?: unknown;
      waybillCode?: unknown;
      shippingCarrier?: unknown;
      productName?: unknown;
      shippingAddress?: unknown;
      paymentMethodLabel?: unknown;
      total?: unknown;
      items?: unknown;
      subject?: unknown;
      message?: unknown;
      demoMode?: unknown;
    };

    if (body.demoMode === true || req.headers['x-demo-mode'] === '1') {
      res.status(403).json({
        ok: false,
        error: 'Demo Mode: live customer notifications are disabled.',
      });
      return;
    }

    const allowedEvents = new Set<CustomerNotificationEvent>([
      'order_confirmed',
      'shipping_waybill',
      'order_delivered',
      'order_completed',
      'payment_qr_reminder',
      'return_approved',
      'order_cancelled',
      'back_in_stock',
      'abandoned_cart',
    ]);
    const event: CustomerNotificationEvent =
      typeof body.event === 'string' && allowedEvents.has(body.event as CustomerNotificationEvent)
        ? (body.event as CustomerNotificationEvent)
        : 'order_confirmed';

    const orderCode = typeof body.orderCode === 'string' ? body.orderCode.trim().slice(0, 32) : '';
    const recipientPhone = typeof body.recipientPhone === 'string' ? body.recipientPhone.trim().slice(0, 20) : '';
    const recipientEmail = typeof body.recipientEmail === 'string' ? body.recipientEmail.trim().slice(0, 160) : '';

    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      if (event !== 'order_confirmed' || !orderCode || (!recipientPhone && !recipientEmail)) {
        res.status(401).json({
          ok: false,
          error: 'Yêu cầu xác thực quản trị để gửi thông báo khách hàng.',
        });
        return;
      }
      const normCode = orderCode.toUpperCase();
      const normPhone = normalizePhoneForLookup(recipientPhone);
      const normEmail = recipientEmail.toLowerCase();
      const matchedOrder = guestOrdersStore.some(({ order }) => {
        if (order.orderCode.trim().toUpperCase() !== normCode) return false;
        const phoneMatch = normPhone.length >= 8 && normalizePhoneForLookup(order.customerPhone) === normPhone;
        const emailMatch = Boolean(normEmail) && String(order.customerEmail || '').trim().toLowerCase() === normEmail;
        return phoneMatch || emailMatch;
      });
      let firestoreMatched = matchedOrder;
      if (!firestoreMatched) {
        try {
          const allOrders = await getCollectionDocs<{
            orderCode?: string;
            customerPhone?: string;
            customerEmail?: string;
          }>('orders');
          firestoreMatched = allOrders.some((row) => {
            const data = row.data || {};
            if (String(data.orderCode || '').trim().toUpperCase() !== normCode) return false;
            const phoneMatch =
              normPhone.length >= 8 && normalizePhoneForLookup(String(data.customerPhone || '')) === normPhone;
            const emailMatch =
              Boolean(normEmail) && String(data.customerEmail || '').trim().toLowerCase() === normEmail;
            return phoneMatch || emailMatch;
          });
        } catch {
          firestoreMatched = false;
        }
      }
      if (!firestoreMatched) {
        res.status(403).json({
          ok: false,
          error: 'Không xác thực được đơn hàng để gửi thông báo.',
        });
        return;
      }
    }

    const shopInfo = await getAuthoritativeShopInfo();
    if (!shopInfo.enableAutoCustomerNotify && event !== 'back_in_stock') {
      res.json({ ok: true, skipped: true });
      return;
    }

    const waybillCode = typeof body.waybillCode === 'string' ? body.waybillCode.slice(0, 48) : '';
    const recipientName = typeof body.recipientName === 'string' ? body.recipientName.slice(0, 80) : 'Quý khách';
    const shippingAddress = typeof body.shippingAddress === 'string' ? body.shippingAddress.slice(0, 280) : '';
    const paymentMethodLabel = typeof body.paymentMethodLabel === 'string' ? body.paymentMethodLabel.slice(0, 80) : '';
    const total = Number.isFinite(Number(body.total)) ? Math.max(0, Math.round(Number(body.total))) : 0;
    const parsedItems: EmailItemSummary[] = Array.isArray(body.items)
      ? body.items.slice(0, 20).map((raw) => {
          const it = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
          return {
            name: typeof it.name === 'string' ? it.name.slice(0, 120) : 'Sản phẩm',
            color: typeof it.color === 'string' ? it.color.slice(0, 40) : '',
            size: typeof it.size === 'string' ? it.size.slice(0, 10) : '',
            quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
            price: Math.max(0, Math.round(Number(it.price) || 0)),
          };
        })
      : [];

    const subject =
      typeof body.subject === 'string' && body.subject.trim()
        ? body.subject.trim().slice(0, 180)
        : `[${shopInfo.brandName || 'SỢI STORE'}] Cập nhật đơn hàng ${orderCode}`;
    const message =
      typeof body.message === 'string' && body.message.trim()
        ? body.message.trim().slice(0, 600)
        : `Đơn hàng ${orderCode} của ${recipientName} đã được cập nhật.`;

    try {
      const log = await dispatchCustomerNotification({
        shopInfo,
        event,
        recipientPhone,
        recipientEmail,
        recipientName,
        orderCode,
        waybillCode,
        shippingCarrier: typeof body.shippingCarrier === 'string' ? body.shippingCarrier : undefined,
        productName: typeof body.productName === 'string' ? body.productName.slice(0, 120) : undefined,
        shippingAddress: shippingAddress || undefined,
        paymentMethodLabel: paymentMethodLabel || undefined,
        total: total > 0 ? total : undefined,
        items: parsedItems.length > 0 ? parsedItems : undefined,
        subject,
        message,
      });
      res.json({ ok: true, log });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Không thể gửi thông báo khách hàng.',
      });
    }
  };

  router.post('/api/customer-notifications/send', (req, res) => {
    void handleCustomerNotificationSend(req, res);
  });

  router.post('/api/notifications/customer', (req, res) => {
    void handleCustomerNotificationSend(req, res);
  });

  router.post('/api/ai/try-on', async (req, res) => {
    const body = req.body as {
      imageDataUrl?: unknown;
      productName?: unknown;
      fit?: unknown;
      material?: unknown;
      color?: unknown;
      size?: unknown;
      heightCm?: unknown;
      weightKg?: unknown;
    };
    if (typeof body.imageDataUrl !== 'string') {
      res.status(400).json({ error: 'Vui lòng tải lên ảnh chân dung/nửa thân trên.' });
      return;
    }
    const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.imageDataUrl.trim());
    if (!match) {
      res.status(400).json({ error: 'Định dạng ảnh không hợp lệ (hỗ trợ JPG, PNG, WebP).' });
      return;
    }
    const rawMime = match[1].toLowerCase() === 'jpg' ? 'image/jpeg' : `image/${match[1].toLowerCase()}`;
    const base64Data = match[2];
    if (base64Data.length > 6_000_000) {
      res.status(400).json({ error: 'Ảnh vượt quá kích thước cho phép (tối đa ~4MB).' });
      return;
    }
    if (!env.geminiApiKey) {
      res.status(503).json({ error: 'Dịch vụ phân tích ảnh hiện chưa được kích hoạt.' });
      return;
    }

    const productName = typeof body.productName === 'string' ? body.productName.trim().slice(0, 120) : 'Áo thun SỢI STORE';
    const fit = typeof body.fit === 'string' ? body.fit.trim().slice(0, 80) : 'Boxy Unisex';
    const material = typeof body.material === 'string' ? body.material.trim().slice(0, 120) : 'Cotton 280GSM';
    const color = typeof body.color === 'string' ? body.color.trim().slice(0, 40) : 'Đen';
    const size = typeof body.size === 'string' ? body.size.trim().slice(0, 10) : 'M';
    const heightCm = Number(body.heightCm || 168);
    const weightKg = Number(body.weightKg || 60);

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          { type: 'image', mime_type: rawMime, data: base64Data },
          {
            type: 'text',
            text: `Khách đang thử áo: ${productName} | Màu: ${color} | Phom: ${fit} | Chất liệu: ${material} | Size đang ướm: ${size} | Thông số tham khảo: ${heightCm}cm, ${weightKg}kg. Hãy quan sát ảnh vóc dáng/vai/nước da để tư vấn size chuẩn nhất, độ hợp màu và 3 gợi ý phối đồ cụ thể.`,
          },
        ],
        system_instruction: 'Bạn là chuyên gia tư vấn thử đồ & stylist của SỢI STORE. Trả lời bằng JSON tiếng Việt súc tích, thực tế.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              recommendedSize: { type: 'string' },
              fitVerdict: { type: 'string' },
              shoulderAnalysis: { type: 'string' },
              colorMatchScore: { type: 'number' },
              colorMatchNote: { type: 'string' },
              stylingTips: { type: 'array', items: { type: 'string' } },
            },
            required: ['recommendedSize', 'fitVerdict', 'shoulderAnalysis', 'colorMatchScore', 'colorMatchNote', 'stylingTips'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Hệ thống chưa phân tích được ảnh lúc này.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      logger.error('ai', 'Virtual try-on failed', { message: err instanceof Error ? err.message : String(err) });
      res.status(502).json({ error: 'Không thể phân tích thử đồ lúc này. Vui lòng thử lại sau.' });
    }
  });

  router.post('/api/ai/stylist', async (req, res) => {
    const body = req.body as {
      productName?: unknown;
      category?: unknown;
      material?: unknown;
      fit?: unknown;
      color?: unknown;
      occasion?: unknown;
    };
    const productName = typeof body.productName === 'string' ? body.productName.trim().slice(0, 120) : '';
    if (!productName) {
      res.status(400).json({ error: 'Thiếu thông tin sản phẩm để tư vấn phối đồ.' });
      return;
    }
    if (!env.geminiApiKey) {
      res.status(503).json({ error: 'Dịch vụ gợi ý phối đồ hiện chưa được kích hoạt.' });
      return;
    }
    const prompt = [
      `Sản phẩm: ${productName}`,
      `Danh mục: ${typeof body.category === 'string' ? body.category : 'unisex'}`,
      `Chất liệu: ${typeof body.material === 'string' ? body.material : 'Cotton 280GSM'}`,
      `Phom: ${typeof body.fit === 'string' ? body.fit : 'Boxy'}`,
      `Màu đang chọn: ${typeof body.color === 'string' ? body.color : 'Trung tính'}`,
      `Dịp mặc mong muốn: ${typeof body.occasion === 'string' && body.occasion.trim() ? body.occasion.trim().slice(0, 120) : 'Đi học, đi làm, dạo phố'}`,
      'Hãy gợi ý 3 cách phối đồ thực tế, ngắn gọn, hiện đại bằng tiếng Việt.',
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: 'Bạn là stylist thời trang tối giản của SỢI STORE. Trả lời đúng JSON tiếng Việt ngắn gọn, thiết thực.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              outfits: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    items: { type: 'string' },
                    tip: { type: 'string' },
                  },
                  required: ['title', 'items', 'tip'],
                },
              },
              colorPairing: { type: 'string' },
            },
            required: ['summary', 'outfits', 'colorPairing'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Chưa nhận được gợi ý phối đồ lúc này.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      logger.error('ai', 'Stylist recommendation failed', { message: err instanceof Error ? err.message : String(err) });
      res.status(502).json({ error: 'Không thể tạo gợi ý phối đồ lúc này. Vui lòng thử lại sau.' });
    }
  });

  router.post('/api/ai/support-bot', async (req, res) => {
    const body = req.body as { message?: unknown; catalogSummary?: unknown; voucherSummary?: unknown };
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 400) : '';
    if (!message) {
      res.status(400).json({ error: 'Vui lòng nhập câu hỏi.' });
      return;
    }
    if (!env.geminiApiKey) {
      res.status(503).json({ error: 'Tổng đài hỗ trợ tự động chưa sẵn sàng. Bạn có thể chuyển sang chat trực tiếp với nhân viên.' });
      return;
    }
    const catalog = typeof body.catalogSummary === 'string' ? body.catalogSummary.slice(0, 1200) : '';
    const vouchers = typeof body.voucherSummary === 'string' ? body.voucherSummary.slice(0, 500) : '';
    const shopInfo = await getAuthoritativeShopInfo();
    const enabledPayments =
      [
        shopInfo.enableVietQR ? `VietQR (${shopInfo.bankName})` : null,
        shopInfo.enableSecondaryBank ? `Chuyển khoản 2 (${shopInfo.secondaryBankName})` : null,
        shopInfo.enableCard ? 'Thẻ Online' : null,
        shopInfo.enableCOD ? 'COD' : null,
      ]
        .filter(Boolean)
        .join('/') || 'COD';
    const dynamicInstruction = `Bạn là trợ lý CSKH 24/7 của shop áo thun ${shopInfo.brandName}. Chính sách: freeship đơn từ ${shopInfo.freeShipThreshold.toLocaleString('vi-VN')}₫ (phí chuẩn ${shopInfo.shippingFee.toLocaleString('vi-VN')}₫), combo 2 áo giảm ${shopInfo.combo2DiscountPct}%, combo 3+ áo giảm ${shopInfo.combo3DiscountPct}%, đổi size miễn phí ${shopInfo.returnDays} ngày, thanh toán ${enabledPayments}. Liên hệ: hotline ${shopInfo.hotline || 'liên hệ trực tiếp'}, địa chỉ ${shopInfo.address || 'Việt Nam'}, giờ mở cửa ${shopInfo.workingHours || '08:30-21:30'}. Bảng size tham khảo: S (45-54kg), M (55-64kg), L (65-74kg), XL (75-85kg), XXL (86-98kg). Trả lời lịch sự, súc tích 2-4 câu bằng tiếng Việt. Nếu khách hỏi khiếu nại đơn cụ thể, set suggestHandoff=true.`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Câu hỏi khách: ${message}\n\nSản phẩm hiện có: ${catalog}\nVoucher đang bật: ${vouchers}`,
        system_instruction: dynamicInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              suggestHandoff: { type: 'boolean' },
            },
            required: ['reply', 'suggestHandoff'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Hệ thống hỗ trợ chưa phản hồi được lúc này.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      logger.error('ai', 'Support assistant failed', { message: err instanceof Error ? err.message : String(err) });
      res.status(502).json({ error: 'Tổng đài hỗ trợ đang tạm gián đoạn. Vui lòng thử lại sau.' });
    }
  });

  router.post('/api/ai/product-copy', async (req, res) => {
    const body = req.body as {
      name?: unknown;
      category?: unknown;
      material?: unknown;
      fit?: unknown;
      price?: unknown;
    };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
    if (!name) {
      res.status(400).json({ error: 'Vui lòng nhập tên sản phẩm trước khi tạo nội dung.' });
      return;
    }
    if (!env.geminiApiKey) {
      res.status(503).json({ error: 'Dịch vụ biên tập mô tả hiện chưa được kích hoạt.' });
      return;
    }
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Tên áo: ${name}\nDanh mục: ${body.category || 'unisex'}\nChất liệu: ${body.material || 'Cotton'}\nPhom: ${body.fit || 'Boxy'}\nGiá bán: ${body.price || ''} VNĐ`,
        system_instruction:
          'Bạn là chuyên gia content thời trang tối giản cho SỢI STORE. Hãy viết nội dung tiếng Việt tự nhiên, không phóng đại: mô tả sản phẩm chuẩn SEO (2-3 câu), caption Facebook, caption TikTok ngắn cuốn hút và chuỗi hashtag Instagram.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              description: { type: 'string' },
              facebookCaption: { type: 'string' },
              tiktokCaption: { type: 'string' },
              hashtags: { type: 'array', items: { type: 'string' } },
            },
            required: ['description', 'facebookCaption', 'tiktokCaption', 'hashtags'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Hệ thống chưa trả về nội dung sản phẩm.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      logger.error('admin', 'Product copy generation failed', {
        message: err instanceof Error ? err.message : String(err),
      });
      res.status(502).json({ error: 'Không thể tạo nội dung sản phẩm lúc này. Vui lòng thử lại sau.' });
    }
  });

  router.post('/api/cron/birthday-check', async (req, res) => {
    const cronAuthorized = verifyCronSecretHeader(req.headers.authorization, req.headers['x-cron-secret']);
    if (!cronAuthorized) {
      const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!adminCheck.ok) {
        res.status(401).json({ error: adminCheck.error || 'Yêu cầu quyền quản trị hoặc CRON_SECRET hợp lệ.' });
        return;
      }
    }
    try {
      const summary = await runDailyBirthdayCheck();
      res.json(summary);
    } catch (err) {
      logger.error('cron', 'Daily birthday check failed', {
        message: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json({
        ok: false,
        error: 'Không thể chạy kiểm tra sinh nhật hôm nay.',
      });
    }
  });

  router.post('/api/admin/cleanup-demo-data', async (req, res) => {
    const adminCheck = await verifyAdminRequest(
      req.headers.authorization,
      req.headers['x-admin-gate-token'],
    );
    const callerEmail = (adminCheck.email || '').trim().toLowerCase();
    const isAuthorizedOwner =
      adminCheck.ok &&
      (adminCheck.roleTitle === 'owner' ||
        callerEmail === 'admin-gate' ||
        (callerEmail.length > 0 && callerEmail === env.bootstrapAdminEmail.toLowerCase()));

    if (!isAuthorizedOwner) {
      res.status(403).json({
        ok: false,
        error: adminCheck.error || 'Chỉ Chủ sở hữu (Owner) hoặc Admin mới được phép dọn dữ liệu mẫu.',
      });
      return;
    }

    const isFlaggedDemoDoc = (id: string, data: Record<string, unknown>): boolean => {
      const cleanId = id.trim().toLowerCase();
      if (cleanId.startsWith('seed-') || cleanId.startsWith('demo-') || cleanId.includes('-seed-')) {
        return true;
      }
      if (data.isDemo === true || data.isSeed === true || data.seed === true) {
        return true;
      }
      return false;
    };

    try {
      await ensureHydratedFromFirestore();
      const [hr, kol] = await Promise.all([
        cleanupDemoHrData(),
        cleanupDemoExtensionsData(),
      ]);

      const cskh = {
        reviewsDeleted: 0,
        supportMessagesDeleted: 0,
        returnRequestsDeleted: 0,
        uniformRequestsDeleted: 0,
        giftCardsDeleted: kol.giftCardsDeleted,
        questionsDeleted: kol.questionsDeleted,
      };
      let ordersDeleted = 0;

      if (isFirestoreConnected()) {
        const scanTargets: Array<{
          collection: string;
          onDelete: () => void;
        }> = [
          { collection: 'reviews', onDelete: () => { cskh.reviewsDeleted += 1; } },
          { collection: 'supportMessages', onDelete: () => { cskh.supportMessagesDeleted += 1; } },
          { collection: 'returnRequests', onDelete: () => { cskh.returnRequestsDeleted += 1; } },
          { collection: 'uniformRequests', onDelete: () => { cskh.uniformRequestsDeleted += 1; } },
          { collection: 'giftCards', onDelete: () => { cskh.giftCardsDeleted += 1; } },
          { collection: 'orders', onDelete: () => { ordersDeleted += 1; } },
        ];

        for (const target of scanTargets) {
          const docs = await getCollectionDocs<Record<string, unknown>>(target.collection, 1000);
          for (const doc of docs) {
            if (isFlaggedDemoDoc(doc.id, doc.data || {})) {
              const removed = await deleteCollectionDoc(target.collection, doc.id);
              if (removed) target.onDelete();
            }
          }
        }
      }

      const kolTotalDeleted = kol.affiliatesDeleted + kol.payoutsDeleted + kol.mediaKitDeleted;
      const cskhTotalDeleted =
        cskh.reviewsDeleted +
        cskh.supportMessagesDeleted +
        cskh.returnRequestsDeleted +
        cskh.uniformRequestsDeleted +
        cskh.giftCardsDeleted +
        cskh.questionsDeleted;
      const totalDeleted = hr.totalDeleted + kolTotalDeleted + cskhTotalDeleted + ordersDeleted;

      res.json({
        ok: true,
        firestoreConnected: isFirestoreConnected(),
        hr,
        kol: {
          affiliatesDeleted: kol.affiliatesDeleted,
          payoutsDeleted: kol.payoutsDeleted,
          mediaKitDeleted: kol.mediaKitDeleted,
          deletedAffiliateCodes: kol.deletedAffiliateCodes,
          totalDeleted: kolTotalDeleted,
        },
        cskh: {
          ...cskh,
          totalDeleted: cskhTotalDeleted,
        },
        ordersDeleted,
        totalDeleted,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Không thể dọn dữ liệu mẫu lúc này.',
      });
    }
  });

  router.post('/api/admin/cskh/send-email', async (req, res) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(403).json({ ok: false, success: false, error: adminCheck.error || 'Bạn không có quyền gửi email CSKH.' });
      return;
    }
    const body = (req.body || {}) as {
      to?: unknown;
      toEmail?: unknown;
      subject?: unknown;
      body?: unknown;
      message?: unknown;
      customerName?: unknown;
      orderCode?: unknown;
      voucherCode?: unknown;
      kind?: unknown;
    };
    const toEmail = String(body.toEmail ?? body.to ?? '').trim().slice(0, 160);
    const subject = String(body.subject ?? '').trim().replace(/[\r\n]+/g, ' ').slice(0, 180);
    const textBody = String(body.body ?? body.message ?? '').trim().slice(0, 4000);
    const customerName = String(body.customerName ?? '').trim().slice(0, 80) || 'Quý khách';
    const orderCode = String(body.orderCode ?? '').trim().slice(0, 32);
    const voucherCode = String(body.voucherCode ?? '').trim().toUpperCase().slice(0, 32);
    const kind = String(body.kind ?? '').trim();

    if (!isValidCustomerEmail(toEmail)) {
      res.status(400).json({ ok: false, success: false, error: 'Địa chỉ email khách hàng không hợp lệ.' });
      return;
    }
    if (!subject || !textBody) {
      res.status(400).json({ ok: false, success: false, error: 'Thiếu tiêu đề hoặc nội dung email CSKH.' });
      return;
    }

    const emailCfg = getServerEmailConfig();
    if (!emailCfg.emailConfigured) {
      res.status(503).json({
        ok: false,
        success: false,
        sent: false,
        error: 'Chưa cấu hình RESEND_API_KEY hoặc Gmail SMTP trên máy chủ.',
      });
      return;
    }

    const shopInfo = await getAuthoritativeShopInfo();
    const storeUrl = resolvePublicStoreUrl(env.appUrl);
    const deptSender = resolveDepartmentSender('orders');
    const eventMap: Record<string, CustomerNotificationEvent> = {
      shipping_tracking: 'shipping_waybill',
      pending_vietqr: 'payment_qr_reminder',
      abandoned_cart: 'abandoned_cart',
      birthday_vip: 'order_completed',
    };
    const badgeMap: Record<string, string> = {
      shipping_tracking: 'Thông tin vận chuyển',
      pending_vietqr: 'Nhắc thanh toán VietQR',
      abandoned_cart: 'Ưu đãi giỏ hàng của bạn',
      birthday_vip: 'Quà tặng sinh nhật VIP',
    };
    const ctaMap: Record<string, { label: string; url: string }> = {
      shipping_tracking: { label: 'Tra cứu hành trình đơn hàng', url: orderCode ? `${storeUrl}/?track=${encodeURIComponent(orderCode)}` : storeUrl },
      pending_vietqr: { label: 'Kiểm tra đơn & thanh toán', url: storeUrl },
      abandoned_cart: { label: 'Quay lại hoàn tất đơn hàng', url: storeUrl },
      birthday_vip: { label: 'Nhận ưu đãi sinh nhật', url: storeUrl },
    };
    const cta = ctaMap[kind] || { label: 'Truy cập SỢI STORE', url: storeUrl };

    const html = buildSoiStoreEmailHtml({
      shopInfo,
      badgeText: badgeMap[kind] || 'Chăm sóc khách hàng',
      headerSubtitle: 'Đơn hàng & CSKH · soistore.id.vn',
      headline: subject,
      recipientName: customerName,
      introText: textBody,
      ...(orderCode ? { orderCode } : {}),
      ...(voucherCode ? { extraNote: `Mã ưu đãi áp dụng khi đặt hàng: ${voucherCode}` } : {}),
      ctaLabel: cta.label,
      ctaUrl: cta.url,
      appUrl: storeUrl,
    });

    const result = await sendTransactionalEmail({
      to: toEmail,
      subject,
      text: textBody,
      html,
      brandName: shopInfo.brandName || 'SỢI STORE',
      department: 'orders',
    });

    const logEntry = {
      id: `ntf-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      event: eventMap[kind] || 'order_confirmed',
      channel: 'email' as const,
      recipientPhone: '',
      recipientEmail: toEmail,
      recipientName: customerName,
      ...(orderCode ? { orderCode } : {}),
      subject,
      message: textBody.slice(0, 600),
      deliveryMode: result.ok ? ('live' as const) : ('recorded' as const),
      status: result.ok ? ('sent' as const) : ('failed' as const),
      ...(result.fromEmail ? { fromEmail: result.fromEmail } : {}),
      ...(!result.ok && result.error ? { errorMessage: result.error.slice(0, 260) } : {}),
      createdAt: new Date().toISOString(),
    };
    customerNotificationLogsStore.unshift(logEntry);
    saveCustomerNotifications();

    if (!result.ok) {
      res.status(502).json({
        ok: false,
        success: false,
        sent: false,
        provider: result.provider,
        providerLabel: result.providerLabel,
        from: result.from || deptSender.fromHeader,
        fromEmail: result.fromEmail || deptSender.fromEmail,
        error: result.error || 'Không thể gửi email qua Resend lúc này.',
      });
      return;
    }

    res.json({
      ok: true,
      success: true,
      sent: true,
      id: result.messageId || '',
      messageId: result.messageId || '',
      provider: result.provider,
      providerLabel: result.providerLabel,
      from: result.from || deptSender.fromHeader,
      fromEmail: result.fromEmail || deptSender.fromEmail,
      to: toEmail,
    });
  });

  router.post('/api/admin/crm/send-campaign', async (req: Request, res: Response) => {
    const adminCheck = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!adminCheck.ok) {
      res.status(401).json({ ok: false, error: adminCheck.error || 'Yêu cầu quyền quản trị.' });
      return;
    }
    const role = normalizePortalRole(adminCheck.roleTitle);
    const hasCrmPermission =
      role === 'owner' ||
      role === 'manager' ||
      adminCheck.allowedSections === null ||
      adminCheck.allowedSections === undefined ||
      adminCheck.allowedSections.includes('crm');
    if (!hasCrmPermission) {
      res.status(403).json({ ok: false, error: 'Tài khoản chưa được cấp quyền gửi chiến dịch CRM.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    if (body.demoMode === true || req.headers['x-demo-mode'] === '1') {
      res.status(403).json({
        ok: false,
        error:
          body.language === 'en'
            ? 'Demo Mode: live CRM email campaigns are disabled.'
            : 'Chế độ Demo: không cho phép gửi chiến dịch email thật.',
      });
      return;
    }
    const rawSegment = typeof body.segment === 'string' ? body.segment.trim().toLowerCase() : 'vip';
    const segment = ['vip', 'repeat', 'at_risk', 'new', 'all'].includes(rawSegment) ? rawSegment : 'vip';
    const voucherCode = typeof body.voucherCode === 'string' ? body.voucherCode.trim().slice(0, 40) : '';
    const subject = typeof body.subject === 'string' ? body.subject.trim().replace(/[\r\n]+/g, ' ').slice(0, 180) : '';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
    const language = body.language === 'en' ? 'en' : 'vi';
    const rawRecipients = Array.isArray(body.recipients) ? body.recipients : [];

    if (!subject || !message) {
      res.status(400).json({
        ok: false,
        error:
          language === 'vi'
            ? 'Vui lòng nhập đầy đủ tiêu đề và nội dung email.'
            : 'Please provide both email subject and message.',
      });
      return;
    }

    const seenEmails = new Set<string>();
    const recipients: Array<{ email: string; name: string }> = [];
    for (const item of rawRecipients) {
      if (recipients.length >= 200) break;
      const obj = (item || {}) as Record<string, unknown>;
      const email = typeof obj.email === 'string' ? obj.email.trim().toLowerCase() : '';
      const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : '';
      if (!email || !isValidCustomerEmail(email) || seenEmails.has(email)) continue;
      seenEmails.add(email);
      recipients.push({ email, name: name || (language === 'vi' ? 'Quý khách' : 'Customer') });
    }

    if (recipients.length === 0) {
      res.status(400).json({
        ok: false,
        error:
          language === 'vi'
            ? 'Không có địa chỉ email khách hàng hợp lệ trong phân nhóm này.'
            : 'No valid customer email addresses found for this segment.',
      });
      return;
    }

    const emailCfg = getServerEmailConfig();
    const deptSender = resolveDepartmentSender('orders');
    if (!emailCfg.resendConfigured) {
      res.status(503).json({
        ok: false,
        error:
          language === 'vi'
            ? 'Máy chủ chưa cấu hình Resend API key.'
            : 'Resend API key is not configured on the server.',
        senderEmail: deptSender.fromEmail,
      });
      return;
    }

    await ensureHydratedFromFirestore();
    const shopInfo = await getAuthoritativeShopInfo();
    const storeUrl = resolvePublicStoreUrl(env.appUrl);
    const segmentBadgeMap: Record<string, { vi: string; en: string }> = {
      vip: { vi: 'Đặc quyền thành viên VIP', en: 'VIP Member Exclusive' },
      repeat: { vi: 'Tri ân khách hàng thân thiết', en: 'Loyal Customer Reward' },
      at_risk: { vi: 'Ưu đãi chào đón quay lại', en: 'Welcome Back Offer' },
      new: { vi: 'Quà tặng khách hàng mới', en: 'New Customer Gift' },
      all: { vi: 'Ưu đãi đặc biệt từ SỢI STORE', en: 'Special Offer from SỢI STORE' },
    };
    const badgeInfo = segmentBadgeMap[segment] || segmentBadgeMap.vip;

    const batchSize = 5;
    let sent = 0;
    let failed = 0;
    let lastProvider = 'resend';
    let lastError = '';

    for (let i = 0; i < recipients.length; i += batchSize) {
      const chunk = recipients.slice(i, i + batchSize);
      const results = await Promise.all(
        chunk.map(async (recipient) => {
          const html = buildSoiStoreEmailHtml({
            shopInfo,
            badgeText: language === 'vi' ? badgeInfo.vi : badgeInfo.en,
            headerSubtitle: 'Đơn hàng & CSKH · soistore.id.vn',
            headline: subject,
            recipientName: recipient.name,
            introText: message,
            ...(voucherCode
              ? {
                  extraNote:
                    language === 'vi'
                      ? `Mã ưu đãi áp dụng khi đặt hàng: ${voucherCode}`
                      : `Apply voucher code at checkout: ${voucherCode}`,
                }
              : {}),
            ctaLabel: language === 'vi' ? 'Khám phá SỢI STORE' : 'Shop SỢI STORE',
            ctaUrl: storeUrl,
            appUrl: storeUrl,
          });
          return sendTransactionalEmail({
            to: recipient.email,
            subject,
            text: voucherCode ? `${message}\n\n${language === 'vi' ? 'Mã ưu đãi' : 'Voucher'}: ${voucherCode}` : message,
            html,
            brandName: shopInfo.brandName || 'SỢI STORE',
            department: 'orders',
          });
        }),
      );

      for (const r of results) {
        if (r.provider) lastProvider = r.provider;
        if (r.ok) {
          sent += 1;
        } else {
          failed += 1;
          if (r.error) lastError = r.error;
        }
      }

      if (i + batchSize < recipients.length) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }

    customerNotificationLogsStore.unshift({
      id: `crm-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      event: 'order_confirmed',
      channel: 'email',
      recipientPhone: '',
      recipientEmail: `segment:${segment} (${recipients.length})`,
      recipientName: `${segment.toUpperCase()} Campaign`,
      subject,
      message: message.slice(0, 600),
      deliveryMode: sent > 0 ? 'live' : 'recorded',
      status: sent > 0 ? 'sent' : 'failed',
      fromEmail: deptSender.fromEmail,
      ...(sent === 0 && lastError ? { errorMessage: lastError.slice(0, 260) } : {}),
      createdAt: new Date().toISOString(),
    });
    saveCustomerNotifications();

    res.json({
      ok: sent > 0,
      sent,
      failed,
      total: recipients.length,
      provider: lastProvider,
      senderEmail: deptSender.fromEmail,
      demoSimulated: false,
      ...(lastError && sent === 0 ? { error: lastError } : {}),
    });
  });

  return router;
}
