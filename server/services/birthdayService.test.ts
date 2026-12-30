import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBirthdayVoucherCode,
  buildBirthdayVoucherDoc,
  buildEmployeeBirthdayTelegramText,
  isBirthdayMatch,
  normalizeBirthdayMonthDay,
} from './birthdayService';

test('normalizeBirthdayMonthDay parses YYYY-MM-DD and DD/MM/YYYY formats', () => {
  assert.equal(normalizeBirthdayMonthDay('1998-05-14'), '05-14');
  assert.equal(normalizeBirthdayMonthDay('14/05/1998'), '05-14');
  assert.equal(normalizeBirthdayMonthDay('5-9-2001'), '09-05');
  assert.equal(normalizeBirthdayMonthDay('invalid-date'), null);
  assert.equal(normalizeBirthdayMonthDay(''), null);
});

test('isBirthdayMatch matches exact MM-DD regardless of birth year', () => {
  assert.equal(isBirthdayMatch('1999-12-29', '12-29'), true);
  assert.equal(isBirthdayMatch('29/12/2003', '12-29'), true);
  assert.equal(isBirthdayMatch('1999-12-28', '12-29'), false);
});

test('buildBirthdayVoucherCode is deterministic per user and year', () => {
  const c1 = buildBirthdayVoucherCode('uid-abc-123', 2026);
  const c2 = buildBirthdayVoucherCode('uid-abc-123', 2026);
  const c3 = buildBirthdayVoucherCode('uid-abc-123', 2027);
  assert.equal(c1, c2);
  assert.notEqual(c1, c3);
  assert.match(c1, /^HPBD15-26[A-F0-9]{5}$/);
});

test('buildBirthdayVoucherDoc generates 15% off, 7-day expiry, single-use voucher', () => {
  const baseDate = new Date('2026-05-14T01:30:00.000Z');
  const res = buildBirthdayVoucherDoc({
    uid: 'user_42',
    customerName: 'Nguyễn Minh',
    year: 2026,
    now: baseDate,
  });
  assert.equal(res.voucher.discountType, 'percent');
  assert.equal(res.voucher.discountValue, 15);
  assert.equal(res.voucher.usageLimit, 1);
  assert.equal(res.voucher.usedCount, 0);
  assert.equal(res.voucher.active, true);
  const diffDays = (new Date(res.expiresAtIso).getTime() - baseDate.getTime()) / (24 * 60 * 60 * 1000);
  assert.equal(Math.round(diffDays), 7);
});

test('buildEmployeeBirthdayTelegramText formats employee reminder cleanly', () => {
  const msg = buildEmployeeBirthdayTelegramText({
    brandName: 'SỢI STORE',
    employeeName: 'Trần Lan',
    positionLabel: 'Thu ngân',
    email: 'lan@soistore.id.vn',
    birthday: '2000-05-14',
    todayYmd: '2026-05-14',
  });
  assert.ok(msg.includes('Trần Lan'));
  assert.ok(msg.includes('Thu ngân'));
  assert.ok(msg.includes('SỢI STORE'));
});
