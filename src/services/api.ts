import type { Order, OrderEmailLog, OrderEmailType, RestockAlert } from '../types';

export interface SendOrderEmailRequest {
  orderId: string;
  type: OrderEmailType;
  force?: boolean;
  adminNote?: string;
  requestedSize?: string;
  returnType?: 'exchange' | 'return';
  cancelReason?: string;
  order?: Partial<Order>;
}

export interface SendOrderEmailResponse {
  ok: boolean;
  sent: boolean;
  skippedDuplicate: boolean;
  log?: OrderEmailLog;
  emailLogs?: OrderEmailLog[];
  error?: string;
}

export async function sendOrderLifecycleEmailApi(
  headers: Record<string, string>,
  payload: SendOrderEmailRequest,
): Promise<SendOrderEmailResponse> {
  const resp = await fetch(`/api/admin/orders/${encodeURIComponent(payload.orderId)}/send-email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify({
      type: payload.type,
      force: payload.force === true,
      adminNote: payload.adminNote,
      requestedSize: payload.requestedSize,
      returnType: payload.returnType,
      cancelReason: payload.cancelReason,
      order: payload.order,
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as SendOrderEmailResponse;
  return {
    ok: Boolean(resp.ok && data.ok),
    sent: Boolean(data.sent),
    skippedDuplicate: Boolean(data.skippedDuplicate),
    log: data.log,
    emailLogs: Array.isArray(data.emailLogs) ? data.emailLogs : undefined,
    error: data.error,
  };
}

export async function fetchOrderEmailLogsApi(
  headers: Record<string, string>,
  orderId: string,
): Promise<OrderEmailLog[]> {
  const resp = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/email-logs`, {
    headers,
  });
  if (!resp.ok) return [];
  const data = (await resp.json().catch(() => ({}))) as { emailLogs?: OrderEmailLog[] };
  return Array.isArray(data.emailLogs) ? data.emailLogs : [];
}

export async function notifyRestockAlertsApi(
  headers: Record<string, string>,
  payload: {
    alertId?: string;
    productId?: string;
    size?: string;
    color?: string;
    allWaiting?: boolean;
    productImageUrl?: string;
    productPrice?: number;
    productMap?: Record<string, { imageUrl?: string; price?: number }>;
  },
): Promise<{
  ok: boolean;
  notifiedCount: number;
  emailedCount: number;
  items?: RestockAlert[];
  warning?: string;
  error?: string;
}> {
  const resp = await fetch('/api/restock-alerts/notify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(payload),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    notifiedCount?: number;
    emailedCount?: number;
    items?: RestockAlert[];
    warning?: string;
    error?: string;
  };
  return {
    ok: Boolean(resp.ok && data.ok),
    notifiedCount: Number(data.notifiedCount || 0),
    emailedCount: Number(data.emailedCount || 0),
    items: Array.isArray(data.items) ? data.items : undefined,
    warning: data.warning,
    error: data.error,
  };
}
