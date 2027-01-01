import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRACKING_TIMELINE_STEPS,
  getTrackingStepIndex,
  mapOrderToTrackingStep,
  maskAddress,
  maskEmail,
  normalizeContactForTracking,
} from './orderTracking';

test('mapOrderToTrackingStep maps 5-step pipeline and cancelled state accurately', () => {
  assert.equal(TRACKING_TIMELINE_STEPS.length, 5);
  assert.equal(mapOrderToTrackingStep({ status: 'pending' }), 'placed');
  assert.equal(mapOrderToTrackingStep({ status: 'confirmed' }), 'confirmed');
  assert.equal(mapOrderToTrackingStep({ status: 'confirmed', waybillCode: 'GHN-1234' }), 'packing');
  assert.equal(
    mapOrderToTrackingStep({ status: 'confirmed', trackingNote: 'Kho đang đóng gói' }),
    'packing',
  );
  assert.equal(mapOrderToTrackingStep({ status: 'shipping' }), 'shipping');
  assert.equal(mapOrderToTrackingStep({ status: 'delivered' }), 'delivered');
  assert.equal(mapOrderToTrackingStep({ status: 'cancelled' }), 'cancelled');
  assert.equal(getTrackingStepIndex('placed'), 0);
  assert.equal(getTrackingStepIndex('packing'), 2);
  assert.equal(getTrackingStepIndex('delivered'), 4);
  assert.equal(getTrackingStepIndex('cancelled'), -1);
});

test('maskEmail and maskAddress hide sensitive customer PII', () => {
  assert.equal(maskEmail('nguyen.an@example.com'), 'ng***@example.com');
  assert.equal(maskEmail('a@b.co'), 'a***@b.co');
  assert.equal(maskEmail('invalid'), '***');
  assert.equal(maskAddress('123 Le Loi, Ward 1, District 1, Ho Chi Minh City'), '***, District 1, Ho Chi Minh City');
  assert.equal(maskAddress('45 Nguyen Hue (Quan 1, TP. Ho Chi Minh)'), '*** (Quan 1, TP. Ho Chi Minh)');
});

test('normalizeContactForTracking validates email and phone formats', () => {
  assert.deepEqual(normalizeContactForTracking(' Buyer@Example.COM '), {
    kind: 'email',
    normalized: 'buyer@example.com',
  });
  assert.deepEqual(normalizeContactForTracking('+84 912 345 678'), {
    kind: 'phone',
    normalized: '0912345678',
  });
  assert.deepEqual(normalizeContactForTracking('0912345678'), {
    kind: 'phone',
    normalized: '0912345678',
  });
  assert.equal(normalizeContactForTracking('abc').kind, 'invalid');
  assert.equal(normalizeContactForTracking('1234').kind, 'invalid');
});
