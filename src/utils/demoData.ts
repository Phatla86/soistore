import type { Order, Product } from '../types';
import type { VerifiedOrderTrackingResponse } from './orderTracking';

export const DEMO_SAMPLE_TRACKING_CODE = 'SOI-DEMO88';
export const DEMO_SAMPLE_TRACKING_CONTACT = '0900000088';

export interface DemoAttendanceRecord {
  id: string;
  staffName: string;
  role: string;
  shift: string;
  checkInTime: string;
  checkOutTime: string;
  status: 'on_time' | 'late' | 'working';
  dateLabel: string;
}

export interface DemoKolCommissionRow {
  orderCode: string;
  dateLabel: string;
  orderTotalVnd: number;
  commissionVnd: number;
  status: 'unlocked' | 'holding' | 'pending';
}

export const DEMO_REVENUE_SERIES = [
  { day: 'T2', dayEn: 'Mon', revenue: 4200000, orders: 11 },
  { day: 'T3', dayEn: 'Tue', revenue: 5850000, orders: 15 },
  { day: 'T4', dayEn: 'Wed', revenue: 4920000, orders: 13 },
  { day: 'T5', dayEn: 'Thu', revenue: 7180000, orders: 19 },
  { day: 'T6', dayEn: 'Fri', revenue: 9450000, orders: 24 },
  { day: 'T7', dayEn: 'Sat', revenue: 12300000, orders: 31 },
  { day: 'CN', dayEn: 'Sun', revenue: 10680000, orders: 27 },
] as const;

export const DEMO_SHOWCASE_PRODUCTS: Product[] = [
  {
    id: 'demo-boxy-280',
    sku: 'SOI-BX280',
    name: 'Heavyweight Boxy Tee 280GSM',
    category: 'unisex',
    price: 300000,
    costPrice: 145000,
    compareAtPrice: 360000,
    description: 'Combed 100% cotton jersey, dropped shoulder boxy silhouette, thick 2.5cm ribbed collar.',
    material: '100% Combed Cotton 280GSM',
    fit: 'Boxy Oversize',
    imageUrl: '/assets/branding/icon-vintage.png',
    colors: [
      { name: 'Đen', hex: '#18181B' },
      { name: 'Trắng kem', hex: '#F4F1EA' },
      { name: 'Xám khói', hex: '#64748B' },
    ],
    sizes: ['S', 'M', 'L', 'XL'],
    stock: 48,
    ratingAvg: 4.9,
    ratingCount: 126,
    featured: true,
    active: true,
  },
  {
    id: 'demo-ess-250',
    sku: 'SOI-ES250',
    name: 'Essential Regular Tee 250GSM',
    category: 'men',
    price: 259000,
    costPrice: 120000,
    description: 'Pre-shrunk daily cotton tee with balanced chest and sleeve drape.',
    material: '100% Cotton 250GSM',
    fit: 'Regular',
    imageUrl: '/assets/branding/icon-vintage.png',
    colors: [
      { name: 'Trắng', hex: '#FFFFFF' },
      { name: 'Xanh navy', hex: '#1E293B' },
      { name: 'Nâu đất', hex: '#7C5A43' },
    ],
    sizes: ['S', 'M', 'L', 'XL'],
    stock: 64,
    ratingAvg: 4.8,
    ratingCount: 94,
    featured: true,
    active: true,
  },
  {
    id: 'demo-baby-240',
    sku: 'SOI-BB240',
    name: 'Soft Rib Baby Tee 240GSM',
    category: 'women',
    price: 249000,
    costPrice: 112000,
    description: 'Structured cotton baby tee crafted to sit cleanly at the waist.',
    material: 'Cotton Spandex 240GSM',
    fit: 'Baby / Fitted',
    imageUrl: '/assets/branding/icon-vintage.png',
    colors: [
      { name: 'Đen', hex: '#141414' },
      { name: 'Trắng kem', hex: '#FAF8F4' },
      { name: 'Be', hex: '#D6C7B2' },
    ],
    sizes: ['S', 'M', 'L', 'XL'],
    stock: 35,
    ratingAvg: 4.9,
    ratingCount: 78,
    featured: true,
    active: true,
  },
  {
    id: 'demo-wash-300',
    sku: 'SOI-WS300',
    name: 'Garment-Washed Vintage Tee 300GSM',
    category: 'unisex',
    price: 349000,
    costPrice: 168000,
    description: 'Enzyme-washed heavyweight jersey with subtle matte patina.',
    material: '100% Cotton 300GSM',
    fit: 'Boxy Drop',
    imageUrl: '/assets/branding/icon-vintage.png',
    colors: [
      { name: 'Đen wash', hex: '#2B2B2E' },
      { name: 'Xanh rêu', hex: '#4B5548' },
    ],
    sizes: ['S', 'M', 'L', 'XL'],
    stock: 19,
    ratingAvg: 4.9,
    ratingCount: 53,
    featured: false,
    active: true,
  },
];

