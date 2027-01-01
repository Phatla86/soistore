import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectInitialLanguage,
  LANGUAGE_STORAGE_KEY,
} from './localeDetection';
import { translate, translations } from '../i18n/translations';

test('URL query override takes highest priority and persists choice', () => {
  const saved = new Map<string, string>();
  const langEn = detectInitialLanguage({
    search: '?lang=en',
    getStorage: () => 'vi',
    setStorage: (k, v) => saved.set(k, v),
    getTimeZone: () => 'Asia/Ho_Chi_Minh',
    getBrowserLanguages: () => ['vi-VN'],
  });
  assert.equal(langEn, 'en');
  assert.equal(saved.get(LANGUAGE_STORAGE_KEY), 'en');

  const langVi = detectInitialLanguage({
    search: '?lang=vi',
    getStorage: () => 'en',
    setStorage: (k, v) => saved.set(k, v),
    getTimeZone: () => 'America/New_York',
    getBrowserLanguages: () => ['en-US'],
  });
  assert.equal(langVi, 'vi');
  assert.equal(saved.get(LANGUAGE_STORAGE_KEY), 'vi');

  assert.equal(
    detectInitialLanguage({
      search: '?lang=en-US',
      getStorage: () => 'vi',
      setStorage: (k, v) => saved.set(k, v),
      getTimeZone: () => 'Asia/Ho_Chi_Minh',
      getBrowserLanguages: () => ['vi-VN'],
    }),
    'en',
  );
  assert.equal(
    detectInitialLanguage({
      search: '?lang=vi-VN',
      getStorage: () => 'en',
      setStorage: (k, v) => saved.set(k, v),
      getTimeZone: () => 'America/New_York',
      getBrowserLanguages: () => ['en-US'],
    }),
    'vi',
  );
});

test('saved localStorage preference beats timezone and browser language', () => {
  assert.equal(
    detectInitialLanguage({
      search: '',
      getStorage: () => 'en',
      getTimeZone: () => 'Asia/Ho_Chi_Minh',
      getBrowserLanguages: () => ['vi-VN'],
    }),
    'en',
  );
  assert.equal(
    detectInitialLanguage({
      search: '?lang=fr',
      getStorage: () => 'vi',
      getTimeZone: () => 'Europe/London',
      getBrowserLanguages: () => ['en-GB'],
    }),
    'vi',
  );
});

test('Vietnam timezone returns vi automatically', () => {
  assert.equal(
    detectInitialLanguage({
      search: '',
      getStorage: () => null,
      getTimeZone: () => 'Asia/Ho_Chi_Minh',
      getBrowserLanguages: () => ['en-US'],
    }),
    'vi',
  );
  assert.equal(
    detectInitialLanguage({
      search: '',
      getStorage: () => null,
      getTimeZone: () => 'Asia/Saigon',
      getBrowserLanguages: () => ['en-US'],
    }),
    'vi',
  );
});

test('vi browser language returns vi outside Vietnam timezone', () => {
  assert.equal(
    detectInitialLanguage({
      search: '',
      getStorage: () => null,
      getTimeZone: () => 'Asia/Tokyo',
      getBrowserLanguages: () => ['vi-VN', 'en-US'],
    }),
    'vi',
  );
});

test('international visitors default to en', () => {
  assert.equal(
    detectInitialLanguage({
      search: '',
      getStorage: () => null,
      getTimeZone: () => 'America/Los_Angeles',
      getBrowserLanguages: () => ['en-US'],
    }),
    'en',
  );
});

test('restricted environments throwing errors safely default to en', () => {
  assert.equal(
    detectInitialLanguage({
      search: '',
      getStorage: () => {
        throw new Error('storage blocked');
      },
      setStorage: () => {
        throw new Error('storage blocked');
      },
      getTimeZone: () => {
        throw new Error('intl blocked');
      },
      getBrowserLanguages: () => {
        throw new Error('navigator blocked');
      },
    }),
    'en',
  );
});

test('translations enforce 100% key parity and safe interpolation', () => {
  const viKeys = Object.keys(translations.vi).sort();
  const enKeys = Object.keys(translations.en).sort();
  assert.deepEqual(viKeys, enKeys);
  assert.equal(translate('en', 'cart.title', { count: 3 }), 'Shopping Bag (3)');
  assert.equal(translate('vi', 'product.selectedSize', { size: 'L' }), 'Size L');
  assert.equal(translate('en', 'cart.freeshipRemaining', { amount: '150.000đ' }), 'Add 150.000đ for free shipping');
});
