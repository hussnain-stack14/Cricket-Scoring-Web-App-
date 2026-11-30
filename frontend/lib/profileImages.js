export const MAX_PROFILE_IMAGE_FILE_SIZE = 5 * 1024 * 1024;
const MAX_PROFILE_IMAGE_OUTPUT_SIZE = 64 * 1024;
const MAX_PROFILE_IMAGE_DATA_URL_LENGTH = 90_000;
const supportedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function profileImageFileError(file) {
  if (!file) return 'Choose an image file.';
  if (!supportedImageTypes.has(String(file.type).toLowerCase()))
    return 'Choose a JPG, PNG, or WebP image.';
  if (!Number.isFinite(file.size) || file.size <= 0) return 'The selected image is empty.';
  if (file.size > MAX_PROFILE_IMAGE_FILE_SIZE) return 'Images must be 5 MB or smaller.';
  return '';
}

export function isProfileImageDataUrl(value) {
  return (
    typeof value === 'string' &&
    value.length <= MAX_PROFILE_IMAGE_DATA_URL_LENGTH &&
    /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  );
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('The processed image could not be read.'));
    };
    reader.onerror = () => reject(new Error('The processed image could not be read.'));
    reader.readAsDataURL(blob);
  });
}

export async function prepareProfileImage(file) {
  const validationError = profileImageFileError(file);
  if (validationError) throw new Error(validationError);
  if (typeof createImageBitmap !== 'function')
    throw new Error('Image processing is unavailable in this browser.');

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This file is not a readable image.');
  }

  try {
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image processing is unavailable in this browser.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (result) =>
          result ? resolve(result) : reject(new Error('The image could not be compressed.')),
        'image/webp',
        0.82,
      );
    });
    if (blob.size > MAX_PROFILE_IMAGE_OUTPUT_SIZE)
      throw new Error('The image is still too large after compression. Choose a simpler image.');

    const dataUrl = await blobToDataUrl(blob);
    if (!isProfileImageDataUrl(dataUrl))
      throw new Error('The processed image has an unsupported format.');
    return dataUrl;
  } finally {
    bitmap.close();
  }
}
