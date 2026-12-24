import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractOrderOrPaymentRefFromText,
  parseCassoWebhookPayload,
  parseSepayWebhookPayload,
  verifyCassoSecureTokenHeader,
  verifySepayAuthorizationHeader,
} from './bank2Webhook';

test('extractOrderOrPaymentRefFromText matches paymentRef and orderCode accurately', () => {
  const payMatch = extractOrderOrPaymentRefFromText('SOI2 SOI-PAY-AB12CD34 chuyen khoan');
  assert.equal(payMatch.paymentRef, 'SOI-PAY-AB12CD34');
  assert.equal(payMatch.orderCode, null);

  const ordMatch = extractOrderOrPaymentRefFromText('Thanh toan don SOI-XY9876 cam on');
  assert.equal(ordMatch.paymentRef, null);
  assert.equal(ordMatch.orderCode, 'SOI-XY9876');
});

test('SePay authorization & payload parsing verifies incoming credit transfers only', () => {
  assert.equal(verifySepayAuthorizationHeader('Apikey secret_123', 'secret_123'), true);
  assert.equal(verifySepayAuthorizationHeader('Bearer wrong', 'secret_123'), false);
  assert.equal(verifySepayAuthorizationHeader('Apikey secret_123', ''), false);

  const inbound = parseSepayWebhookPayload({
    id: 9001,
    transferType: 'in',
    transferAmount: 350000,
    content: 'SOI2 SOI-PAY-99AABB11',
    accountNumber: '88886868999',
  });
  assert.ok(inbound);
  assert.equal(inbound.amount, 350000);
  assert.equal(inbound.matchedPaymentRef, 'SOI-PAY-99AABB11');

  const outbound = parseSepayWebhookPayload({
    id: 9002,
    transferType: 'out',
    transferAmount: 350000,
    content: 'SOI2 SOI-PAY-99AABB11',
  });
  assert.equal(outbound, null);
});

test('Casso secure-token & batch payload parsing extracts valid credit rows', () => {
  assert.equal(verifyCassoSecureTokenHeader('casso-token-xyz', 'casso-token-xyz'), true);
  assert.equal(verifyCassoSecureTokenHeader('bad', 'casso-token-xyz'), false);

  const parsed = parseCassoWebhookPayload({
    error: 0,
    data: [
      { id: 101, amount: 420000, description: 'CK don SOI-K9M2P1', bank_sub_acc_id: '88886868999' },
      { id: 102, amount: -50000, description: 'Rut tien' },
    ],
  });
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].amount, 420000);
  assert.equal(parsed[0].matchedOrderCode, 'SOI-K9M2P1');
});
