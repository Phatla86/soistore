import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UTF8_BOM,
  buildCsvContent,
  buildInventoryExportCsv,
  buildOrdersExportCsv,
  buildPayrollExportCsv,
  escapeCsvCell,
} from './csvExport';
import type { Order, Product } from '../types';
import type { PayslipRecord } from './hrWorkforce';

test('escapeCsvCell properly escapes quotes, commas, and newlines', () => {
  assert.equal(escapeCsvCell('Áo thun'), 'Áo thun');
  assert.equal(escapeCsvCell('Áo "Boxy", Đen'), '"Áo ""Boxy"", Đen"');
  assert.equal(escapeCsvCell('Dòng 1\nDòng 2'), '"Dòng 1\nDòng 2"');
  assert.equal(escapeCsvCell(null), '');
  assert.equal(escapeCsvCell(undefined), '');
  assert.equal(escapeCsvCell(289000), '289000');
});

test('escapeCsvCell neutralizes spreadsheet formula injection on strings without altering numbers', () => {
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeCsvCell('+84938906681'), "'+84938906681");
  assert.equal(escapeCsvCell('-2+3'), "'-2+3");
  assert.equal(escapeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(escapeCsvCell('=1+1, "hi"'), `"'=1+1, ""hi"""`);
  assert.equal(escapeCsvCell(-15), '-15');
  assert.equal(escapeCsvCell(289000), '289000');
});

test('buildCsvContent prepends UTF-8 BOM for Vietnamese Excel compatibility', () => {
  const csv = buildCsvContent(['Tên', 'Giá'], [['Áo thun SỢI', 299000]]);
  assert.equal(csv.startsWith(UTF8_BOM), true);
  assert.equal(csv, `${UTF8_BOM}Tên,Giá\r\nÁo thun SỢI,299000`);
});

test('buildOrdersExportCsv formats Vietnamese headers and order items safely', () => {
  const sampleOrder: Order = {
    id: 'ord-1',
    orderCode: 'SOI-001',
    userId: 'u-1',
    customerName: 'Nguyễn Văn An',
    customerPhone: '0938906681',
    customerEmail: 'an@example.com',
    shippingAddress: '123 Nguyễn Huệ, Q.1, TP.HCM',
    note: 'Giao giờ hành chính, gọi trước',
    items: [
      {
        productId: 'p-1',
        name: 'Áo thun "Heavy"',
        price: 299000,
        quantity: 2,
        color: 'Đen',
        size: 'L',
        imageUrl: '',
      },
    ],
    subtotal: 598000,
    discount: 50000,
    shippingFee: 0,
    total: 548000,
    voucherCode: '',
    paymentMethod: 'cod',
    paymentStatus: 'unpaid',
    paymentRef: '',
    status: 'pending',
    trackingNote: '',
    shippingCarrier: 'ghn',
    waybillCode: 'GHN123',
    createdAt: '2026-12-30T08:00:00.000Z',
  };

  const csv = buildOrdersExportCsv([sampleOrder]);
  assert.equal(csv.startsWith(UTF8_BOM), true);
  assert.match(csv, /Mã đơn hàng/);
  assert.match(csv, /SOI-001/);
  assert.match(csv, /"123 Nguyễn Huệ, Q\.1, TP\.HCM"/);
  assert.match(csv, /"Áo thun ""Heavy"" \(Đen\/Size L\) x2"/);
  assert.match(csv, /548000/);
});

test('buildInventoryExportCsv expands variantStock rows cleanly', () => {
  const sampleProduct = {
    id: 'p-1',
    sku: 'SOI-BOX-01',
    name: 'Áo Boxy Cotton 280GSM',
    category: 'unisex',
    price: 349000,
    costPrice: 150000,
    stock: 15,
    active: true,
    variantStock: { 'Đen__M': 10, 'Đen__L': 5 },
    colors: [],
    sizes: ['M', 'L'],
    images: [],
    description: '',
    material: '',
    fit: '',
  } as unknown as Product;

  const csv = buildInventoryExportCsv([sampleProduct]);
  assert.equal(csv.startsWith(UTF8_BOM), true);
  assert.match(csv, /Đen - Size M,10,150000,349000,1500000/);
  assert.match(csv, /Đen - Size L,5,150000,349000,750000/);
});

test('buildPayrollExportCsv exports monthly payroll rows with UTF-8 BOM', () => {
  const samplePayslip: PayslipRecord = {
    id: 'pay-1',
    month: '2026-12',
    employeeId: 'e-1',
    employeeEmail: 'nv@soistore.id.vn',
    employeeName: 'Trần Thị Bình',
    positionLabel: 'Thu ngân',
    gradeLevel: 2,
    workedDays: 24,
    workedHours: 192,
    overtimeHours: 5,
    lateMinutes: 10,
    basePay: 7000000,
    overtimePay: 300000,
    mealAllowance: 600000,
    kpiBonus: 500000,
    salesCommission: 200000,
    latePenalty: 50000,
    advanceDeducted: 1000000,
    grossPay: 8600000,
    netPay: 7550000,
    status: 'published',
  };

  const csv = buildPayrollExportCsv([samplePayslip], '2026-12');
  assert.equal(csv.startsWith(UTF8_BOM), true);
  assert.match(csv, /Kỳ lương/);
  assert.match(csv, /Trần Thị Bình/);
  assert.match(csv, /7550000/);
  assert.match(csv, /Đã phát hành/);
});
