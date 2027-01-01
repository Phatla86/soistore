import React, { useMemo, useState } from 'react';
import { Bell, CheckCircle2, Mail, Send, Trash2 } from 'lucide-react';
import { useI18n } from '../../contexts/LanguageContext';
import type { Product, RestockAlert } from '../../types';
import { notifyRestockAlertsApi } from '../../services/api';

interface RestockAlertsTableProps {
  alerts: RestockAlert[];
  products: Product[];
  getAuthHeaders: () => Promise<Record<string, string>>;
  onAlertsUpdated: (items: RestockAlert[]) => void;
  onDeleteAlert?: (alertId: string) => Promise<void> | void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const RestockAlertsTable: React.FC<RestockAlertsTableProps> = ({
  alerts,
  products,
  getAuthHeaders,
  onAlertsUpdated,
  onDeleteAlert,
  onNotify,
}) => {
  const { tr, language } = useI18n();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const dateLocale = language === 'vi' ? 'vi-VN' : 'en-US';

  const productLookup = useMemo(() => {
    const map: Record<string, { imageUrl?: string; price?: number }> = {};
    for (const p of products) {
      map[p.id] = { imageUrl: p.imageUrl, price: p.price };
    }
    return map;
  }, [products]);

  const waitingGroups = useMemo(() => {
    const groups = new Map<string, { productId: string; productName: string; size: string; color: string; count: number }>();
    for (const a of alerts) {
      if (a.status !== 'waiting') continue;
      const key = `${a.productId}::${a.size}`;
      const existing = groups.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        groups.set(key, {
          productId: a.productId,
          productName: a.productName,
          size: a.size,
          color: a.color,
          count: 1,
        });
      }
    }
    return Array.from(groups.values());
  }, [alerts]);

  const waitingCount = alerts.filter((a) => a.status === 'waiting').length;

