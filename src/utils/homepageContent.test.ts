import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_HOMEPAGE_CONTENT,
  isSafeHomepageUrl,
  matchesFeaturedFilterChip,
  sanitizeHomepageContent,
  validateHomepageContentUrls,
} from './homepageContent';

test('DEFAULT_HOMEPAGE_CONTENT keeps 4 commitments, marquee items, and 5 filter chips', () => {
  assert.equal(DEFAULT_HOMEPAGE_CONTENT.marquee.enabled, true);
  assert.equal(DEFAULT_HOMEPAGE_CONTENT.marquee.items.length, 5);
  assert.equal(DEFAULT_HOMEPAGE_CONTENT.commitments.length, 4);
  assert.deepEqual(
    DEFAULT_HOMEPAGE_CONTENT.commitments.map((c) => c.code),
    ['01', '02', '03', '04'],
  );
  assert.equal(DEFAULT_HOMEPAGE_CONTENT.featuredFilter.chips.length, 5);
  assert.equal(DEFAULT_HOMEPAGE_CONTENT.perkCard.enabled, true);
});

test('isSafeHomepageUrl allows https:// and internal / paths while blocking unsafe schemes', () => {
  assert.equal(isSafeHomepageUrl(''), true);
  assert.equal(isSafeHomepageUrl('/assets/hero.jpg'), true);
  assert.equal(isSafeHomepageUrl('https://lh3.googleusercontent.com/d/1AbCdEfGhIjKlMnOp'), true);
  assert.equal(isSafeHomepageUrl('http://example.com/image.jpg'), false);
  assert.equal(isSafeHomepageUrl('//evil.com/x.js'), false);
  assert.equal(isSafeHomepageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHomepageUrl('data:image/svg+xml;base64,abc'), false);
});

test('validateHomepageContentUrls catches invalid hero and perk URLs', () => {
  assert.equal(validateHomepageContentUrls(DEFAULT_HOMEPAGE_CONTENT), null);
  assert.notEqual(
    validateHomepageContentUrls({
      ...DEFAULT_HOMEPAGE_CONTENT,
      hero: {
        ...DEFAULT_HOMEPAGE_CONTENT.hero,
        backgroundImageUrl: 'javascript:alert(1)',
      },
    }),
    null,
  );
  assert.notEqual(
    validateHomepageContentUrls({
      ...DEFAULT_HOMEPAGE_CONTENT,
      perkCard: {
        ...DEFAULT_HOMEPAGE_CONTENT.perkCard,
        secondaryLinkTarget: 'url',
        secondaryLinkUrl: 'http://insecure.example.com',
      },
    }),
    null,
  );
});

test('sanitizeHomepageContent strips unsafe characters and falls back safely', () => {
  const cleaned = sanitizeHomepageContent({
    marquee: {
      enabled: false,
      items: ['<b>Drop mới</b>', '   ', 'Freeship 499k'],
    },
    hero: {
      backgroundImageUrl: 'javascript:void(0)',
      eyebrowBadge: 'Drop 05',
      title: 'Dòng 1\nDòng 2',
      highlightText: '<script>SỢI</script>',
      subtitle: 'Mô tả ngắn',
      primaryCtaLabel: 'Mua ngay',
      secondaryCtaLabel: 'Xem ảnh',
      spotlightProductId: 'prod-123',
    },
    featuredFilter: {
      eyebrow: 'NEW',
      title: 'Gợi ý phối đồ',
      chips: [
        { id: 'ALL', label: 'Tất cả', caption: 'Full', keywords: '' },
        { id: 'boxy!', label: 'Boxy', caption: '280GSM', keywords: 'Boxy, 280, Heavy' },
      ],
    },
  });

  assert.equal(cleaned.marquee.enabled, false);
  assert.deepEqual(cleaned.marquee.items, ['bDrop mới/b', 'Freeship 499k']);
  assert.equal(cleaned.hero.backgroundImageUrl, '');
  assert.equal(cleaned.hero.title, 'Dòng 1\nDòng 2');
  assert.equal(cleaned.hero.highlightText, 'scriptSỢI/script');
  assert.equal(cleaned.featuredFilter.chips.length, 2);
  assert.deepEqual(cleaned.featuredFilter.chips[1].keywords, ['boxy', '280', 'heavy']);
});

test('matchesFeaturedFilterChip supports all, category, featured flag, and keyword rules', () => {
  const product = {
    name: 'Áo Thun Boxy 280GSM',
    fit: 'Boxy',
    material: 'Cotton 280GSM',
    description: 'Dày dặn form đứng',
    category: 'unisex' as const,
    featured: true,
  };
  assert.equal(matchesFeaturedFilterChip(product, { id: 'all', keywords: [] }), true);
  assert.equal(matchesFeaturedFilterChip(product, { id: 'street', keywords: ['boxy'] }), true);
  assert.equal(matchesFeaturedFilterChip(product, { id: 'uni', keywords: ['unisex'] }), true);
  assert.equal(matchesFeaturedFilterChip(product, { id: 'feat', keywords: ['featured'] }), true);
  assert.equal(matchesFeaturedFilterChip(product, { id: 'women', keywords: ['women', 'baby'] }), false);
});
