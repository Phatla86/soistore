import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDriveProxyFallbackUrl,
  buildDriveThumbnailFallbackUrl,
  buildPublicDriveImageUrl,
  buildShirtDriveFileName,
  DEFAULT_DRIVE_FOLDER_NAME,
  extractGoogleDriveFileId,
  formatDriveAuthError,
  GOOGLE_DRIVE_SCOPES,
  isValidDriveFileId,
  normalizeDriveShareImageUrl,
  parseImageDataUrl,
  slugifyVietnameseFilename,
} from './googleDrive';
import { isSafeImageUrl } from '../utils/commerce';
import { isPermanentImageUrl } from '../utils/mediaUpload';

test('GOOGLE_DRIVE_SCOPES uses minimal drive.file scope', () => {
  assert.deepEqual([...GOOGLE_DRIVE_SCOPES], ['https://www.googleapis.com/auth/drive.file']);
  assert.ok(DEFAULT_DRIVE_FOLDER_NAME.length > 0);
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

test('Drive image URL helpers extract IDs, normalize share links, and produce Firestore-safe permanent HTTPS URLs', () => {
  const id = '1AbCDefGhIjKlMnOpQrStUvWxYz012345';
  assert.equal(isValidDriveFileId(id), true);
  assert.equal(isValidDriveFileId('short'), false);
  assert.equal(isValidDriveFileId('../etc/passwd'), false);

  const publicUrl = buildPublicDriveImageUrl(id);
  assert.equal(publicUrl, `https://lh3.googleusercontent.com/d/${id}=w1600`);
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

test('formatDriveAuthError maps Firebase popup errors to clear Vietnamese messages', () => {
  const mismatch = formatDriveAuthError({ code: 'auth/user-mismatch' }, 'phatla1456@gmail.com');
  assert.match(mismatch, /phatla1456@gmail\.com/);
  assert.match(formatDriveAuthError({ code: 'auth/popup-closed-by-user' }), /đóng cửa sổ/);
  assert.match(formatDriveAuthError({ code: 'auth/popup-blocked' }), /chặn cửa sổ/);
  assert.match(formatDriveAuthError({ code: 'auth/cancelled-popup-request' }), /hủy/);
  assert.match(formatDriveAuthError({ code: 'auth/account-exists-with-different-credential' }), /khác/);
  assert.equal(formatDriveAuthError(new Error('Lỗi tùy chỉnh')), 'Lỗi tùy chỉnh');
});
