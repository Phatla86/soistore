import type { ShippingCarrier, Voucher } from '../types';
import { FREESHIP_THRESHOLD_VND } from './commerce';
import type { AppLanguage } from './localeDetection';

export type ShippingZone = 'hcm' | 'hn' | 'south' | 'central' | 'north';

export interface ProvinceOption {
  code: string;
  name: string;
  nameEn: string;
  zone: ShippingZone;
}

export const VIETNAM_PROVINCES: ProvinceOption[] = [
  { code: 'HCM', name: 'TP. Hồ Chí Minh', nameEn: 'Ho Chi Minh City', zone: 'hcm' },
  { code: 'HN', name: 'Hà Nội', nameEn: 'Hanoi', zone: 'hn' },
  { code: 'DN', name: 'Đà Nẵng', nameEn: 'Da Nang', zone: 'central' },
  { code: 'BD', name: 'Bình Dương', nameEn: 'Binh Duong', zone: 'south' },
  { code: 'DNI', name: 'Đồng Nai', nameEn: 'Dong Nai', zone: 'south' },
  { code: 'CT', name: 'Cần Thơ', nameEn: 'Can Tho', zone: 'south' },
  { code: 'BRVT', name: 'Bà Rịa - Vũng Tàu', nameEn: 'Ba Ria - Vung Tau', zone: 'south' },
  { code: 'LA', name: 'Long An', nameEn: 'Long An', zone: 'south' },
  { code: 'TG', name: 'Tiền Giang', nameEn: 'Tien Giang', zone: 'south' },
  { code: 'AG', name: 'An Giang', nameEn: 'An Giang', zone: 'south' },
  { code: 'KG', name: 'Kiên Giang', nameEn: 'Kien Giang', zone: 'south' },
  { code: 'KH', name: 'Khánh Hòa', nameEn: 'Khanh Hoa', zone: 'central' },
  { code: 'TTH', name: 'Thừa Thiên Huế', nameEn: 'Thua Thien Hue', zone: 'central' },
  { code: 'LD', name: 'Lâm Đồng', nameEn: 'Lam Dong', zone: 'central' },
  { code: 'DLK', name: 'Đắk Lắk', nameEn: 'Dak Lak', zone: 'central' },
  { code: 'QNM', name: 'Quảng Nam', nameEn: 'Quang Nam', zone: 'central' },
  { code: 'BDI', name: 'Bình Định', nameEn: 'Binh Dinh', zone: 'central' },
  { code: 'NA', name: 'Nghệ An', nameEn: 'Nghe An', zone: 'central' },
  { code: 'TH', name: 'Thanh Hóa', nameEn: 'Thanh Hoa', zone: 'north' },
  { code: 'HP', name: 'Hải Phòng', nameEn: 'Hai Phong', zone: 'north' },
  { code: 'QN', name: 'Quảng Ninh', nameEn: 'Quang Ninh', zone: 'north' },
  { code: 'BN', name: 'Bắc Ninh', nameEn: 'Bac Ninh', zone: 'north' },
  { code: 'HD', name: 'Hải Dương', nameEn: 'Hai Duong', zone: 'north' },
  { code: 'VP', name: 'Vĩnh Phúc', nameEn: 'Vinh Phuc', zone: 'north' },
  { code: 'TN', name: 'Thái Nguyên', nameEn: 'Thai Nguyen', zone: 'north' },
  { code: 'TB', name: 'Thái Bình', nameEn: 'Thai Binh', zone: 'north' },
  { code: 'ND', name: 'Nam Định', nameEn: 'Nam Dinh', zone: 'north' },
  { code: 'NB', name: 'Ninh Bình', nameEn: 'Ninh Binh', zone: 'north' },
  { code: 'OTHER_SOUTH', name: 'Tỉnh thành khác (Miền Nam)', nameEn: 'Other Provinces (South)', zone: 'south' },
  { code: 'OTHER_CENTRAL', name: 'Tỉnh thành khác (Miền Trung & Tây Nguyên)', nameEn: 'Other Provinces (Central & Highlands)', zone: 'central' },
  { code: 'OTHER_NORTH', name: 'Tỉnh thành khác (Miền Bắc)', nameEn: 'Other Provinces (North)', zone: 'north' },
];

export interface CarrierInfo {
  id: ShippingCarrier;
  name: string;
  nameEn: string;
  shortName: string;
  shortNameEn: string;
  etaByZone: Record<ShippingZone, string>;
  etaByZoneEn: Record<ShippingZone, string>;
  surchargeByZone: Record<ShippingZone, number>;
}

