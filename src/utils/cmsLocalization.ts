import type { AppLanguage } from './localeDetection';
import { FREESHIP_THRESHOLD_VND, formatVND } from './commerce';

const VIETNAMESE_CHAR_REGEX =
  /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬĐÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴ₫]/;

const VIETNAMESE_COMBINING_REGEX = /[\u0300\u0301\u0303\u0309\u0323\u0306\u0302\u031B]/;

export const EN_FREESHIP_LABEL = formatVND(FREESHIP_THRESHOLD_VND, 'en');

export const EN_MARQUEE_DEFAULTS: readonly string[] = [
  'NEW DROP · 280GSM HEAVYWEIGHT COTTON',
  '5%–10% OFF WHEN BUYING 2–3 TEES',
  '7-DAY FREE SIZE EXCHANGE',
  `FREE SHIPPING OVER ${EN_FREESHIP_LABEL}`,
  'CUSTOM STUDIO & TEAM ORDERS',
];

const KNOWN_MARQUEE_TRANSLATIONS: Readonly<Record<string, string>> = {
  'NEW DROP · COTTON 280GSM DÀY DẶN': EN_MARQUEE_DEFAULTS[0],
  'COMBO 5%–10% KHI MUA TỪ 2–3 ÁO': EN_MARQUEE_DEFAULTS[1],
  'COMBO 10%–15% KHI MUA TỪ 2–3 ÁO': EN_MARQUEE_DEFAULTS[1],
  '10%–15% OFF WHEN BUYING 2–3 TEES': EN_MARQUEE_DEFAULTS[1],
  'ĐỔI SIZE MIỄN PHÍ 7 NGÀY': EN_MARQUEE_DEFAULTS[2],
  'FREESHIP TỪ 499.000₫': EN_MARQUEE_DEFAULTS[3],
  'IN ÁO RIÊNG & ĐỒNG PHỤC STUDIO': EN_MARQUEE_DEFAULTS[4],
};

export interface LocalizedCommitmentDefaults {
  readonly label: string;
  readonly title: string;
  readonly description: string;
}

export const EN_COMMITMENT_DEFAULTS: Readonly<Record<string, LocalizedCommitmentDefaults>> = {
  '01': {
    label: 'FABRIC',
    title: '250–280GSM Cotton',
    description: 'Thick ribbed collar holds its shape.',
  },
  '02': {
    label: 'SHIPPING',
    title: `Free Shipping Over ${EN_FREESHIP_LABEL}`,
    description: 'VietQR, Card & COD nationwide.',
  },
  '03': {
    label: 'EXCHANGES',
    title: '7-Day Size Exchange',
    description: 'Inspect your order on delivery.',
  },
  '04': {
    label: 'CUSTOM STUDIO',
    title: 'Custom Print Studio',
    description: 'Custom logos, artwork & teamwear.',
  },
};

export interface LocalizedFlashSaleBanner {
  title: string;
  subtitle: string;
  discountLabel: string;
}

export interface FlashSaleBannerInput {
  title?: string;
  titleEn?: string;
  subtitle?: string;
  subtitleEn?: string;
  discountLabel?: string;
  discountLabelEn?: string;
  voucherCode?: string;
}

export function hasVietnameseDiacritics(value: string | null | undefined): boolean {
  if (!value) return false;
  if (VIETNAMESE_CHAR_REGEX.test(value)) return true;
  return VIETNAMESE_COMBINING_REGEX.test(value.normalize('NFD'));
}

