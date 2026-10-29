import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { config } from '../../config';
import { HttpError } from '../../utils/httpError';

const PUBLIC_PREFIX = '/media/badges/';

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
};

export const saveBadgeIcon = async (input: {
  data: Buffer;
  mimeType?: string;
}): Promise<string> => {
  if (!Buffer.isBuffer(input.data) || input.data.length === 0) {
    throw new HttpError('Ảnh huy hiệu rỗng hoặc không hợp lệ', 400);
  }
  if (input.data.length > config.badgeMaxFileBytes) {
    const maxMb = Math.max(1, Math.floor(config.badgeMaxFileBytes / (1024 * 1024)));
    throw new HttpError(`Ảnh huy hiệu vượt quá giới hạn ${maxMb} MB`, 413);
  }

  const mimeType = String(input.mimeType || '')
    .toLowerCase()
    .split(';')[0]
    .trim();
  const allowed = ALLOWED_TYPES[mimeType];
  if (!allowed) {
    throw new HttpError('Chỉ nhận ảnh PNG, JPEG hoặc WebP', 400);
  }
  if (!allowed.matches(input.data)) {
    throw new HttpError('Nội dung tệp không khớp định dạng ảnh', 400);
  }

  const storageKey = `${Date.now()}-${crypto.randomUUID()}${allowed.extension}`;
  await fs.mkdir(config.badgeUploadDir, { recursive: true });
  await fs.writeFile(path.join(config.badgeUploadDir, storageKey), input.data);
  return `${PUBLIC_PREFIX}${storageKey}`;
};

export const deleteBadgeIcon = async (url?: string | null): Promise<void> => {
  if (!url || !url.startsWith(PUBLIC_PREFIX)) return;
  const storageKey = path.basename(url);
  if (!storageKey) return;
  try {
    await fs.unlink(path.join(config.badgeUploadDir, storageKey));
  } catch (error: any) {
    if (error?.code !== 'ENOENT') {
      console.warn(`Không xóa được ảnh huy hiệu ${storageKey}:`, error?.message || error);
    }
  }
};
