import { SHEET_QR_LIMIT } from '@banpick/shared';

/**
 * Ảnh QR cắt vuông: mọi offset lưu theo tỉ lệ cạnh ô nên khung xem và ảnh xuất
 * ra cùng một hình học, đổi kích thước màn hình không làm lệch vùng cắt.
 */
export interface QrTransform {
  /** 1 = ảnh vừa khít ô vuông, lớn hơn là phóng vào trong. */
  scale: number;
  offsetX: number;
  offsetY: number;
  /** Góc xoay theo chiều kim đồng hồ, tính bằng độ. */
  rotation: number;
}

export const QR_TRANSFORM_RESET: QrTransform = { scale: 1, offsetX: 0, offsetY: 0, rotation: 0 };

export const QR_SCALE_MIN = 1;
export const QR_SCALE_MAX = 8;

/** Viền trắng quanh mã để app ngân hàng còn vùng đệm mà quét. */
export const QR_QUIET_ZONE = 0.06;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

export const clampQrScale = (value: number): number => clamp(value, QR_SCALE_MIN, QR_SCALE_MAX);

/** Dịch quá nửa ô thì mép ảnh không còn che kín khung nên chặn ở ±0.5. */
const clampOffset = (value: number): number => clamp(value, -0.5, 0.5);

export const patchQrTransform = (
  current: QrTransform,
  patch: Partial<QrTransform>
): QrTransform => ({
  scale: clampQrScale(patch.scale ?? current.scale),
  offsetX: clampOffset(patch.offsetX ?? current.offsetX),
  offsetY: clampOffset(patch.offsetY ?? current.offsetY),
  rotation: patch.rotation ?? current.rotation,
});

/** Chuẩn hoá góc về -180..180 để thanh trượt không nhảy số khi xoay qua 90 nhiều lần. */
export const normalizeQrRotation = (degrees: number): number => {
  const raw = Number.isFinite(degrees) ? degrees : 0;
  const wrapped = ((raw + 180) % 360 + 360) % 360 - 180;
  return Math.round(wrapped * 10) / 10;
};

export const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Không đọc được ảnh QR'));
    image.src = src;
  });

/** Vẽ ảnh vào canvas vuông `size`, nền trắng, đã nhân phóng đại/xoay/dịch theo transform. */
export const drawQrSquare = (
  image: HTMLImageElement,
  size: number,
  transform: QrTransform,
  quietZone = QR_QUIET_ZONE
): HTMLCanvasElement => {
  const side = Math.max(1, Math.round(size));
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ canvas');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, side, side);

  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) throw new Error('Ảnh QR rỗng');

  const inner = side * (1 - 2 * quietZone);
  const fit = Math.min(inner / width, inner / height) * clampQrScale(transform.scale);
  ctx.save();
  ctx.translate(side / 2 + transform.offsetX * side, side / 2 + transform.offsetY * side);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (-width * fit) / 2, (-height * fit) / 2, width * fit, height * fit);
  ctx.restore();
  return canvas;
};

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
