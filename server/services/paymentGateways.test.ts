import crypto from 'crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertVndToStripeUsdCents,
  extractOrderCodeFromTransferText,
  parseVietQrWebhookPayload,
  verifyStripeWebhookSignature,
  verifyVietQrWebhookSecret,
} from './paymentGateways';

test('verifyVietQrWebhookSecret accepts Bearer, Apikey, and secure-token headers with timing-safe equality', () => {
  const secret = 'vietqr_test_secret_987654321';

  assert.equal(
    verifyVietQrWebhookSecret({ authorization: `Bearer ${secret}` }, secret),
    true,
  );
  assert.equal(
    verifyVietQrWebhookSecret({ authorization: `Apikey ${secret}` }, secret),
    true,
  );
  assert.equal(
    verifyVietQrWebhookSecret({ 'secure-token': secret }, secret),
    true,
  );
  assert.equal(
    verifyVietQrWebhookSecret({ 'x-api-key': secret }, secret),
    true,
  );

  // Reject wrong or missing secret
  assert.equal(
    verifyVietQrWebhookSecret({ authorization: 'Bearer wrong_secret' }, secret),
    false,
  );
  assert.equal(verifyVietQrWebhookSecret({}, secret), false);
  assert.equal(verifyVietQrWebhookSecret({ authorization: `Bearer ${secret}` }, ''), false);
});

test('extractOrderCodeFromTransferText extracts normalized SOI order code and payment ref', () => {
  const res1 = extractOrderCodeFromTransferText('MBVCB.123456 SOI-AB12CD thanh toan ao thun');
  assert.equal(res1.orderCode, 'SOI-AB12CD');
  assert.equal(res1.paymentRef, null);

  const res2 = extractOrderCodeFromTransferText('CK SOI998877 SOI-PAY-ABCD1234');
  assert.equal(res2.orderCode, 'SOI-998877');
  assert.equal(res2.paymentRef, 'SOI-PAY-ABCD1234');

  const res3 = extractOrderCodeFromTransferText('Chuyen tien an trua');
  assert.equal(res3.orderCode, null);
  assert.equal(res3.paymentRef, null);
});

test('parseVietQrWebhookPayload supports both SePay single transfer and Casso batch payloads', () => {
  const sepayIncoming = parseVietQrWebhookPayload({
    id: 40012,
    transferType: 'in',
    transferAmount: 550000,
    content: 'SOI-XK8921 chuyen khoan don hang',
    accountNumber: '1042888999',
  });
  assert.equal(sepayIncoming.length, 1);
  assert.equal(sepayIncoming[0].provider, 'sepay');
  assert.equal(sepayIncoming[0].amountVnd, 550000);
  assert.equal(sepayIncoming[0].orderCode, 'SOI-XK8921');
  assert.equal(sepayIncoming[0].transactionId, '40012');

  // Outgoing SePay transfer must be ignored
  const sepayOutgoing = parseVietQrWebhookPayload({
    id: 40013,
    transferType: 'out',
    transferAmount: 550000,
    content: 'SOI-XK8921',
  });
  assert.equal(sepayOutgoing.length, 0);

  // Casso batch payload
  const cassoBatch = parseVietQrWebhookPayload({
    error: 0,
    data: [
      {
        id: 'cs-101',
        amount: 320000,
        description: 'Thanh toan don SOI-77AA22',
        bank_sub_acc_id: '88886868999',
      },
      {
        id: 'cs-102',
        amount: -50000,
        description: 'SOI-IGNORED',
      },
    ],
  });
  assert.equal(cassoBatch.length, 1);
  assert.equal(cassoBatch[0].provider, 'casso');
  assert.equal(cassoBatch[0].orderCode, 'SOI-77AA22');
  assert.equal(cassoBatch[0].amountVnd, 320000);
});

