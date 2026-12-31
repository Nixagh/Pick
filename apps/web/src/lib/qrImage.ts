import { SHEET_QR_LIMIT } from '@banpick/shared';
import {
  clampSquareScale,
  drawSquareImage,
  loadImageElement,
  normalizeRotation,
  patchSquareTransform,
  SQUARE_SCALE_MAX,
  SQUARE_SCALE_MIN,
  SQUARE_TRANSFORM_RESET,
  type SquareTransform,
} from './squareCrop';

export type QrTransform = SquareTransform;

export const QR_TRANSFORM_RESET = SQUARE_TRANSFORM_RESET;

export const QR_SCALE_MIN = SQUARE_SCALE_MIN;
export const QR_SCALE_MAX = SQUARE_SCALE_MAX;

/** Viền trắng quanh mã để app ngân hàng còn vùng đệm mà quét. */
export const QR_QUIET_ZONE = 0.06;

export const clampQrScale = (value: number): number =>
  clampSquareScale(value, QR_SCALE_MIN, QR_SCALE_MAX);

export const patchQrTransform = (
  current: QrTransform,
  patch: Partial<QrTransform>
): QrTransform => patchSquareTransform(current, patch, QR_SCALE_MIN, QR_SCALE_MAX);

export const normalizeQrRotation = normalizeRotation;

export const loadImage = (src: string): Promise<HTMLImageElement> =>
  loadImageElement(src, 'Không đọc được ảnh QR');

export const drawQrSquare = (
  image: HTMLImageElement,
  size: number,
  transform: QrTransform,
  quietZone = QR_QUIET_ZONE
): HTMLCanvasElement =>
  drawSquareImage(image, size, transform, {
    background: '#ffffff',
    quietZone,
    emptyMessage: 'Ảnh QR rỗng',
  });

/** Thử dần cỡ nhỏ lại để chuỗi data URL còn nằm trong trần payload của bảng chia sẻ. */
export const encodeQrSquare = (image: HTMLImageElement, transform: QrTransform): string => {
  for (const size of [768, 640, 512, 384]) {
    const png = drawQrSquare(image, size, transform).toDataURL('image/png');
    if (png.length <= SHEET_QR_LIMIT) return png;
  }
  const jpeg = drawQrSquare(image, 384, transform).toDataURL('image/jpeg', 0.92);
  if (jpeg.length <= SHEET_QR_LIMIT) return jpeg;
  throw new Error('Ảnh sau khi cắt vẫn quá nặng — zoom ra cho bớt chi tiết rồi thử lại');
};

const canvasToBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Không tạo được tệp ảnh'));
    }, 'image/png');
  });

/**
 * Thêm lề quanh ảnh đã có: ảnh bảng chia tiền sát lề rất khó đọc khi gửi vào chat,
 * còn ảnh QR cần vùng đệm trắng để điện thoại quét được. `padBottomPx` nới riêng mép
 * dưới cho thoáng vì ảnh dựng xong hay bị cắt sát dòng cuối khi dán vào nhóm chat.
 */
export const padImage = async (
  src: string,
  options: { background: string; padPx?: number; padRatio?: number; padBottomPx?: number; maxSide?: number }
): Promise<Blob> => {
  const image = await loadImage(src);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const shrink = options.maxSide ? Math.min(1, options.maxSide / Math.max(width, height)) : 1;
  const innerWidth = Math.max(1, Math.round(width * shrink));
  const innerHeight = Math.max(1, Math.round(height * shrink));
  const pad = Math.max(
    0,
    Math.round(options.padPx ?? innerWidth * (options.padRatio ?? 0))
  );
  const padBottom = Math.max(pad, Math.round(options.padBottomPx ?? pad));

  const canvas = document.createElement('canvas');
  canvas.width = innerWidth + pad * 2;
  canvas.height = innerHeight + pad + padBottom;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ canvas');
  ctx.fillStyle = options.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, pad, pad, innerWidth, innerHeight);
  return canvasToBlob(canvas);
};

/** ảnh → data URL tạm rồi nhét vào `padImage`, dùng cho blob do html-to-image trả về. */
export const padImageBlob = async (
  blob: Blob,
  options: { background: string; padPx?: number; padBottomPx?: number; maxSide?: number }
): Promise<Blob> => {
  const url = URL.createObjectURL(blob);
  try {
    return await padImage(url, options);
  } finally {
    URL.revokeObjectURL(url);
  }
};
