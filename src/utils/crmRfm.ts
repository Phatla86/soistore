import type { Order } from '../types';
import { buildCsvContent, type CsvCell } from './csvExport';
import { normalizePhoneForLookup } from './commerce';

export type RfmSegment = 'vip' | 'repeat' | 'at_risk' | 'new';

export const RFM_VIP_MIN_SPEND_VND = 2_000_000;
export const RFM_VIP_MIN_ORDERS = 3;
export const RFM_AT_RISK_DAYS = 45;
const MS_PER_DAY = 86_400_000;

export interface RfmCustomerProfile {
  key: string;
  name: string;
  phone: string;
  email: string;
  totalOrders: number;
  lifetimeValue: number;
  averageOrderValue: number;
  lastOrderAt: string;
  lastOrderMs: number;
  daysSinceLastOrder: number;
  segment: RfmSegment;
  orderCodes: string[];
}

export interface RfmSummaryStats {
  totalCustomers: number;
  totalRevenue: number;
  segments: Record<RfmSegment, { count: number; revenue: number; withEmail: number }>;
}

function parseTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof raw === 'object' && raw !== null) {
    const maybe = raw as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof maybe.toMillis === 'function') return maybe.toMillis();
    if (typeof maybe.toDate === 'function') return maybe.toDate().getTime();
    if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  }
  return 0;
}

export function classifyRfmSegment(params: {
  totalOrders: number;
  lifetimeValue: number;
  daysSinceLastOrder: number;
}): RfmSegment {
  const { totalOrders, lifetimeValue, daysSinceLastOrder } = params;
  if (lifetimeValue >= RFM_VIP_MIN_SPEND_VND || totalOrders >= RFM_VIP_MIN_ORDERS) {
    return 'vip';
  }
  if (daysSinceLastOrder > RFM_AT_RISK_DAYS) {
    return 'at_risk';
  }
  if (totalOrders >= 2) {
    return 'repeat';
  }
  return 'new';
}

export function aggregateRfmCustomers(
  orders: ReadonlyArray<Order>,
  nowMs: number = Date.now(),
): RfmCustomerProfile[] {
  const map = new Map<
    string,
    {
      key: string;
      name: string;
      phone: string;
      email: string;
      totalOrders: number;
      lifetimeValue: number;
      lastOrderMs: number;
      lastOrderAt: string;
      orderCodes: string[];
    }
  >();

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    const normalizedPhone = normalizePhoneForLookup(order.customerPhone || '');
    const normalizedEmail = (order.customerEmail || '').trim().toLowerCase();
    const key = normalizedPhone || normalizedEmail;
    if (!key) continue;

    const orderMs = parseTimestampMs(order.createdAt);
    const orderTotal = Math.max(0, Math.round(Number(order.total) || 0));
    const orderIso = orderMs > 0 ? new Date(orderMs).toISOString() : String(order.createdAt || '');
    const existing = map.get(key);

    if (!existing) {
      map.set(key, {
        key,
        name: (order.customerName || '').trim() || normalizedPhone || normalizedEmail,
        phone: (order.customerPhone || '').trim(),
        email: normalizedEmail,
        totalOrders: 1,
        lifetimeValue: orderTotal,
        lastOrderMs: orderMs,
        lastOrderAt: orderIso,
        orderCodes: order.orderCode ? [order.orderCode] : [],
      });
      continue;
    }

    existing.totalOrders += 1;
    existing.lifetimeValue += orderTotal;
    if (order.orderCode && !existing.orderCodes.includes(order.orderCode)) {
      existing.orderCodes.push(order.orderCode);
    }
    if (!existing.email && normalizedEmail) {
      existing.email = normalizedEmail;
    }
    if (!existing.phone && order.customerPhone) {
      existing.phone = order.customerPhone.trim();
    }
    if (orderMs >= existing.lastOrderMs) {
      existing.lastOrderMs = orderMs;
      existing.lastOrderAt = orderIso;
      if (order.customerName?.trim()) {
        existing.name = order.customerName.trim();
      }
    }
  }

  const profiles: RfmCustomerProfile[] = [];
  for (const item of map.values()) {
    const rawDiff = item.lastOrderMs > 0 ? (nowMs - item.lastOrderMs) / MS_PER_DAY : 0;
    const daysSinceLastOrder = Math.max(0, Math.floor(rawDiff));
    const segment = classifyRfmSegment({
      totalOrders: item.totalOrders,
      lifetimeValue: item.lifetimeValue,
      daysSinceLastOrder,
    });
    profiles.push({
      key: item.key,
      name: item.name,
      phone: item.phone,
      email: item.email,
      totalOrders: item.totalOrders,
      lifetimeValue: item.lifetimeValue,
      averageOrderValue: item.totalOrders > 0 ? Math.round(item.lifetimeValue / item.totalOrders) : 0,
      lastOrderAt: item.lastOrderAt,
      lastOrderMs: item.lastOrderMs,
      daysSinceLastOrder,
      segment,
      orderCodes: item.orderCodes,
    });
  }

  return profiles.sort((a, b) => b.lifetimeValue - a.lifetimeValue || b.lastOrderMs - a.lastOrderMs);
}

export function computeRfmSummary(profiles: ReadonlyArray<RfmCustomerProfile>): RfmSummaryStats {
  const stats: RfmSummaryStats = {
    totalCustomers: profiles.length,
    totalRevenue: 0,
    segments: {
      vip: { count: 0, revenue: 0, withEmail: 0 },
      repeat: { count: 0, revenue: 0, withEmail: 0 },
      at_risk: { count: 0, revenue: 0, withEmail: 0 },
      new: { count: 0, revenue: 0, withEmail: 0 },
    },
  };

  for (const profile of profiles) {
    stats.totalRevenue += profile.lifetimeValue;
    const bucket = stats.segments[profile.segment];
    bucket.count += 1;
    bucket.revenue += profile.lifetimeValue;
    if (profile.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) {
      bucket.withEmail += 1;
    }
  }

  return stats;
}

