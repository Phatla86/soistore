import test from 'node:test';
import assert from 'node:assert/strict';
import { getPathForRoute, resolveAppRoute } from './routing';

test('resolveAppRoute routes / and storefront paths to store', () => {
  assert.equal(resolveAppRoute('/'), 'store');
  assert.equal(resolveAppRoute(''), 'store');
  assert.equal(resolveAppRoute('/products'), 'store');
  assert.equal(resolveAppRoute('/admin-info'), 'store');
});

test('resolveAppRoute routes /admin and /admin/* to admin portal', () => {
  assert.equal(resolveAppRoute('/admin'), 'admin');
  assert.equal(resolveAppRoute('/admin/'), 'admin');
  assert.equal(resolveAppRoute('/admin/orders'), 'admin');
  assert.equal(resolveAppRoute('/ADMIN'), 'admin');
});

test('resolveAppRoute routes /affiliate and /kol to affiliate dashboard', () => {
  assert.equal(resolveAppRoute('/affiliate'), 'affiliate');
  assert.equal(resolveAppRoute('/affiliate/linhchi'), 'affiliate');
  assert.equal(resolveAppRoute('/kol'), 'affiliate');
  assert.equal(resolveAppRoute('/AFFILIATE'), 'affiliate');
});

test('getPathForRoute returns canonical pathnames', () => {
  assert.equal(getPathForRoute('store'), '/');
  assert.equal(getPathForRoute('admin'), '/admin');
  assert.equal(getPathForRoute('affiliate'), '/affiliate');
});
