import type {
  CodRiskAssessment,
  CodRiskLevel,
  CustomerCrmProfile,
  CustomerTier,
  Order,
} from '../types';
import { getOrderTimestampValue, normalizePhoneForLookup } from './commerce';

export const CUSTOMER_TIER_LABELS: Record<CustomerTier, string> = {
  new: 'Mới',
  loyal: 'Thân thiết',
  vip: 'VIP',
  wholesale: 'Khách sỉ',
};

export const COD_RISK_LABELS: Record<CodRiskLevel, string> = {
  low: 'An toàn',
  medium: 'Cần xác nhận',
  high: 'Rủi ro cao',
};

export function classifyCustomerTier(params: {
  totalSpent: number;
  validOrdersCount: number;
  totalItemsBought: number;
  maxOrderQty: number;
}): CustomerTier {
  if (params.maxOrderQty >= 5 || params.totalItemsBought >= 10) {
    return 'wholesale';
  }
  if (params.totalSpent >= 5000000 || params.validOrdersCount >= 5) {
    return 'vip';
  }
  if (params.validOrdersCount >= 2 || params.totalSpent >= 700000) {
    return 'loyal';
  }
  return 'new';
}

export function assessCodRisk(
  orders: Order[],
  rawPhone: string,
  paymentMethod: Order['paymentMethod'] = 'cod',
  excludeOrderId?: string,
): CodRiskAssessment {
  const normPhone = normalizePhoneForLookup(rawPhone);
  if (!normPhone || normPhone.length < 8) {
    return {
      level: 'low',
      totalOrders: 0,
      cancelledOrders: 0,
      cancelRatePct: 0,
      openCodOrdersCount: 0,
      openCodOrderCodes: [],
      reasons: [],
      requiresConfirmation: false,
    };
  }

  const matched = orders.filter((o) => {
    if (excludeOrderId && o.id === excludeOrderId) return false;
    return normalizePhoneForLookup(o.customerPhone) === normPhone;
  });

  const totalOrders = matched.length;
  const cancelledOrders = matched.filter((o) => o.status === 'cancelled').length;
  const cancelRatePct = totalOrders > 0 ? Math.round((cancelledOrders / totalOrders) * 100) : 0;

  const openCodOrders = matched.filter(
    (o) =>
      o.paymentMethod === 'cod' &&
      (o.status === 'pending' || o.status === 'confirmed' || o.status === 'shipping'),
  );

  const reasons: string[] = [];
  if (cancelledOrders >= 2) {
    reasons.push(`Đã hủy ${cancelledOrders}/${totalOrders} đơn trước đó (${cancelRatePct}%).`);
  } else if (cancelledOrders === 1) {
    reasons.push(`Có 1 đơn đã hủy trong lịch sử (${totalOrders} đơn).`);
  }

  if (openCodOrders.length >= 2) {
    reasons.push(
      `Đang có ${openCodOrders.length} đơn COD chưa giao (${openCodOrders
        .slice(0, 3)
        .map((o) => o.orderCode)
        .join(', ')}).`,
    );
  } else if (openCodOrders.length === 1) {
    reasons.push(`Đang có 1 đơn COD chưa giao (${openCodOrders[0].orderCode}).`);
  }

  let level: CodRiskLevel = 'low';
  if (
    cancelledOrders >= 2 ||
    (totalOrders >= 2 && cancelRatePct >= 50) ||
    openCodOrders.length >= 2
  ) {
    level = 'high';
  } else if (
    cancelledOrders === 1 ||
    (paymentMethod === 'cod' && openCodOrders.length >= 1)
  ) {
    level = 'medium';
  }

  // Non-COD prepaid orders with 0 cancels are low risk unless duplicated open COD exists
  if (paymentMethod !== 'cod' && cancelledOrders === 0 && openCodOrders.length <= 1) {
    level = 'low';
  }

  const requiresConfirmation =
    paymentMethod === 'cod' && (level === 'high' || openCodOrders.length >= 1);

  return {
    level,
    totalOrders,
    cancelledOrders,
    cancelRatePct,
    openCodOrdersCount: openCodOrders.length,
    openCodOrderCodes: openCodOrders.map((o) => o.orderCode),
    reasons,
    requiresConfirmation,
  };
}

export function buildCustomerCrmProfiles(orders: Order[]): CustomerCrmProfile[] {
  const map = new Map<
    string,
    {
      key: string;
      phone: string;
      name: string;
      email: string;
      totalOrders: number;
      validOrders: number;
      cancelledOrders: number;
      openCodOrders: number;
      totalSpent: number;
      totalItemsBought: number;
      maxOrderQty: number;
      lastOrderAtMs: number;
      matchedOrders: Order[];
    }
  >();

  const sorted = [...orders].sort((a, b) => getOrderTimestampValue(b) - getOrderTimestampValue(a));

  for (const order of sorted) {
    const normPhone = normalizePhoneForLookup(order.customerPhone);
    const key = normPhone || order.userId || order.customerEmail || order.id;
    const orderQty = order.items.reduce((s, i) => s + Math.max(0, i.quantity), 0);
    const ts = getOrderTimestampValue(order);

    const prev = map.get(key) || {
      key,
      phone: normPhone || order.customerPhone || '—',
      name: order.customerName || 'Khách hàng',
      email: order.customerEmail || '',
      totalOrders: 0,
      validOrders: 0,
      cancelledOrders: 0,
      openCodOrders: 0,
      totalSpent: 0,
      totalItemsBought: 0,
      maxOrderQty: 0,
      lastOrderAtMs: 0,
      matchedOrders: [],
    };

    prev.totalOrders += 1;
    prev.matchedOrders.push(order);
    if (!prev.email && order.customerEmail) prev.email = order.customerEmail;
    if (ts > prev.lastOrderAtMs) {
      prev.lastOrderAtMs = ts;
      if (order.customerName) prev.name = order.customerName;
    }

    if (order.status === 'cancelled') {
      prev.cancelledOrders += 1;
    } else {
      prev.validOrders += 1;
      prev.totalSpent += order.total;
      prev.totalItemsBought += orderQty;
      if (orderQty > prev.maxOrderQty) prev.maxOrderQty = orderQty;
    }

    if (
      order.paymentMethod === 'cod' &&
      (order.status === 'pending' || order.status === 'confirmed' || order.status === 'shipping')
    ) {
      prev.openCodOrders += 1;
    }

    map.set(key, prev);
  }

  return Array.from(map.values())
    .map((entry) => {
      const tier = classifyCustomerTier({
        totalSpent: entry.totalSpent,
        validOrdersCount: entry.validOrders,
        totalItemsBought: entry.totalItemsBought,
        maxOrderQty: entry.maxOrderQty,
      });
      const codRisk = assessCodRisk(entry.matchedOrders, entry.phone, 'cod');
      return {
        customerKey: entry.key,
        name: entry.name,
        phone: entry.phone,
        email: entry.email,
        tier,
        tierLabel: CUSTOMER_TIER_LABELS[tier],
        totalOrders: entry.totalOrders,
        validOrders: entry.validOrders,
        cancelledOrders: entry.cancelledOrders,
        openCodOrders: entry.openCodOrders,
        totalSpent: entry.totalSpent,
        totalItemsBought: entry.totalItemsBought,
        maxOrderQty: entry.maxOrderQty,
        lastOrderAtMs: entry.lastOrderAtMs,
        codRisk,
      };
    })
    .sort((a, b) => b.totalSpent - a.totalSpent);
}