export const DEMO_ORDERS: Order[] = [
  {
    id: 'demo-order-1',
    orderCode: 'SOI-DEMO88',
    userId: 'demo_user_1',
    customerName: 'Demo Buyer A',
    customerEmail: 'demo.buyer@example.com',
    customerPhone: '0900000088',
    shippingAddress: '*** (District 1, Ho Chi Minh City)',
    note: 'Deliver during office hours',
    items: [
      {
        productId: 'demo-boxy-280',
        name: 'Heavyweight Boxy Tee 280GSM',
        price: 300000,
        imageUrl: '/assets/branding/icon-vintage.png',
        size: 'L',
        color: 'Đen',
        quantity: 2,
      },
      {
        productId: 'demo-ess-250',
        name: 'Essential Regular Tee 250GSM',
        price: 259000,
        imageUrl: '/assets/branding/icon-vintage.png',
        size: 'M',
        color: 'Trắng kem',
        quantity: 1,
      },
    ],
    subtotal: 859000,
    comboDiscount: 85900,
    discount: 0,
    shippingFee: 0,
    total: 773100,
    voucherCode: '',
    paymentMethod: 'vietqr',
    paymentStatus: 'paid',
    paymentRef: 'DEMO-QR-88',
    status: 'shipping',
    shippingCarrier: 'ghn',
    waybillCode: 'GHN-DEMO8812',
    trackingNote: 'In transit via District 1 sorting hub',
    source: 'web',
    createdAt: '2026-12-29T08:15:00.000Z',
    updatedAt: '2026-12-30T14:40:00.000Z',
  },
  {
    id: 'demo-order-2',
    orderCode: 'SOI-DEMO42',
    userId: 'demo_user_2',
    customerName: 'Demo Buyer B',
    customerEmail: 'sample.b@example.com',
    customerPhone: '0900000042',
    shippingAddress: '*** (Cau Giay, Hanoi)',
    note: '',
    items: [
      {
        productId: 'demo-baby-240',
        name: 'Soft Rib Baby Tee 240GSM',
        price: 249000,
        imageUrl: '/assets/branding/icon-vintage.png',
        size: 'S',
        color: 'Trắng kem',
        quantity: 2,
      },
    ],
    subtotal: 498000,
    comboDiscount: 24900,
    discount: 0,
    shippingFee: 30000,
    total: 503100,
    voucherCode: '',
    paymentMethod: 'cod',
    paymentStatus: 'unpaid',
    paymentRef: '',
    status: 'confirmed',
    shippingCarrier: 'ghtk',
    waybillCode: 'GHTK-DEMO4209',
    trackingNote: 'Packing completed — awaiting pickup',
    source: 'web',
    createdAt: '2026-12-30T03:20:00.000Z',
    updatedAt: '2026-12-30T09:10:00.000Z',
  },
  {
    id: 'demo-order-3',
    orderCode: 'SOI-DEMO19',
    userId: 'demo_user_3',
    customerName: 'Demo Buyer C',
    customerEmail: 'sample.c@example.com',
    customerPhone: '0900000019',
    shippingAddress: '*** (Hai Chau, Da Nang)',
    note: 'Gift wrap requested',
    items: [
      {
        productId: 'demo-wash-300',
        name: 'Garment-Washed Vintage Tee 300GSM',
        price: 349000,
        imageUrl: '/assets/branding/icon-vintage.png',
        size: 'XL',
        color: 'Đen wash',
        quantity: 1,
      },
    ],
    subtotal: 349000,
    discount: 0,
    shippingFee: 30000,
    giftFee: 25000,
    total: 404000,
    voucherCode: '',
    paymentMethod: 'vietqr',
    paymentStatus: 'paid',
    paymentRef: 'DEMO-QR-19',
    status: 'delivered',
    shippingCarrier: 'vtp',
    waybillCode: 'VTP-DEMO1977',
    trackingNote: 'Delivered and signed by recipient',
    source: 'pos',
    createdAt: '2026-12-26T10:00:00.000Z',
    updatedAt: '2026-12-28T16:30:00.000Z',
  },
  {
    id: 'demo-order-4',
    orderCode: 'SOI-DEMO07',
    userId: 'demo_user_4',
    customerName: 'Demo Buyer D',
    customerEmail: 'sample.d@example.com',
    customerPhone: '0900000007',
    shippingAddress: '*** (Binh Thanh, Ho Chi Minh City)',
    note: '',
    items: [
      {
        productId: 'demo-ess-250',
        name: 'Essential Regular Tee 250GSM',
        price: 259000,
        imageUrl: '/assets/branding/icon-vintage.png',
        size: 'M',
        color: 'Xanh navy',
        quantity: 1,
      },
    ],
    subtotal: 259000,
    discount: 0,
    shippingFee: 30000,
    total: 289000,
    voucherCode: '',
    paymentMethod: 'cod',
    paymentStatus: 'unpaid',
    paymentRef: '',
    status: 'pending',
    trackingNote: 'Awaiting confirmation call',
    source: 'guest_web',
    createdAt: '2026-12-31T02:10:00.000Z',
    updatedAt: '2026-12-31T02:10:00.000Z',
  },
];

