import jwt from 'jsonwebtoken';
import { config } from '../config';
import { UserRepository } from '../repositories/UserRepository';
import { hashPassword, verifyPassword } from '../utils/password';
import { HttpError } from '../utils/httpError';
import type { PlayerCosmetics } from '@banpick/shared';
import {
  GAME_ID_TAKEN_MESSAGE,
  isDuplicateGameIdError,
  normalizeGameId,
} from '../utils/gameId';
import { deleteAvatarImage, isValidAvatarValue } from './avatarStorage';

const userRepository = new UserRepository();

const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,24}$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_DISPLAY_NAME_LENGTH = 40;

export interface AuthUserView {
  id: string;
  username?: string;
  displayName: string;
  role: string;
  score: number;
  avatarUrl?: string;
  gameId?: string;
  gachaTokens: number;
  cosmetics?: PlayerCosmetics;
}

interface TokenPayload {
  sub: string;
}

const assertSecret = (): string => {
  if (!config.jwtSecret) {
    throw new HttpError('Máy chủ chưa cấu hình JWT_SECRET', 503);
  }
  return config.jwtSecret;
};

const signToken = (userId: string): string =>
  jwt.sign({ sub: userId } satisfies TokenPayload, assertSecret(), {
    expiresIn: config.jwtExpiresDays * 24 * 60 * 60,
    algorithm: 'HS256',
  });

const assertUsername = (username: string): void => {
  if (!USERNAME_REGEX.test(username)) {
    throw new HttpError(
      'Tên đăng nhập phải dài 3-24 ký tự, chỉ gồm chữ, số và . _ -',
      400
    );
  }
};

const assertPassword = (password: string): void => {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(`Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự`, 400);
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new HttpError(`Mật khẩu không được vượt quá ${MAX_PASSWORD_LENGTH} ký tự`, 400);
  }
};

const assertDisplayName = (raw: string): string => {
  const displayName = (raw || '').trim().replace(/\s+/g, ' ');
  if (!displayName) {
    throw new HttpError('Tên hiển thị không được để trống', 400);
  }
  if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    throw new HttpError(`Tên hiển thị không được vượt quá ${MAX_DISPLAY_NAME_LENGTH} ký tự`, 400);
  }
  return displayName;
};

const normalizeAvatar = (raw: unknown): string | null => {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return null;
  if (!isValidAvatarValue(value)) {
    throw new HttpError('Ảnh đại diện không hợp lệ hoặc vượt quá dung lượng cho phép', 400);
  }
  return value;
};

const buildUserView = (user: any): AuthUserView => ({
  id: user.id,
  username: user.username,
  displayName: user.displayName,
  role: user.role,
  score: user.score,
  avatarUrl: user.avatarUrl,
  gameId: user.gameId,
  gachaTokens: Number(user.gachaTokens) || 0,
  cosmetics: user.cosmetics,
});

