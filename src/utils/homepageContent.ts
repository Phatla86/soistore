import type { Product } from '../types';
import { FREESHIP_THRESHOLD_VND, formatVND } from './commerce';

export type PerkSecondaryLinkTarget = 'wheel' | 'mystery' | 'bundle' | 'print' | 'shop' | 'url';

export interface HomepageCommitmentCard {
  code: string;
  label: string;
  title: string;
  description: string;
}

export interface HomepageFilterChip {
  id: string;
  label: string;
  caption: string;
  keywords: string[];
}

export interface HomepageContentConfig {
  marquee: {
    enabled: boolean;
    items: string[];
  };
  hero: {
    backgroundImageUrl: string;
    eyebrowBadge: string;
    title: string;
    highlightText: string;
    subtitle: string;
    primaryCtaLabel: string;
    secondaryCtaLabel: string;
    spotlightProductId: string;
  };
  commitments: HomepageCommitmentCard[];
  perkCard: {
    enabled: boolean;
    badge: string;
    title: string;
    description: string;
    primaryCtaLabel: string;
    secondaryLinkLabel: string;
    secondaryLinkTarget: PerkSecondaryLinkTarget;
    secondaryLinkUrl: string;
  };
  featuredFilter: {
    eyebrow: string;
    title: string;
    chips: HomepageFilterChip[];
  };
  updatedAt?: string;
  updatedBy?: string;
}

export const HOMEPAGE_CONTENT_EVENT = 'soi:homepage-content-updated';

export const DEFAULT_HOMEPAGE_CONTENT: HomepageContentConfig = {
  marquee: {
    enabled: true,
    items: [
      'NEW DROP · COTTON 280GSM DÀY DẶN',
      'COMBO 5%–10% KHI MUA TỪ 2–3 ÁO',
      'ĐỔI SIZE MIỄN PHÍ 7 NGÀY',
      `FREESHIP TỪ ${formatVND(FREESHIP_THRESHOLD_VND, 'vi')}`,
      'IN ÁO RIÊNG & ĐỒNG PHỤC STUDIO',
    ],
  },
  hero: {
    backgroundImageUrl: '',
    eyebrowBadge: 'Bộ sưu tập thu đông · Cotton 280GSM',
    title: 'Phom áo đứng dáng cho nhịp sống',
    highlightText: 'tối giản.',
    subtitle:
      'Áo thun nam nữ từ cotton chải kỹ 250–280GSM dày dặn, giữ phom bền đẹp qua nhiều lần giặt.',
    primaryCtaLabel: 'Khám phá ngay',
    secondaryCtaLabel: 'Xem Lookbook',
    spotlightProductId: '',
  },
  commitments: [
    {
      code: '01',
      label: 'CHẤT LIỆU',
      title: 'Cotton 250–280GSM',
      description: 'Cổ bo dày chống bai giãn phom.',
    },
    {
      code: '02',
      label: 'VẬN CHUYỂN',
      title: `Freeship từ ${formatVND(FREESHIP_THRESHOLD_VND, 'vi')}`,
      description: 'Hỗ trợ VietQR, Thẻ & COD toàn quốc.',
    },
    {
      code: '03',
      label: 'BẢO HÀNH',
      title: 'Đổi size 7 ngày',
      description: 'Kiểm tra áo trước khi thanh toán.',
    },
    {
      code: '04',
      label: 'CUSTOM STUDIO',
      title: 'Thiết kế áo in riêng',
      description: 'In logo, chữ ký & đặt đồng phục.',
    },
  ],
  perkCard: {
    enabled: true,
    badge: 'CLUB PERKS',
    title: 'Hộp bí ẩn & Vòng quay',
    description: 'Quà tặng thành viên và ưu đãi theo đợt mở bán.',
    primaryCtaLabel: 'Mở đặc quyền',
    secondaryLinkLabel: 'Quay quà khách mới',
    secondaryLinkTarget: 'wheel',
    secondaryLinkUrl: '',
  },
  featuredFilter: {
    eyebrow: 'Bộ sưu tập nổi bật',
    title: 'Sản phẩm nổi bật',
    chips: [
      {
        id: 'all',
        label: 'Tất cả',
        caption: '',
        keywords: [],
      },
      {
        id: 'street',
        label: 'Boxy / Street',
        caption: '',
        keywords: ['boxy', 'oversize', '280', 'heavy', 'unisex'],
      },
      {
        id: 'campus',
        label: 'Daily',
        caption: '',
        keywords: ['regular', 'relaxed', 'cơ bản', 'unisex', 'men'],
      },
      {
        id: 'cafe',
        label: 'Cafe',
        caption: '',
        keywords: ['pocket', 'heavy', 'wash', 'supima', 'featured'],
      },
      {
        id: 'babytee',
        label: 'Nữ / Baby Tee',
        caption: '',
        keywords: ['women', 'baby', 'ôm'],
      },
    ],
  },
};

