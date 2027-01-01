import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { recommendTShirtSize } from './sizeRecommender';

describe('recommendTShirtSize', () => {
  it('recommends size S for petite frame with regular fit', () => {
    const res = recommendTShirtSize({ heightCm: 158, weightKg: 48, fit: 'regular' });
    assert.equal(res.size, 'S');
    assert.equal(res.baseSize, 'S');
    assert.equal(res.isAvailable, true);
  });

  it('recommends size M for average frame (168cm, 60kg, regular)', () => {
    const res = recommendTShirtSize({ heightCm: 168, weightKg: 60, fit: 'regular' });
    assert.equal(res.size, 'M');
  });

  it('steps up one size for oversize preference', () => {
    const regular = recommendTShirtSize({ heightCm: 168, weightKg: 60, fit: 'regular' });
    const oversize = recommendTShirtSize({ heightCm: 168, weightKg: 60, fit: 'oversize' });
    assert.equal(regular.size, 'M');
    assert.equal(oversize.size, 'L');
  });

  it('caps at XL for tall/heavy frame with oversize preference', () => {
    const res = recommendTShirtSize({ heightCm: 185, weightKg: 88, fit: 'oversize' });
    assert.equal(res.size, 'XL');
  });

  it('flags unavailable size when product availableSizes excludes recommendation', () => {
    const res = recommendTShirtSize({
      heightCm: 174,
      weightKg: 70,
      fit: 'regular',
      availableSizes: ['S', 'M'],
    });
    assert.equal(res.size, 'L');
    assert.equal(res.isAvailable, false);
  });

  it('recommendTeeSize returns identical size to recommendTShirtSize for all standard inputs', async () => {
    const { recommendTeeSize } = await import('./sizeRecommender');
    const samples: Array<[number, number]> = [
      [158, 48],
      [168, 60],
      [170, 63],
      [175, 72],
      [182, 84],
    ];
    for (const [h, w] of samples) {
      const a = recommendTeeSize(h, w, { fit: 'regular' });
      const b = recommendTShirtSize({ heightCm: h, weightKg: w, fit: 'regular' });
      assert.equal(a.size, b.size);
      assert.equal(a.baseSize, b.baseSize);
    }
  });
});

