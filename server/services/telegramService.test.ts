import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdvanceApprovalTelegramPayload,
  buildKolPayoutApprovalTelegramPayload,
  buildKpiApprovalTelegramPayload,
  buildLeaveSwapApprovalTelegramPayload,
  buildOrderApprovalTelegramPayload,
  buildOtTelegramInlineKeyboard,
  buildOtTelegramMessageText,
  buildReturnApprovalTelegramPayload,
  buildReviewApprovalTelegramPayload,
  buildStaffAuditAlertTelegramPayload,
  buildUniformApprovalTelegramPayload,
  buildVietQrQuickLink,
  extractTelegramTokenFromWebhookUrl,
  isAuthorizedTelegramApprover,
  parseTelegramCallbackData,
  parseTelegramOtCallbackData,
  resolveTelegramCredentials,
  verifyTelegramWebhookSecret,
} from './telegramService';
import type { OtRequestRecord } from '../../src/utils/hrWorkforce';

describe('telegramService OT approval helpers', () => {
  const sampleOt: OtRequestRecord = {
    id: 'ot-abc123',
    employeeId: 'emp-1',
    employeeEmail: 'minh@soistore.id.vn',
    employeeName: 'Trần Minh',
    positionLabel: 'Đóng gói',
    date: '2026-12-28',
    startTime: '18:00',
    endTime: '19:30',
    hours: 1.5,
    ratePerHour: 50_000,
    estimatedPay: 75_000,
    workDescription: 'Đóng gói 80 đơn flash sale tối',
    status: 'pending',
    createdAt: '2026-12-28T12:35:00Z',
  };

  it('extracts bot token from SHOP_ALERT_WEBHOOK_URL when TELEGRAM_BOT_TOKEN is unset', () => {
    assert.equal(
      extractTelegramTokenFromWebhookUrl('https://api.telegram.org/bot123456:ABC-DEF_xyz/sendMessage'),
      '123456:ABC-DEF_xyz',
    );
    assert.equal(extractTelegramTokenFromWebhookUrl('https://hooks.slack.com/services/a/b/c'), '');

    const prevToken = process.env.TELEGRAM_BOT_TOKEN;
    const prevWebhook = process.env.SHOP_ALERT_WEBHOOK_URL;
    const prevChat = process.env.TELEGRAM_CHAT_ID;
    try {
      delete process.env.TELEGRAM_BOT_TOKEN;
      process.env.SHOP_ALERT_WEBHOOK_URL = 'https://api.telegram.org/bot998877:TOKEN_FROM_URL/sendMessage';
      process.env.TELEGRAM_CHAT_ID = '-100123456789';
      const creds = resolveTelegramCredentials();
      assert.equal(creds.botToken, '998877:TOKEN_FROM_URL');
      assert.equal(creds.tokenSource, 'webhook_url');
      assert.equal(creds.chatId, '-100123456789');
      assert.equal(isAuthorizedTelegramApprover('-100123456789'), true);
      assert.equal(isAuthorizedTelegramApprover('999999999'), false);
    } finally {
      if (prevToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
      else process.env.TELEGRAM_BOT_TOKEN = prevToken;
      if (prevWebhook === undefined) delete process.env.SHOP_ALERT_WEBHOOK_URL;
      else process.env.SHOP_ALERT_WEBHOOK_URL = prevWebhook;
      if (prevChat === undefined) delete process.env.TELEGRAM_CHAT_ID;
      else process.env.TELEGRAM_CHAT_ID = prevChat;
    }
  });

  it('builds OT Telegram message and 1-row 2-button inline keyboard with exact callback_data', () => {
    const text = buildOtTelegramMessageText(sampleOt, 'SỢI STORE');
    assert.ok(text.includes('Trần Minh'));
    assert.ok(text.includes('Đóng gói'));
    assert.ok(text.includes('2026-12-28'));
    assert.ok(text.includes('18:00 – 19:30'));
    assert.ok(text.includes('1.5 giờ'));
    assert.ok(text.includes('75.000đ'));
    assert.ok(text.includes('50.000đ/h'));
    assert.ok(text.includes('Đóng gói 80 đơn flash sale tối'));

    const kb = buildOtTelegramInlineKeyboard(sampleOt);
    assert.equal(kb.inline_keyboard.length, 1);
    assert.equal(kb.inline_keyboard[0].length, 2);
    assert.equal(kb.inline_keyboard[0][0].text, '✅ Duyệt OT (+75.000đ)');
    assert.equal(kb.inline_keyboard[0][0].callback_data, 'ot_approve:ot-abc123');
    assert.equal(kb.inline_keyboard[0][1].text, '❌ Không duyệt');
    assert.equal(kb.inline_keyboard[0][1].callback_data, 'ot_reject:ot-abc123');
  });

  it('parses callback_data and verifies webhook secret with constant-time comparison', () => {
    assert.deepEqual(parseTelegramOtCallbackData('ot_approve:ot-abc123'), {
      action: 'approve',
      otId: 'ot-abc123',
    });
    assert.deepEqual(parseTelegramOtCallbackData('ot_reject:ot_999'), {
      action: 'reject',
      otId: 'ot_999',
    });
    assert.equal(parseTelegramOtCallbackData('other:123'), null);
    assert.equal(parseTelegramOtCallbackData('ot_approve:../bad'), null);

    assert.equal(verifyTelegramWebhookSecret('my-secret-token', 'my-secret-token'), true);
    assert.equal(verifyTelegramWebhookSecret('wrong-token', 'my-secret-token'), false);
    assert.equal(verifyTelegramWebhookSecret(undefined, 'my-secret-token'), false);
    assert.equal(verifyTelegramWebhookSecret(undefined, ''), true);
  });

  it('parses all 10 callback patterns covering the 9 approval workflows', () => {
    const cases: Array<[string, { kind: string; decision: 'approve' | 'reject'; rawAction: string; targetId: string }]> = [
      ['ot_approve:ot-1', { kind: 'ot', decision: 'approve', rawAction: 'approve', targetId: 'ot-1' }],
      ['ot_reject:ot-1', { kind: 'ot', decision: 'reject', rawAction: 'reject', targetId: 'ot-1' }],
      ['order_confirm:ord-1', { kind: 'order', decision: 'approve', rawAction: 'confirm', targetId: 'ord-1' }],
      ['order_cancel:ord-1', { kind: 'order', decision: 'reject', rawAction: 'cancel', targetId: 'ord-1' }],
      ['return_approve:ret-1', { kind: 'return', decision: 'approve', rawAction: 'approve', targetId: 'ret-1' }],
      ['return_reject:ret-1', { kind: 'return', decision: 'reject', rawAction: 'reject', targetId: 'ret-1' }],
      ['leave_approve:lv-1', { kind: 'leave', decision: 'approve', rawAction: 'approve', targetId: 'lv-1' }],
      ['leave_reject:lv-1', { kind: 'leave', decision: 'reject', rawAction: 'reject', targetId: 'lv-1' }],
      ['kpi_approve:skpi.1', { kind: 'kpi', decision: 'approve', rawAction: 'approve', targetId: 'skpi.1' }],
      ['kpi_reject:rkpi-1', { kind: 'kpi', decision: 'reject', rawAction: 'reject', targetId: 'rkpi-1' }],
      ['advance_approve:adv-1', { kind: 'advance', decision: 'approve', rawAction: 'approve', targetId: 'adv-1' }],
      ['advance_reject:adv-1', { kind: 'advance', decision: 'reject', rawAction: 'reject', targetId: 'adv-1' }],
      ['payout_approve:pay-1', { kind: 'payout', decision: 'approve', rawAction: 'approve', targetId: 'pay-1' }],
      ['payout_reject:pay-1', { kind: 'payout', decision: 'reject', rawAction: 'reject', targetId: 'pay-1' }],
      ['review_approve:rev-1', { kind: 'review', decision: 'approve', rawAction: 'approve', targetId: 'rev-1' }],
      ['review_hide:rev-1', { kind: 'review', decision: 'reject', rawAction: 'hide', targetId: 'rev-1' }],
      ['uniform_accept:uni-1', { kind: 'uniform', decision: 'approve', rawAction: 'accept', targetId: 'uni-1' }],
      ['uniform_skip:uni-1', { kind: 'uniform', decision: 'reject', rawAction: 'skip', targetId: 'uni-1' }],
      ['stock_ok:log-1', { kind: 'stock', decision: 'approve', rawAction: 'ok', targetId: 'log-1' }],
      ['stock_revert:log-1', { kind: 'stock', decision: 'reject', rawAction: 'revert', targetId: 'log-1' }],
    ];
    for (const [raw, expected] of cases) {
      assert.deepEqual(parseTelegramCallbackData(raw), expected);
    }
    assert.equal(parseTelegramCallbackData('unknown_approve:123'), null);
    assert.equal(parseTelegramCallbackData('order_confirm:../bad'), null);
  });

  it('builds VietQR quick links and approval payloads for orders, returns, leave, KPI, advances, payouts, reviews, uniform, and stock alerts', () => {
    const qr = buildVietQrQuickLink('Vietcombank - 0071001234567 - NGUYEN VAN A', 550_000, 'HOA HONG KOL01');
    assert.ok(qr);
    assert.equal(qr.bankId, 'VCB');
    assert.equal(qr.accountNo, '0071001234567');
    assert.ok(qr.url.includes('img.vietqr.io/image/VCB-0071001234567-compact2.png'));
    assert.ok(qr.url.includes('amount=550000'));
    assert.equal(buildVietQrQuickLink('No bank here', 100_000, 'TEST'), null);

    const orderPayload = buildOrderApprovalTelegramPayload({
      orderId: 'ord-9', orderCode: 'SOI-9', customerName: 'An', customerPhone: '0901234567', total: 350_000,
    });
    assert.equal(orderPayload.replyMarkup.inline_keyboard[0][0].callback_data, 'order_confirm:ord-9');
    assert.equal(orderPayload.replyMarkup.inline_keyboard[0][1].callback_data, 'order_cancel:ord-9');

    const retPayload = buildReturnApprovalTelegramPayload({
      id: 'ret-9', orderCode: 'SOI-9', customerName: 'An', customerPhone: '0901234567', type: 'exchange', requestedSize: 'XL', reason: 'Chật vai',
    });
    assert.ok(retPayload.text.includes('Đổi size → XL'));
    assert.equal(retPayload.replyMarkup.inline_keyboard[0][0].callback_data, 'return_approve:ret-9');

    const leavePayload = buildLeaveSwapApprovalTelegramPayload({
      id: 'lv-9', requesterName: 'Minh', type: 'swap', date: '2026-12-30', shiftLabel: 'Sáng', targetEmployeeName: 'Lan', reason: 'Có việc gấp',
    });
    assert.ok(leavePayload.text.includes('Lan'));
    assert.equal(leavePayload.replyMarkup.inline_keyboard[0][0].callback_data, 'leave_approve:lv-9');

    const kpiPayload = buildKpiApprovalTelegramPayload({
      id: 'sk-9', staffName: 'Minh', dateOrMonth: '2026-12-28', shiftOrRoleLabel: 'Ca sáng', summaryLine: '40 đơn / 100%',
    });
    assert.equal(kpiPayload.replyMarkup.inline_keyboard[0][0].callback_data, 'kpi_approve:sk-9');

    const advPayload = buildAdvanceApprovalTelegramPayload({
      id: 'adv-9', employeeName: 'Minh', month: '2026-12', amount: 1_000_000, reason: 'Đóng tiền nhà',
    });
    assert.equal(advPayload.replyMarkup.inline_keyboard[0][0].callback_data, 'advance_approve:adv-9');

    const payoutPayload = buildKolPayoutApprovalTelegramPayload({
      id: 'pay-9', kolName: 'Linh KOL', affiliateCode: 'LINH10', amount: 550_000, bankInfo: 'MB Bank 9988776655',
    });
    assert.ok(payoutPayload.text.includes('img.vietqr.io/image/MB-9988776655'));
    assert.equal(payoutPayload.replyMarkup.inline_keyboard.length, 2);
    assert.equal(payoutPayload.replyMarkup.inline_keyboard[1][0].url?.includes('MB-9988776655'), true);

    const lowReview = buildReviewApprovalTelegramPayload({
      id: 'rev-low', productName: 'Áo Boxy', userName: 'Khách', rating: 2, comment: 'Hơi mỏng',
    });
    assert.ok(lowReview.text.includes('ƯU TIÊN CAO'));
    const highReview = buildReviewApprovalTelegramPayload({
      id: 'rev-hi', productName: 'Áo Boxy', userName: 'Khách', rating: 5, comment: 'Rất đẹp',
    });
    assert.equal(highReview.text.includes('ƯU TIÊN CAO'), false);

    const uniPayload = buildUniformApprovalTelegramPayload({
      id: 'uni-9', requestCode: 'UNI-9', customerName: 'CLB A', customerPhone: '0909000111', productName: 'Tee Basic', totalQty: 30, estimatedTotal: 5_400_000,
    });
    assert.equal(uniPayload.replyMarkup.inline_keyboard[0][0].callback_data, 'uniform_accept:uni-9');

    const stockPayload = buildStaffAuditAlertTelegramPayload({
      id: 'log-9', actionType: 'paid_order_cancel', actorName: 'Staff A', actorEmail: 'staff@soistore.id.vn', targetLabel: 'SOI-9', summary: 'Hủy đơn đã thu tiền',
    });
    assert.ok(stockPayload.text.includes('HỦY ĐƠN ĐÃ THU TIỀN'));
    assert.equal(stockPayload.replyMarkup.inline_keyboard[0][1].callback_data, 'stock_revert:log-9');
  });
});
