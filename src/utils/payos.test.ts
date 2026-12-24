import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPayosCreatePaymentSignature,
  computePayosHmacSha256,
  convertObjToQueryStr,
  formatPayosDescription,
  generatePayosNumericOrderCode,
  getPayosCredentialsFromEnv,
  resolvePublicOrigin,
  verifyPayosWebhookSignature,
} from './payos';

const TEST_CHECKSUM = '1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef';

test('getPayosCredentialsFromEnv requires all 3 keys', () => {
  assert.equal(getPayosCredentialsFromEnv({}), null);
  assert.equal(
    getPayosCredentialsFromEnv({ PAYOS_CLIENT_ID: 'cid', PAYOS_API_KEY: 'key' }),
    null,
  );
  const creds = getPayosCredentialsFromEnv({
    PAYOS_CLIENT_ID: ' cid ',
    PAYOS_API_KEY: ' key ',
    PAYOS_CHECKSUM_KEY: ' chk ',
  });
  assert.deepEqual(creds, { clientId: 'cid', apiKey: 'key', checksumKey: 'chk' });
});

test('buildPayosCreatePaymentSignature sorts fields alphabetically and computes deterministic HMAC', () => {
  const sig1 = buildPayosCreatePaymentSignature(
    {
      orderCode: 123456,
      amount: 250000,
      description: 'SOIABC123',
      cancelUrl: 'https://shop.vn/cancel',
      returnUrl: 'https://shop.vn/return',
    },
    TEST_CHECKSUM,
  );
  const sig2 = computePayosHmacSha256(
    'amount=250000&cancelUrl=https://shop.vn/cancel&description=SOIABC123&orderCode=123456&returnUrl=https://shop.vn/return',
    TEST_CHECKSUM,
  );
  assert.equal(sig1, sig2);
  assert.equal(sig1.length, 64);
});

test('verifyPayosWebhookSignature validates authentic webhook and rejects tampered payload', () => {
  const data = {
    orderCode: 179792400012345,
    amount: 250000,
    description: 'SOIABC123',
    accountNumber: '12345678',
    reference: 'FT260001',
    transactionDateTime: '2026-12-21 23:25:00',
    currency: 'VND',
    paymentLinkId: 'paylink_01',
    code: '00',
    desc: 'success',
    counterAccountBankId: null,
    counterAccountBankName: undefined,
  };
  const sig = computePayosHmacSha256(convertObjToQueryStr(data), TEST_CHECKSUM);

  const validRes = verifyPayosWebhookSignature(
    { code: '00', desc: 'success', success: true, data, signature: sig },
    TEST_CHECKSUM,
  );
  assert.equal(validRes.valid, true);
  assert.equal(validRes.data?.orderCode, 179792400012345);

  const tamperedRes = verifyPayosWebhookSignature(
    {
      code: '00',
      desc: 'success',
      success: true,
      data: { ...data, amount: 1000 },
      signature: sig,
    },
    TEST_CHECKSUM,
  );
  assert.equal(tamperedRes.valid, false);
});

test('formatPayosDescription limits output to 9 uppercase alphanumeric characters', () => {
  const d1 = formatPayosDescription('SOI-261221-XYZ9', 'SOI');
  assert.ok(/^[A-Z0-9]{1,9}$/.test(d1));
  assert.ok(d1.startsWith('SOI'));
  assert.equal(d1, 'SOI21XYZ9');

  const d2 = formatPayosDescription('ORD-99887766', 'SOI');
  assert.ok(d2.length <= 9);
  assert.ok(/^[A-Z0-9]+$/.test(d2));
});

test('generatePayosNumericOrderCode returns safe positive integers', () => {
  const code1 = generatePayosNumericOrderCode(1797924000123);
  const code2 = generatePayosNumericOrderCode(1797924000123);
  assert.ok(Number.isSafeInteger(code1) && code1 > 0);
  assert.ok(Number.isSafeInteger(code2) && code2 > 0);
});

test('resolvePublicOrigin prioritizes valid APP_URL and ignores placeholders', () => {
  assert.equal(
    resolvePublicOrigin('https://shop.run.app/path', 'localhost:3000', 'http'),
    'https://shop.run.app',
  );
  assert.equal(
    resolvePublicOrigin('MY_APP_URL', 'example.run.app', 'https'),
    'https://example.run.app',
  );
  assert.equal(
    resolvePublicOrigin(undefined, 'bad host/evil', 'http'),
    'http://localhost:3000',
  );
});
