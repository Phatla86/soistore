import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SHOP_INFO } from './shopInfo';
import {
  buildDefaultQuickReplies,
  MAX_QUICK_REPLIES,
  normalizeShortcut,
  sanitizeQuickReplies,
} from './quickReplies';

test('normalizeShortcut formats slash command cleanly', () => {
  assert.equal(normalizeShortcut('size'), '/size');
  assert.equal(normalizeShortcut('  /Ship Nhanh! '), '/shipnhanh');
  assert.equal(normalizeShortcut('   '), '');
});

test('sanitizeQuickReplies filters invalid items and deduplicates ids up to max limit', () => {
  const many = Array.from({ length: MAX_QUICK_REPLIES + 5 }, (_, idx) => ({
    id: 'dup',
    label: `Mẫu ${idx}`,
    text: `Nội dung ${idx}`,
    category: 'Tư vấn',
    shortcut: `cmd${idx}`,
  }));
  const cleaned = sanitizeQuickReplies([
    { label: '', text: 'Thiếu nhãn' },
    ...many,
  ]);
  assert.equal(cleaned.length, MAX_QUICK_REPLIES);
  assert.equal(cleaned[0].shortcut, '/cmd0');
  assert.notEqual(cleaned[0].id, cleaned[1].id);
});

test('buildDefaultQuickReplies reflects dynamic shopInfo fields', () => {
  const items = buildDefaultQuickReplies({
    ...DEFAULT_SHOP_INFO,
    brandName: 'XƯỞNG TEST',
    returnDays: 14,
  });
  assert.ok(items.length >= 4);
  assert.ok(items.some((i) => i.text.includes('XƯỞNG TEST')));
  assert.ok(items.some((i) => i.label.includes('14 ngày')));
});
