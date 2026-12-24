import crypto from 'crypto';

export interface PayosCredentials {
  clientId: string;
  apiKey: string;
  checksumKey: string;
}

export interface PayosCreatePaymentInput {
  orderCode: number;
  amount: number;
  description: string;
  cancelUrl: string;
  returnUrl: string;
}

export interface PayosWebhookPayload {
  code?: string;
  desc?: string;
  success?: boolean;
  data?: Record<string, unknown>;
  signature?: string;
}

export function getPayosCredentialsFromEnv(env: NodeJS.ProcessEnv = process.env): PayosCredentials | null {
  const clientId = (env.PAYOS_CLIENT_ID || '').trim();
  const apiKey = (env.PAYOS_API_KEY || '').trim();
  const checksumKey = (env.PAYOS_CHECKSUM_KEY || '').trim();
  if (!clientId || !apiKey || !checksumKey) return null;
  return { clientId, apiKey, checksumKey };
}

export function sortObjDataByKey(obj: Record<string, unknown>): Record<string, unknown> {
  const ordered: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) {
    const value = obj[key];
    if (Array.isArray(value)) {
      ordered[key] = value.map((item) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? sortObjDataByKey(item as Record<string, unknown>)
          : item,
      );
    } else if (value && typeof value === 'object') {
      ordered[key] = sortObjDataByKey(value as Record<string, unknown>);
    } else {
      ordered[key] = value;
    }
  }
  return ordered;
}

export function convertObjToQueryStr(obj: Record<string, unknown>): string {
  const sorted = sortObjDataByKey(obj);
  return Object.keys(sorted)
    .map((key) => {
      let value = sorted[key];
      if (value === null || value === undefined || value === 'null' || value === 'undefined') {
        value = '';
      } else if (Array.isArray(value)) {
        value = JSON.stringify(value);
      } else if (typeof value === 'object') {
        value = JSON.stringify(value);
      }
      return `${key}=${String(value)}`;
    })
    .join('&');
}

export function computePayosHmacSha256(dataStr: string, checksumKey: string): string {
  return crypto.createHmac('sha256', checksumKey).update(dataStr).digest('hex');
}

export function buildPayosCreatePaymentSignature(
  input: PayosCreatePaymentInput,
  checksumKey: string,
): string {
  const raw = `amount=${Math.round(input.amount)}&cancelUrl=${input.cancelUrl}&description=${input.description}&orderCode=${input.orderCode}&returnUrl=${input.returnUrl}`;
  return computePayosHmacSha256(raw, checksumKey);
}

export function verifyPayosWebhookSignature(
  payload: unknown,
  checksumKey: string,
): { valid: boolean; data?: Record<string, unknown> } {
  if (!payload || typeof payload !== 'object' || !checksumKey) {
    return { valid: false };
  }
  const record = payload as PayosWebhookPayload;
  if (!record.data || typeof record.data !== 'object' || Array.isArray(record.data)) {
    return { valid: false };
  }
  if (typeof record.signature !== 'string' || !/^[a-fA-F0-9]{64}$/.test(record.signature.trim())) {
    return { valid: false };
  }

  const queryStr = convertObjToQueryStr(record.data);
  const expectedHex = computePayosHmacSha256(queryStr, checksumKey).toLowerCase();
  const providedHex = record.signature.trim().toLowerCase();

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(providedHex, 'hex');
  if (expectedBuf.length !== providedBuf.length) {
    return { valid: false };
  }
  const matches = crypto.timingSafeEqual(expectedBuf, providedBuf);
  return matches ? { valid: true, data: record.data } : { valid: false };
}

export function generatePayosNumericOrderCode(nowMs: number = Date.now()): number {
  const suffix = crypto.randomInt(10, 99);
  const candidate = Number(`${Math.floor(nowMs)}${suffix}`);
  if (!Number.isSafeInteger(candidate) || candidate <= 0) {
    return Math.floor(nowMs / 1000) * 1000 + crypto.randomInt(100, 999);
  }
  return candidate;
}

/**
 * Formats bank transfer description to stay within 9 uppercase alphanumeric characters
 * so all linked & Napas-direct banks on PayOS accept the QR description.
 */
export function formatPayosDescription(orderCode: string, prefix = 'SOI'): string {
  const cleanPrefix = (prefix || 'SOI').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'SOI';
  const cleanCode = (orderCode || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(new RegExp(`^${cleanPrefix}`), '');
  const tailLen = Math.max(1, 9 - cleanPrefix.length);
  const tail = (cleanCode || String(Date.now())).slice(-tailLen);
  return `${cleanPrefix}${tail}`.slice(0, 9);
}

export function resolvePublicOrigin(
  appUrlEnv: string | undefined,
  hostHeader: string | string[] | undefined,
  protoHeader: string | string[] | undefined,
): string {
  const candidate = (appUrlEnv || '').trim();
  if (candidate && !candidate.includes('MY_APP_URL')) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // fall through
    }
  }
  const rawHost = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
  const cleanHost = (rawHost || '').split(',')[0].trim();
  if (cleanHost && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(cleanHost)) {
    const rawProto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;
    const proto = rawProto && rawProto.split(',')[0].trim() === 'https' ? 'https' : 'http';
    return `${proto}://${cleanHost}`;
  }
  return 'http://localhost:3000';
}
