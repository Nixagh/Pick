import path from 'path';
import {
  BGM_PLAYBACK_MODES,
  BGM_SLOTS,
  BgmPlaybackMode,
  BgmSlot,
} from '../../models/Bgm.model';
import { HttpError } from '../../utils/httpError';

const TRACK_NAME_MAX = 80;
const MAX_TRACKS_PER_SLOT = 50;
const MAX_URL_LENGTH = 2048;

const AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.m4a',
  '.aac',
  '.ogg',
  '.oga',
  '.opus',
  '.wav',
  '.flac',
  '.weba',
  '.webm',
]);

const MIME_EXTENSIONS: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/ogg': '.ogg',
  'audio/opus': '.opus',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/wave': '.wav',
  'audio/flac': '.flac',
  'audio/x-flac': '.flac',
  'audio/webm': '.webm',
  'audio/weba': '.weba',
};

export interface BgmSlotConfigInput {
  mode: BgmPlaybackMode;
  trackIds: string[];
}

export const normalizeBgmTrackName = (value: unknown): string => {
  if (typeof value !== 'string') {
    throw new HttpError('Tên bài nhạc không hợp lệ', 400);
  }
  const name = value.trim().replace(/\s+/g, ' ').slice(0, TRACK_NAME_MAX);
  if (!name) {
    throw new HttpError('Tên bài nhạc không được để trống', 400);
  }
  return name;
};

export const normalizeBgmRemoteUrl = (value: unknown): string => {
  if (typeof value !== 'string') {
    throw new HttpError('URL nhạc không hợp lệ', 400);
  }
  const raw = value.trim();
  if (!raw || raw.length > MAX_URL_LENGTH) {
    throw new HttpError('URL nhạc không hợp lệ', 400);
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new HttpError('URL nhạc không hợp lệ', 400);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HttpError('URL nhạc chỉ hỗ trợ http hoặc https', 400);
  }
  if (parsed.username || parsed.password) {
    throw new HttpError('URL nhạc không được chứa thông tin đăng nhập', 400);
  }
  return parsed.toString();
};

export const normalizeAudioUpload = (
  filename: unknown,
  mimeType: unknown,
): { extension: string; mimeType: string } => {
  const safeName = typeof filename === 'string' ? path.basename(filename).slice(0, 200) : '';
  const rawMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : '';
  const extension = path.extname(safeName).toLowerCase();

  if (AUDIO_EXTENSIONS.has(extension)) {
    return {
      extension,
      mimeType: rawMime.startsWith('audio/') ? rawMime : 'application/octet-stream',
    };
  }

  const mimeExtension = MIME_EXTENSIONS[rawMime];
  if (mimeExtension) {
    return { extension: mimeExtension, mimeType: rawMime };
  }

  throw new HttpError(
    'Định dạng tệp không hợp lệ (hỗ trợ mp3, m4a, aac, ogg, opus, wav, flac, webm)',
    400,
  );
};

export const parseBgmConfigUpdate = (
  input: unknown,
): Partial<Record<BgmSlot, BgmSlotConfigInput>> => {
  if (!input || typeof input !== 'object') {
    throw new HttpError('Cấu hình nhạc nền không hợp lệ', 400);
  }
  const slots = (input as { slots?: unknown }).slots;
  if (!slots || typeof slots !== 'object') {
    throw new HttpError('Thiếu cấu hình slots', 400);
  }

  const rawSlots = slots as Record<string, unknown>;
  const result: Partial<Record<BgmSlot, BgmSlotConfigInput>> = {};

  for (const slot of BGM_SLOTS) {
    const raw = rawSlots[slot];
    if (raw === undefined) continue;
    if (!raw || typeof raw !== 'object') {
      throw new HttpError(`Cấu hình ${slot} không hợp lệ`, 400);
    }

    const entry = raw as { mode?: unknown; trackIds?: unknown };
    if (!BGM_PLAYBACK_MODES.includes(entry.mode as BgmPlaybackMode)) {
      throw new HttpError(`Chế độ phát của ${slot} không hợp lệ`, 400);
    }
    if (!Array.isArray(entry.trackIds)) {
      throw new HttpError(`Danh sách bài nhạc của ${slot} không hợp lệ`, 400);
    }

    const trackIds: string[] = [];
    for (const value of entry.trackIds) {
      if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) {
        throw new HttpError(`Mã bài nhạc của ${slot} không hợp lệ`, 400);
      }
      if (!trackIds.includes(value)) trackIds.push(value);
    }
    if (trackIds.length > MAX_TRACKS_PER_SLOT) {
      throw new HttpError(`Mỗi chặng chỉ được chọn tối đa ${MAX_TRACKS_PER_SLOT} bài`, 400);
    }

    result[slot] = { mode: entry.mode as BgmPlaybackMode, trackIds };
  }

  if (Object.keys(result).length === 0) {
    throw new HttpError('Không có cấu hình nào được gửi lên', 400);
  }
  return result;
};
