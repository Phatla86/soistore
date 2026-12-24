import type { ShippingCarrier, Voucher } from '../types';

export type ShippingZone = 'hcm' | 'hn' | 'south' | 'central' | 'north';

export interface ProvinceOption {
  code: string;
  name: string;
  zone: ShippingZone;
}

export const VIETNAM_PROVINCES: ProvinceOption[] = [
  { code: 'HCM', name: 'TP. Hồ Chí Minh', zone: 'hcm' },
  { code: 'HN', name: 'Hà Nội', zone: 'hn' },
  { code: 'DN', name: 'Đà Nẵng', zone: 'central' },
  { code: 'BD', name: 'Bình Dương', zone: 'south' },
  { code: 'DNI', name: 'Đồng Nai', zone: 'south' },
  { code: 'CT', name: 'Cần Thơ', zone: 'south' },
  { code: 'BRVT', name: 'Bà Rịa - Vũng Tàu', zone: 'south' },
  { code: 'LA', name: 'Long An', zone: 'south' },
  { code: 'TG', name: 'Tiền Giang', zone: 'south' },
  { code: 'AG', name: 'An Giang', zone: 'south' },
  { code: 'KG', name: 'Kiên Giang', zone: 'south' },
  { code: 'KH', name: 'Khánh Hòa', zone: 'central' },
  { code: 'TTH', name: 'Thừa Thiên Huế', zone: 'central' },
  { code: 'LD', name: 'Lâm Đồng', zone: 'central' },
  { code: 'DLK', name: 'Đắk Lắk', zone: 'central' },
  { code: 'QNM', name: 'Quảng Nam', zone: 'central' },
  { code: 'BDI', name: 'Bình Định', zone: 'central' },
  { code: 'NA', name: 'Nghệ An', zone: 'central' },
  { code: 'TH', name: 'Thanh Hóa', zone: 'north' },
  { code: 'HP', name: 'Hải Phòng', zone: 'north' },
  { code: 'QN', name: 'Quảng Ninh', zone: 'north' },
  { code: 'BN', name: 'Bắc Ninh', zone: 'north' },
  { code: 'HD', name: 'Hải Dương', zone: 'north' },
  { code: 'VP', name: 'Vĩnh Phúc', zone: 'north' },
  { code: 'TN', name: 'Thái Nguyên', zone: 'north' },
  { code: 'TB', name: 'Thái Bình', zone: 'north' },
  { code: 'ND', name: 'Nam Định', zone: 'north' },
  { code: 'NB', name: 'Ninh Bình', zone: 'north' },
  { code: 'OTHER_SOUTH', name: 'Tỉnh thành khác (Miền Nam)', zone: 'south' },
  { code: 'OTHER_CENTRAL', name: 'Tỉnh thành khác (Miền Trung & Tây Nguyên)', zone: 'central' },
  { code: 'OTHER_NORTH', name: 'Tỉnh thành khác (Miền Bắc)', zone: 'north' },
];

export interface CarrierInfo {
  id: ShippingCarrier;
  name: string;
  shortName: string;
  etaByZone: Record<ShippingZone, string>;
  surchargeByZone: Record<ShippingZone, number>;
}

export const SHIPPING_CARRIERS: Record<ShippingCarrier, CarrierInfo> = {
  standard: {
    id: 'standard',
    name: 'Giao tiêu chuẩn SỢI Express',
    shortName: 'Tiêu chuẩn',
    etaByZone: {
      hcm: 'Trong 24h',
      hn: '2–3 ngày',
      south: '1–2 ngày',
      central: '2–3 ngày',
      north: '3–4 ngày',
    },
    surchargeByZone: {
      hcm: -8000,
      hn: 0,
      south: -2000,
      central: 2000,
      north: 5000,
    },
  },
  ghn: {
    id: 'ghn',
    name: 'Giao Hàng Nhanh (GHN)',
    shortName: 'GHN',
    etaByZone: {
      hcm: 'Giao nhanh 4–24h',
      hn: '1–2 ngày',
      south: '1 ngày',
      central: '2 ngày',
      north: '2–3 ngày',
    },
    surchargeByZone: {
      hcm: -5000,
      hn: 4000,
      south: 0,
      central: 5000,
      north: 8000,
    },
  },
  ghtk: {
    id: 'ghtk',
    name: 'Giao Hàng Tiết Kiệm (GHTK)',
    shortName: 'GHTK',
    etaByZone: {
      hcm: '1 ngày',
      hn: '2–3 ngày',
      south: '1–2 ngày',
      central: '2–3 ngày',
      north: '3 ngày',
    },
    surchargeByZone: {
      hcm: -10000,
      hn: -2000,
      south: -5000,
      central: 0,
      north: 2000,
    },
  },
  vtp: {
    id: 'vtp',
    name: 'Viettel Post (VTP)',
    shortName: 'Viettel Post',
    etaByZone: {
      hcm: '1–2 ngày',
      hn: '1–2 ngày',
      south: '1–2 ngày',
      central: '2 ngày',
      north: '2–3 ngày',
    },
    surchargeByZone: {
      hcm: -5000,
      hn: 0,
      south: 0,
      central: 3000,
      north: 4000,
    },
  },
};

