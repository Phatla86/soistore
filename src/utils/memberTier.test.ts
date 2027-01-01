import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../types';
import { classifyMemberTier, computeMemberTierFromOrders } from './memberTier';

function makeOrder(partial: Partial<Order>): Order {
  return {
    id: partial.id || 'ord-1',
    orderCode: partial.orderCode || 'SOI-001',
    userId: partial.userId || 'u1',
    customerName: partial.customerName || 'Khách A',
    customerEmail: partial.customerEmail || 'khach@example.com',
    customerPhone: partial.customerPhone || '0901234567',
    shippingAddress: 'HCM',
    note: '',
    items: [],
    subtotal: partial.total || 0,
    discount: 0,
    shippingFee: 0,
    total: partial.total || 0,
    voucherCode: '',
    paymentMethod: 'cod',
    paymentStatus: 'paid',
    paymentRef: '',
    status: partial.status || 'delivered',
    trackingNote: '',
  };
}

describe('memberTier', () => {
  it('classifies Member, Silver (>= 1,000,000), and Gold (>= 3,000,000)', () => {
    assert.equal(classifyMemberTier(0).tier, 'member');
    assert.equal(classifyMemberTier(999_999).tier, 'member');
    assert.equal(classifyMemberTier(1_000_000).tier, 'silver');
    assert.equal(classifyMemberTier(2_999_999).tier, 'silver');
    assert.equal(classifyMemberTier(3_000_000).tier, 'gold');
    assert.equal(classifyMemberTier(4_500_000).points, 450);
    assert.equal(classifyMemberTier(4_500_000).nextTier, null);
  });

  it('aggregates only delivered orders matching phone or email', () => {
    const orders: Order[] = [
      makeOrder({ id: '1', customerPhone: '0909 111 222', customerEmail: 'a@test.com', total: 600_000, status: 'delivered' }),
      makeOrder({ id: '2', customerPhone: '+84909111222', customerEmail: 'guest@soistudio.vn', total: 500_000, status: 'delivered' }),
      makeOrder({ id: '3', customerPhone: '0909111222', customerEmail: 'a@test.com', total: 2_500_000, status: 'cancelled' }),
      makeOrder({ id: '4', customerPhone: '0909111222', customerEmail: 'a@test.com', total: 2_000_000, status: 'shipping' }),
      makeOrder({ id: '5', customerPhone: '0911999888', customerEmail: 'other@test.com', total: 5_000_000, status: 'delivered' }),
    ];

    const summary = computeMemberTierFromOrders(orders, { phone: '0909111222', email: 'a@test.com' });
    assert.equal(summary.tier, 'silver');
    assert.equal(summary.totalSpent, 1_100_000);
    assert.equal(summary.completedOrders, 2);
    assert.equal(summary.points, 110);
    assert.equal(summary.remainingToNext, 1_900_000);
  });

  it('does not aggregate all store orders when identity object has empty fields', () => {
    const orders: Order[] = [
      makeOrder({ id: '1', customerPhone: '0909111222', total: 4_000_000, status: 'delivered' }),
    ];
    const emptyIdSummary = computeMemberTierFromOrders(orders, { phone: '', email: '' });
    assert.equal(emptyIdSummary.tier, 'member');
    assert.equal(emptyIdSummary.totalSpent, 0);
    assert.equal(emptyIdSummary.completedOrders, 0);

    // Explicit undefined identity still aggregates the passed pre-filtered user order list
    const preFiltered = computeMemberTierFromOrders(orders);
    assert.equal(preFiltered.tier, 'gold');
    assert.equal(preFiltered.totalSpent, 4_000_000);
  });
});
