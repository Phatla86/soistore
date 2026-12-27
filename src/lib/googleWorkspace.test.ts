import assert from 'node:assert/strict';
import test from 'node:test';
import { GOOGLE_WORKSPACE_SCOPES, buildPayslipEmailBody, buildRfc2822Message } from './googleWorkspace';

test('GOOGLE_WORKSPACE_SCOPES contains Sheets, Gmail, and Calendar scopes', () => {
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/spreadsheets'));
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/gmail.send'));
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/gmail.readonly'));
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/calendar.events'));
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/calendar.readonly'));
});

test('buildRfc2822Message returns valid base64url MIME payload with UTF-8 subject', () => {
  const raw = buildRfc2822Message({
    to: 'khach@example.com',
    subject: 'Thông báo đơn hàng SOI',
    body: 'Cảm ơn bạn đã đặt áo tại SOI Studio.',
  });
  assert.ok(!raw.includes('+'));
  assert.ok(!raw.includes('/'));
  assert.ok(!raw.includes('='));
  const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
  const decoded = Buffer.from(normalized, 'base64').toString('utf8');
  assert.ok(decoded.includes('To: khach@example.com'));
  assert.ok(decoded.includes('Subject: =?UTF-8?B?'));
  assert.ok(decoded.includes('Cảm ơn bạn đã đặt áo tại SOI Studio.'));
});

test('buildPayslipEmailBody formats period, earnings, deductions, and net pay cleanly', () => {
  const body = buildPayslipEmailBody(
    {
      month: '2026-12',
      employeeName: 'Trần Minh',
      positionLabel: 'Thu ngân',
      gradeLevel: 2,
      workedDays: 22,
      workedHours: 176,
      overtimeHours: 4,
      basePay: 7_392_000,
      overtimePay: 252_000,
      mealAllowance: 770_000,
      kpiBonus: 500_000,
      salesCommission: 320_000,
      lateMinutes: 15,
      latePenalty: 50_000,
      advanceDeducted: 500_000,
      netPay: 8_684_000,
    },
    'SỢI Studio',
  );
  assert.ok(body.includes('Xin chào Trần Minh'));
  assert.ok(body.includes('kỳ 2026-12'));
  assert.ok(body.includes('Thu ngân - Bậc 2'));
  assert.ok(body.includes('8.684.000đ'));
  assert.ok(body.includes('4h OT'));
  assert.ok(body.includes('Xác nhận đã xem'));
});

