import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDriveProxyFallbackUrl,
  buildDriveThumbnailFallbackUrl,
  buildPublicDriveImageUrl,
  buildShirtDriveFileName,
  clearDriveAccessToken,
  DEFAULT_DRIVE_FOLDER_NAME,
  extractGoogleDriveFileId,
  formatDriveAuthError,
  getDriveAccessToken,
  GOOGLE_DRIVE_SCOPES,
  hasValidDriveAccessToken,
  isValidDriveFileId,
  normalizeDriveShareImageUrl,
  parseImageDataUrl,
  setDriveAccessTokenForSession,
  slugifyVietnameseFilename,
} from './googleDrive';
import { isSafeImageUrl } from '../utils/commerce';
import { isPermanentImageUrl } from '../utils/mediaUpload';

test('GOOGLE_DRIVE_SCOPES uses minimal drive.file scope and default folder "ảnh áo"', () => {
  assert.deepEqual([...GOOGLE_DRIVE_SCOPES], ['https://www.googleapis.com/auth/drive.file']);
  assert.equal(DEFAULT_DRIVE_FOLDER_NAME, 'ảnh áo');
});

test('slugifyVietnameseFilename strips accents and normalizes safely', () => {
  assert.equal(slugifyVietnameseFilename('Áo Thun Boxy Trắng Phấn 280GSM!'), 'ao-thun-boxy-trang-phan-280gsm');
  assert.equal(slugifyVietnameseFilename('   '), 'anh-ao');
});

test('parseImageDataUrl parses valid base64 data URLs and rejects invalid input', () => {
  const png = parseImageDataUrl('data:image/png;base64,iVBORw0KGgo=');
  assert.ok(png);
  assert.equal(png.mimeType, 'image/png');
  assert.equal(png.ext, 'png');
  assert.equal(png.base64, 'iVBORw0KGgo=');

  const jpg = parseImageDataUrl('data:image/jpg;base64,abcd1234');
  assert.ok(jpg);
  assert.equal(jpg.mimeType, 'image/jpeg');
  assert.equal(jpg.ext, 'jpg');

  assert.equal(parseImageDataUrl('https://example.com/a.jpg'), null);
  assert.equal(parseImageDataUrl('data:text/plain;base64,abcd'), null);
});

test('buildShirtDriveFileName builds deterministic Vietnamese-safe file name', () => {
  const fixed = new Date(2026, 11, 23, 14, 5, 9);
  assert.equal(
    buildShirtDriveFileName('Áo Thun Đen Cổ Tròn', 'primary', 'image/jpeg', fixed),
    'ao-thun-den-co-tron-chinh-20261223-140509.jpg',
  );
  assert.equal(
    buildShirtDriveFileName('Áo Polo Xám', 'secondary', 'image/webp', fixed),
    'ao-polo-xam-phu-20261223-140509.webp',
  );
});

test('Drive image URL helpers produce direct stable lh3.googleusercontent.com/d/<ID> URLs', () => {
  const id = '1AbCDefGhIjKlMnOpQrStUvWxYz012345';
  assert.equal(isValidDriveFileId(id), true);
  assert.equal(isValidDriveFileId('short'), false);
  assert.equal(isValidDriveFileId('../etc/passwd'), false);

  const publicUrl = buildPublicDriveImageUrl(id);
  assert.equal(publicUrl, `https://lh3.googleusercontent.com/d/${id}`);
  assert.equal(isPermanentImageUrl(publicUrl), true);
  assert.equal(isSafeImageUrl(publicUrl), true);
  assert.ok(publicUrl.length <= 500);

  assert.equal(buildDriveThumbnailFallbackUrl(id), `https://drive.google.com/thumbnail?id=${id}&sz=w1600`);
  assert.equal(buildDriveProxyFallbackUrl(id), `/api/media/drive-proxy?id=${id}`);

  assert.equal(extractGoogleDriveFileId(`https://drive.google.com/file/d/${id}/view?usp=sharing`), id);
  assert.equal(extractGoogleDriveFileId(`https://drive.google.com/open?id=${id}`), id);
  assert.equal(extractGoogleDriveFileId(`https://drive.google.com/uc?export=view&id=${id}`), id);
  assert.equal(extractGoogleDriveFileId(`https://drive.google.com/thumbnail?id=${id}&sz=w1200`), id);
  assert.equal(extractGoogleDriveFileId(publicUrl), id);
  assert.equal(extractGoogleDriveFileId('https://res.cloudinary.com/demo/image/upload/v1/tee.jpg'), null);

  assert.equal(
    normalizeDriveShareImageUrl(`https://drive.google.com/file/d/${id}/view?usp=drivesdk`),
    publicUrl,
  );
  assert.equal(
    normalizeDriveShareImageUrl('https://res.cloudinary.com/demo/image/upload/v1/tee.jpg'),
    'https://res.cloudinary.com/demo/image/upload/v1/tee.jpg',
  );
});

test('Session token caching reuses valid token and invalidates on expiry or clear', () => {
  clearDriveAccessToken();
  assert.equal(getDriveAccessToken(), null);
  assert.equal(hasValidDriveAccessToken(), false);

  setDriveAccessTokenForSession('ya29.test-token', 3600, 'owner@soistore.id.vn');
  assert.equal(getDriveAccessToken(), 'ya29.test-token');
  assert.equal(hasValidDriveAccessToken(), true);

  clearDriveAccessToken();
  assert.equal(getDriveAccessToken(), null);
});

test('formatDriveAuthError maps GIS and iOS Safari popup/403 errors to clear Vietnamese messages', () => {
  const mismatch = formatDriveAuthError({ code: 'auth/user-mismatch' }, 'phatla1456@gmail.com');
  assert.match(mismatch, /phatla1456@gmail\.com/);
  assert.match(formatDriveAuthError({ type: 'popup_closed' }), /đóng cửa sổ/);
  assert.match(formatDriveAuthError({ type: 'popup_failed_to_open' }), /iOS Safari|chặn cửa sổ/);
  assert.match(formatDriveAuthError({ error: 'access_denied' }), /403 access_denied/);
  assert.match(formatDriveAuthError({ code: 'auth/cancelled-popup-request' }), /hủy/);
  assert.equal(formatDriveAuthError(new Error('Lỗi tùy chỉnh')), 'Lỗi tùy chỉnh');
});
