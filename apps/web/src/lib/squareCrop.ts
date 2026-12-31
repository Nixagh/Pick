/**
 * Hình học dùng chung cho ảnh cắt vuông: mọi offset lưu theo tỉ lệ cạnh ô nên
 * khung xem và ảnh xuất ra cùng một hình học, đổi kích thước màn hình không
 * làm lệch vùng cắt.
 */
export interface SquareTransform {
  /** 1 = ảnh vừa khít ô vuông, lớn hơn là phóng vào trong. */
  scale: number;
  offsetX: number;
  offsetY: number;
  /** Góc xoay theo chiều kim đồng hồ, tính bằng độ. */
  rotation: number;
}

export const SQUARE_TRANSFORM_RESET: SquareTransform = {
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
};

export const SQUARE_SCALE_MIN = 1;
export const SQUARE_SCALE_MAX = 8;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

export const clampSquareScale = (
  value: number,
  min = SQUARE_SCALE_MIN,
  max = SQUARE_SCALE_MAX
): number => clamp(value, min, max);

/** Dịch quá nửa ô thì mép ảnh không còn che kín khung nên chặn ở ±0.5. */
const clampOffset = (value: number): number => clamp(value, -0.5, 0.5);

export const patchSquareTransform = (
  current: SquareTransform,
  patch: Partial<SquareTransform>,
  min = SQUARE_SCALE_MIN,
  max = SQUARE_SCALE_MAX
): SquareTransform => ({
  scale: clampSquareScale(patch.scale ?? current.scale, min, max),
  offsetX: clampOffset(patch.offsetX ?? current.offsetX),
  offsetY: clampOffset(patch.offsetY ?? current.offsetY),
  rotation: patch.rotation ?? current.rotation,
});

/** Chuẩn hoá góc về -180..180 để thanh trượt không nhảy số khi xoay qua 90 nhiều lần. */
export const normalizeRotation = (degrees: number): number => {
  const raw = Number.isFinite(degrees) ? degrees : 0;
  const wrapped = (((raw + 180) % 360) + 360) % 360 - 180;
  return Math.round(wrapped * 10) / 10;
};

export const loadImageElement = (
  src: string,
  errorMessage = 'Không đọc được ảnh'
): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(errorMessage));
    image.src = src;
  });

/** Vẽ ảnh vào canvas vuông `size`, đã nhân phóng đại/xoay/dịch theo transform. */
export const drawSquareImage = (
  image: HTMLImageElement,
  size: number,
  transform: SquareTransform,
  options: { background: string; quietZone?: number; emptyMessage?: string }
): HTMLCanvasElement => {
  const side = Math.max(1, Math.round(size));
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ canvas');

  ctx.fillStyle = options.background;
  ctx.fillRect(0, 0, side, side);

  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) throw new Error(options.emptyMessage || 'Ảnh rỗng');

  const quietZone = options.quietZone ?? 0;
  const inner = side * (1 - 2 * quietZone);
  const fit = Math.min(inner / width, inner / height) * clampSquareScale(transform.scale);
  ctx.save();
  ctx.translate(side / 2 + transform.offsetX * side, side / 2 + transform.offsetY * side);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (-width * fit) / 2, (-height * fit) / 2, width * fit, height * fit);
  ctx.restore();
  return canvas;
};