export function localizeAddress(address: string | undefined | null, language: AppLanguage): string {
  const trimmed = (address || '').trim();
  if (language === 'vi') {
    return trimmed || 'TP. Hồ Chí Minh, Việt Nam';
  }
  if (!trimmed) return 'Ho Chi Minh City, Vietnam';
  const replaced = trimmed
    .replace(/TP\.?\s*Hồ Chí Minh\s*,\s*Việt Nam/gi, 'Ho Chi Minh City, Vietnam')
    .replace(/TP\.?\s*Hồ Chí Minh\s*·\s*Việt Nam/gi, 'Ho Chi Minh City, Vietnam')
    .replace(/TP\.?\s*Hồ Chí Minh/gi, 'Ho Chi Minh City')
    .replace(/TP\.?\s*HCM/gi, 'Ho Chi Minh City')
    .replace(/Việt Nam/gi, 'Vietnam');
  if (replaced === 'Ho Chi Minh City') return 'Ho Chi Minh City, Vietnam';
  return replaced;
}

export function localizeWorkingHours(hours: string | undefined | null, language: AppLanguage): string {
  const trimmed = (hours || '').trim();
  if (language === 'vi') {
    return trimmed || '08:30 – 21:30 (T2 – CN)';
  }
  if (!trimmed) return '08:30 – 21:30 (Mon – Sun)';
  return trimmed
    .replace(/\(\s*T2\s*[–-]\s*CN\s*\)/gi, '(Mon – Sun)')
    .replace(/\bT2\s*[–-]\s*CN\b/gi, 'Mon – Sun')
    .replace(/\(\s*Thứ 2\s*[–-]\s*Chủ nhật\s*\)/gi, '(Mon – Sun)');
}

export function resolveLocalizedCmsText(
  language: AppLanguage,
  raw: string | undefined,
  explicitEn: string | undefined,
  viDefaults: string | readonly string[],
  enDefault: string,
): string {
  const candidates = Array.isArray(viDefaults) ? viDefaults : [viDefaults];
  const trimmed = (raw || '').trim();
  const trimmedEn = (explicitEn || '').trim();

  if (language === 'vi') {
    return trimmed ? (raw || '') : candidates[0] || '';
  }

  if (trimmedEn && !hasVietnameseDiacritics(trimmedEn)) {
    return trimmedEn;
  }

  if (!trimmed || candidates.includes(trimmed) || hasVietnameseDiacritics(trimmed)) {
    return enDefault;
  }

  return trimmed;
}

function cleanMarqueeItem(item: string): string {
  return item.replace(/[·•.,\s]+$/u, '').trim();
}

function normalizeEnMarqueeItem(item: string): string {
  const mapped = KNOWN_MARQUEE_TRANSLATIONS[item.toUpperCase()];
  if (mapped) return mapped;
  return item
    .replace(/10%\s*[–-]\s*15%\s*OFF WHEN BUYING 2\s*[–-]\s*3 TEES/i, EN_MARQUEE_DEFAULTS[1])
    .replace(/49[0-8][.,]000\s*(?:VND|₫)/gi, EN_FREESHIP_LABEL);
}

export function localizeMarqueeItems(
  language: AppLanguage,
  items: readonly string[],
  itemsEn?: readonly string[],
): string[] {
  const cleaned = items.map(cleanMarqueeItem).filter(Boolean);
  if (language === 'vi') {
    return cleaned.map((item) =>
      item.replace(/49[0-8][.,]000₫/g, formatVND(FREESHIP_THRESHOLD_VND, 'vi')),
    );
  }

  const cleanedEn = Array.isArray(itemsEn)
    ? itemsEn
        .map(cleanMarqueeItem)
        .filter((item) => item.length > 0 && !hasVietnameseDiacritics(item))
        .map(normalizeEnMarqueeItem)
    : [];
  if (cleanedEn.length > 0) {
    return cleanedEn;
  }

  if (cleaned.length === 0) {
    return [...EN_MARQUEE_DEFAULTS];
  }

  const hasAnyVietnamese = cleaned.some((item) => hasVietnameseDiacritics(item));
  if (!hasAnyVietnamese) {
    return cleaned.map(normalizeEnMarqueeItem);
  }

  const translated = cleaned.map((item) => KNOWN_MARQUEE_TRANSLATIONS[item.toUpperCase()]);
  if (translated.every((item): item is string => Boolean(item))) {
    return translated;
  }

  return [...EN_MARQUEE_DEFAULTS];
}