  const triggerNotify = async (
    key: string,
    payload: { alertId?: string; productId?: string; size?: string; allWaiting?: boolean },
  ) => {
    setBusyKey(key);
    try {
      const headers = await getAuthHeaders();
      const prodMeta = payload.productId ? productLookup[payload.productId] : undefined;
      const resp = await notifyRestockAlertsApi(headers, {
        ...payload,
        productImageUrl: prodMeta?.imageUrl,
        productPrice: prodMeta?.price,
        productMap: productLookup,
      });
      if (resp.items) {
        onAlertsUpdated(resp.items);
      }
      if (resp.ok) {
        onNotify?.(
          tr(
            `Đã gửi mail báo có hàng cho ${resp.notifiedCount} khách (${resp.emailedCount} email đã gửi thành công).`,
            `Notified ${resp.notifiedCount} customer(s) (${resp.emailedCount} emails sent).`,
          ),
          'success',
        );
      } else {
        onNotify?.(
          resp.error || tr('Không thể gửi email báo hàng lúc này.', 'Unable to send restock email right now.'),
          'error',
        );
      }
    } catch {
      onNotify?.(
        tr('Lỗi kết nối khi gửi mail báo có hàng.', 'Connection error while sending restock alerts.'),
        'error',
      );
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4" data-testid="restock-alerts-table">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-stone-800" />
          <span className="text-sm font-bold text-stone-900 tabular-nums">
            {tr(
              `Khách đăng ký báo có hàng (${waitingCount} đang chờ / ${alerts.length} tổng)`,
              `Restock Alert Subscribers (${waitingCount} waiting / ${alerts.length} total)`,
            )}
          </span>
        </div>
        {waitingCount > 0 ? (
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void triggerNotify('all', { allWaiting: true })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            {busyKey === 'all'
              ? tr('Đang gửi hàng loạt...', 'Sending bulk...')
              : tr(`Gửi hàng loạt (${waitingCount} khách)`, `Notify All (${waitingCount})`)}
          </button>
        ) : null}
      </div>

      {waitingGroups.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {waitingGroups.map((g) => {
            const key = `${g.productId}::${g.size}`;
            return (
              <button
                key={key}
                type="button"
                disabled={busyKey !== null}
                onClick={() => void triggerNotify(key, { productId: g.productId, size: g.size })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
              >
                <Mail className="h-3.5 w-3.5 text-stone-600" />
                {busyKey === key
                  ? tr('Đang gửi...', 'Sending...')
                  : tr(
                      `Gửi nhóm: ${g.productName} · Size ${g.size} (${g.count})`,
                      `Notify group: ${g.productName} · Size ${g.size} (${g.count})`,
                    )}
              </button>
            );
          })}
        </div>
      ) : null}

      {alerts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 py-10 text-center text-sm text-stone-500">
          {tr(
            'Chưa có khách nào đăng ký nhắc hàng khi hết size.',
            'No customers have subscribed to restock alerts yet.',
          )}
        </div>
      ) : (
        <>
          {/* Mobile vertical card list (< md) */}
          <div className="space-y-3 md:hidden">
            {alerts.map((alert) => {
              const isNotified = alert.status === 'notified';
              return (
                <article
                  key={alert.id}
                  className="space-y-2.5 rounded-xl border border-stone-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold text-stone-900">
                        {alert.productName}
                      </p>
                      <p className="mt-0.5 text-xs text-stone-500">
                        {tr('Màu', 'Color')} {alert.color} · <strong className="text-stone-800">Size {alert.size}</strong>
                      </p>
                    </div>
                    {isNotified ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        {tr('Đã gửi mail', 'Notified')}
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                        {tr('Đang chờ hàng', 'Waiting')}
                      </span>
                    )}
                  </div>

                  <div className="rounded-lg bg-stone-50 px-3 py-2 text-xs">
                    <p className="break-all font-mono text-stone-900">{alert.customerEmail || '—'}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-stone-500 tabular-nums">{alert.customerPhone || '—'}</p>
                    {isNotified && alert.notifiedAt ? (
                      <p className="mt-1 text-[10px] text-stone-400 tabular-nums">
                        {tr('Đã gửi:', 'Sent:')} {new Date(alert.notifiedAt).toLocaleString(dateLocale)}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        void triggerNotify(alert.id, { alertId: alert.id, productId: alert.productId })
                      }
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-900 bg-stone-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                      {busyKey === alert.id
                        ? tr('Đang gửi...', 'Sending...')
                        : isNotified
                          ? tr('Gửi lại mail', 'Resend Email')
                          : tr('Gửi mail báo có hàng', 'Send Restock Email')}
                    </button>
                    {onDeleteAlert ? (
                      <button
                        type="button"
                        onClick={() => void onDeleteAlert(alert.id)}
                        aria-label={tr(`Xóa nhắc hàng ${alert.productName}`, `Delete alert for ${alert.productName}`)}
                        className="inline-flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-lg border border-stone-200 text-stone-500 hover:border-rose-200 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop table (>= md) */}
          <div className="hidden overflow-x-auto rounded-xl border border-stone-200 bg-white md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 bg-stone-50 text-[11px] uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="px-3.5 py-2.5">{tr('Sản phẩm / Size', 'Product / Size')}</th>
                  <th className="px-3.5 py-2.5">{tr('Khách hàng', 'Customer')}</th>
                  <th className="px-3.5 py-2.5">{tr('Trạng thái', 'Status')}</th>
                  <th className="px-3.5 py-2.5 text-right">{tr('Hành động', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {alerts.map((alert) => {
                  const isNotified = alert.status === 'notified';
                  return (
                    <tr key={alert.id} className="hover:bg-stone-50/70">
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-stone-900">{alert.productName}</div>
                        <div className="text-[11px] text-stone-500">
                          {tr('Màu', 'Color')} {alert.color} · <strong className="text-stone-800">Size {alert.size}</strong>
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-mono text-stone-900">{alert.customerEmail || '—'}</div>
                        <div className="text-[11px] text-stone-500 tabular-nums">{alert.customerPhone || '—'}</div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        {isNotified ? (
                          <div className="inline-flex flex-col gap-0.5">
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              {tr('Đã gửi mail', 'Notified')}
                            </span>
                            {alert.notifiedAt ? (
                              <span className="text-[10px] text-stone-400 tabular-nums">
                                {new Date(alert.notifiedAt).toLocaleString(dateLocale)}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                            {tr('Đang chờ hàng', 'Waiting')}
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void triggerNotify(alert.id, { alertId: alert.id, productId: alert.productId })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-900 bg-stone-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
                          >
                            <Mail className="h-3 w-3" />
                            {busyKey === alert.id
                              ? tr('Đang gửi...', 'Sending...')
                              : isNotified
                                ? tr('Gửi lại mail', 'Resend')
                                : tr('Gửi mail báo có hàng', 'Notify')}
                          </button>
                          {onDeleteAlert ? (
                            <button
                              type="button"
                              onClick={() => void onDeleteAlert(alert.id)}
                              aria-label={tr(`Xóa nhắc hàng ${alert.productName}`, `Delete alert for ${alert.productName}`)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 text-stone-400 hover:border-rose-200 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