test('verifyStripeWebhookSignature validates HMAC-SHA256 signature, supports multiple v1 keys, and rejects tampering/expiry', () => {
  const secret = 'whsec_test_stripe_secret_key_12345';
  const rawPayload = JSON.stringify({
    id: 'evt_test_1',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_1', payment_status: 'paid', amount_total: 2000, currency: 'usd' } },
  });
  const nowSec = 1_750_000_000;
  const sigHex = crypto
    .createHmac('sha256', secret)
    .update(`${nowSec}.${rawPayload}`, 'utf8')
    .digest('hex');

  const validHeader = `t=${nowSec},v1=${sigHex}`;
  assert.equal(
    verifyStripeWebhookSignature(rawPayload, validHeader, secret, { nowSeconds: nowSec + 10 }).valid,
    true,
  );

  // Multiple v1 signatures (secret rotation window)
  const rotatedHeader = `t=${nowSec},v1=${'0'.repeat(64)},v1=${sigHex}`;
  assert.equal(
    verifyStripeWebhookSignature(Buffer.from(rawPayload, 'utf8'), rotatedHeader, secret, {
      nowSeconds: nowSec + 10,
    }).valid,
    true,
  );

  // Tampered payload rejected
  assert.equal(
    verifyStripeWebhookSignature(`${rawPayload} `, validHeader, secret, { nowSeconds: nowSec + 10 }).valid,
    false,
  );

  // Expired timestamp rejected (> 300s)
  assert.equal(
    verifyStripeWebhookSignature(rawPayload, validHeader, secret, { nowSeconds: nowSec + 450 }).valid,
    false,
  );

  // Missing header rejected
  assert.equal(verifyStripeWebhookSignature(rawPayload, undefined, secret).valid, false);
});

test('convertVndToStripeUsdCents converts VND to rounded USD cents with $0.50 Stripe minimum floor', () => {
  assert.equal(convertVndToStripeUsdCents(255000, 25500), 1000);
  assert.equal(convertVndToStripeUsdCents(499000, 25500), 1957);
  assert.equal(convertVndToStripeUsdCents(5000, 25500), 50);
});

test('reconcileStripeWebhookEvent enforces exact integer cent match (rejects -1 cent) and is replay-idempotent', async () => {
  const { reconcileStripeWebhookEvent } = await import('./paymentGateways');
  const { guestOrdersStore } = await import('../repositories/orderRepository');
  const testOrderCode = `SOI-TST-${Date.now().toString(36).toUpperCase()}`;
  const testOrderId = `guest-test-${Date.now()}`;
  const totalVnd = 499000; // Exact 1957 cents at 25,500 VND/USD
  guestOrdersStore.unshift({
    phoneHash: 'test-hash',
    createdAtMs: Date.now(),
    order: {
      id: testOrderId,
      orderCode: testOrderCode,
      userId: 'guest_test',
      customerName: 'Test Customer',
      customerEmail: '',
      customerPhone: '0901234567',
      shippingAddress: '123 Test St',
      note: '',
      items: [],
      subtotal: totalVnd,
      discount: 0,
      shippingFee: 0,
      total: totalVnd,
      voucherCode: '',
      paymentMethod: 'card',
      paymentStatus: 'unpaid',
      paymentRef: '',
      status: 'pending',
      trackingNote: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  });

  try {
    const noopBroadcast = () => {};
    // 1. 1 cent short (1956 vs 1957) MUST be rejected as underpaid
    const underpaidRes = await reconcileStripeWebhookEvent(
      {
        id: `evt_underpaid_${Date.now()}`,
        type: 'checkout.session.completed',
        data: {
          object: {
            id: `cs_under_${Date.now()}`,
            payment_status: 'paid',
            amount_total: 1956,
            currency: 'usd',
            client_reference_id: testOrderCode,
            metadata: { orderId: testOrderId, orderCode: testOrderCode, expectedUsdCents: '1956' },
          },
        },
      },
      noopBroadcast,
    );
    assert.equal(underpaidRes.underpaid, true);
    assert.equal(underpaidRes.updated, false);

    // 2. Exact integer cent match (1957) succeeds
    const eventId = `evt_exact_${Date.now()}`;
    const exactPayload = {
      id: eventId,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: `cs_exact_${Date.now()}`,
          payment_status: 'paid',
          amount_total: 1957,
          currency: 'usd',
          client_reference_id: testOrderCode,
          payment_intent: `pi_exact_${Date.now()}`,
          metadata: { orderId: testOrderId, orderCode: testOrderCode },
        },
      },
    };
    const exactRes = await reconcileStripeWebhookEvent(exactPayload, noopBroadcast);
    assert.equal(exactRes.underpaid, false);
    assert.equal(exactRes.updated, true);
    assert.equal(exactRes.alreadyPaid, false);

    // 3. Replaying the exact same Stripe event is strictly idempotent
    const replayRes = await reconcileStripeWebhookEvent(exactPayload, noopBroadcast);
    assert.equal(replayRes.updated, false);
    assert.equal(replayRes.alreadyPaid, true);
  } finally {
    const idx = guestOrdersStore.findIndex((g) => g.order.id === testOrderId);
    if (idx !== -1) guestOrdersStore.splice(idx, 1);
  }
});
