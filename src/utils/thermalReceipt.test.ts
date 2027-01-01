import test from 'node:test';
import assert from 'node:assert/strict';
import type { ShopInfo } from '../types';
import type { PosReceiptRecord } from './features';
import {
  buildThermalReceiptHtml,
  buildThermalReceiptPrintCss,
  countReceiptItems,
  extractCustomerNameFromNote,
  formatReceiptPaymentLabel,
  formatReceiptVnd,
  formatShortReceiptDateTime,
  getReceiptPaperSpec,
  toThermalReceiptData,
} from './thermalReceipt';

const sampleShopInfo: Pick<ShopInfo, 'brandName' | 'address' | 'hotline'> = {
  brandName: 'SỢI STORE',
  address: 'TP. Hồ Chí Minh',
  hotline: '0938 906 681',
};

const sampleReceipt: PosReceiptRecord = {
  id: 'rcpt-1',
  receiptCode: 'POS-M3BBV',
  items: [
    {
      productId: 'p1',
      name: 'Áo thun Heavyweight 280GSM',
      sku: 'SOI-HW-01',
      color: 'Mặc định',
      size: 'L',
      quantity: 2,
      unitPrice: 250000,
    },
  ],
  subtotal: 500000,
  discount: 50000,
  total: 450000,
  paymentMethod: 'cash',
  customerPhone: '0901234567',
  note: 'Khách: Nguyễn Minh · Ghi chú thử',
  cashierName: 'Lê Phát',
  createdAt: '2026-12-29T01:29:00.000Z',
};

test('getReceiptPaperSpec returns exact K80 and K58 thermal dimensions', () => {
  const k80 = getReceiptPaperSpec('k80');
  assert.equal(k80.pageWidthMm, 80);
  assert.equal(k80.contentWidthMm, 72);

  const k58 = getReceiptPaperSpec('k58');
  assert.equal(k58.pageWidthMm, 58);
  assert.equal(k58.contentWidthMm, 48);
});

test('formatting helpers render clean Vietnamese labels and counts', () => {
  assert.equal(formatReceiptVnd(250000), '250.000đ');
  assert.equal(formatReceiptPaymentLabel('cash'), 'Tiền mặt');
  assert.equal(formatReceiptPaymentLabel('vietqr'), 'Chuyển khoản');
  assert.equal(extractCustomerNameFromNote('Khách: Trần An · Voucher: SALE10'), 'Trần An');
  assert.equal(extractCustomerNameFromNote('Ghi chú thường'), '');
  assert.equal(countReceiptItems(sampleReceipt), 2);
  assert.match(formatShortReceiptDateTime(sampleReceipt.createdAt), /^\d{2}\/\d{2} · \d{2}:\d{2}$/);
});

test('buildThermalReceiptPrintCss enforces pure B/W contrast and centered @page rules', () => {
  const k80Css = buildThermalReceiptPrintCss('k80');
  assert.ok(k80Css.includes('size: 80mm auto;'));
  assert.ok(k80Css.includes('width: 72mm;'));
  assert.ok(k80Css.includes('margin: 0 auto;'));
  assert.ok(k80Css.includes('color: #000000;'));

  const k58Css = buildThermalReceiptPrintCss('k58');
  assert.ok(k58Css.includes('size: 58mm auto;'));
  assert.ok(k58Css.includes('width: 48mm;'));
});

test('buildThermalReceiptHtml includes required sections and escapes untrusted fields', () => {
  const untrusted: PosReceiptRecord = {
    ...sampleReceipt,
    note: 'Khách: <script>alert(1)</script>',
  };
  const data = toThermalReceiptData(untrusted, sampleShopInfo, {
    cashGiven: 500000,
    changeDue: 50000,
  });
  const html = buildThermalReceiptHtml(data, 'k58');

  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('receipt-k58'));
  assert.ok(html.includes('SỢI STORE'));
  assert.ok(html.includes('0938 906 681'));
  assert.ok(html.includes('PHIẾU THANH TOÁN'));
  assert.ok(html.includes('POS-M3BBV'));
  assert.ok(html.includes('ĐÃ THANH TOÁN'));
  assert.ok(html.includes('Đổi size miễn phí trong 7 ngày'));
  assert.ok(html.includes('soistore.id.vn'));
  assert.ok(html.includes('Tiền khách đưa'));
  assert.ok(html.includes('50.000đ'));

  const htmlEn = buildThermalReceiptHtml(data, 'k80', 'en');
  assert.ok(htmlEn.includes('<html lang="en">'));
  assert.ok(htmlEn.includes('SALES RECEIPT'));
  assert.ok(htmlEn.includes('PAID'));
  assert.ok(htmlEn.includes('7-day free size exchange'));
  assert.ok(htmlEn.includes('Cash Tendered'));
});
