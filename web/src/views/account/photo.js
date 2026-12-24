// The learner's picture before the upload: a square of it, 256 × 256, WebP or JPEG, at most 60 KB. Drawing it on
// a canvas also drops everything else that was in the file (place and time of the shot, camera).
export const PHOTO_SIZE = 256;
export const MAX_PHOTO_BYTES = 60 * 1024;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const QUALITIES = [0.86, 0.75, 0.6, 0.45, 0.3];

/** The square of the source to draw. zoom ≥ 1; x and y (0…1) move it between the edges. */
export function cropRect({ width, height }, { zoom = 1, x = 0.5, y = 0.5 } = {}) {
  const size = Math.min(width, height) / Math.max(1, zoom);
  return { sx: (width - size) * x, sy: (height - size) * y, size };
}

/** Opens a chosen file as something a canvas can draw: { source, width, height, close }. */
export async function openPicture(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Это не картинка. Выбери фото или рисунок.');
  if (file.size > MAX_FILE_BYTES) throw new Error('Файл слишком большой. Выбери картинку до 25 МБ.');
  const url = URL.createObjectURL(file);
  const img = new Image();
  try {
    img.src = url;
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('Не получилось открыть картинку. Попробуй JPEG, PNG или WebP.');
  }
  // An SVG without its own size reports 0.
  const width = img.naturalWidth || PHOTO_SIZE;
  const height = img.naturalHeight || PHOTO_SIZE;
  return { source: img, width, height, close: () => URL.revokeObjectURL(url) };
}

/** Draws the chosen square on a PHOTO_SIZE canvas. JPEG has no transparency, so the ground is white. */
export function drawPicture(canvas, picture, crop) {
  const ctx = canvas.getContext('2d');
  const { sx, sy, size } = cropRect(picture, crop);
  canvas.width = PHOTO_SIZE;
  canvas.height = PHOTO_SIZE;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(picture.source, sx, sy, size, size, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
}

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/** Canvas → the best WebP or JPEG that fits. Safari answers a request for WebP with a PNG: then JPEG. */
export async function encodePicture(canvas) {
  for (const type of ['image/webp', 'image/jpeg']) {
    for (const quality of QUALITIES) {
      const blob = await toBlob(canvas, type, quality);
      if (blob?.type !== type) break;
      if (blob.size <= MAX_PHOTO_BYTES) return blob;
    }
  }
  throw new Error('Не получилось подготовить картинку. Выбери другую.');
}
