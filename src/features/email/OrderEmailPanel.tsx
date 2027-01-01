import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mail, QrCode, RefreshCw, Send, XCircle } from 'lucide-react';
import { useI18n } from '../../contexts/LanguageContext';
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

const EMAIL_TYPE_LABELS_EN: Record<OrderEmailType, string> = {
  order_confirmed: 'Order Confirmation',
  shipping_waybill: 'Shipping / Waybill Notice',
  order_completed: 'Thank You + 10% Voucher & Care',
  payment_qr_reminder: 'QR Payment Reminder',
  return_approved: 'Return / Exchange Approved',
  return_rejected: 'Return / Exchange Rejected',
  order_cancelled: 'Order Cancelled Notice',
  restock_alert: 'Restock Alert',
};

export const OrderEmailPanel: React.FC<OrderEmailPanelProps> = ({
  order,
  getAuthHeaders,
  onLogsUpdated,
  onNotify,
}) => {
  const { tr, language } = useI18n();
  const dateLocale = language === 'vi' ? 'vi-VN' : 'en-US';
  const emailLabels = language === 'en' ? EMAIL_TYPE_LABELS_EN : EMAIL_TYPE_LABELS;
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
        onNotify?.(
          tr(
            `Đã gửi email "${emailLabels[type]}" tới ${order.customerEmail}`,
            `Sent "${emailLabels[type]}" email to ${order.customerEmail}`,
          ),
          'success',
        );
      } else if (resp.skippedDuplicate) {
        onNotify?.(
          tr(
            `Email "${emailLabels[type]}" đã được gửi trước đó.`,
            `"${emailLabels[type]}" email was already sent earlier.`,
          ),
          'info',
        );
      } else {
        onNotify?.(resp.error || tr('Chưa thể gửi email lúc này.', 'Unable to send email right now.'), 'error');
      }
    } catch {
      onNotify?.(tr('Lỗi kết nối khi gửi email đơn hàng.', 'Connection error while sending order email.'), 'error');
    } finally {
      setSendingType(null);
    }
  };

  const isUnpaidTransfer =
    (order.paymentMethod === 'vietqr' || order.paymentMethod === 'bank2') &&
    order.paymentStatus === 'unpaid' &&
    order.status !== 'cancelled';

  const quickActions: Array<{ type: OrderEmailType; label: string }> = [
    { type: 'order_confirmed', label: tr('Mail xác nhận', 'Confirmation') },
    { type: 'shipping_waybill', label: tr('Mail vận đơn', 'Waybill') },
    { type: 'order_completed', label: tr('Mail cảm ơn 10%', 'Thank You 10%') },
  ];

  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 space-y-3" data-testid="order-email-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-stone-700" />
          <span className="text-xs font-bold uppercase tracking-wider text-stone-900 tabular-nums">
            {tr(`Lịch sử Email Resend (${logs.length})`, `Resend Email Log (${logs.length})`)}
          </span>
          {loadingLogs ? <RefreshCw className="h-3 w-3 animate-spin text-stone-400" /> : null}
        </div>
        <span className="text-[11px] text-stone-500 font-mono">
          {order.customerEmail || tr('Chưa có email khách', 'No customer email')}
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
            {sendingType === 'payment_qr_reminder'
              ? tr('Đang gửi...', 'Sending...')
              : tr('Gửi mail nhắc thanh toán QR', 'Send QR Payment Reminder')}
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
            {sendingType === act.type ? tr('Đang gửi...', 'Sending...') : act.label}
          </button>
        ))}
      </div>

      {logs.length === 0 ? (
        <p className="text-xs text-stone-500">
          {tr(
            'Chưa có email nào được gửi cho đơn này. Hệ thống sẽ tự gửi khi bạn chuyển trạng thái Xác nhận / Bàn giao ĐVVC / Hoàn thành / Hủy.',
            'No emails sent for this order yet. Automated emails fire on Confirm / Ship / Complete / Cancel.',
          )}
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
                    {emailLabels[entry.type] || entry.type}
                  </span>
                  <span className="text-[10px] text-stone-400 tabular-nums">
                    {new Date(entry.sentAt).toLocaleString(dateLocale)}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-stone-500 truncate">
                  {tr('Tới:', 'To:')} {entry.to}
                  {entry.resendId ? ` · ID: ${entry.resendId.slice(0, 14)}` : ''}
                  {entry.error ? ` · ${tr('Lỗi:', 'Error:')} ${entry.error}` : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={sendingType !== null}
                onClick={() => void handleSendEmail(entry.type, true)}
                className="shrink-0 rounded-md border border-stone-200 px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
              >
                {tr('Gửi lại', 'Resend')}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