export function getRfmSegmentLabel(segment: RfmSegment, language: 'vi' | 'en'): string {
  switch (segment) {
    case 'vip':
      return language === 'vi' ? 'VIP' : 'VIP';
    case 'repeat':
      return language === 'vi' ? 'Khách quay lại' : 'Repeat';
    case 'at_risk':
      return language === 'vi' ? 'Nguy cơ rời bỏ' : 'At-Risk';
    case 'new':
      return language === 'vi' ? 'Khách mới' : 'New';
  }
}

export function filterEligibleRecipients(
  profiles: ReadonlyArray<RfmCustomerProfile>,
  segment: RfmSegment | 'all',
): Array<{ email: string; name: string }> {
  const seen = new Set<string>();
  const result: Array<{ email: string; name: string }> = [];
  for (const profile of profiles) {
    if (segment !== 'all' && profile.segment !== segment) continue;
    const email = profile.email.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
    if (seen.has(email)) continue;
    seen.add(email);
    result.push({ email, name: profile.name });
  }
  return result;
}

export function buildRfmCsvContent(
  profiles: ReadonlyArray<RfmCustomerProfile>,
  language: 'vi' | 'en',
): string {
  const headers =
    language === 'vi'
      ? [
          'Khách hàng',
          'Số điện thoại',
          'Email',
          'Phân nhóm RFM',
          'Tổng đơn',
          'Tổng chi tiêu (VND)',
          'Giá trị TB/đơn (VND)',
          'Đơn gần nhất',
          'Số ngày từ đơn cuối',
        ]
      : [
          'Customer',
          'Phone',
          'Email',
          'RFM Segment',
          'Total Orders',
          'Lifetime Value (VND)',
          'Avg Order Value (VND)',
          'Last Order Date',
          'Days Since Last Order',
        ];

  const rows: Array<Array<CsvCell>> = profiles.map((p) => {
    const formattedDate = p.lastOrderMs > 0
      ? new Date(p.lastOrderMs).toISOString().slice(0, 10)
      : '';
    return [
      p.name,
      p.phone,
      p.email,
      getRfmSegmentLabel(p.segment, language),
      p.totalOrders,
      p.lifetimeValue,
      p.averageOrderValue,
      formattedDate,
      p.daysSinceLastOrder,
    ];
  });

  return buildCsvContent(headers, rows);
}

export function getDefaultCampaignTemplate(
  segment: RfmSegment,
  voucherCode: string,
  language: 'vi' | 'en',
): { subject: string; message: string } {
  const code = voucherCode.trim() || (segment === 'vip' ? 'VIPSOI100' : 'WELCOMEBACK50');
  if (language === 'vi') {
    if (segment === 'vip') {
      return {
        subject: `Đặc quyền thành viên VIP SỢI STORE — Tặng mã ${code}`,
        message: `Cảm ơn bạn đã luôn đồng hành cùng SỢI STORE. Gửi tặng bạn mã ưu đãi riêng ${code} cho bộ sưu tập mới nhất. Sử dụng trực tiếp tại giỏ hàng trong 14 ngày tới.`,
      };
    }
    if (segment === 'at_risk') {
      return {
        subject: `SỢI STORE nhớ bạn — Ưu đãi quay lại mã ${code}`,
        message: `Đã hơn 45 ngày chúng mình chưa gặp lại bạn. SỢI STORE gửi tặng mã ${code} cho đơn hàng tiếp theo để bạn trải nghiệm các thiết kế Cotton 280GSM mới nhất.`,
      };
    }
    if (segment === 'repeat') {
      return {
        subject: `Cảm ơn khách hàng thân thiết — Nhận mã ưu đãi ${code}`,
        message: `Cảm ơn bạn đã quay lại mua sắm tại SỢI STORE. Sử dụng mã ${code} cho lần đặt hàng tiếp theo để tận hưởng ưu đãi dành riêng cho thành viên thân thiết.`,
      };
    }
    return {
      subject: `Chào mừng bạn đến với SỢI STORE — Mã ưu đãi ${code}`,
      message: `Cảm ơn bạn đã hoàn tất đơn hàng đầu tiên tại SỢI STORE. Tặng bạn mã ${code} cho đơn hàng thứ hai trong tháng này.`,
    };
  }

  if (segment === 'vip') {
    return {
      subject: `Exclusive SỢI STORE VIP Reward — Use code ${code}`,
      message: `Thank you for being a valued VIP member of SỢI STORE. Enjoy code ${code} on our newest heavyweight basics collection over the next 14 days.`,
    };
  }
  if (segment === 'at_risk') {
    return {
      subject: `We miss you at SỢI STORE — Welcome back code ${code}`,
      message: `It has been over 45 days since your last order. Come back and enjoy code ${code} on our latest 280GSM cotton essentials.`,
    };
  }
  if (segment === 'repeat') {
    return {
      subject: `Thank you for coming back — Enjoy code ${code}`,
      message: `We appreciate your continued support at SỢI STORE. Apply code ${code} at checkout on your next order as our thanks.`,
    };
  }
  return {
    subject: `Welcome to SỢI STORE — Second-order gift code ${code}`,
    message: `Thank you for your first order with SỢI STORE. Here is code ${code} for your next purchase this month.`,
  };
}
