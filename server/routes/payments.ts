import { Router } from 'express';
import type { LoyaltyTier, RealtimeEvent, Voucher } from '../../src/types';
import {
  calculateOrderTotals,
  evaluateVoucher,
} from '../../src/utils/commerce';
import { calculateCarrierShippingQuote } from '../../src/utils/shipping';
import {
  buildVietQrImageUrl,
  normalizeAccountNumber,
  normalizeBankCode,
} from '../../src/utils/shopInfo';
import { env, resolvePublicOrigin } from '../config/env';
import { getAuthoritativeShopInfo } from '../repositories/firestoreRepository';
import { resolvePersonalVoucher } from '../services/affiliateService';
import { getServerEmailConfig } from '../services/emailService';
import { normalizeCarrier } from '../services/orderService';
import {
  createPayosPaymentRequest,
  generatePaymentRef,
  getBank2AutoConfig,
  getPayosCredentialsFromEnv,
  markBank2TransferMatched,
  parseCassoWebhookPayload,
  parseSepayWebhookPayload,
  paymentRecords,
  payosOrderIndex,
  pruneExpiredPayments,
  queryPayosPaymentRequestStatus,
  signPaymentSession,
  verifyCassoSecureTokenHeader,
  verifyPaymentSession,
  verifyPayosWebhookSignature,
  verifySepayAuthorizationHeader,
} from '../services/paymentService';
import { dispatchShopAlert } from '../services/telegramService';
import type { ServerPaymentRecord } from '../types';

