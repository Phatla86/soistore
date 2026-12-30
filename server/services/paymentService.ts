import crypto from 'crypto';
import type { RealtimeEvent } from '../../src/types';
import {
  buildPayosCreatePaymentSignature,
  formatPayosDescription,
  generatePayosNumericOrderCode,
  verifyPayosWebhookSignature,
} from '../../src/utils/payos';
import {
  parseCassoWebhookPayload,
  parseSepayWebhookPayload,
  verifyCassoSecureTokenHeader,
  verifySepayAuthorizationHeader,
} from '../../src/utils/bank2Webhook';
import { env } from '../config/env';
import type { PayosCredentials, PaymentSessionPayload, ServerPaymentRecord } from '../types';
import { getAuthoritativeShopInfo } from '../repositories/firestoreRepository';
import { dispatchShopAlert } from './telegramService';

export const paymentRecords = new Map<string, ServerPaymentRecord>();
export const payosOrderIndex = new Map<number, string>();

export function getPayosCredentialsFromEnv(): PayosCredentials | null {
  if (!env.payosClientId || !env.payosApiKey || !env.payosChecksumKey) return null;
  return {
    clientId: env.payosClientId,
    apiKey: env.payosApiKey,
    checksumKey: env.payosChecksumKey,
  };
}

export function getBank2AutoConfig(): {
  sepayConfigured: boolean;
  cassoConfigured: boolean;
  provider: 'sepay' | 'casso' | null;
} {
  const sepayConfigured = Boolean(env.sepayWebhookToken);
  const cassoConfigured = Boolean(env.cassoWebhookToken);
  return {
    sepayConfigured,
    cassoConfigured,
    provider: sepayConfigured ? 'sepay' : cassoConfigured ? 'casso' : null,
  };
}

export function pruneExpiredPayments(): void {
  if (paymentRecords.size <= 500) return;
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [ref, rec] of paymentRecords.entries()) {
    if (rec.createdAtMs < cutoff) {
      paymentRecords.delete(ref);
      if (rec.payosOrderCode) payosOrderIndex.delete(rec.payosOrderCode);
    }
  }
}

