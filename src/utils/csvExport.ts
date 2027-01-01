import type { Order, Product } from '../types';
import type { PayslipRecord } from './hrWorkforce';

export const UTF8_BOM = '\uFEFF';

export type CsvCell = string | number | boolean | null | undefined;

export function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildCsvContent(
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<CsvCell>>,
): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return `${UTF8_BOM}${[headerLine, ...bodyLines].join('\r\n')}`;
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const content = csvContent.startsWith(UTF8_BOM) ? csvContent : `${UTF8_BOM}${csvContent}`;
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatIsoDateLabel(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString('vi-VN');
  }
  if (typeof value === 'number') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleString('vi-VN');
  }
  if (typeof value === 'object' && value !== null) {
    const maybe = value as { toDate?: () => Date; toMillis?: () => number; seconds?: number };
    if (typeof maybe.toDate === 'function') {
      return maybe.toDate().toLocaleString('vi-VN');
    }
    if (typeof maybe.toMillis === 'function') {
      return new Date(maybe.toMillis()).toLocaleString('vi-VN');
    }
    if (typeof maybe.seconds === 'number') {
      return new Date(maybe.seconds * 1000).toLocaleString('vi-VN');
    }
  }
  return '';
}

const ORDER_STATUS_VI: Record<string, string> = {
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  shipping: 'Đang giao hàng',
  delivered: 'Đã giao',
  cancelled: 'Đã hủy',
};

const PAYMENT_STATUS_VI: Record<string, string> = {
  unpaid: 'Chưa thanh toán',
  paid: 'Đã thanh toán',
  refunded: 'Đã hoàn tiền',
};

const PAYMENT_METHOD_VI: Record<string, string> = {
  vietqr: 'VietQR',
  bank2: 'Chuyển khoản NH 2',
  vietqr_secondary: 'Chuyển khoản NH 2',
  card: 'Thẻ online',
  cod: 'COD',
};

export function buildOrdersExportCsv(orders: ReadonlyArray<Order>): string {
  const headers = [
    'Mã đơn hàng',
    'Ngày đặt',
    'Khách hàng',
    'Số điện thoại',
    'Email',
    'Địa chỉ giao hàng',
    'Sản phẩm (Màu/Size x SL)',
    'Phương thức TT',
    'Trạng thái TT',
    'Trạng thái đơn',
    'Đơn vị VC',
    'Mã vận đơn',
    'Tạm tính (đ)',
    'Giảm giá (đ)',
    'Phí ship (đ)',
    'Tổng tiền (đ)',
    'Ghi chú',
  ];

  const rows = orders.map((order) => {
    const itemsSummary = (order.items ?? [])
      .map((item) => {
        const variant = [item.color, item.size ? `Size ${item.size}` : '']
          .filter(Boolean)
          .join('/');
        return `${item.name}${variant ? ` (${variant})` : ''} x${item.quantity}`;
      })
      .join('; ');
    const totalDiscount =
      (order.discount ?? 0) +
      (order.memberDiscount ?? 0) +
      (order.comboDiscount ?? 0) +
      (order.wholesaleDiscount ?? 0) +
      (order.pointsDiscount ?? 0);

    return [
      order.orderCode,
      formatIsoDateLabel(order.createdAt),
      order.customerName,
      order.customerPhone,
      order.customerEmail ?? '',
      order.shippingAddress,
      itemsSummary,
      PAYMENT_METHOD_VI[order.paymentMethod] ?? order.paymentMethod,
      PAYMENT_STATUS_VI[order.paymentStatus] ?? order.paymentStatus,
      ORDER_STATUS_VI[order.status] ?? order.status,
      order.shippingCarrier?.toUpperCase() ?? '',
      order.waybillCode ?? '',
      Math.round(order.subtotal ?? 0),
      Math.round(totalDiscount),
      Math.round(order.shippingFee ?? 0),
      Math.round(order.total ?? 0),
      order.note ?? '',
    ];
  });

  return buildCsvContent(headers, rows);
}

export function buildInventoryExportCsv(products: ReadonlyArray<Product>): string {
  const headers = [
    'Mã SKU',
    'Tên sản phẩm',
    'Danh mục',
    'Phân loại (Màu - Size)',
    'Tồn kho',
    'Giá nhập (đ)',
    'Giá bán (đ)',
    'Giá trị tồn (đ)',
    'Trạng thái',
  ];

  const rows: Array<Array<CsvCell>> = [];
  for (const product of products) {
    const variantMap = product.variantStock ?? {};
    const variantEntries = Object.entries(variantMap);
    const statusLabel = product.active ? 'Đang bán' : 'Đang ẩn';

    if (variantEntries.length === 0) {
      const qty = Math.max(0, Math.round(product.stock ?? 0));
      const cost = Math.round(product.costPrice ?? 0);
      rows.push([
        product.sku,
        product.name,
        product.category,
        'Tổng thể',
        qty,
        cost,
        Math.round(product.price ?? 0),
        qty * cost,
        statusLabel,
      ]);
      continue;
    }

    for (const [key, rawQty] of variantEntries) {
      const [color, size] = key.split('__');
      const variantLabel = [color, size ? `Size ${size}` : ''].filter(Boolean).join(' - ') || key;
      const qty = Math.max(0, Math.round(Number(rawQty) || 0));
      const cost = Math.round(product.costPrice ?? 0);
      rows.push([
        product.sku,
        product.name,
        product.category,
        variantLabel,
        qty,
        cost,
        Math.round(product.price ?? 0),
        qty * cost,
        statusLabel,
      ]);
    }
  }

  return buildCsvContent(headers, rows);
}

export function buildPayrollExportCsv(
  payslips: ReadonlyArray<PayslipRecord>,
  month: string,
): string {
  const headers = [
    'Kỳ lương',
    'Họ và tên',
    'Email',
    'Chức vụ',
    'Bậc lương',
    'Số công',
    'Giờ làm chuẩn',
    'Giờ OT',
    'Đi trễ (phút)',
    'Lương cơ bản (đ)',
    'Lương OT (đ)',
    'Phụ cấp cơm (đ)',
    'Thưởng KPI (đ)',
    'Hoa hồng bán hàng (đ)',
    'Phạt trễ (đ)',
    'Khấu trừ tạm ứng (đ)',
    'Tổng thu nhập (đ)',
    'Thực lĩnh (đ)',
    'Trạng thái',
  ];

  const rows = payslips.map((p) => [
    p.month || month,
    p.employeeName,
    p.employeeEmail,
    p.positionLabel,
    `Bậc ${p.gradeLevel}`,
    p.workedDays,
    p.workedHours,
    p.overtimeHours,
    p.lateMinutes,
    Math.round(p.basePay ?? 0),
    Math.round(p.overtimePay ?? 0),
    Math.round(p.mealAllowance ?? 0),
    Math.round(p.kpiBonus ?? 0),
    Math.round(p.salesCommission ?? 0),
    Math.round(p.latePenalty ?? 0),
    Math.round(p.advanceDeducted ?? 0),
    Math.round(p.grossPay ?? 0),
    Math.round(p.netPay ?? 0),
    p.status === 'published' ? 'Đã phát hành' : 'Bản nháp',
  ]);

  return buildCsvContent(headers, rows);
}