export function createPaymentsRouter(broadcast: (event: RealtimeEvent) => void): Router {
  const router = Router();

  router.get('/api/payments/payos-config', (req, res) => {
    const configured = Boolean(getPayosCredentialsFromEnv());
    const bank2Auto = getBank2AutoConfig();
    const emailCfg = getServerEmailConfig();
    const origin = resolvePublicOrigin(
      env.appUrl,
      req.headers.host,
      req.headers['x-forwarded-proto'],
    );

    res.json({
      configured,
      webhookPath: '/api/payments/payos-webhook',
      webhookUrl: `${origin}/api/payments/payos-webhook`,
      sepayConfigured: bank2Auto.sepayConfigured,
      cassoConfigured: bank2Auto.cassoConfigured,
      sepayWebhookUrl: `${origin}/api/payments/sepay-webhook`,
      cassoWebhookUrl: `${origin}/api/payments/casso-webhook`,
      telegramConfigured: Boolean(env.telegramBotToken),
      customWebhookConfigured: Boolean(env.shopAlertWebhookUrl),
      ghnConfigured: Boolean(env.ghnApiToken),
      ghtkConfigured: Boolean(env.ghtkApiToken),
      vtpConfigured: Boolean(env.vtpApiToken),
      zaloZnsConfigured: Boolean(env.zaloZnsAccessToken),
      emailConfigured: emailCfg.emailConfigured,
      emailNotifyConfigured: emailCfg.emailConfigured,
      emailProvider: emailCfg.emailProvider,
      gmailConfigured: emailCfg.gmailConfigured,
      resendConfigured: emailCfg.resendConfigured,
      customerWebhookConfigured: Boolean(env.customerNotifyWebhookUrl),
      resolvedFromEmail: emailCfg.fromEmail,
      fromEmailFallbackReason: emailCfg.fromFallbackReason,
    });
  });

  router.post('/api/payments/create-session', async (req, res) => {
    const body = req.body as {
      items?: Array<{ price?: unknown; quantity?: unknown }>;
      voucher?: Voucher | null;
      paymentMethod?: unknown;
      orderCode?: unknown;
      shippingCarrier?: unknown;
      shippingProvince?: unknown;
      giftWrap?: unknown;
      memberTier?: unknown;
      memberDiscountPct?: unknown;
      memberFreeship?: unknown;
    };

    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 20) {
      res.status(400).json({ success: false, data: null, error: 'Giỏ hàng không hợp lệ.' });
      return;
    }

    const sanitizedItems = body.items
      .map((item) => ({
        price: Number(item.price),
        quantity: Number(item.quantity),
      }))
      .filter(
        (item) =>
          Number.isFinite(item.price) &&
          item.price >= 1000 &&
          Number.isFinite(item.quantity) &&
          item.quantity >= 1 &&
          item.quantity <= 200,
      );

    if (sanitizedItems.length === 0) {
      res.status(400).json({ success: false, data: null, error: 'Dữ liệu sản phẩm thanh toán không hợp lệ.' });
      return;
    }

    const shopInfo = await getAuthoritativeShopInfo();
    const paymentMethod =
      body.paymentMethod === 'card'
        ? 'card'
        : body.paymentMethod === 'bank2'
          ? 'bank2'
          : 'vietqr';

    if (paymentMethod === 'vietqr' && !shopInfo.enableVietQR) {
      res.status(400).json({ success: false, data: null, error: 'Phương thức chuyển khoản VietQR hiện đang tạm tắt.' });
      return;
    }
    if (paymentMethod === 'bank2' && !shopInfo.enableSecondaryBank) {
      res.status(400).json({ success: false, data: null, error: 'Cổng chuyển khoản tài khoản ngân hàng 2 hiện đang tạm tắt.' });
      return;
    }
    if (paymentMethod === 'card' && !shopInfo.enableCard) {
      res.status(400).json({ success: false, data: null, error: 'Phương thức thanh toán thẻ Online hiện đang tạm tắt.' });
      return;
    }

    const rawSubtotal = sanitizedItems.reduce((s, i) => s + i.price * i.quantity, 0);
    let validVoucher: Voucher | null = null;
    if (body.voucher && typeof body.voucher === 'object' && typeof body.voucher.code === 'string') {
      const diskPersonal = resolvePersonalVoucher(body.voucher.code);
      const candidateVoucher = diskPersonal || body.voucher;
      const check = evaluateVoucher(candidateVoucher, rawSubtotal, Date.now(), shopInfo.shippingFee);
      if (check.valid) validVoucher = candidateVoucher;
    }

    let shippingFeeOverride: number | undefined;
    if (shopInfo.enableCarrierShipping) {
      const quote = calculateCarrierShippingQuote({
        subtotal: rawSubtotal,
        carrier: normalizeCarrier(body.shippingCarrier || shopInfo.defaultCarrier),
        province: typeof body.shippingProvince === 'string' ? body.shippingProvince : 'HCM',
        baseShippingFee: shopInfo.shippingFee,
        freeShipThreshold: shopInfo.freeShipThreshold,
        voucher: validVoucher,
      });
      shippingFeeOverride = quote.rawFee;
    }

    const memberTierRaw = typeof body.memberTier === 'string' ? body.memberTier : undefined;
    const memberTier: LoyaltyTier | undefined =
      memberTierRaw === 'Bạc' ||
      memberTierRaw === 'Vàng' ||
      memberTierRaw === 'Kim cương' ||
      memberTierRaw === 'Thành viên'
        ? memberTierRaw
        : undefined;
    const memberDiscountPct =
      typeof body.memberDiscountPct === 'number' && Number.isFinite(body.memberDiscountPct)
        ? Math.min(8, Math.max(0, body.memberDiscountPct))
        : 0;
    const memberFreeship = body.memberFreeship === true;

    const totals = calculateOrderTotals(sanitizedItems, validVoucher, Date.now(), {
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
      giftWrap: body.giftWrap === true,
    });

    const paymentRef = generatePaymentRef();
    const expiresAtMs = Date.now() + 15 * 60 * 1000;
    const orderCode =
      typeof body.orderCode === 'string' && /^[A-Z0-9-]+$/.test(body.orderCode)
        ? body.orderCode.slice(0, 24)
        : paymentRef;

    const sessionToken = signPaymentSession({
      paymentRef,
      subtotal: totals.subtotal,
      discount: totals.discount,
      shippingFee: totals.shippingFee,
      giftFee: totals.giftFee,
      total: totals.total,
      paymentMethod,
      expiresAt: expiresAtMs,
    });

    pruneExpiredPayments();
    const payosCreds = getPayosCredentialsFromEnv();

    if (payosCreds && paymentMethod !== 'bank2') {
      const origin = resolvePublicOrigin(
        env.appUrl,
        req.headers.host,
        req.headers['x-forwarded-proto'],
      );
      const amountVnd = Math.max(1000, Math.round(totals.total));
      const payosResult = await createPayosPaymentRequest({
        creds: payosCreds,
        orderCode,
        amountVnd,
        transferPrefix: shopInfo.transferPrefix || 'SOI',
        origin,
        expiresAtMs,
      });

      if (!payosResult.ok || !payosResult.data?.qrCode || !payosResult.payosOrderCode) {
        res.status(502).json({ success: false, data: null, error: payosResult.error || 'Lỗi tạo mã thanh toán PayOS.' });
        return;
      }

      paymentRecords.set(paymentRef, {
        paymentRef,
        orderCode,
        payosOrderCode: payosResult.payosOrderCode,
        paymentMethod,
        provider: 'payos',
        expectedAmount: amountVnd,
        status: 'pending',
        checkoutUrl: payosResult.data.checkoutUrl || null,
        createdAtMs: Date.now(),
        expiresAtMs,
      });
      payosOrderIndex.set(payosResult.payosOrderCode, paymentRef);

      res.json({
        paymentRef,
        sessionToken,
        provider: 'payos',
        payosConfigured: true,
        payosOrderCode: payosResult.payosOrderCode,
        checkoutUrl: payosResult.data.checkoutUrl || null,
        subtotal: totals.subtotal,
        comboDiscount: totals.comboDiscount,
        wholesaleDiscount: totals.wholesaleDiscount,
        discount: totals.discount,
        shippingFee: totals.shippingFee,
        giftFee: totals.giftFee,
        total: amountVnd,
        qrPayload: payosResult.data.qrCode,
        vietQrImageUrl: null,
        paymentNote:
          'Quét mã QR bằng app ngân hàng để thanh toán. Hệ thống tự động đối soát qua PayOS và xác nhận đơn ngay sau vài giây.',
        bankInfo: {
          bankName: shopInfo.bankName || `Ngân hàng liên kết PayOS (${payosResult.data.bin || 'VietQR'})`,
          bankCode: payosResult.data.bin || shopInfo.bankCode,
          accountNumber: payosResult.data.accountNumber || shopInfo.accountNumber,
          accountName: payosResult.data.accountName || shopInfo.accountName,
          transferContent: payosResult.data.description || payosResult.description || orderCode,
        },
        expiresAt: new Date(expiresAtMs).toISOString(),
      });
      return;
    }

    const isBank2 = paymentMethod === 'bank2';
    const prefix = isBank2 ? shopInfo.secondaryTransferPrefix || 'SOI2' : shopInfo.transferPrefix || 'SOI';
    const transferContent = `${prefix} ${orderCode}`;
    const bankCodeClean = isBank2
      ? normalizeBankCode(shopInfo.secondaryBankCode) || 'MB'
      : normalizeBankCode(shopInfo.bankCode) || 'VCB';
    const accClean = isBank2
      ? normalizeAccountNumber(shopInfo.secondaryAccountNumber) || '88886868999'
      : normalizeAccountNumber(shopInfo.accountNumber) || '1042888999';
    const rawAccountNumber = isBank2 ? shopInfo.secondaryAccountNumber : shopInfo.accountNumber;
    const rawAccountName = isBank2 ? shopInfo.secondaryAccountName : shopInfo.accountName;
    const rawBankName = isBank2 ? shopInfo.secondaryBankName : shopInfo.bankName;
    const useLiveQr = isBank2
      ? shopInfo.secondaryUseLiveVietQR
      : shopInfo.useLiveVietQR && paymentMethod === 'vietqr';
    const noteText = isBank2
      ? shopInfo.secondaryPaymentNote || shopInfo.paymentNote
      : shopInfo.paymentNote;

    const qrPayload = `VIETQR|${bankCodeClean}|${accClean}|${shopInfo.brandName.toUpperCase()}|${totals.total}|${transferContent}`;
    const vietQrImageUrl = useLiveQr
      ? buildVietQrImageUrl({
          bankCode: bankCodeClean,
          accountNumber: rawAccountNumber,
          accountName: rawAccountName,
          amount: totals.total,
          transferContent,
        })
      : null;

    const bank2Auto = isBank2
      ? getBank2AutoConfig()
      : { sepayConfigured: false, cassoConfigured: false, provider: null };
    const sessionProvider: ServerPaymentRecord['provider'] =
      isBank2 && bank2Auto.provider ? bank2Auto.provider : 'manual';

    paymentRecords.set(paymentRef, {
      paymentRef,
      orderCode,
      paymentMethod,
      provider: sessionProvider,
      expectedAmount: totals.total,
      status: 'pending',
      createdAtMs: Date.now(),
      expiresAtMs,
    });

    res.json({
      paymentRef,
      sessionToken,
      provider: sessionProvider,
      payosConfigured: Boolean(payosCreds),
      bank2AutoConfigured: Boolean(bank2Auto.provider),
      checkoutUrl: null,
      subtotal: totals.subtotal,
      comboDiscount: totals.comboDiscount,
      wholesaleDiscount: totals.wholesaleDiscount,
      discount: totals.discount,
      giftFee: totals.giftFee,
      shippingFee: totals.shippingFee,
      total: totals.total,
      qrPayload,
      vietQrImageUrl,
      paymentNote:
        sessionProvider === 'sepay' || sessionProvider === 'casso'
          ? `Quét mã QR Ngân hàng 2. Hệ thống tự động đối soát qua ${sessionProvider.toUpperCase()} ngay khi tiền về.`
          : noteText,
      bankInfo: {
        bankName: rawBankName,
        bankCode: bankCodeClean,
        accountNumber: rawAccountNumber,
        accountName: rawAccountName,
        transferContent,
      },
      expiresAt: new Date(expiresAtMs).toISOString(),
    });
  });

  router.post('/api/payments/payos-webhook', async (req, res) => {
    const payosCreds = getPayosCredentialsFromEnv();
    if (!payosCreds) {
      res.status(503).json({ error: -1, message: 'PayOS chưa được cấu hình trên máy chủ.', data: null });
      return;
    }

    const verification = verifyPayosWebhookSignature(req.body, payosCreds.checksumKey);
    if (!verification.valid || !verification.data) {
      res.status(400).json({ error: -1, message: 'Chữ ký PayOS Webhook không hợp lệ.', data: null });
      return;
    }

    const body = req.body as { code?: string; success?: boolean };
    const orderCodeNum = Number(verification.data.orderCode);
    const amountNum = Number(verification.data.amount);
    const dataCode = typeof verification.data.code === 'string' ? verification.data.code : body.code;
    const isSuccess = body.code === '00' || body.success === true || dataCode === '00';

    if (isSuccess && Number.isSafeInteger(orderCodeNum)) {
      const paymentRef = payosOrderIndex.get(orderCodeNum);
      if (paymentRef) {
        const record = paymentRecords.get(paymentRef);
        if (record && Number.isFinite(amountNum) && amountNum >= record.expectedAmount && record.status !== 'paid') {
          record.status = 'paid';
          record.paidAmount = amountNum;
          record.paidAt = new Date().toISOString();
          record.transactionRef =
            typeof verification.data.reference === 'string' && verification.data.reference.trim()
              ? verification.data.reference.trim()
              : String(orderCodeNum);

          broadcast({
            type: 'payment:status',
            payload: {
              paymentRef: record.paymentRef,
              payosOrderCode: orderCodeNum,
              status: 'paid',
              paidAt: record.paidAt,
              paidAmount: record.paidAmount,
              transactionRef: record.transactionRef,
            },
            timestamp: Date.now(),
          });

          const shopInfo = await getAuthoritativeShopInfo();
          void dispatchShopAlert(shopInfo, 'payment_paid', `PayOS đã nhận ${amountNum.toLocaleString('vi-VN')}đ`, [
            `Mã đơn: ${record.orderCode}`,
            `Mã GD: ${record.transactionRef}`,
          ]);
        }
      }
    }

    res.json({ error: 0, message: 'Ok', data: null });
  });

  router.post('/api/payments/sepay-webhook', async (req, res) => {
    if (!env.sepayWebhookToken) {
      res.status(503).json({ success: false, message: 'Chưa cấu hình SEPAY_WEBHOOK_TOKEN.' });
      return;
    }
    if (!verifySepayAuthorizationHeader(req.headers.authorization, env.sepayWebhookToken)) {
      res.status(401).json({ success: false, message: 'Sai khóa xác thực SePay.' });
      return;
    }
    const parsed = parseSepayWebhookPayload(req.body);
    if (!parsed) {
      res.json({ success: true, matched: false });
      return;
    }
    const matched = await markBank2TransferMatched(parsed, broadcast);
    res.json({ success: true, matched });
  });

  router.post('/api/payments/casso-webhook', async (req, res) => {
    if (!env.cassoWebhookToken) {
      res.status(503).json({ error: 1, message: 'Chưa cấu hình CASSO_WEBHOOK_TOKEN.' });
      return;
    }
    if (!verifyCassoSecureTokenHeader(req.headers['secure-token'], env.cassoWebhookToken)) {
      res.status(401).json({ error: 1, message: 'Sai secure-token Casso.' });
      return;
    }
    const rows = parseCassoWebhookPayload(req.body);
    let matchedCount = 0;
    for (const row of rows) {
      if (await markBank2TransferMatched(row, broadcast)) matchedCount += 1;
    }
    res.json({ error: 0, message: 'Ok', matchedCount });
  });

  router.get('/api/payments/status/:paymentRef', async (req, res) => {
    const token = typeof req.query.sessionToken === 'string' ? req.query.sessionToken : '';
    const verified = verifyPaymentSession(token);
    if (!verified || verified.paymentRef !== req.params.paymentRef) {
      res.status(401).json({ success: false, data: null, error: 'Phiên thanh toán không hợp lệ hoặc đã hết hạn.' });
      return;
    }

    const record = paymentRecords.get(verified.paymentRef);
    if (!record) {
      res.json({ status: 'pending', verified: false, paymentRef: verified.paymentRef, provider: 'manual' });
      return;
    }

    if (record.status === 'paid') {
      res.json({
        status: 'paid',
        verified: true,
        paymentRef: record.paymentRef,
        provider: record.provider,
        paidAt: record.paidAt,
        transactionRef: record.transactionRef || record.paymentRef,
      });
      return;
    }

    if (record.provider === 'payos' && record.payosOrderCode) {
      const payosCreds = getPayosCredentialsFromEnv();
      if (payosCreds) {
        const live = await queryPayosPaymentRequestStatus(record.payosOrderCode, payosCreds);
        const receivedAmount = live.amountPaid ?? live.amount ?? 0;
        if (live.ok && live.status === 'PAID' && receivedAmount >= record.expectedAmount) {
          record.status = 'paid';
          record.paidAmount = receivedAmount;
          record.paidAt = new Date().toISOString();
          record.transactionRef = live.reference || String(record.payosOrderCode);
          broadcast({
            type: 'payment:status',
            payload: {
              paymentRef: record.paymentRef,
              payosOrderCode: record.payosOrderCode,
              status: 'paid',
              paidAt: record.paidAt,
              paidAmount: record.paidAmount,
              transactionRef: record.transactionRef,
            },
            timestamp: Date.now(),
          });
          res.json({
            status: 'paid',
            verified: true,
            paymentRef: record.paymentRef,
            provider: 'payos',
            paidAt: record.paidAt,
            transactionRef: record.transactionRef,
          });
          return;
        }
        if (live.ok && (live.status === 'CANCELLED' || live.status === 'EXPIRED')) {
          record.status = live.status.toLowerCase() as 'cancelled' | 'expired';
          res.json({
            status: record.status,
            verified: false,
            paymentRef: record.paymentRef,
            provider: 'payos',
          });
          return;
        }
      }
    }

    res.json({
      status: record.status,
      verified: false,
      paymentRef: record.paymentRef,
      provider: record.provider,
    });
  });

  router.post('/api/payments/confirm', async (req, res) => {
    const body = req.body as { sessionToken?: unknown };
    if (typeof body.sessionToken !== 'string' || !body.sessionToken.includes('.')) {
      res.status(400).json({ success: false, data: null, error: 'Thiếu mã phiên thanh toán.' });
      return;
    }

    const verified = verifyPaymentSession(body.sessionToken);
    if (!verified) {
      res.status(400).json({ success: false, data: null, error: 'Phiên thanh toán không hợp lệ hoặc đã hết hạn.' });
      return;
    }

    const record = paymentRecords.get(verified.paymentRef);
    if (record && (record.provider === 'payos' || record.provider === 'sepay' || record.provider === 'casso')) {
      if (record.provider === 'payos' && record.status !== 'paid' && record.payosOrderCode) {
        const payosCreds = getPayosCredentialsFromEnv();
        if (payosCreds) {
          const live = await queryPayosPaymentRequestStatus(record.payosOrderCode, payosCreds);
          const receivedAmount = live.amountPaid ?? live.amount ?? 0;
          if (live.ok && live.status === 'PAID' && receivedAmount >= record.expectedAmount) {
            record.status = 'paid';
            record.paidAmount = receivedAmount;
            record.paidAt = new Date().toISOString();
            record.transactionRef = live.reference || String(record.payosOrderCode);
          }
        }
      }

      if (record.status !== 'paid') {
        res.status(402).json({
          success: false,
          data: null,
          error: `Hệ thống ${record.provider.toUpperCase()} chưa ghi nhận tiền chuyển khoản cho đơn này. Vui lòng đợi 3–5 giây sau khi chuyển hoặc quét lại mã QR.`,
        });
        return;
      }

      res.json({
        verified: true,
        provider: record.provider,
        paymentRef: verified.paymentRef,
        transactionRef: record.transactionRef || verified.paymentRef,
        total: verified.total,
        paymentMethod: verified.paymentMethod,
        paidAt: record.paidAt || new Date().toISOString(),
      });
      return;
    }

    res.json({
      verified: true,
      provider: 'manual',
      paymentRef: verified.paymentRef,
      total: verified.total,
      paymentMethod: verified.paymentMethod,
      paidAt: new Date().toISOString(),
    });
  });

  return router;
}