export function signPaymentSession(payload: PaymentSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', env.paymentSecret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyPaymentSession(token: string): PaymentSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', env.paymentSecret).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as PaymentSessionPayload;
    if (typeof parsed.expiresAt !== 'number' || parsed.expiresAt < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function generatePaymentRef(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return `SOI-PAY-${out}`;
}

export async function queryPayosPaymentRequestStatus(
  payosOrderCode: number,
  creds: PayosCredentials,
): Promise<{
  ok: boolean;
  status?: string;
  amount?: number;
  amountPaid?: number;
  reference?: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const resp = await fetch(
      `https://api-merchant.payos.vn/v2/payment-requests/${encodeURIComponent(String(payosOrderCode))}`,
      {
        method: 'GET',
        headers: {
          'x-client-id': creds.clientId,
          'x-api-key': creds.apiKey,
        },
        signal: controller.signal,
      },
    );
    const json = (await resp.json().catch(() => ({}))) as {
      code?: string;
      data?: {
        status?: string;
        amount?: number;
        amountPaid?: number;
        transactions?: Array<{ reference?: string }>;
      };
    };
    if (!resp.ok || json.code !== '00' || !json.data) {
      return { ok: false };
    }
    const txRef =
      Array.isArray(json.data.transactions) && json.data.transactions[0]?.reference
        ? String(json.data.transactions[0].reference)
        : String(payosOrderCode);
    return {
      ok: true,
      status: typeof json.data.status === 'string' ? json.data.status.toUpperCase() : 'PENDING',
      amount: typeof json.data.amount === 'number' ? json.data.amount : undefined,
      amountPaid: typeof json.data.amountPaid === 'number' ? json.data.amountPaid : undefined,
      reference: txRef,
    };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function createPayosPaymentRequest(params: {
  creds: PayosCredentials;
  orderCode: string;
  amountVnd: number;
  transferPrefix: string;
  origin: string;
  expiresAtMs: number;
}): Promise<{
  ok: boolean;
  payosOrderCode?: number;
  description?: string;
  data?: {
    bin?: string;
    accountNumber?: string;
    accountName?: string;
    amount?: number;
    description?: string;
    orderCode?: number;
    paymentLinkId?: string;
    checkoutUrl?: string;
    qrCode?: string;
  };
  error?: string;
}> {
  const payosOrderCode = generatePayosNumericOrderCode();
  const description = formatPayosDescription(params.orderCode, params.transferPrefix || 'SOI');
  const returnUrl = `${params.origin}/?payosStatus=paid&orderCode=${encodeURIComponent(params.orderCode)}`;
  const cancelUrl = `${params.origin}/?payosStatus=cancelled&orderCode=${encodeURIComponent(params.orderCode)}`;
  const signature = buildPayosCreatePaymentSignature(
    {
      orderCode: payosOrderCode,
      amount: params.amountVnd,
      description,
      cancelUrl,
      returnUrl,
    },
    params.creds.checksumKey,
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const payosResp = await fetch('https://api-merchant.payos.vn/v2/payment-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': params.creds.clientId,
        'x-api-key': params.creds.apiKey,
      },
      body: JSON.stringify({
        orderCode: payosOrderCode,
        amount: params.amountVnd,
        description,
        cancelUrl,
        returnUrl,
        expiredAt: Math.floor(params.expiresAtMs / 1000),
        signature,
      }),
      signal: controller.signal,
    });
    const payosJson = (await payosResp.json().catch(() => ({}))) as {
      code?: string;
      desc?: string;
      data?: {
        bin?: string;
        accountNumber?: string;
        accountName?: string;
        amount?: number;
        description?: string;
        orderCode?: number;
        paymentLinkId?: string;
        checkoutUrl?: string;
        qrCode?: string;
      };
    };

    if (!payosResp.ok || payosJson.code !== '00' || !payosJson.data?.qrCode) {
      return {
        ok: false,
        error: `Không thể tạo mã thanh toán PayOS (${payosJson.desc || payosJson.code || payosResp.status}). Vui lòng kiểm tra khóa PayOS trong biến môi trường.`,
      };
    }

    return { ok: true, payosOrderCode, description, data: payosJson.data };
  } catch {
    return {
      ok: false,
      error: 'Kết nối tới cổng thanh toán PayOS bị gián đoạn. Vui lòng thử lại sau vài giây.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function markBank2TransferMatched(
  match: {
    provider: 'sepay' | 'casso';
    transactionId: string;
    amount: number;
    matchedOrderCode: string | null;
    matchedPaymentRef: string | null;
  },
  broadcast: (event: RealtimeEvent) => void,
): Promise<boolean> {
  for (const rec of paymentRecords.values()) {
    if (rec.status === 'paid') continue;
    const refMatches = Boolean(match.matchedPaymentRef && rec.paymentRef === match.matchedPaymentRef);
    const orderMatches = Boolean(
      match.matchedOrderCode && rec.orderCode.toUpperCase() === match.matchedOrderCode.toUpperCase(),
    );
    if ((refMatches || orderMatches) && match.amount >= rec.expectedAmount) {
      rec.status = 'paid';
      rec.paidAmount = match.amount;
      rec.paidAt = new Date().toISOString();
      rec.transactionRef = match.transactionId;
      broadcast({
        type: 'payment:status',
        payload: {
          paymentRef: rec.paymentRef,
          status: 'paid',
          provider: match.provider,
          paidAt: rec.paidAt,
          paidAmount: rec.paidAmount,
          transactionRef: rec.transactionRef,
        },
        timestamp: Date.now(),
      });
      const shopInfo = await getAuthoritativeShopInfo();
      void dispatchShopAlert(
        shopInfo,
        'payment_paid',
        `${match.provider.toUpperCase()} tự động xác nhận Ngân hàng 2: ${match.amount.toLocaleString('vi-VN')}đ`,
        [`Mã đơn: ${rec.orderCode}`, `Mã GD: ${rec.transactionRef}`],
      );
      return true;
    }
  }
  return false;
}

export {
  parseCassoWebhookPayload,
  parseSepayWebhookPayload,
  verifyCassoSecureTokenHeader,
  verifyPayosWebhookSignature,
  verifySepayAuthorizationHeader,
};
