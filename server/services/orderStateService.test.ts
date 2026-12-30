import test from 'node:test';
import assert from 'node:assert/strict';
import { ActorChannelEnum, OrderStatusEnum, PaymentStatusEnum } from '../../src/types';
import {
  canActorCancelOrder,
  computeInventoryAction,
  CUSTOMER_CANCEL_ALREADY_CANCELLED_ERROR,
  CUSTOMER_CANCEL_LOCKED_ERROR,
  evaluateCustomerCancelEligibility,
  formatActorRoleLabel,
  isValidOrderStatus,
  isValidOrderTransition,
  isValidPaymentStatus,
  OWNER_ONLY_CANCEL_CONFIRMED_ERROR,
  resolveAutoPaymentStatus,
} from './orderStateService';

test('order state enums & validators accept valid values and reject invalid ones', () => {
  assert.equal(isValidOrderStatus(OrderStatusEnum.Pending), true);
  assert.equal(isValidOrderStatus(OrderStatusEnum.Confirmed), true);
  assert.equal(isValidOrderStatus(OrderStatusEnum.Delivered), true);
  assert.equal(isValidOrderStatus('shipped_invalid'), false);

  assert.equal(isValidPaymentStatus(PaymentStatusEnum.Unpaid), true);
  assert.equal(isValidPaymentStatus(PaymentStatusEnum.Paid), true);
  assert.equal(isValidPaymentStatus(PaymentStatusEnum.Refunded), true);
  assert.equal(isValidPaymentStatus('partial'), false);
});

test('order state machine validates transitions accurately', () => {
  assert.equal(isValidOrderTransition('pending', 'confirmed'), true);
  assert.equal(isValidOrderTransition('confirmed', 'shipping'), true);
  assert.equal(isValidOrderTransition('shipping', 'delivered'), true);
  assert.equal(isValidOrderTransition('cancelled', 'confirmed'), true);
  // Cannot move directly from delivered back to pending
  assert.equal(isValidOrderTransition('delivered', 'pending'), false);
  // Cannot jump directly from cancelled to delivered without reconfirming
  assert.equal(isValidOrderTransition('cancelled', 'delivered'), false);
});

test('auto marks COD payment as paid when order transitions to delivered', () => {
  assert.equal(
    resolveAutoPaymentStatus({
      currentPaymentStatus: 'unpaid',
      nextStatus: 'delivered',
      paymentMethod: 'cod',
    }),
    'paid',
  );
  // Does not override refunded status
  assert.equal(
    resolveAutoPaymentStatus({
      currentPaymentStatus: 'refunded',
      nextStatus: 'delivered',
      paymentMethod: 'cod',
    }),
    'refunded',
  );
  // Does not force VietQR unpaid to paid automatically
  assert.equal(
    resolveAutoPaymentStatus({
      currentPaymentStatus: 'unpaid',
      nextStatus: 'confirmed',
      paymentMethod: 'vietqr',
    }),
    'unpaid',
  );
});

test('idempotent inventory action restores stock only once and re-deducts on reopen', () => {
  // Confirming fresh order deducts stock
  assert.equal(
    computeInventoryAction({
      prevInventoryApplied: false,
      prevStockRestored: false,
      prevStatus: 'pending',
      nextStatus: 'confirmed',
    }),
    'deduct',
  );
  // Cancelling a deducted order restores stock once
  assert.equal(
    computeInventoryAction({
      prevInventoryApplied: true,
      prevStockRestored: false,
      prevStatus: 'confirmed',
      nextStatus: 'cancelled',
    }),
    'restore',
  );
  // Second cancel attempt does NOT double-restore stock
  assert.equal(
    computeInventoryAction({
      prevInventoryApplied: true,
      prevStockRestored: true,
      prevStatus: 'cancelled',
      nextStatus: 'cancelled',
    }),
    'none',
  );
  // Reopening a cancelled/restored order deducts stock again
  assert.equal(
    computeInventoryAction({
      prevInventoryApplied: true,
      prevStockRestored: true,
      prevStatus: 'cancelled',
      nextStatus: 'confirmed',
    }),
    'deduct',
  );
});

