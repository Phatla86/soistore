import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EN_MARQUEE_DEFAULTS,
  hasVietnameseDiacritics,
  localizeAnnouncementText,
  localizeCommitmentCard,
  localizeFlashSaleBanner,
  localizeMarqueeItems,
  resolveLocalizedCmsText,
} from './cmsLocalization';

test('hasVietnameseDiacritics detects NFC, NFD, đ/Đ, and ₫ without flagging English', () => {
  assert.equal(hasVietnameseDiacritics('Đổi size miễn phí 7 ngày'), true);
  assert.equal(hasVietnameseDiacritics('FREESHIP TỪ 499.000₫'), true);
  assert.equal(hasVietnameseDiacritics('Bộ sưu tập'.normalize('NFD')), true);
  assert.equal(hasVietnameseDiacritics('499.000₫'), true);

  assert.equal(hasVietnameseDiacritics('NEW DROP · 280GSM HEAVYWEIGHT COTTON'), false);
  assert.equal(hasVietnameseDiacritics('FREE SHIPPING OVER 499,000 VND'), false);
  assert.equal(hasVietnameseDiacritics('SOI5'), false);
  assert.equal(hasVietnameseDiacritics('FREESHIP'), false);
  assert.equal(hasVietnameseDiacritics(''), false);
  assert.equal(hasVietnameseDiacritics(null), false);
});

test('localizeMarqueeItems preserves Vietnamese CMS in VI mode and returns English copy in EN mode', () => {
  const viCustom = [
    'ĐỢT MỞ BÁN MỚI · 280GSM',
    'GIẢM 15% KHI MUA 3 ÁO',
  ];

  assert.deepEqual(localizeMarqueeItems('vi', viCustom), viCustom);
  assert.deepEqual(localizeMarqueeItems('en', viCustom), [...EN_MARQUEE_DEFAULTS]);

  const customEn = ['SUMMER DROP · 260GSM', 'FREE EXCHANGES WORLDWIDE'];
  assert.deepEqual(localizeMarqueeItems('en', viCustom, customEn), customEn);
  assert.deepEqual(localizeMarqueeItems('en', customEn), customEn);
  assert.deepEqual(localizeMarqueeItems('en', []), [...EN_MARQUEE_DEFAULTS]);
});

test('localizeAnnouncementText protects EN mode from Vietnamese announcement strings', () => {
  assert.equal(
    localizeAnnouncementText('vi', 'Freeship từ 499K · Đổi size 7 ngày', undefined, 'EN fallback'),
    'Freeship từ 499K · Đổi size 7 ngày',
  );
  assert.equal(
    localizeAnnouncementText('en', 'Freeship từ 499K · Đổi size 7 ngày', undefined, 'Free shipping over 499K'),
    'Free shipping over 499K',
  );
  assert.equal(
    localizeAnnouncementText('en', 'Freeship từ 499K', 'Express shipping available', 'Free shipping over 499K'),
    'Express shipping available',
  );
});

test('localizeFlashSaleBanner keeps VI live data intact and localizes EN cleanly without duplicating %', () => {
  const viSale = {
    title: 'Flash Sale cuối tuần',
    subtitle: 'Áp dụng toàn bộ áo thun',
    discountLabel: 'Giảm đến 30%',
    voucherCode: 'SOI5',
  };

  assert.deepEqual(localizeFlashSaleBanner(viSale, 'vi'), {
    title: 'Flash Sale cuối tuần',
    subtitle: 'Áp dụng toàn bộ áo thun',
    discountLabel: 'Giảm đến 30%',
  });

  assert.deepEqual(localizeFlashSaleBanner(viSale, 'en'), {
    title: 'Flash Sale · 30% Off Sitewide',
    subtitle: 'Code SOI5',
    discountLabel: '',
  });

  assert.deepEqual(
    localizeFlashSaleBanner(
      {
        title: 'Weekend Drop',
        titleEn: 'Weekend Flash Drop',
        subtitleEn: 'Limited inventory',
        discountLabel: 'Giảm đến 20%',
        voucherCode: 'FREESHIP',
      },
      'en',
    ),
    {
      title: 'Weekend Flash Drop',
      subtitle: 'Limited inventory',
      discountLabel: 'Up to 20% Off',
    },
  );
});