export const authService = {
  async register(
    usernameRaw: string,
    password: string,
    displayNameRaw?: string,
    gameIdRaw?: string
  ): Promise<{ user: AuthUserView; token: string }> {
    assertSecret();
    const username = (usernameRaw || '').trim();
    assertUsername(username);
    assertPassword(password || '');

    const displayName = (displayNameRaw || '').trim()
      ? assertDisplayName(displayNameRaw || '')
      : username;
    const gameId = gameIdRaw !== undefined ? normalizeGameId(gameIdRaw) || undefined : undefined;

    const existing = await userRepository.findByUsername(username);
    if (existing) {
      throw new HttpError('Tên đăng nhập đã được sử dụng', 409, 'USERNAME_TAKEN');
    }

    const passwordHash = await hashPassword(password);
    let user: any;
    try {
      user = await userRepository.createAuthUser(username, passwordHash, displayName, gameId);
    } catch (err: any) {
      if (isDuplicateGameIdError(err)) {
        throw new HttpError(GAME_ID_TAKEN_MESSAGE, 409, 'GAME_ID_TAKEN');
      }
      if (err?.code === 11000) {
        throw new HttpError('Tên đăng nhập đã được sử dụng', 409, 'USERNAME_TAKEN');
      }
      throw err;
    }

    return { user: buildUserView(user), token: signToken(user.id) };
  },

  async login(
    usernameRaw: string,
    password: string
  ): Promise<{ user: AuthUserView; token: string }> {
    assertSecret();
    const username = (usernameRaw || '').trim();
    const invalid = new HttpError('Sai tên đăng nhập hoặc mật khẩu', 401);

    const user = await userRepository.findByUsername(username);
    if (!user?.passwordHash || !user.id) throw invalid;

    const valid = await verifyPassword(password || '', user.passwordHash);
    if (!valid) throw invalid;

    return { user: buildUserView(user), token: signToken(user.id) };
  },

  async resolveToken(token: string | null): Promise<AuthUserView | null> {
    if (!token) return null;
    try {
      const payload = jwt.verify(token, assertSecret(), { algorithms: ['HS256'] }) as TokenPayload;
      if (!payload?.sub) return null;
      const user = await userRepository.findAuthById(payload.sub);
      if (!user) return null;
      return buildUserView(user);
    } catch {
      return null;
    }
  },

  async getUser(userId: string): Promise<AuthUserView | null> {
    const user = await userRepository.findAuthById(userId);
    return user ? buildUserView(user) : null;
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    assertPassword(newPassword || '');
    if (currentPassword === newPassword) {
      throw new HttpError('Mật khẩu mới phải khác mật khẩu hiện tại', 400);
    }

    const currentHash = await userRepository.findPasswordHashById(userId);
    if (!currentHash) throw new HttpError('Không tìm thấy tài khoản', 404);

    const valid = await verifyPassword(currentPassword || '', currentHash);
    if (!valid) throw new HttpError('Mật khẩu hiện tại không đúng', 401);

    const passwordHash = await hashPassword(newPassword);
    const updated = await userRepository.updatePasswordHash(userId, passwordHash);
    if (!updated) throw new HttpError('Không thể đổi mật khẩu', 500);
  },

  async updateProfile(
    userId: string,
    input: { displayName?: string; avatarUrl?: string; gameId?: string }
  ): Promise<AuthUserView> {
    const current = await userRepository.findAuthById(userId);
    if (!current) throw new HttpError('Không tìm thấy tài khoản', 404);

    const displayName = input.displayName !== undefined ? assertDisplayName(input.displayName) : undefined;
    const avatarChanged = input.avatarUrl !== undefined;
    const avatarUrl = avatarChanged ? normalizeAvatar(input.avatarUrl) : undefined;
    const gameIdChanged = input.gameId !== undefined;
    const gameId = gameIdChanged ? normalizeGameId(input.gameId) : undefined;

    let updated: any;
    try {
      updated = await userRepository.updateAuthProfile(userId, {
        ...(displayName !== undefined ? { displayName } : {}),
        ...(avatarChanged ? { avatarUrl: avatarUrl ?? null } : {}),
        ...(gameIdChanged ? { gameId } : {}),
      });
    } catch (err: any) {
      if (isDuplicateGameIdError(err)) {
        throw new HttpError(GAME_ID_TAKEN_MESSAGE, 409, 'GAME_ID_TAKEN');
      }
      throw err;
    }
    if (!updated) throw new HttpError('Không thể cập nhật hồ sơ', 500);

    // Ảnh tải lên giờ nằm trên đĩa: đổi sang ảnh khác thì dọn tệp cũ cho khỏi phình.
    const previousAvatar = typeof current.avatarUrl === 'string' ? current.avatarUrl : undefined;
    if (avatarChanged && previousAvatar && previousAvatar !== avatarUrl) {
      void deleteAvatarImage(previousAvatar);
    }

    return buildUserView(updated);
  },
};