test('evaluateCustomerCancelEligibility allows ONLY pending and blocks confirmed+ with HTTP 403 and exact message', () => {
  const pendingDecision = evaluateCustomerCancelEligibility('pending');
  assert.equal(pendingDecision.allowed, true);
  assert.equal(pendingDecision.currentStatus, 'pending');

  for (const lockedStatus of ['confirmed', 'packing', 'shipping', 'delivered', 'returned', 'returning']) {
    const decision = evaluateCustomerCancelEligibility(lockedStatus);
    assert.equal(decision.allowed, false, `Status ${lockedStatus} must be blocked`);
    assert.equal(decision.httpStatus, 403);
    assert.equal(decision.currentStatus, lockedStatus);
    assert.equal(decision.error, CUSTOMER_CANCEL_LOCKED_ERROR);
    assert.equal(
      decision.error,
      'Đơn hàng đã được xác nhận nên không thể tự hủy. Vui lòng liên hệ SỢI STORE để được hỗ trợ.',
    );
  }

  const alreadyCancelled = evaluateCustomerCancelEligibility('cancelled');
  assert.equal(alreadyCancelled.allowed, false);
  assert.equal(alreadyCancelled.httpStatus, 403);
  assert.equal(alreadyCancelled.currentStatus, 'cancelled');
  assert.equal(alreadyCancelled.error, CUSTOMER_CANCEL_ALREADY_CANCELLED_ERROR);
});

test('canActorCancelOrder enforces owner-only cancellation on confirmed+ orders', () => {
  // Customer can cancel pending, blocked on confirmed/shipping/delivered
  assert.equal(
    canActorCancelOrder({
      currentStatus: 'pending',
      actorRole: 'customer',
      channel: ActorChannelEnum.CustomerWeb,
    }).allowed,
    true,
  );
  const custConfirmed = canActorCancelOrder({
    currentStatus: 'confirmed',
    actorRole: 'customer',
    channel: ActorChannelEnum.CustomerWeb,
  });
  assert.equal(custConfirmed.allowed, false);
  assert.equal(custConfirmed.httpStatus, 403);
  assert.equal(custConfirmed.error, CUSTOMER_CANCEL_LOCKED_ERROR);

  // Staff & Manager cannot cancel confirmed orders
  const staffConfirmed = canActorCancelOrder({
    currentStatus: 'confirmed',
    actorRole: 'staff',
    channel: ActorChannelEnum.StaffWeb,
  });
  assert.equal(staffConfirmed.allowed, false);
  assert.equal(staffConfirmed.httpStatus, 403);
  assert.equal(staffConfirmed.error, OWNER_ONLY_CANCEL_CONFIRMED_ERROR);

  const managerShipping = canActorCancelOrder({
    currentStatus: 'shipping',
    actorRole: 'manager',
    channel: ActorChannelEnum.AdminWeb,
  });
  assert.equal(managerShipping.allowed, false);
  assert.equal(managerShipping.httpStatus, 403);
  assert.equal(managerShipping.error, OWNER_ONLY_CANCEL_CONFIRMED_ERROR);

  // Owner (/admin) and Telegram Owner CAN cancel confirmed/shipping/delivered orders
  assert.equal(
    canActorCancelOrder({
      currentStatus: 'confirmed',
      actorRole: 'owner',
      channel: ActorChannelEnum.AdminWeb,
    }).allowed,
    true,
  );
  assert.equal(
    canActorCancelOrder({
      currentStatus: 'shipping',
      actorRole: 'owner',
      channel: ActorChannelEnum.AdminWeb,
    }).allowed,
    true,
  );
  assert.equal(
    canActorCancelOrder({
      currentStatus: 'confirmed',
      actorRole: 'telegram',
      channel: ActorChannelEnum.Telegram,
    }).allowed,
    true,
  );
});

test('actor role labels format Vietnamese display names consistently', () => {
  assert.equal(formatActorRoleLabel('owner'), 'Chủ shop');
  assert.equal(formatActorRoleLabel('ADMIN'), 'Chủ shop');
  assert.equal(formatActorRoleLabel('manager'), 'Quản lý');
  assert.equal(formatActorRoleLabel('staff'), 'Nhân viên');
  assert.equal(formatActorRoleLabel('customer'), 'Khách hàng');
});
