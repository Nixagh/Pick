import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { config } from '../config';
import { UserRepository } from '../repositories/UserRepository';
import { PlayerProfileRepository, ProfileRecord } from '../repositories/PlayerProfileRepository';
import { RoomRepository } from '../repositories/RoomRepository';
import { hashPassword, verifyPassword } from '../utils/password';
import { normalizePlayerName } from '../utils/playerName';
import {
  mergeProfiles,
  ProfileError,
  ProfileView,
  toProfileView,
} from './playerProfileService';

const userRepository = new UserRepository();
const profileRepository = new PlayerProfileRepository();
const roomRepository = new RoomRepository();

const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,24}$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_DISPLAY_NAME_LENGTH = 40;
const MAX_AVATAR_DATA_URL_LENGTH = 200_000;
const AVATAR_DATA_URL_REGEX = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export interface AuthUserView {
  id: string;
  username?: string;
  displayName: string;
  role: string;
  score: number;
  avatarUrl?: string;
  profile: ProfileView | null;
  legacyLinked: boolean;
  legacyProfileName?: string;
  legacyLinkedAt?: Date;
}

export interface LegacyProfileView {
  id: string;
  displayName: string;
  score: number;
  avatarUrl?: string;
  createdAt?: Date;
}

interface TokenPayload {
  sub: string;
}

const assertSecret = (): string => {
  if (!config.jwtSecret) {
    throw new ProfileError('Máy chủ chưa cấu hình JWT_SECRET', 503);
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
    throw new ProfileError(
      'Tên đăng nhập phải dài 3-24 ký tự, chỉ gồm chữ, số và . _ -',
      400
    );
  }
};

const assertPassword = (password: string): void => {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new ProfileError(`Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự`, 400);
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new ProfileError(`Mật khẩu không được vượt quá ${MAX_PASSWORD_LENGTH} ký tự`, 400);
  }
};

const assertDisplayName = (raw: string): string => {
  const displayName = (raw || '').trim().replace(/\s+/g, ' ');
  if (!displayName) {
    throw new ProfileError('Tên hiển thị không được để trống', 400);
  }
  if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    throw new ProfileError(`Tên hiển thị không được vượt quá ${MAX_DISPLAY_NAME_LENGTH} ký tự`, 400);
  }
  return displayName;
};

const normalizeAvatar = (raw: unknown): string | null => {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return null;
  if (value.length > MAX_AVATAR_DATA_URL_LENGTH || !AVATAR_DATA_URL_REGEX.test(value)) {
    throw new ProfileError('Ảnh đại diện không hợp lệ hoặc vượt quá dung lượng cho phép', 400);
  }
  return value;
};

const buildUserView = async (user: any): Promise<AuthUserView> => {
  const profile = await profileRepository.findByUserId(user.id);
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    score: user.score,
    avatarUrl: user.avatarUrl,
    profile: profile ? toProfileView(profile) : null,
    legacyLinked: user.legacyLinked === true,
    legacyProfileName: user.legacyProfileName,
    legacyLinkedAt: user.legacyLinkedAt,
  };
};