test('resolveLocalizedCmsText and localizeCommitmentCard eliminate Vietnamese leakage in EN mode', () => {
  assert.equal(
    resolveLocalizedCmsText(
      'vi',
      'Bộ sưu tập giới hạn mùa hè',
      undefined,
      'Bộ sưu tập thu đông · Cotton 280GSM',
      'New Collection · 280GSM Cotton',
    ),
    'Bộ sưu tập giới hạn mùa hè',
  );
  assert.equal(
    resolveLocalizedCmsText(
      'en',
      'Bộ sưu tập giới hạn mùa hè',
      undefined,
      'Bộ sưu tập thu đông · Cotton 280GSM',
      'New Collection · 280GSM Cotton',
    ),
    'New Collection · 280GSM Cotton',
  );
  assert.equal(
    resolveLocalizedCmsText(
      'en',
      'Bộ sưu tập giới hạn mùa hè',
      'Limited Summer Capsule',
      'Bộ sưu tập thu đông · Cotton 280GSM',
      'New Collection · 280GSM Cotton',
    ),
    'Limited Summer Capsule',
  );

  assert.deepEqual(
    localizeCommitmentCard(
      {
        code: '02',
        label: 'GIAO HÀNG NHANH',
        title: 'Miễn phí vận chuyển từ 499K',
        description: 'Nhận hàng thanh toán tận nơi.',
      },
      'en',
    ),
    {
      code: '02',
      label: 'SHIPPING',
      title: 'Free Shipping Over 499,000 VND',
      description: 'VietQR, Card & COD nationwide.',
    },
  );
  assert.deepEqual(
    localizeCommitmentCard(
      {
        code: '02',
        label: 'GIAO HÀNG NHANH',
        title: 'Miễn phí vận chuyển từ 499K',
        description: 'Nhận hàng thanh toán tận nơi.',
      },
      'vi',
    ),
    {
      code: '02',
      label: 'GIAO HÀNG NHANH',
      title: 'Miễn phí vận chuyển từ 499K',
      description: 'Nhận hàng thanh toán tận nơi.',
    },
  );
});

test('EN marquee uses 5%-10% combo copy, normalizes legacy 490k/10%-15% strings, and localizes address/hours', async () => {
  const { localizeAddress, localizeWorkingHours } = await import('./cmsLocalization');
  assert.ok(EN_MARQUEE_DEFAULTS.includes('5%–10% OFF WHEN BUYING 2–3 TEES'));
  assert.ok(EN_MARQUEE_DEFAULTS.includes('FREE SHIPPING OVER 499,000 VND'));

  const retiredThresholdDisplay = `${490},000 VND`;
  const normalized = localizeMarqueeItems('en', [
    '10%–15% OFF WHEN BUYING 2–3 TEES',
    `FREE SHIPPING OVER ${retiredThresholdDisplay}`,
  ]);
  assert.deepEqual(normalized, [
    '5%–10% OFF WHEN BUYING 2–3 TEES',
    'FREE SHIPPING OVER 499,000 VND',
  ]);

  assert.equal(localizeAddress('TP. Hồ Chí Minh, Việt Nam', 'en'), 'Ho Chi Minh City, Vietnam');
  assert.equal(localizeAddress('TP. Hồ Chí Minh, Việt Nam', 'vi'), 'TP. Hồ Chí Minh, Việt Nam');
  assert.equal(
    localizeWorkingHours('08:30 – 21:30 (T2 – CN)', 'en'),
    '08:30 – 21:30 (Mon – Sun)',
  );
  assert.equal(
    localizeWorkingHours('08:30 – 21:30 (T2 – CN)', 'vi'),
    '08:30 – 21:30 (T2 – CN)',
  );
});

test('resolveProductDescription replaces Vietnamese prose and hardcoded VNĐ prices in EN mode', async () => {
  const { resolveProductDescription } = await import('./cmsLocalization');

  const vnProduct = {
    name: 'Longtee Hello Kitty',
    category: 'unisex',
    material: 'Cotton 280GSM',
    fit: 'Unisex Oversize',
    description: 'Áo thun tay dài phong cách đường phố với mức giá 300.000 VNĐ.',
  };

  const enCopy = resolveProductDescription(vnProduct, 'en', {
    formattedPrice: '$11.76',
    returnDays: 7,
  });
  assert.equal(hasVietnameseDiacritics(enCopy), false);
  assert.ok(!/300\.000|VNĐ|₫/i.test(enCopy));
  assert.ok(enCopy.includes('Longtee Hello Kitty'));
  assert.ok(enCopy.includes('280GSM'));
  assert.ok(enCopy.includes('$11.76'));
  assert.ok(enCopy.includes('7-day'));

  const viCopy = resolveProductDescription(vnProduct, 'vi', {
    formattedPrice: '300.000₫',
    returnDays: 7,
  });
  assert.equal(viCopy, vnProduct.description);

  const explicitEn = resolveProductDescription(
    {
      ...vnProduct,
      descriptionEn: 'Clean heavyweight long-sleeve cotton jersey crafted for daily layering.',
    },
    'en',
    { formattedPrice: '$11.76', returnDays: 7 },
  );
  assert.equal(explicitEn, 'Clean heavyweight long-sleeve cotton jersey crafted for daily layering.');
});