export function cloneHomepageContent(config: HomepageContentConfig): HomepageContentConfig {
  return {
    marquee: {
      enabled: config.marquee.enabled,
      items: [...config.marquee.items],
    },
    hero: { ...config.hero },
    commitments: config.commitments.map((c) => ({ ...c })),
    perkCard: { ...config.perkCard },
    featuredFilter: {
      eyebrow: config.featuredFilter.eyebrow,
      title: config.featuredFilter.title,
      chips: config.featuredFilter.chips.map((ch) => ({
        ...ch,
        keywords: [...ch.keywords],
      })),
    },
    ...(config.updatedAt ? { updatedAt: config.updatedAt } : {}),
    ...(config.updatedBy ? { updatedBy: config.updatedBy } : {}),
  };
}

export function sanitizeCmsText(raw: unknown, maxLength: number, allowNewlines = false): string {
  if (typeof raw !== 'string') return '';
  let cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '');
  if (!allowNewlines) {
    cleaned = cleaned.replace(/[\r\n]+/g, ' ');
  } else {
    cleaned = cleaned.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  }
  return cleaned.trim().slice(0, maxLength);
}

export function isSafeHomepageUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return !trimmed.includes('\\') && trimmed.length <= 500;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && trimmed.length <= 500;
  } catch {
    return false;
  }
}

export function sanitizeHomepageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return isSafeHomepageUrl(trimmed) ? trimmed : '';
}

function sanitizeChipId(raw: unknown, fallbackIndex: number): string {
  if (typeof raw !== 'string') return `chip-${fallbackIndex + 1}`;
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
  return clean || `chip-${fallbackIndex + 1}`;
}

const VALID_PERK_TARGETS = new Set<PerkSecondaryLinkTarget>([
  'wheel',
  'mystery',
  'bundle',
  'print',
  'shop',
  'url',
]);

export function sanitizeHomepageContent(raw: unknown): HomepageContentConfig {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const defaults = DEFAULT_HOMEPAGE_CONTENT;

  const rawMarquee =
    input.marquee && typeof input.marquee === 'object'
      ? (input.marquee as Record<string, unknown>)
      : {};
  const marqueeItems = Array.isArray(rawMarquee.items)
    ? rawMarquee.items
        .map((it) => sanitizeCmsText(it, 120))
        .filter((it) => it.length > 0)
        .slice(0, 12)
    : [...defaults.marquee.items];

  const rawHero =
    input.hero && typeof input.hero === 'object' ? (input.hero as Record<string, unknown>) : {};
  const heroBgRaw = typeof rawHero.backgroundImageUrl === 'string' ? rawHero.backgroundImageUrl.trim() : '';

  const rawCommitments = Array.isArray(input.commitments) ? input.commitments : [];
  const commitments: HomepageCommitmentCard[] = defaults.commitments.map((def, idx) => {
    const candidate =
      rawCommitments[idx] && typeof rawCommitments[idx] === 'object'
        ? (rawCommitments[idx] as Record<string, unknown>)
        : {};
    return {
      code: def.code,
      label: sanitizeCmsText(candidate.label, 32) || def.label,
      title: sanitizeCmsText(candidate.title, 64) || def.title,
      description: sanitizeCmsText(candidate.description, 120) || def.description,
    };
  });

  const rawPerk =
    input.perkCard && typeof input.perkCard === 'object'
      ? (input.perkCard as Record<string, unknown>)
      : {};
  const rawTarget = typeof rawPerk.secondaryLinkTarget === 'string' ? rawPerk.secondaryLinkTarget : '';
  const secondaryLinkTarget: PerkSecondaryLinkTarget = VALID_PERK_TARGETS.has(
    rawTarget as PerkSecondaryLinkTarget,
  )
    ? (rawTarget as PerkSecondaryLinkTarget)
    : defaults.perkCard.secondaryLinkTarget;

  const rawFilter =
    input.featuredFilter && typeof input.featuredFilter === 'object'
      ? (input.featuredFilter as Record<string, unknown>)
      : {};
  const rawChips = Array.isArray(rawFilter.chips) ? rawFilter.chips : [];
  const usedIds = new Set<string>();
  const chips: HomepageFilterChip[] = [];

  for (let i = 0; i < Math.min(rawChips.length, 8); i += 1) {
    const entry =
      rawChips[i] && typeof rawChips[i] === 'object'
        ? (rawChips[i] as Record<string, unknown>)
        : null;
    if (!entry) continue;
    const label = sanitizeCmsText(entry.label, 40);
    if (!label) continue;
    let id = sanitizeChipId(entry.id, i);
    while (usedIds.has(id)) {
      id = `${id}-${i}`;
    }
    usedIds.add(id);
    const keywords = Array.isArray(entry.keywords)
      ? entry.keywords
          .map((kw) => sanitizeCmsText(kw, 32).toLowerCase())
          .filter((kw) => kw.length > 0)
          .slice(0, 12)
      : typeof entry.keywords === 'string'
        ? entry.keywords
            .split(',')
            .map((kw) => sanitizeCmsText(kw, 32).toLowerCase())
            .filter((kw) => kw.length > 0)
            .slice(0, 12)
        : [];
    chips.push({
      id,
      label,
      caption: sanitizeCmsText(entry.caption, 48),
      keywords,
    });
  }

  return {
    marquee: {
      enabled:
        typeof rawMarquee.enabled === 'boolean' ? rawMarquee.enabled : defaults.marquee.enabled,
      items: marqueeItems.length > 0 ? marqueeItems : [...defaults.marquee.items],
    },
    hero: {
      backgroundImageUrl: heroBgRaw ? sanitizeHomepageUrl(heroBgRaw) : '',
      eyebrowBadge:
        rawHero.eyebrowBadge !== undefined
          ? sanitizeCmsText(rawHero.eyebrowBadge, 80)
          : defaults.hero.eyebrowBadge,
      title:
        rawHero.title !== undefined
          ? sanitizeCmsText(rawHero.title, 120, true) || defaults.hero.title
          : defaults.hero.title,
      highlightText:
        rawHero.highlightText !== undefined
          ? sanitizeCmsText(rawHero.highlightText, 48)
          : defaults.hero.highlightText,
      subtitle:
        rawHero.subtitle !== undefined
          ? sanitizeCmsText(rawHero.subtitle, 280)
          : defaults.hero.subtitle,
      primaryCtaLabel:
        sanitizeCmsText(rawHero.primaryCtaLabel, 40) || defaults.hero.primaryCtaLabel,
      secondaryCtaLabel:
        sanitizeCmsText(rawHero.secondaryCtaLabel, 40) || defaults.hero.secondaryCtaLabel,
      spotlightProductId: sanitizeCmsText(rawHero.spotlightProductId, 128),
    },
    commitments,
    perkCard: {
      enabled: typeof rawPerk.enabled === 'boolean' ? rawPerk.enabled : defaults.perkCard.enabled,
      badge: sanitizeCmsText(rawPerk.badge, 32) || defaults.perkCard.badge,
      title: sanitizeCmsText(rawPerk.title, 80) || defaults.perkCard.title,
      description:
        rawPerk.description !== undefined
          ? sanitizeCmsText(rawPerk.description, 180)
          : defaults.perkCard.description,
      primaryCtaLabel:
        sanitizeCmsText(rawPerk.primaryCtaLabel, 40) || defaults.perkCard.primaryCtaLabel,
      secondaryLinkLabel:
        sanitizeCmsText(rawPerk.secondaryLinkLabel, 48) || defaults.perkCard.secondaryLinkLabel,
      secondaryLinkTarget,
      secondaryLinkUrl:
        secondaryLinkTarget === 'url' ? sanitizeHomepageUrl(rawPerk.secondaryLinkUrl) : '',
    },
    featuredFilter: {
      eyebrow:
        rawFilter.eyebrow !== undefined
          ? sanitizeCmsText(rawFilter.eyebrow, 60)
          : defaults.featuredFilter.eyebrow,
      title:
        sanitizeCmsText(rawFilter.title, 80) || defaults.featuredFilter.title,
      chips: chips.length > 0 ? chips : defaults.featuredFilter.chips.map((c) => ({ ...c, keywords: [...c.keywords] })),
    },
    ...(typeof input.updatedAt === 'string' ? { updatedAt: input.updatedAt.slice(0, 40) } : {}),
    ...(typeof input.updatedBy === 'string' ? { updatedBy: sanitizeCmsText(input.updatedBy, 160) } : {}),
  };
}