export function localizeAnnouncementText(
  language: AppLanguage,
  rawText: string | undefined,
  explicitEn: string | undefined,
  enFallback: string,
): string {
  const trimmed = cleanMarqueeItem(rawText || '');
  const trimmedEn = cleanMarqueeItem(explicitEn || '');

  if (language === 'vi') {
    return trimmed || enFallback;
  }

  if (trimmedEn && !hasVietnameseDiacritics(trimmedEn)) {
    return trimmedEn;
  }

  if (!trimmed || hasVietnameseDiacritics(trimmed)) {
    return cleanMarqueeItem(enFallback);
  }

  return trimmed;
}

function extractPercentValue(raw: string | undefined): string | null {
  if (!raw) return null;
  const match = raw.match(/(\d{1,2})\s*%/);
  return match ? match[1] : null;
}

function isUpToPhrase(raw: string | undefined): boolean {
  if (!raw) return false;
  return /(?:đến|lên đến|tối đa|up to)/i.test(raw);
}

export function localizeFlashSaleBanner(
  flashSale: FlashSaleBannerInput | null | undefined,
  language: AppLanguage,
): LocalizedFlashSaleBanner {
  const rawTitle = (flashSale?.title || '').trim();
  const rawSubtitle = (flashSale?.subtitle || '').trim();
  const rawDiscount = (flashSale?.discountLabel || '').trim();

  if (language === 'vi') {
    return {
      title: rawTitle || 'Flash Sale',
      subtitle: rawSubtitle,
      discountLabel: rawDiscount,
    };
  }

  const explicitTitleEn = (flashSale?.titleEn || '').trim();
  const explicitSubtitleEn = (flashSale?.subtitleEn || '').trim();
  const explicitDiscountEn = (flashSale?.discountLabelEn || '').trim();

  const discountPct = extractPercentValue(rawDiscount) || extractPercentValue(rawTitle);
  const titleUsesEnFallback = !explicitTitleEn && (!rawTitle || hasVietnameseDiacritics(rawTitle));

  let title: string;
  let titleIncludesPct = false;
  if (explicitTitleEn && !hasVietnameseDiacritics(explicitTitleEn)) {
    title = explicitTitleEn;
    titleIncludesPct = /\d{1,2}\s*%/.test(title);
  } else if (rawTitle && !hasVietnameseDiacritics(rawTitle)) {
    title = rawTitle;
    titleIncludesPct = /\d{1,2}\s*%/.test(title);
  } else if (discountPct) {
    title = `Flash Sale · ${discountPct}% Off Sitewide`;
    titleIncludesPct = true;
  } else {
    title = 'Flash Sale';
  }

  let discountLabel = '';
  if (!titleIncludesPct) {
    if (explicitDiscountEn && !hasVietnameseDiacritics(explicitDiscountEn)) {
      discountLabel = explicitDiscountEn;
    } else if (rawDiscount && !hasVietnameseDiacritics(rawDiscount)) {
      discountLabel = rawDiscount;
    } else if (discountPct) {
      discountLabel = isUpToPhrase(rawDiscount)
        ? `Up to ${discountPct}% Off`
        : `${discountPct}% Off Sitewide`;
    } else if (rawDiscount && titleUsesEnFallback) {
      discountLabel = 'Limited-Time Offer';
    }
  }

  let subtitle = '';
  if (explicitSubtitleEn && !hasVietnameseDiacritics(explicitSubtitleEn)) {
    subtitle = explicitSubtitleEn;
  } else if (rawSubtitle && !hasVietnameseDiacritics(rawSubtitle)) {
    subtitle = rawSubtitle;
  } else if (flashSale?.voucherCode) {
    subtitle = `Code ${flashSale.voucherCode}`;
  }

  return { title, subtitle, discountLabel };
}