export function normalizeCarrier(raw: unknown): ShippingCarrier {
  if (raw === 'ghn' || raw === 'ghtk' || raw === 'vtp' || raw === 'standard') return raw;
  return 'standard';
}

export function formatCarrierLabel(carrier?: ShippingCarrier): string {
  if (!carrier || !(carrier in SHIPPING_CARRIERS)) return 'Tiêu chuẩn';
  return SHIPPING_CARRIERS[carrier].shortName;
}

export function findProvince(codeOrName?: string): ProvinceOption {
  const clean = (codeOrName || '').trim().toLowerCase();
  if (!clean) return VIETNAM_PROVINCES[0];
  const exact = VIETNAM_PROVINCES.find(
    (p) => p.code.toLowerCase() === clean || p.name.toLowerCase() === clean,
  );
  if (exact) return exact;
  if (clean.includes('hà nội') || clean.includes('ha noi')) return VIETNAM_PROVINCES[1];
  if (clean.includes('đà nẵng') || clean.includes('da nang')) return VIETNAM_PROVINCES[2];
  return VIETNAM_PROVINCES[0];
}

export function calculateCarrierShippingQuote(params: {
  subtotal: number;
  carrier?: ShippingCarrier;
  province?: string;
  baseShippingFee: number;
  freeShipThreshold: number;
  voucher?: Voucher | null;
}): {
  carrier: ShippingCarrier;
  carrierName: string;
  provinceName: string;
  zone: ShippingZone;
  rawFee: number;
  shippingFee: number;
  freeShipApplied: boolean;
  etaText: string;
} {
  const carrier = normalizeCarrier(params.carrier);
  const info = SHIPPING_CARRIERS[carrier];
  const prov = findProvince(params.province);
  const base = Math.max(0, Number.isFinite(params.baseShippingFee) ? params.baseShippingFee : 30000);
  const rawFee = params.subtotal <= 0 ? 0 : Math.max(15000, Math.round(base + info.surchargeByZone[prov.zone]));
  const threshold = Math.max(0, Number.isFinite(params.freeShipThreshold) ? params.freeShipThreshold : 499000);
  const freeByThreshold = threshold > 0 && params.subtotal >= threshold;
  const freeByVoucher =
    Boolean(params.voucher) &&
    Boolean(params.voucher?.active) &&
    params.voucher?.discountType === 'freeship' &&
    params.subtotal >= (params.voucher?.minOrderAmount || 0);

  let shippingFee = rawFee;
  if (freeByThreshold) {
    shippingFee = 0;
  } else if (freeByVoucher && params.voucher) {
    const cap = params.voucher.maxDiscountAmount > 0 ? params.voucher.maxDiscountAmount : rawFee;
    shippingFee = Math.max(0, rawFee - Math.min(rawFee, cap));
  }

  return {
    carrier,
    carrierName: info.name,
    provinceName: prov.name,
    zone: prov.zone,
    rawFee,
    shippingFee,
    freeShipApplied: shippingFee === 0 && params.subtotal > 0,
    etaText: info.etaByZone[prov.zone],
  };
}

export function generateWaybillCode(carrier: ShippingCarrier, orderCode: string): string {
  const prefixMap: Record<ShippingCarrier, string> = {
    standard: 'SOIEX',
    ghn: 'GHN',
    ghtk: 'GHTK',
    vtp: 'VTP',
  };
  const suffix = orderCode.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(-6).padStart(6, 'X');
  const num = String(Math.floor(1000 + Math.random() * 9000));
  return `${prefixMap[carrier]}-${suffix}${num}`;
}

export function getCarrierTrackingUrl(carrier: ShippingCarrier | undefined, waybillCode: string): string | null {
  const code = waybillCode.trim();
  if (!code) return null;
  if (carrier === 'ghn') return `https://donhang.ghn.vn/?order_code=${encodeURIComponent(code)}`;
  if (carrier === 'ghtk') return `https://i.ghtk.vn/${encodeURIComponent(code)}`;
  if (carrier === 'vtp') return `https://viettelpost.com.vn/tra-cuu-hanh-trinh-don/?bill=${encodeURIComponent(code)}`;
  return null;
}
