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

export type AvatarTransform = SquareTransform;

export const AVATAR_TRANSFORM_RESET = SQUARE_TRANSFORM_RESET;
export const AVATAR_SCALE_MIN = SQUARE_SCALE_MIN;
export const AVATAR_SCALE_MAX = SQUARE_SCALE_MAX;
/** Nền tối cùng tông UI: lộ ra khi ảnh nguồn trong suốt và bị xoay. */
export const AVATAR_BACKGROUND = '#0f172a';
export const AVATAR_OUTPUT_SIZE = 256;
export const AVATAR_JPEG_QUALITY = 0.9;

export const clampAvatarScale = (value: number): number =>
  clampSquareScale(value, AVATAR_SCALE_MIN, AVATAR_SCALE_MAX);

export const patchAvatarTransform = (
  current: AvatarTransform,
  patch: Partial<AvatarTransform>
): AvatarTransform =>
  patchSquareTransform(current, patch, AVATAR_SCALE_MIN, AVATAR_SCALE_MAX);

export const normalizeAvatarRotation = normalizeRotation;

export const loadAvatarImage = (src: string): Promise<HTMLImageElement> =>
  loadImageElement(src, 'Không đọc được ảnh đại diện');

export const drawAvatarSquare = (
  image: HTMLImageElement,
  size: number,
  transform: AvatarTransform
): HTMLCanvasElement =>
  drawSquareImage(image, size, transform, {
    background: AVATAR_BACKGROUND,
    emptyMessage: 'Ảnh đại diện rỗng',
  });

/** Ảnh tĩnh mới luôn xuất JPEG 256px: đủ nét cho avatar, nhẹ và server không cần xử lý lại. */
export const avatarSquareToBlob = (
  image: HTMLImageElement,
  transform: AvatarTransform
): Promise<Blob> =>
  new Promise((resolve, reject) => {
    const canvas = drawAvatarSquare(image, AVATAR_OUTPUT_SIZE, transform);
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Không tạo được tệp ảnh'));
      },
      'image/jpeg',
      AVATAR_JPEG_QUALITY
    );
  });