export const authService = {
  async register(
    usernameRaw: string,
    password: string,
    displayNameRaw?: string
  ): Promise<{ user: AuthUserView; token: string }> {
    assertSecret();
    const username = (usernameRaw || '').trim();
    assertUsername(username);
    assertPassword(password || '');

    const displayName = (displayNameRaw || '').trim()
      ? assertDisplayName(displayNameRaw || '')
      : username;

    const existing = await userRepository.findByUsername(username);
    if (existing) {
      throw new ProfileError('Tên đăng nhập đã được sử dụng', 409);
    }

    const passwordHash = await hashPassword(password);
    let user: any;
    try {
      user = await userRepository.createAuthUser(username, passwordHash, displayName);
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new ProfileError('Tên đăng nhập đã được sử dụng', 409);
      }
      throw err;
    }

    return { user: await buildUserView(user), token: signToken(user.id) };
  },

  async login(
    usernameRaw: string,
    password: string
  ): Promise<{ user: AuthUserView; token: string }> {
    assertSecret();
    const username = (usernameRaw || '').trim();
    const invalid = new ProfileError('Sai tên đăng nhập hoặc mật khẩu', 401);

    const user = await userRepository.findByUsername(username);
    if (!user?.passwordHash || !user.id) throw invalid;

    const valid = await verifyPassword(password || '', user.passwordHash);
    if (!valid) throw invalid;

    return { user: await buildUserView(user), token: signToken(user.id) };
  },

  async resolveToken(token: string | null): Promise<AuthUserView | null> {
    if (!token) return null;
    try {
      const payload = jwt.verify(token, assertSecret(), { algorithms: ['HS256'] }) as TokenPayload;
      if (!payload?.sub) return null;
      const user = await userRepository.findAuthById(payload.sub);
      if (!user) return null;
      return await buildUserView(user);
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
      throw new ProfileError('Mật khẩu mới phải khác mật khẩu hiện tại', 400);
    }

    const currentHash = await userRepository.findPasswordHashById(userId);
    if (!currentHash) throw new ProfileError('Không tìm thấy tài khoản', 404);

    const valid = await verifyPassword(currentPassword || '', currentHash);
    if (!valid) throw new ProfileError('Mật khẩu hiện tại không đúng', 401);

    const passwordHash = await hashPassword(newPassword);
    const updated = await userRepository.updatePasswordHash(userId, passwordHash);
    if (!updated) throw new ProfileError('Không thể đổi mật khẩu', 500);
  },

  async updateProfile(
    userId: string,
    input: { displayName?: string; score?: number; avatarUrl?: string }
  ): Promise<AuthUserView> {
    const current = await userRepository.findAuthById(userId);
    if (!current) throw new ProfileError('Không tìm thấy tài khoản', 404);

    const displayName = input.displayName !== undefined ? assertDisplayName(input.displayName) : undefined;
    if (input.score !== undefined) {
      if (!Number.isFinite(input.score) || input.score < 0 || input.score > 30) {
        throw new ProfileError('Điểm phải nằm trong khoảng từ 0 đến 30', 400);
      }
    }

    const avatarChanged = input.avatarUrl !== undefined;
    const avatarUrl = avatarChanged ? normalizeAvatar(input.avatarUrl) : undefined;

    const profile = await profileRepository.findByUserId(userId);
    let aliasToAdd: string | null = null;
    if (profile && displayName !== undefined && displayName !== profile.displayName) {
      const normalized = normalizePlayerName(displayName);
      if (normalized && normalized !== profile.canonicalName && !profile.aliases.includes(normalized)) {
        const owner = await profileRepository.findNameOwner(normalized);
        if (owner && owner.id !== profile.id) {
          throw new ProfileError(`Tên "${displayName}" đã thuộc hồ sơ ${owner.displayName}`, 409);
        }
        aliasToAdd = normalized;
      }
    }

    const updated = await userRepository.updateAuthProfile(userId, {
      ...(displayName !== undefined ? { displayName } : {}),
      ...(input.score !== undefined ? { score: input.score } : {}),
      ...(avatarChanged ? { avatarUrl: avatarUrl ?? null } : {}),
    });
    if (!updated) throw new ProfileError('Không thể cập nhật hồ sơ', 500);

    if (profile) {
      if (aliasToAdd) await profileRepository.addAlias(profile.id, aliasToAdd);
      if (displayName !== undefined || avatarChanged) {
        await profileRepository.updateMeta(profile.id, {
          ...(displayName !== undefined ? { displayName } : {}),
          ...(avatarChanged ? { avatarUrl: avatarUrl ?? null } : {}),
        });
      }
    }

    return buildUserView(updated);
  },

  async searchLegacyProfiles(
    search: string,
    page = 1,
    limit = 10
  ): Promise<{
    profiles: LegacyProfileView[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const safePage = Math.max(1, Math.trunc(page) || 1);
    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 10, 1), 50);
    const { users, total } = await userRepository.searchLegacy(search, safePage, safeLimit);
    return {
      profiles: users.map((user) => ({
        id: user.externalId,
        displayName: user.displayName,
        score: user.score,
        avatarUrl: user.avatarUrl,
        createdAt: user.createdAt,
      })),
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    };
  },

  async linkLegacyProfiles(userId: string, legacyIds: string[]): Promise<AuthUserView> {
    const current = await userRepository.findAuthById(userId);
    if (!current) throw new ProfileError('Không tìm thấy tài khoản', 404);
    if (!current.username) {
      throw new ProfileError('Chỉ tài khoản người chơi mới có thể liên kết hồ sơ cũ', 400);
    }
    if (current.legacyLinked) {
      throw new ProfileError(
        'Tài khoản đã dùng lượt liên kết hồ sơ cũ. Liên hệ quản trị viên nếu cần liên kết lại.',
        409
      );
    }

    const ids = [...new Set((legacyIds || []).map((id) => String(id || '').trim()).filter(Boolean))];
    if (ids.length === 0) {
      throw new ProfileError('Hãy chọn ít nhất một hồ sơ cũ để liên kết', 400);
    }
    if (ids.length > 20) {
      throw new ProfileError('Chỉ có thể liên kết tối đa 20 hồ sơ cũ mỗi lần', 400);
    }

    const legacyDocs = await userRepository.findLegacyByExternalIds(ids);
    if (legacyDocs.length !== ids.length) {
      throw new ProfileError(
        'Một số hồ sơ cũ không còn tồn tại hoặc đã được liên kết. Hãy tải lại danh sách.',
        404
      );
    }

    const linked = legacyDocs.map((legacy) => {
      const name = assertDisplayName(legacy.displayName);
      let avatar: string | null = null;
      try {
        avatar = normalizeAvatar(legacy.avatarUrl);
      } catch {
        avatar = null;
      }
      return {
        name,
        normalized: normalizePlayerName(name),
        avatar,
        score: typeof legacy.score === 'number' ? legacy.score : 15,
        createdAt: legacy.createdAt ? new Date(legacy.createdAt).getTime() : 0,
      };
    });

    // Hồ sơ mới nhất làm tên/điểm chính; các hồ sơ còn lại trở thành tên phụ.
    const primary = linked.reduce((latest, item) =>
      item.createdAt > latest.createdAt ? item : latest
    );

    const marked = await userRepository.markLegacyLinked(userId, primary.name);
    if (!marked) {
      throw new ProfileError('Tài khoản đã dùng lượt liên kết hồ sơ cũ.', 409);
    }

    try {
      const existingProfile = await profileRepository.findByUserId(userId);
      const owners = new Map<string, ProfileRecord>();
      for (const item of linked) {
        if (!item.normalized) continue;
        const owner = await profileRepository.findNameOwner(item.normalized);
        if (owner?.userId && owner.userId !== userId) {
          throw new ProfileError(`Tên "${item.name}" đã thuộc hồ sơ của người chơi khác`, 409);
        }
        if (owner) owners.set(owner.id, owner);
      }

      let target: ProfileRecord | null = existingProfile;
      if (!target) target = owners.values().next().value || null;
      if (!target && primary.normalized) {
        target = await profileRepository.upsertByName(
          primary.normalized,
          primary.name,
          primary.avatar || undefined
        );
      }

      let profileNames = linked.map((item) => item.normalized).filter(Boolean);
      if (target) {
        for (const owner of owners.values()) {
          if (owner.id !== target.id) await mergeProfiles(owner.id, target.id);
        }

        let fresh = await profileRepository.findById(target.id);
        for (const item of linked) {
          if (!fresh || !item.normalized) continue;
          if (item.normalized === fresh.canonicalName || fresh.aliases.includes(item.normalized)) continue;
          const owner = await profileRepository.findNameOwner(item.normalized);
          if (owner && owner.id !== fresh.id) {
            throw new ProfileError(`Tên "${item.name}" đã thuộc hồ sơ của người chơi khác`, 409);
          }
          fresh = (await profileRepository.addAlias(fresh.id, item.normalized)) || fresh;
        }

        await profileRepository.clearUserProfile(userId);
        await profileRepository.setClaim(target.id, new Types.ObjectId(userId));
        const claimed = await profileRepository.updateMeta(target.id, {
          displayName: primary.name,
          ...(primary.avatar ? { avatarUrl: primary.avatar } : {}),
        });
        if (!claimed) throw new ProfileError('Không thể cập nhật hồ sơ xếp hạng', 500);
        await userRepository.setProfileId(userId, new Types.ObjectId(target.id));
        profileNames = [claimed.canonicalName, ...claimed.aliases, ...profileNames];
      }

      // Viết lại danh tính trong các trận đã lưu; điểm hạng giữ nguyên.
      await roomRepository.rewriteRankingIdentities(profileNames, {
        playerId: userId,
        displayName: primary.name,
        avatarUrl: primary.avatar || current.avatarUrl || null,
      });

      const updated = await userRepository.updateAuthProfile(userId, {
        displayName: primary.name,
        score: primary.score,
        ...(primary.avatar ? { avatarUrl: primary.avatar } : {}),
      });
      if (!updated) throw new ProfileError('Không thể đồng bộ hồ sơ cũ', 500);

      await userRepository.deleteLegacyByExternalIds(ids);
      return buildUserView(updated);
    } catch (err) {
      if (current.externalId) {
        await userRepository.resetLegacyLink(current.externalId).catch(() => undefined);
      }
      throw err;
    }
  },
};
