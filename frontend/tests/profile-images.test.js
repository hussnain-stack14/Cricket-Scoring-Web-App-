import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isProfileImageDataUrl,
  MAX_PROFILE_IMAGE_FILE_SIZE,
  profileImageFileError,
} from '../lib/profileImages.js';

test('profile image validation accepts JPG, PNG, and WebP files within the size limit', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp'])
    assert.equal(profileImageFileError({ type, size: MAX_PROFILE_IMAGE_FILE_SIZE }), '');
});

test('profile image validation rejects unsupported, empty, and oversized files', () => {
  assert.match(profileImageFileError({ type: 'image/svg+xml', size: 100 }), /JPG, PNG, or WebP/);
  assert.match(profileImageFileError({ type: 'image/jpeg', size: 0 }), /empty/);
  assert.match(
    profileImageFileError({ type: 'image/jpeg', size: MAX_PROFILE_IMAGE_FILE_SIZE + 1 }),
    /5 MB/,
  );
});

test('only bounded raster image data URLs are accepted for display', () => {
  assert.equal(isProfileImageDataUrl('data:image/webp;base64,YWJj'), true);
  assert.equal(isProfileImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isProfileImageDataUrl('https://example.test/avatar.webp'), false);
  assert.equal(isProfileImageDataUrl(`data:image/png;base64,${'a'.repeat(350_000)}`), false);
});
