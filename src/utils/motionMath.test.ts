import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampStaggerIndex,
  computeCountUpValue,
  computeScrollProgressRatio,
  easeOutCubic,
} from './motionMath';

test('easeOutCubic clamps bounds and handles non-finite inputs', () => {
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeOutCubic(-0.5), 0);
  assert.equal(easeOutCubic(1.5), 1);
  assert.equal(easeOutCubic(Number.NaN), 1);
  assert.ok(easeOutCubic(0.5) > 0.85 && easeOutCubic(0.5) < 0.9);
});

test('computeCountUpValue interpolates smoothly and guards NaN/Infinity', () => {
  assert.equal(computeCountUpValue({ start: 0, end: 1000, progress: 0 }), 0);
  assert.equal(computeCountUpValue({ start: 0, end: 1000, progress: 1 }), 1000);
  assert.equal(computeCountUpValue({ start: 200, end: 1000, progress: 0.5 }), 900);
  assert.equal(computeCountUpValue({ start: Number.NaN, end: 500, progress: 1 }), 500);
  assert.equal(computeCountUpValue({ start: 0, end: Number.NaN, progress: 0.5 }), 0);
  assert.equal(computeCountUpValue({ start: 0, end: Number.POSITIVE_INFINITY, progress: 0.5 }), 0);
});

test('computeScrollProgressRatio clamps progress to [0, 1]', () => {
  assert.equal(computeScrollProgressRatio(0, 2000, 1000), 0);
  assert.equal(computeScrollProgressRatio(500, 2000, 1000), 0.5);
  assert.equal(computeScrollProgressRatio(1200, 2000, 1000), 1);
  assert.equal(computeScrollProgressRatio(100, 800, 1000), 0);
  assert.equal(computeScrollProgressRatio(Number.NaN, 2000, 1000), 0);
});

test('clampStaggerIndex caps card stagger indices cleanly', () => {
  assert.equal(clampStaggerIndex(-2), 0);
  assert.equal(clampStaggerIndex(3), 3);
  assert.equal(clampStaggerIndex(14, 8), 8);
  assert.equal(clampStaggerIndex(Number.NaN), 0);
});