export const DEMO_ATTENDANCE_LOGS: DemoAttendanceRecord[] = [
  {
    id: 'att-1',
    staffName: 'Minh Anh (Demo)',
    role: 'Cashier',
    shift: 'Morning 08:30 – 14:30',
    checkInTime: '08:27',
    checkOutTime: '—',
    status: 'working',
    dateLabel: '31/12/2026',
  },
  {
    id: 'att-2',
    staffName: 'Gia Huy (Demo)',
    role: 'Warehouse',
    shift: 'Morning 08:30 – 14:30',
    checkInTime: '08:39',
    checkOutTime: '—',
    status: 'late',
    dateLabel: '31/12/2026',
  },
  {
    id: 'att-3',
    staffName: 'Thao Vy (Demo)',
    role: 'Support',
    shift: 'Evening 14:30 – 21:30',
    checkInTime: '14:25',
    checkOutTime: '21:32',
    status: 'on_time',
    dateLabel: '30/12/2026',
  },
];

export const DEMO_KOL_COMMISSIONS: DemoKolCommissionRow[] = [
  {
    orderCode: 'SOI-DEMO88',
    dateLabel: '29/12/2026',
    orderTotalVnd: 773100,
    commissionVnd: 77310,
    status: 'holding',
  },
  {
    orderCode: 'SOI-DEMO42',
    dateLabel: '30/12/2026',
    orderTotalVnd: 503100,
    commissionVnd: 50310,
    status: 'pending',
  },
  {
    orderCode: 'SOI-DEMO19',
    dateLabel: '26/12/2026',
    orderTotalVnd: 404000,
    commissionVnd: 40400,
    status: 'unlocked',
  },
];

export function buildDemoTrackingResult(
  orderCode: string,
): VerifiedOrderTrackingResponse {
  const codeUpper = orderCode.trim().toUpperCase();
  const match =
    DEMO_ORDERS.find((o) => o.orderCode.toUpperCase() === codeUpper) || DEMO_ORDERS[0];
  return {
    orderCode: match.orderCode,
    status: match.status,
    trackingStep:
      match.status === 'cancelled'
        ? 'cancelled'
        : match.status === 'delivered'
          ? 'delivered'
          : match.status === 'shipping'
            ? 'shipping'
            : match.status === 'confirmed'
              ? 'packing'
              : 'placed',
    paymentMethod: match.paymentMethod,
    paymentStatus: match.paymentStatus,
    maskedName: 'D*** A',
    maskedPhone: '******0088',
    maskedEmail: 'de***@example.com',
    maskedAddress: match.shippingAddress,
    items: match.items.map((it) => ({
      productId: it.productId,
      name: it.name,
      price: it.price,
      imageUrl: it.imageUrl,
      size: it.size,
      color: it.color,
      quantity: it.quantity,
    })),
    subtotal: match.subtotal,
    comboDiscount: match.comboDiscount || 0,
    wholesaleDiscount: match.wholesaleDiscount || 0,
    memberDiscount: match.memberDiscount || 0,
    voucherDiscount: match.discount || 0,
    voucherCode: match.voucherCode || '',
    giftFee: match.giftFee || 0,
    shippingFee: match.shippingFee,
    total: match.total,
    shippingCarrier: match.shippingCarrier,
    waybillCode: match.waybillCode || '',
    trackingNote: match.trackingNote,
    createdAtIso: typeof match.createdAt === 'string' ? match.createdAt : new Date().toISOString(),
    updatedAtIso: typeof match.updatedAt === 'string' ? match.updatedAt : new Date().toISOString(),
    isDemo: true,
  };
}
