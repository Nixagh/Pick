import type { RoomState } from '@banpick/shared';

const POSTER_DATA_URL_REGEX = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export const MAX_POSTER_DATA_URL_LENGTH = 950_000;
export const MAX_POSTER_THUMB_DATA_URL_LENGTH = 60_000;

const assertImageDataUrl = (value: string, maxLength: number, label: string): string => {
  if (value.length > maxLength || !POSTER_DATA_URL_REGEX.test(value)) {
    throw new Error(`${label} không hợp lệ hoặc vượt quá dung lượng cho phép`);
  }
  return value;
};

/**
 * Chuẩn hóa payload poster: chuỗi rỗng = xóa poster. Trả về object chỉ chứa field
 * cần ghi để phòng cũ không vô tình giữ thumb mồ côi.
 */
export const normalizePoster = (
  posterUrl: unknown,
  posterThumbUrl: unknown
): { posterUrl?: string; posterThumbUrl?: string } => {
  if (posterUrl === undefined || posterUrl === null || posterUrl === '') return {};
  if (typeof posterUrl !== 'string') {
    throw new Error('Poster không hợp lệ hoặc vượt quá dung lượng cho phép');
  }
  const normalized = assertImageDataUrl(posterUrl, MAX_POSTER_DATA_URL_LENGTH, 'Poster');
  if (posterThumbUrl === undefined || posterThumbUrl === null || posterThumbUrl === '') {
    return { posterUrl: normalized };
  }
  if (typeof posterThumbUrl !== 'string') {
    throw new Error('Ảnh thu nhỏ poster không hợp lệ hoặc vượt quá dung lượng cho phép');
  }
  return {
    posterUrl: normalized,
    posterThumbUrl: assertImageDataUrl(
      posterThumbUrl,
      MAX_POSTER_THUMB_DATA_URL_LENGTH,
      'Ảnh thu nhỏ poster'
    ),
  };
};

/**
 * Ghi poster lên room object dạng thuộc tính KHÔNG enumerable: JSON.stringify bỏ qua nên
 * mọi gói ROOM_STATE_UPDATE không mang theo ảnh; RoomRepository vẫn đọc được khi lưu Mongo.
 */
export const applyPosterToRoom = (
  room: RoomState,
  posterUrl?: string,
  posterThumbUrl?: string
): void => {
  const put = (key: 'posterUrl' | 'posterThumbUrl', value?: string) => {
    if (value === undefined) {
      delete (room as unknown as Record<string, unknown>)[key];
      return;
    }
    Object.defineProperty(room, key, {
      value,
      enumerable: false,
      writable: true,
      configurable: true,
    });
  };
  put('posterUrl', posterUrl);
  put('posterThumbUrl', posterThumbUrl);
};