export function validateHomepageContentUrls(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return 'Dữ liệu nội dung trang chủ không hợp lệ.';
  const input = raw as Record<string, unknown>;
  const hero =
    input.hero && typeof input.hero === 'object' ? (input.hero as Record<string, unknown>) : {};
  if (typeof hero.backgroundImageUrl === 'string' && hero.backgroundImageUrl.trim()) {
    if (!isSafeHomepageUrl(hero.backgroundImageUrl)) {
      return 'URL ảnh nền Hero phải bắt đầu bằng https:// hoặc đường dẫn nội bộ /.';
    }
  }
  const perk =
    input.perkCard && typeof input.perkCard === 'object'
      ? (input.perkCard as Record<string, unknown>)
      : {};
  if (
    perk.secondaryLinkTarget === 'url' &&
    typeof perk.secondaryLinkUrl === 'string' &&
    perk.secondaryLinkUrl.trim() &&
    !isSafeHomepageUrl(perk.secondaryLinkUrl)
  ) {
    return 'Liên kết phụ thẻ Đặc quyền phải bắt đầu bằng https:// hoặc đường dẫn nội bộ /.';
  }
  return null;
}

export function matchesFeaturedFilterChip(
  product: Pick<Product, 'name' | 'fit' | 'material' | 'description' | 'category' | 'featured'>,
  chip: Pick<HomepageFilterChip, 'id' | 'keywords'>,
): boolean {
  if (chip.id === 'all' || chip.keywords.length === 0) return true;
  const haystack = `${product.name} ${product.fit} ${product.material} ${product.description}`.toLowerCase();
  return chip.keywords.some((kw) => {
    const clean = kw.trim().toLowerCase();
    if (!clean) return false;
    if (clean === 'featured') return Boolean(product.featured);
    if (clean === 'men' || clean === 'women' || clean === 'unisex') {
      return product.category === clean;
    }
    return haystack.includes(clean);
  });
}
