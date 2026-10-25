import { HttpError } from './httpError';

export const GAME_ID_REGEX = /^[A-Za-z0-9_]{4,16}$/;

/** Chuẩn hoá GameId về uppercase; chuỗi rỗng trả null. Ném 400 nếu sai định dạng. */
export const normalizeGameId = (raw: unknown): string | null => {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new HttpError('Game ID không hợp lệ', 400, 'INVALID_GAME_ID');
  }
  const value = raw.trim().toUpperCase();
  if (!value) return null;
  if (!GAME_ID_REGEX.test(value)) {
    throw new HttpError(
      'Game ID phải dài 4-16 ký tự, chỉ gồm chữ, số và dấu gạch dưới',
      400,
      'INVALID_GAME_ID'
    );
  }
  return value;
};

export const isDuplicateGameIdError = (err: any): boolean =>
  err?.code === 11000 && Boolean(err?.keyPattern?.gameId || err?.keyValue?.gameId);

export const GAME_ID_TAKEN_MESSAGE = 'Game ID đã được sử dụng bởi tài khoản khác';
