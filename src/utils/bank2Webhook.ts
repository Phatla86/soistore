import crypto from 'crypto';

export interface BankTransferMatch {
  provider: 'sepay' | 'casso';
  transactionId: string;
  amount: number;
  description: string;
  accountNumber: string;
  matchedOrderCode: string | null;
  matchedPaymentRef: string | null;
}

export function extractOrderOrPaymentRefFromText(text: string): {
  paymentRef: string | null;
  orderCode: string | null;
} {
  const upper = text.toUpperCase();
  const payMatch = /SOI-?PAY-?([A-Z0-9]{6,12})/.exec(upper);
  const paymentRef = payMatch ? `SOI-PAY-${payMatch[1]}` : null;

  const orderMatch = /\bSOI-?([A-Z0-9]{4,10})\b/.exec(upper);
  const orderCode =
    orderMatch && !orderMatch[0].startsWith('SOI-PAY') && !orderMatch[0].startsWith('SOIPAY')
      ? `SOI-${orderMatch[1]}`
      : null;

  return { paymentRef, orderCode };
}

export function verifySepayAuthorizationHeader(authHeader: unknown, expectedToken: string): boolean {
  const token = expectedToken.trim();
  if (!token) return false;
  if (typeof authHeader !== 'string') return false;
  const trimmed = authHeader.trim();
  const candidate = trimmed.replace(/^(Apikey|Bearer)\s+/i, '').trim();
  if (!candidate) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(token).digest();
  return crypto.timingSafeEqual(a, b);
}

export function parseSepayWebhookPayload(body: unknown): BankTransferMatch | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const transferType = typeof b.transferType === 'string' ? b.transferType.toLowerCase() : 'in';
  if (transferType !== 'in') return null;
  const amount = Number(b.transferAmount ?? b.amount ?? 0);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const description = String(b.content ?? b.description ?? b.code ?? '').trim();
  const { paymentRef, orderCode } = extractOrderOrPaymentRefFromText(
    `${String(b.code || '')} ${description}`,
  );
  const transactionId = String(b.id ?? b.referenceCode ?? `SEPAY-${Date.now()}`).slice(0, 64);
  const accountNumber = String(b.accountNumber ?? '').replace(/[^0-9A-Za-z]/g, '');

  return {
    provider: 'sepay',
    transactionId,
    amount: Math.round(amount),
    description,
    accountNumber,
    matchedOrderCode: orderCode,
    matchedPaymentRef: paymentRef,
  };
}

export function verifyCassoSecureTokenHeader(headerToken: unknown, expectedToken: string): boolean {
  const expected = expectedToken.trim();
  if (!expected) return false;
  if (typeof headerToken !== 'string' || !headerToken.trim()) return false;
  const a = crypto.createHash('sha256').update(headerToken.trim()).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function parseCassoWebhookPayload(body: unknown): BankTransferMatch[] {
  if (!body || typeof body !== 'object') return [];
  const root = body as { data?: unknown };
  const rows = Array.isArray(root.data) ? root.data : [];
  const matches: BankTransferMatch[] = [];

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const amount = Number(r.amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const description = String(r.description ?? '').trim();
    const { paymentRef, orderCode } = extractOrderOrPaymentRefFromText(description);
    const transactionId = String(r.id ?? r.tid ?? `CASSO-${Date.now()}`).slice(0, 64);
    const accountNumber = String(r.bank_sub_acc_id ?? r.subAccId ?? '').replace(/[^0-9A-Za-z]/g, '');

    matches.push({
      provider: 'casso',
      transactionId,
      amount: Math.round(amount),
      description,
      accountNumber,
      matchedOrderCode: orderCode,
      matchedPaymentRef: paymentRef,
    });
  }

  return matches;
}
