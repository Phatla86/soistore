import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mail, QrCode, RefreshCw, Send, XCircle } from 'lucide-react';
import type { Order, OrderEmailLog, OrderEmailType } from '../../types';
import { fetchOrderEmailLogsApi, sendOrderLifecycleEmailApi } from '../../services/api';

interface OrderEmailPanelProps {
  order: Order;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onLogsUpdated?: (orderId: string, logs: OrderEmailLog[]) => void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const EMAIL_TYPE_LABELS: Record<OrderEmailType, string> = {
  order_confirmed: 'Xác nhận đơn hàng',
  shipping_waybill: 'Bàn giao vận chuyển / Vận đơn',
  order_completed: 'Cảm ơn & Voucher 10% + Bảo quản',
  payment_qr_reminder: 'Nhắc thanh toán QR',
  return_approved: 'Duyệt đổi trả / Đổi size',
  return_rejected: 'Từ chối đổi trả / Đổi size',
  order_cancelled: 'Thông báo hủy đơn',
  restock_alert: 'Báo có hàng',
};

export const OrderEmailPanel: React.FC<OrderEmailPanelProps> = ({
  order,
  getAuthHeaders,
  onLogsUpdated,
  onNotify,
}) => {
  const [logs, setLogs] = useState<OrderEmailLog[]>(order.emailLogs || []);
  const [sendingType, setSendingType] = useState<OrderEmailType | null>(null);
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    setLogs(order.emailLogs || []);
    let cancelled = false;
    const load = async () => {
      setLoadingLogs(true);
      try {
        const headers = await getAuthHeaders();
        const remote = await fetchOrderEmailLogsApi(headers, order.id);
        if (!cancelled && remote.length > 0) {
          setLogs(remote);
        }
      } catch {
        // Non-blocking fallback to order.emailLogs
      } finally {
        if (!cancelled) setLoadingLogs(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [order.id]);

  const handleSendEmail = async (type: OrderEmailType, force = true) => {
    setSendingType(type);
    try {
      const headers = await getAuthHeaders();
      const resp = await sendOrderLifecycleEmailApi(headers, {
        orderId: order.id,
        type,
        force,
        order,
      });
      if (resp.emailLogs) {
        setLogs(resp.emailLogs);
        onLogsUpdated?.(order.id, resp.emailLogs);
      }
      if (resp.sent) {
        onNotify?.(`Đã gửi email "${EMAIL_TYPE_LABELS[type]}" tới ${order.customerEmail}`, 'success');
      } else if (resp.skippedDuplicate) {
        onNotify?.(`Email "${EMAIL_TYPE_LABELS[type]}" đã được gửi trước đó.`, 'info');
      } else {
        onNotify?.(resp.error || 'Chưa thể gửi email lúc này.', 'error');
      }
    } catch {
      onNotify?.('Lỗi kết nối khi gửi email đơn hàng.', 'error');
    } finally {
      setSendingType(null);
    }
  };

  const isUnpaidTransfer =
    (order.paymentMethod === 'vietqr' || order.paymentMethod === 'bank2') &&
    order.paymentStatus === 'unpaid' &&
    order.status !== 'cancelled';

  const quickActions: Array<{ type: OrderEmailType; label: string }> = [
    { type: 'order_confirmed', label: 'Mail xác nhận' },
    { type: 'shipping_waybill', label: 'Mail vận đơn' },
    { type: 'order_completed', label: 'Mail cảm ơn 10%' },
  ];

  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 space-y-3" data-testid="order-email-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-stone-700" />
          <span className="text-xs font-bold uppercase tracking-wider text-stone-900">
            Lịch sử Email Resend ({logs.length})
          </span>
          {loadingLogs ? <RefreshCw className="h-3 w-3 animate-spin text-stone-400" /> : null}
        </div>
        <span className="text-[11px] text-stone-500 font-mono">
          {order.customerEmail || 'Chưa có email khách'}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {isUnpaidTransfer ? (
          <button
            type="button"
            disabled={sendingType !== null}
            onClick={() => void handleSendEmail('payment_qr_reminder', true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
          >
            <QrCode className="h-3.5 w-3.5" />
            {sendingType === 'payment_qr_reminder' ? 'Đang gửi...' : 'Gửi mail nhắc thanh toán QR'}
          </button>
        ) : null}

        {quickActions.map((act) => (
          <button
            key={act.type}
            type="button"
            disabled={sendingType !== null}
            onClick={() => void handleSendEmail(act.type, true)}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3 w-3" />
            {sendingType === act.type ? 'Đang gửi...' : act.label}
          </button>
        ))}
      </div>

      {logs.length === 0 ? (
        <p className="text-xs text-stone-500">
          Chưa có email nào được gửi cho đơn này. Hệ thống sẽ tự gửi khi bạn chuyển trạng thái Xác nhận / Bàn giao ĐVVC / Hoàn thành / Hủy.
        </p>
      ) : (
        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
          {logs.map((entry, idx) => (
            <div
              key={entry.id || `${entry.type}-${entry.sentAt}-${idx}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  {entry.status === 'sent' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                  )}
                  <span className="font-semibold text-stone-900 truncate">
                    {EMAIL_TYPE_LABELS[entry.type] || entry.type}
                  </span>
                  <span className="text-[10px] text-stone-400">
                    {new Date(entry.sentAt).toLocaleString('vi-VN')}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-stone-500 truncate">
                  Tới: {entry.to}
                  {entry.resendId ? ` · ID: ${entry.resendId.slice(0, 14)}` : ''}
                  {entry.error ? ` · Lỗi: ${entry.error}` : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={sendingType !== null}
                onClick={() => void handleSendEmail(entry.type, true)}
                className="shrink-0 rounded-md border border-stone-200 px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
              >
                Gửi lại
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
