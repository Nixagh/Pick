import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { config } from '../config';
import { HttpError } from '../utils/httpError';

export const AVATAR_PUBLIC_PREFIX = '/media/avatars/';
export const AVATAR_URL_REGEX = /^\/media\/avatars\/[\w.-]+\.(?:png|jpg|jpeg|webp|gif)$/;
// Ảnh cũ lưu thẳng data URL trong Mongo — vẫn nhận để người cũ không phải đổi ảnh.
export const LEGACY_AVATAR_DATA_URL_REGEX =
  /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_LEGACY_AVATAR_DATA_URL_LENGTH = 200_000;

const ALLOWED_TYPES: Record<string, { extension: string; matches: (data: Buffer) => boolean }> = {
  'image/png': {
    extension: '.png',
    matches: (data) =>
      data.length >= 8 &&
      data[0] === 0x89 &&
      data[1] === 0x50 &&
      data[2] === 0x4e &&
      data[3] === 0x47,
  },
  'image/jpeg': {
    extension: '.jpg',
    matches: (data) => data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff,
  },
  'image/webp': {
    extension: '.webp',
    matches: (data) =>
      data.length >= 12 &&
      data.subarray(0, 4).toString('ascii') === 'RIFF' &&
      data.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  'image/gif': {
    extension: '.gif',
    matches: (data) => {
      if (data.length < 6) return false;
      const header = data.subarray(0, 6).toString('ascii');
      return header === 'GIF87a' || header === 'GIF89a';
    },
  },
};

export const isAvatarUrl = (value: string): boolean => AVATAR_URL_REGEX.test(value);

/** Nhận cả URL file mới lẫn data URL base64 cũ; chuỗi khác trả false. */
export const isValidAvatarValue = (value: string): boolean =>
  isAvatarUrl(value) ||
  (value.length <= MAX_LEGACY_AVATAR_DATA_URL_LENGTH && LEGACY_AVATAR_DATA_URL_REGEX.test(value));

export const saveAvatarImage = async (input: {
  data: Buffer;
  mimeType?: string;
}): Promise<string> => {
  if (!Buffer.isBuffer(input.data) || input.data.length === 0) {
    throw new HttpError('Ảnh đại diện rỗng hoặc không hợp lệ', 400);
  }
  if (input.data.length > config.avatarMaxFileBytes) {
    const maxMb = Math.max(1, Math.floor(config.avatarMaxFileBytes / (1024 * 1024)));
    throw new HttpError(`Ảnh đại diện vượt quá giới hạn ${maxMb} MB`, 413);
  }

  const mimeType = String(input.mimeType || '')
    .toLowerCase()
    .split(';')[0]
    .trim();
  const allowed = ALLOWED_TYPES[mimeType];
  if (!allowed) {
    throw new HttpError('Chỉ nhận ảnh PNG, JPEG, WebP hoặc GIF', 400);
  }
  if (!allowed.matches(input.data)) {
    throw new HttpError('Nội dung tệp không khớp định dạng ảnh', 400);
  }

  const storageKey = `${Date.now()}-${crypto.randomUUID()}${allowed.extension}`;
  await fs.mkdir(config.avatarUploadDir, { recursive: true });
  await fs.writeFile(path.join(config.avatarUploadDir, storageKey), input.data);
  return `${AVATAR_PUBLIC_PREFIX}${storageKey}`;
};

export const deleteAvatarImage = async (url?: string | null): Promise<void> => {
  if (!url || !isAvatarUrl(url)) return;
  const storageKey = path.basename(url);
  if (!storageKey) return;
  try {
    await fs.unlink(path.join(config.avatarUploadDir, storageKey));
  } catch (error: any) {
    if (error?.code !== 'ENOENT') {
      console.warn(`Không xóa được ảnh đại diện ${storageKey}:`, error?.message || error);
    }
  }
};
