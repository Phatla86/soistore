import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCloudinaryUploadEndpoint,
  clampResizeDimensions,
  estimateDataUrlBytes,
  isPermanentImageUrl,
  isValidImageDataUrl,
} from './mediaUpload';

test('buildCloudinaryUploadEndpoint returns valid upload URL for clean cloud names', () => {
  assert.equal(
    buildCloudinaryUploadEndpoint('soi-studio_vn'),
    'https://api.cloudinary.com/v1_1/soi-studio_vn/image/upload',
  );
  assert.equal(buildCloudinaryUploadEndpoint('  mycloud123  '), 'https://api.cloudinary.com/v1_1/mycloud123/image/upload');
});

test('buildCloudinaryUploadEndpoint rejects invalid or unsafe cloud names', () => {
  assert.equal(buildCloudinaryUploadEndpoint(''), null);
  assert.equal(buildCloudinaryUploadEndpoint('a'), null);
  assert.equal(buildCloudinaryUploadEndpoint('bad/name?x=1'), null);
});

test('isPermanentImageUrl distinguishes HTTPS CDN URLs from ephemeral local uploads', () => {
  assert.equal(isPermanentImageUrl('https://res.cloudinary.com/demo/image/upload/v1/tee.jpg'), true);
  assert.equal(isPermanentImageUrl('HTTPS://i.imgur.com/abc.jpg'), true);
  assert.equal(isPermanentImageUrl('/uploads/tee-123.jpg'), false);
  assert.equal(isPermanentImageUrl(''), false);
});

test('estimateDataUrlBytes accurately computes decoded byte size', () => {
  const sample = Buffer.from('hello world!').toString('base64');
  assert.equal(estimateDataUrlBytes(`data:image/png;base64,${sample}`), 12);
  assert.equal(estimateDataUrlBytes('invalid'), 0);
});

test('isValidImageDataUrl accepts JPG/PNG/WebP data URLs and rejects invalid formats', () => {
  assert.equal(isValidImageDataUrl('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(isValidImageDataUrl('data:image/png;base64,iVBORw0K'), true);
  assert.equal(isValidImageDataUrl('data:image/webp;base64,UklGRh4='), true);
  assert.equal(isValidImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isValidImageDataUrl('https://example.com/a.jpg'), false);
});

test('clampResizeDimensions preserves aspect ratio within maxDim', () => {
  assert.deepEqual(clampResizeDimensions(2800, 1400, 1400), { width: 1400, height: 700 });
  assert.deepEqual(clampResizeDimensions(800, 600, 1400), { width: 800, height: 600 });
  assert.deepEqual(clampResizeDimensions(1000, 2000, 1000), { width: 500, height: 1000 });
});
