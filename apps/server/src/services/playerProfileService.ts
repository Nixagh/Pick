import { Types } from 'mongoose';
import { PlayerProfileRepository, ProfileRecord } from '../repositories/PlayerProfileRepository';
import { UserRepository } from '../repositories/UserRepository';
import { normalizePlayerName } from '../utils/playerName';
import { AccountInfo, ProfileLookup, buildAccountLookup, buildProfileStats } from './leaderboardService';

const profileRepository = new PlayerProfileRepository();
const userRepository = new UserRepository();

export class ProfileError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface ProfileView {
  id: string;
  canonicalName: string;
  displayName: string;
  aliases: string[];
  avatarUrl?: string;
  claimStatus: string;
  claimed: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ProfileDetail extends ProfileView {
  stats: ReturnType<typeof buildProfileStats>;
}

export const toProfileView = (profile: ProfileRecord): ProfileView => ({
  id: profile.id,
  canonicalName: profile.canonicalName,
  displayName: profile.displayName,
  aliases: profile.aliases,
  avatarUrl: profile.avatarUrl,
  claimStatus: profile.claimStatus,
  claimed: profile.claimStatus === 'CLAIMED',
  createdAt: profile.createdAt,
  updatedAt: profile.updatedAt,
});

export const toProfileLookup = (profile: ProfileRecord): ProfileLookup => ({
  profileId: profile.id,
  canonicalName: profile.canonicalName,
  displayName: profile.displayName,
  avatarUrl: profile.avatarUrl,
  claimStatus: profile.claimStatus,
});

const collectRankedNames = (rooms: any[]): Map<string, { displayName: string; avatarUrl?: string }> => {
  const names = new Map<string, { displayName: string; avatarUrl?: string }>();

  for (const room of rooms) {
    const matches = room?.matchSummary?.ranking?.matches;
    if (!Array.isArray(matches)) continue;

    for (const match of matches) {
      if (match?.status !== 'LOCKED' || !Array.isArray(match.entries)) continue;

      for (const entry of match.entries) {
        const key = normalizePlayerName(entry.displayName);
        if (!key) continue;

        const existing = names.get(key);
        if (!existing) {
          names.set(key, { displayName: entry.displayName, avatarUrl: entry.avatarUrl });
        } else if (!existing.avatarUrl && entry.avatarUrl) {
          existing.avatarUrl = entry.avatarUrl;
        }
      }
    }
  }

  return names;
};

const indexProfiles = (profiles: ProfileRecord[]): Map<string, ProfileRecord> => {
  const byName = new Map<string, ProfileRecord>();
  for (const profile of profiles) {
    if (profile.claimStatus === 'MERGED') continue;
    byName.set(profile.canonicalName, profile);
    for (const alias of profile.aliases) byName.set(alias, profile);
  }
  return byName;
};

export const ensureProfilesForRankings = async (
  rooms: any[]
): Promise<Map<string, ProfileLookup>> => {
  const rankedNames = collectRankedNames(rooms);
  if (!rankedNames.size) return new Map();

  const byName = indexProfiles(await profileRepository.findAll());
  const missing = [...rankedNames.entries()].filter(([key]) => !byName.has(key));

  const created = await Promise.all(
    missing.map(async ([key, info]) => {
      const profile = await profileRepository.upsertByName(key, info.displayName, info.avatarUrl);
      return [key, profile] as const;
    })
  );

  for (const [key, profile] of created) {
    if (profile.claimStatus === 'MERGED') continue;
    byName.set(key, profile);
    byName.set(profile.canonicalName, profile);
    for (const alias of profile.aliases) byName.set(alias, profile);
  }

  const lookups = new Map<string, ProfileLookup>();
  for (const key of rankedNames.keys()) {
    const profile = byName.get(key);
    if (profile) lookups.set(key, toProfileLookup(profile));
  }
  return lookups;
};

export const getProfileDetail = async (
  profileId: string,
  rooms: any[],
  windowSize = 5
): Promise<ProfileDetail> => {
  const profile = await profileRepository.findById(profileId);
  if (!profile || profile.claimStatus === 'MERGED') {
    throw new ProfileError('Không tìm thấy hồ sơ người chơi', 404);
  }

  const names = [profile.canonicalName, ...profile.aliases];
  let account: AccountInfo | undefined;
  let accounts: ReturnType<typeof buildAccountLookup> | undefined;

  if (profile.userId) {
    const owner = await userRepository.findAuthById(profile.userId);
    if (owner?.username) {
      account = {
        id: owner.id,
        username: owner.username,
        displayName: owner.displayName,
        avatarUrl: owner.avatarUrl,
        profileId: profile.id,
        manualRanking: owner.manualRanking,
      };
      accounts = buildAccountLookup([owner], [profile]);
    }
  }

  return {
    ...toProfileView(profile),
    stats: buildProfileStats(rooms, names, windowSize, { account, accounts }),
  };
};

export const getMyProfile = async (
  userId: string
): Promise<ProfileRecord | null> => profileRepository.findByUserId(userId);

export const searchProfiles = async (search: string, limit = 30): Promise<ProfileView[]> => {
  const profiles = await profileRepository.search(search, Math.min(Math.max(limit, 1), 100));
  return profiles
    .filter((profile) => profile.claimStatus !== 'MERGED')
    .map(toProfileView);
};

const resolveNameOwner = async (
  name: string,
  excludeProfileId?: string
): Promise<ProfileRecord | null> => {
  const owner = await profileRepository.findNameOwner(name);
  if (!owner || owner.id === excludeProfileId) return null;
  return owner;
};

const assertFreeName = async (
  name: string,
  excludeProfileIds: string[] = []
): Promise<void> => {
  const owner = await resolveNameOwner(name);
  if (owner && !excludeProfileIds.includes(owner.id)) {
    throw new ProfileError(`Tên "${name}" đã thuộc hồ sơ ${owner.displayName}`, 409);
  }
};

export const adminUnclaimProfile = async (profileId: string): Promise<ProfileRecord> => {
  const profile = await profileRepository.findById(profileId);
  if (!profile || profile.claimStatus === 'MERGED') {
    throw new ProfileError('Không tìm thấy hồ sơ người chơi', 404);
  }
  const ownerId = profile.userId;
  const updated = await profileRepository.setClaim(profile.id, null);
  if (!updated) throw new ProfileError('Không thể gỡ chủ hồ sơ', 500);
  if (ownerId) await userRepository.setProfileId(ownerId, null);
  return updated;
};

export const addAlias = async (profileId: string, rawAlias: string): Promise<ProfileRecord> => {
  const alias = normalizePlayerName(rawAlias);
  if (!alias) throw new ProfileError('Tên không hợp lệ', 400);
  if (alias.length > 60) throw new ProfileError('Tên quá dài', 400);

  const profile = await profileRepository.findById(profileId);
  if (!profile || profile.claimStatus === 'MERGED') {
    throw new ProfileError('Không tìm thấy hồ sơ người chơi', 404);
  }
  if (alias === profile.canonicalName || profile.aliases.includes(alias)) {
    throw new ProfileError('Tên này đã có trong hồ sơ', 409);
  }

  await assertFreeName(alias, [profile.id]);
  const updated = await profileRepository.addAlias(profile.id, alias);
  if (!updated) throw new ProfileError('Không thể thêm tên phụ', 500);
  return updated;
};

export const removeAlias = async (profileId: string, rawAlias: string): Promise<ProfileRecord> => {
  const alias = normalizePlayerName(rawAlias);
  if (!alias) throw new ProfileError('Tên không hợp lệ', 400);

  const profile = await profileRepository.findById(profileId);
  if (!profile || profile.claimStatus === 'MERGED') {
    throw new ProfileError('Không tìm thấy hồ sơ người chơi', 404);
  }
  if (!profile.aliases.includes(alias)) {
    throw new ProfileError('Tên này không nằm trong hồ sơ', 404);
  }
  const updated = await profileRepository.removeAlias(profile.id, alias);
  if (!updated) throw new ProfileError('Không thể xóa tên phụ', 500);
  return updated;
};

export const mergeProfiles = async (
  sourceId: string,
  targetId: string
): Promise<{ source: ProfileRecord; target: ProfileRecord }> => {
  if (sourceId === targetId) throw new ProfileError('Không thể gộp hồ sơ vào chính nó', 400);

  const source = await profileRepository.findById(sourceId);
  const target = await profileRepository.findById(targetId);
  if (!source || source.claimStatus === 'MERGED') {
    throw new ProfileError('Không tìm thấy hồ sơ nguồn', 404);
  }
  if (!target || target.claimStatus === 'MERGED') {
    throw new ProfileError('Không tìm thấy hồ sơ đích', 404);
  }
  if (source.userId && target.userId && source.userId !== target.userId) {
    throw new ProfileError('Hai hồ sơ đang thuộc hai tài khoản khác nhau', 409);
  }

  const sourceNames = [source.canonicalName, ...source.aliases].filter(
    (name) => name !== target.canonicalName && !target.aliases.includes(name)
  );
  for (const name of sourceNames) {
    await assertFreeName(name, [source.id, target.id]);
  }
  for (const name of sourceNames) {
    await profileRepository.addAlias(target.id, name);
  }

  const ownerId = source.userId || target.userId;
  const updatedTarget = ownerId ? await profileRepository.setClaim(target.id, new Types.ObjectId(ownerId)) : target;
  if (!updatedTarget) throw new ProfileError('Không thể gộp hồ sơ', 500);

  await profileRepository.markMerged(source.id, target.id);
  if (ownerId) await userRepository.setProfileId(ownerId, new Types.ObjectId(target.id));

  const [mergedSource, freshTarget] = await Promise.all([
    profileRepository.findById(source.id),
    profileRepository.findById(target.id),
  ]);
  return {
    source: mergedSource || { ...source, claimStatus: 'MERGED', mergedInto: target.id },
    target: freshTarget || updatedTarget,
  };
};