export const SHIPPING_CARRIERS: Record<ShippingCarrier, CarrierInfo> = {
  standard: {
    id: 'standard',
    name: 'Giao tiêu chuẩn SỢI Express',
    nameEn: 'SỢI Express Standard',
    shortName: 'Tiêu chuẩn',
    shortNameEn: 'Standard',
    etaByZone: {
      hcm: 'Trong 24h',
      hn: '2–3 ngày',
      south: '1–2 ngày',
      central: '2–3 ngày',
      north: '3–4 ngày',
    },
    etaByZoneEn: {
      hcm: 'Within 24h',
      hn: '2–3 days',
      south: '1–2 days',
      central: '2–3 days',
      north: '3–4 days',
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
    nameEn: 'GHN Express',
    shortName: 'GHN',
    shortNameEn: 'GHN',
    etaByZone: {
      hcm: 'Giao nhanh 4–24h',
      hn: '1–2 ngày',
      south: '1 ngày',
      central: '2 ngày',
      north: '2–3 ngày',
    },
    etaByZoneEn: {
      hcm: 'Express 4–24h',
      hn: '1–2 days',
      south: '1 day',
      central: '2 days',
      north: '2–3 days',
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
    nameEn: 'GHTK Economy',
    shortName: 'GHTK',
    shortNameEn: 'GHTK',
    etaByZone: {
      hcm: '1 ngày',
      hn: '2–3 ngày',
      south: '1–2 ngày',
      central: '2–3 ngày',
      north: '3 ngày',
    },
    etaByZoneEn: {
      hcm: '1 day',
      hn: '2–3 days',
      south: '1–2 days',
      central: '2–3 days',
      north: '3 days',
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
    nameEn: 'Viettel Post (VTP)',
    shortName: 'Viettel Post',
    shortNameEn: 'Viettel Post',
    etaByZone: {
      hcm: '1–2 ngày',
      hn: '1–2 ngày',
      south: '1–2 ngày',
      central: '2 ngày',
      north: '2–3 ngày',
    },
    etaByZoneEn: {
      hcm: '1–2 days',
      hn: '1–2 days',
      south: '1–2 days',
      central: '2 days',
      north: '2–3 days',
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

export function formatCarrierLabel(carrier?: ShippingCarrier, lang: AppLanguage = 'vi'): string {
  if (!carrier || !(carrier in SHIPPING_CARRIERS)) {
    return lang === 'en' ? 'Standard' : 'Tiêu chuẩn';
  }
  return lang === 'en' ? SHIPPING_CARRIERS[carrier].shortNameEn : SHIPPING_CARRIERS[carrier].shortName;
}

export function findProvince(codeOrName?: string): ProvinceOption {
  const clean = (codeOrName || '').trim().toLowerCase();
  if (!clean) return VIETNAM_PROVINCES[0];
  const exact = VIETNAM_PROVINCES.find(
    (p) =>
      p.code.toLowerCase() === clean ||
      p.name.toLowerCase() === clean ||
      p.nameEn.toLowerCase() === clean,
  );
  if (exact) return exact;
  if (clean.includes('hà nội') || clean.includes('ha noi') || clean.includes('hanoi')) return VIETNAM_PROVINCES[1];
  if (clean.includes('đà nẵng') || clean.includes('da nang')) return VIETNAM_PROVINCES[2];
  return VIETNAM_PROVINCES[0];
}

export function getProvinceDisplayName(codeOrName: string, lang: AppLanguage = 'vi'): string {
  const prov = findProvince(codeOrName);
  return lang === 'en' ? prov.nameEn : prov.name;
}

export function calculateCarrierShippingQuote(params: {
  subtotal: number;
  carrier?: ShippingCarrier;
  province?: string;
  baseShippingFee: number;
  freeShipThreshold: number;
  voucher?: Voucher | null;
  lang?: AppLanguage;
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
  const lang: AppLanguage = params.lang === 'en' ? 'en' : 'vi';
  const carrier = normalizeCarrier(params.carrier);
  const info = SHIPPING_CARRIERS[carrier];
  const prov = findProvince(params.province);
  const base = Math.max(0, Number.isFinite(params.baseShippingFee) ? params.baseShippingFee : 30000);
  const rawFee = params.subtotal <= 0 ? 0 : Math.max(15000, Math.round(base + info.surchargeByZone[prov.zone]));
  const threshold = Math.max(
    0,
    Number.isFinite(params.freeShipThreshold) ? params.freeShipThreshold : FREESHIP_THRESHOLD_VND,
  );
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
    carrierName: lang === 'en' ? info.nameEn : info.name,
    provinceName: lang === 'en' ? prov.nameEn : prov.name,
    zone: prov.zone,
    rawFee,
    shippingFee,
    freeShipApplied: shippingFee === 0 && params.subtotal > 0,
    etaText: lang === 'en' ? info.etaByZoneEn[prov.zone] : info.etaByZone[prov.zone],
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