export interface CommitmentCardInput {
  code: string;
  label: string;
  labelEn?: string;
  title: string;
  titleEn?: string;
  description: string;
  descriptionEn?: string;
}

export function localizeCommitmentCard(
  card: CommitmentCardInput,
  language: AppLanguage,
): { code: string; label: string; title: string; description: string } {
  if (language === 'vi') {
    return {
      code: card.code,
      label: card.label,
      title: card.title,
      description: card.description,
    };
  }

  const defaults = EN_COMMITMENT_DEFAULTS[card.code];
  if (!defaults) {
    return {
      code: card.code,
      label: card.labelEn && !hasVietnameseDiacritics(card.labelEn) ? card.labelEn.trim() : card.label,
      title: card.titleEn && !hasVietnameseDiacritics(card.titleEn) ? card.titleEn.trim() : card.title,
      description:
        card.descriptionEn && !hasVietnameseDiacritics(card.descriptionEn)
          ? card.descriptionEn.trim()
          : card.description,
    };
  }

  return {
    code: card.code,
    label: resolveLocalizedCmsText(language, card.label, card.labelEn, [], defaults.label),
    title: resolveLocalizedCmsText(language, card.title, card.titleEn, [], defaults.title),
    description: resolveLocalizedCmsText(
      language,
      card.description,
      card.descriptionEn,
      [],
      defaults.description,
    ),
  };
}

const HARDCODED_VND_PRICE_REGEX = /(?:\b\d[\d.,]*\s*(?:vnđ|vnd|đ)\b|₫)/i;

export function hasHardcodedVndPrice(value: string | null | undefined): boolean {
  if (!value) return false;
  return HARDCODED_VND_PRICE_REGEX.test(value);
}

export interface ProductDescriptionInput {
  name: string;
  description?: string;
  descriptionEn?: string;
  material?: string;
  fit?: string;
  category?: string;
}

export function resolveProductDescription(
  product: ProductDescriptionInput,
  language: AppLanguage,
  options: {
    formattedPrice: string;
    returnDays?: number;
  },
): string {
  const rawVi = (product.description || '').trim();
  if (language === 'vi') {
    return rawVi;
  }

  const explicitEn = (product.descriptionEn || '').trim();
  if (explicitEn && !hasVietnameseDiacritics(explicitEn) && !hasHardcodedVndPrice(explicitEn)) {
    return explicitEn;
  }

  if (rawVi && !hasVietnameseDiacritics(rawVi) && !hasHardcodedVndPrice(rawVi)) {
    return rawVi;
  }

  const returnDays = options.returnDays && options.returnDays > 0 ? Math.round(options.returnDays) : 7;
  const materialRaw = (product.material || '').trim();
  const gsmMatch = materialRaw.match(/(\d{3})\s*gsm/i);
  const fabricPhrase = gsmMatch
    ? `${gsmMatch[1]}GSM combed heavyweight cotton`
    : 'heavyweight 2-way combed cotton';

  const fitRaw = (product.fit || '').trim();
  const fitClean =
    fitRaw && !hasVietnameseDiacritics(fitRaw)
      ? fitRaw.toLowerCase().includes('fit')
        ? fitRaw
        : `${fitRaw} fit`
      : 'relaxed unisex fit';

  const isLongSleeve = /long\s*tee|tay\s*d[àa]i|long\s*sleeve/i.test(
    `${product.name} ${rawVi}`,
  );
  const garmentNoun = isLongSleeve ? 'long-sleeve tee' : 'essential tee';

  return `${product.name} — heavyweight ${garmentNoun} crafted from breathable ${fabricPhrase} in a structured ${fitClean} silhouette with a durable ribbed collar. Priced at ${options.formattedPrice} with ${returnDays}-day free size exchange.`;
}
