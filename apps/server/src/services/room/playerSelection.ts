import {
  FullWindowParticipationPolicy,
  isFullWindowRestRequired,
  isLossStreakRestRequired,
  isZeroWindowGuaranteed,
  LOSS_STREAK_LOOKBACK_MAX,
  Player,
  PLAYER_SELECTION_BALANCE_WINDOW,
  PlayerSelectionConfig,
  PlayerSelectionMode,
  PlayerSelectionProfile,
  PlayerSelectionPreview,
  resolveFullWindowPolicy,
  resolveLossStreakCount,
  resolveLossStreakRestEnabled,
  resolvePlayerSelectionBalanceMultiplier,
  resolvePlayerSelectionMode,
  resolvePlayerSelectionWeight,
  resolvePlayerSelectionWindowSize,
  resolveSelectionWeights,
  resolveZeroWindowGuarantee,
  RoomState,
} from '@banpick/shared';
import { mongoStore } from '../../store/mongoStore';
import { collectRoomStandings } from '../leaderboard/placements';
import { selectTopPlayers } from './spin';

interface ProjectionPlayer {
  id?: string;
  userId?: string;
  displayName?: string;
}

interface ParticipationRoomProjection {
  players?: ProjectionPlayer[];
  spinResultPlayerIds?: string[];
  matchSummary?: { ranking?: unknown; finishedAt?: unknown };
  createdAt?: string | number | Date | null;
}

export type AccountCreatedAtByUserId = ReadonlyMap<string, number>;

const parseTimestamp = (value: unknown): number | undefined => {
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : undefined;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : undefined;
};

export const getRoomMatchTime = (room: ParticipationRoomProjection): number | undefined =>
  parseTimestamp(room.matchSummary?.finishedAt) ?? parseTimestamp(room.createdAt);

const normalizeIdentityName = (name: unknown): string =>
  String(name || '').normalize('NFC').trim();

export const getIdentityKeys = (player: Pick<Player, 'userId' | 'displayName'>): string[] => {
  const keys: string[] = [];
  if (player.userId) keys.push(`user:${player.userId}`);
  const name = normalizeIdentityName(player.displayName);
  if (name) keys.push(`legacy:${name}`);
  return keys;
};

/** Đổi identity để cùng một ứng viên không bị đếm hai lần chỉ vì userId + legacy name. */
export const extractRoomParticipantKeys = (room: ParticipationRoomProjection): Set<string> => {
  const topIds = new Set((room.spinResultPlayerIds || []).map(String));
  if (topIds.size === 0) return new Set();

  const seenIds = new Set<string>();
  const keys = new Set<string>();
  for (const player of room.players || []) {
    const playerId = String(player.id || '');
    if (!topIds.has(playerId) || !seenIds.add(playerId)) continue;
    for (const key of getIdentityKeys(player as Player)) keys.add(key);
  }
  return keys;
};

/** Danh tính → kết quả series (WIN/LOSS/DRAW) theo đội thắng cả trận; thiếu dữ liệu thì bỏ qua. */
const buildRoomResultKeys = (
  room: ParticipationRoomProjection
): Map<string, 'WIN' | 'LOSS' | 'DRAW'> => {
  const map = new Map<string, 'WIN' | 'LOSS' | 'DRAW'>();
  for (const standing of collectRoomStandings(room)) {
    if (!standing.result) continue;
    const keys: string[] = [];
    if (standing.userId) keys.push(`user:${standing.userId}`);
    const name = normalizeIdentityName(standing.displayName);
    if (name) keys.push(`legacy:${name}`);
    for (const key of keys) if (!map.has(key)) map.set(key, standing.result);
  }
  return map;
};

/**
 * Chuỗi thua tính trên các series gần nhất toàn hệ thống: vắng mặt, hòa hoặc kết quả không rõ
 * đều cắt chuỗi, nên việc tự nghỉ không bao giờ khiến một người kẹt diện nghỉ vĩnh viễn.
 */
const countLossStreak = (
  reliableKeys: readonly string[],
  roomKeys: readonly Set<string>[],
  roomResults: readonly Map<string, 'WIN' | 'LOSS' | 'DRAW'>[],
  streakCount: number
): number => {
  let streak = 0;
  const limit = Math.min(roomKeys.length, LOSS_STREAK_LOOKBACK_MAX, Math.max(0, streakCount));
  for (let index = 0; index < limit; index += 1) {
    const keys = roomKeys[index];
    if (!reliableKeys.some((key) => keys.has(key))) return streak;
    const result = reliableKeys
      .map((key) => roomResults[index].get(key))
      .find((value) => value !== undefined);
    if (result !== 'LOSS') return streak;
    streak += 1;
  }
  return streak;
};

export const buildPlayerSelectionProfiles = (
  candidates: readonly Player[],
  recentRooms: readonly ParticipationRoomProjection[],
  config: PlayerSelectionConfig,
  accountCreatedAtByUserId?: AccountCreatedAtByUserId
): PlayerSelectionProfile[] => {
  const mode = resolvePlayerSelectionMode(config);
  const windowSize = resolvePlayerSelectionWindowSize(config);
  const policy = resolveFullWindowPolicy(config);
  const weights = resolveSelectionWeights(config);
  const streakEnabled = resolveLossStreakRestEnabled(config);
  const streakCount = resolveLossStreakCount(config);
  // UNIFORM chỉ bỏ trọng số; guarantee gắn liền với dãy trọng số nên vẫn tắt ở mode đó.
  const zeroGuarantee = mode === 'RECENT_WINDOW' && resolveZeroWindowGuarantee(config);
  // recentCount chỉ đếm đúng cửa sổ trọng số, chuỗi thua đọc thêm phòng nếu N lớn hơn cửa sổ.
  const roomKeys = recentRooms.map(extractRoomParticipantKeys).slice(0, windowSize);
  const streakKeys = streakEnabled ? recentRooms.map(extractRoomParticipantKeys) : [];
  const streakResults = streakEnabled ? recentRooms.map(buildRoomResultKeys) : [];
  const balanceRooms = recentRooms.slice(0, PLAYER_SELECTION_BALANCE_WINDOW);
  const balanceRoomKeys = balanceRooms.map(extractRoomParticipantKeys);
  const balanceRoomTimes = balanceRooms.map(getRoomMatchTime);

  const keyOwners = new Map<string, number>();
  const candidateKeys = candidates.map((player) => {
    const keys = getIdentityKeys(player);
    for (const key of keys) keyOwners.set(key, (keyOwners.get(key) ?? 0) + 1);
    return { player, keys };
  });

  const profiles: PlayerSelectionProfile[] = candidateKeys.map(({ player, keys }) => {
    const reliableKeys = keys.filter((key) => keyOwners.get(key) === 1);
    const recentCount = reliableKeys.length
      ? roomKeys.reduce((count, set) => (reliableKeys.some((key) => set.has(key)) ? count + 1 : count), 0)
      : 0;
    const windowRest = isFullWindowRestRequired(recentCount, windowSize, policy);
    const lossStreak = reliableKeys.length
      ? countLossStreak(reliableKeys, streakKeys, streakResults, streakCount)
      : 0;
    const lossRest = isLossStreakRestRequired(lossStreak, streakCount, streakEnabled);
    const restRequired = windowRest || lossRest;
    const ambiguousIdentity = reliableKeys.length === 0 && keys.length > 0;
    const baseWeight = mode === 'UNIFORM' ? 1 : resolvePlayerSelectionWeight(recentCount, weights);

    let balanceObservedRooms: number | null = null;
    let balanceCount: number | null = null;
    const trustedUserId = typeof player.userId === 'string'
      && player.userId.length > 0
      && reliableKeys.includes(`user:${player.userId}`)
      ? player.userId
      : undefined;
    const createdAt = trustedUserId ? accountCreatedAtByUserId?.get(trustedUserId) : undefined;
    if (mode === 'RECENT_WINDOW' && reliableKeys.length > 0 && createdAt !== undefined && Number.isFinite(createdAt)) {
      let observed = 0;
      let played = 0;
      for (let index = 0; index < balanceRoomKeys.length; index += 1) {
        const matchTime = balanceRoomTimes[index];
        if (matchTime === undefined || matchTime <= createdAt) continue;
        observed += 1;
        if (reliableKeys.some((key) => balanceRoomKeys[index].has(key))) played += 1;
      }
      balanceObservedRooms = observed;
      balanceCount = played;
    }

    return {
      playerId: player.id,
      recentCount,
      windowSize,
      baseWeight,
      weight: baseWeight,
      eligible: !restRequired,
      restRequired,
      lossStreak,
      restReason: lossRest ? 'LOSS_STREAK' : windowRest ? 'FULL_WINDOW' : undefined,
      ambiguousIdentity,
      guaranteed: isZeroWindowGuaranteed(recentCount, {
        enabled: zeroGuarantee,
        eligible: !restRequired,
        ambiguousIdentity,
      }),
      balanceWindowSize: PLAYER_SELECTION_BALANCE_WINDOW,
      balanceObservedRooms,
      balanceCount,
      balanceMeanRate: null,
      balanceExpectedCount: null,
      balanceMultiplier: 1,
    };
  });

  if (mode !== 'RECENT_WINDOW') return profiles;

  let eligibleObservedRooms = 0;
  let eligibleTopCount = 0;
  for (const profile of profiles) {
    if (
      !profile.eligible
      || profile.balanceObservedRooms === null
      || profile.balanceCount === null
      || profile.balanceObservedRooms <= 0
    ) continue;
    eligibleObservedRooms += profile.balanceObservedRooms;
    eligibleTopCount += profile.balanceCount;
  }
  const balanceMeanRate = eligibleObservedRooms > 0 ? eligibleTopCount / eligibleObservedRooms : null;

  return profiles.map((profile) => {
    let balanceExpectedCount: number | null = null;
    let balanceMultiplier = 1;
    if (
      profile.eligible
      && profile.balanceObservedRooms !== null
      && profile.balanceCount !== null
    ) {
      if (profile.balanceObservedRooms === 0) {
        balanceExpectedCount = 0;
      } else if (balanceMeanRate !== null) {
        balanceExpectedCount = balanceMeanRate * profile.balanceObservedRooms;
        balanceMultiplier = resolvePlayerSelectionBalanceMultiplier(
          balanceExpectedCount,
          profile.balanceCount,
        );
      }
    }
    return {
      ...profile,
      balanceMeanRate,
      balanceExpectedCount,
      balanceMultiplier,
      weight: profile.baseWeight * balanceMultiplier,
    };
  });
};

export const getCandidatePlayers = (room: RoomState): Player[] => {
  const selected = room.lobbyParticipantIds;
  if (!selected || selected.length === 0) return [...room.allPlayers];
  const selectedIds = new Set(selected);
  return room.allPlayers.filter((player) => selectedIds.has(player.id));
};

const loadRecentRooms = (roomCode: string, limit: number): Promise<ParticipationRoomProjection[]> =>
  mongoStore.findRecentParticipationRooms(limit, roomCode);

const loadAccountCreatedAt = async (candidates: readonly Player[]): Promise<AccountCreatedAtByUserId> => {
  const userIds = [...new Set(
    candidates
      .map((player) => player.userId)
      .filter((userId): userId is string => typeof userId === 'string' && userId.length > 0)
  )];
  if (userIds.length === 0) return new Map();
  return mongoStore.findUserCreatedAtByUserIds(userIds);
};

/** Cửa sổ trọng số/chuỗi thua; RECENT_WINDOW đọc thêm tối đa W cho bonus bù người chơi ít. */
const historyReadLimit = (config: PlayerSelectionConfig): number => {
  const windowSize = resolvePlayerSelectionWindowSize(config);
  const policyLimit = resolveLossStreakRestEnabled(config)
    ? Math.max(windowSize, resolveLossStreakCount(config))
    : windowSize;
  return resolvePlayerSelectionMode(config) === 'RECENT_WINDOW'
    ? Math.max(policyLimit, PLAYER_SELECTION_BALANCE_WINDOW)
    : policyLimit;
};

export async function getPlayerSelectionPreview(room: RoomState): Promise<PlayerSelectionPreview> {
  const mode = resolvePlayerSelectionMode(room.config);
  const windowSize = resolvePlayerSelectionWindowSize(room.config);
  const policy = resolveFullWindowPolicy(room.config);
  const streakEnabled = resolveLossStreakRestEnabled(room.config);
  const streakCount = resolveLossStreakCount(room.config);
  const base = {
    mode,
    windowSize,
    policy,
    balanceWindowSize: PLAYER_SELECTION_BALANCE_WINDOW,
    lossStreakRestEnabled: streakEnabled,
    lossStreakCount: streakCount,
  };

  try {
    const candidates = getCandidatePlayers(room);
    const recentRooms = await loadRecentRooms(room.code, historyReadLimit(room.config));
    const accountCreatedAtByUserId = mode === 'RECENT_WINDOW'
      ? await loadAccountCreatedAt(candidates)
      : new Map<string, number>();
    return {
      ...base,
      profiles: buildPlayerSelectionProfiles(candidates, recentRooms, room.config, accountCreatedAtByUserId),
    };
  } catch (err) {
    console.error('Không đọc được lịch sử cân bằng lượt chơi cho preview:', err);
    return { ...base, profiles: [], unavailable: true };
  }
}

export interface PreparedSpinSelection {
  topPlayers: Player[];
  profiles: PlayerSelectionProfile[];
}

/** Thể thức 8 người bắt buộc đủ Top N; thể thức tự do vẫn chơi được với Top nhỏ hơn. */
const needsFullTop = (room: RoomState): boolean => Boolean(room.config.teamFormat);

const describeResting = (
  resting: readonly Player[],
  profilesById: ReadonlyMap<string, PlayerSelectionProfile>,
  windowSize: number
): string => {
  if (resting.length === 0) return '';
  const names = resting
    .slice(0, 5)
    .map((player) => {
      const profile = profilesById.get(player.id);
      const reason =
        profile?.restReason === 'LOSS_STREAK'
          ? `thua ${profile.lossStreak} series liên tiếp`
          : `đủ ${windowSize}/${windowSize} trận`;
      return `${player.displayName} (nghỉ: ${reason})`;
    })
    .join(', ');
  return ` Đang phải nghỉ: ${names}${resting.length > 5 ? ', …' : ''}.`;
};

export async function selectTopPlayersWithHistory(
  room: RoomState,
  candidatePlayers: readonly Player[]
): Promise<PreparedSpinSelection> {
  const mode: PlayerSelectionMode = resolvePlayerSelectionMode(room.config);
  const windowSize = resolvePlayerSelectionWindowSize(room.config);
  const policy: FullWindowParticipationPolicy = resolveFullWindowPolicy(room.config);
  const targetLimit = Math.min(room.config.maxPlayers, candidatePlayers.length);
  const streakEnabled = resolveLossStreakRestEnabled(room.config);

  const needsHistory =
    policy === 'REST' ||
    streakEnabled ||
    resolveZeroWindowGuarantee(room.config) ||
    candidatePlayers.length > targetLimit;
  const recentRooms = needsHistory
    ? await loadRecentRooms(room.code, historyReadLimit(room.config))
    : [];
  const accountCreatedAtByUserId = needsHistory && mode === 'RECENT_WINDOW'
    ? await loadAccountCreatedAt(candidatePlayers)
    : new Map<string, number>();
  const profiles = needsHistory
    ? buildPlayerSelectionProfiles(candidatePlayers, recentRooms, room.config, accountCreatedAtByUserId)
    : [];

  if (!needsHistory) {
    return {
      topPlayers: selectTopPlayers([...candidatePlayers], targetLimit),
      profiles,
    };
  }

  const profilesById = new Map(profiles.map((profile) => [profile.playerId, profile]));
  const eligiblePlayers = candidatePlayers.filter(
    (player) => (profilesById.get(player.id)?.eligible ?? true)
  );
  const restingPlayers = candidatePlayers.filter(
    (player) => profilesById.get(player.id)?.eligible === false
  );
  const requiredTop = needsFullTop(room) ? targetLimit : room.config.numCaptains;

  if (eligiblePlayers.length < requiredTop) {
    throw new Error(
      `Chỉ còn ${eligiblePlayers.length}/${candidatePlayers.length} người đủ điều kiện quay;`
        + ` cần tối thiểu ${requiredTop}.`
        + describeResting(restingPlayers, profilesById, windowSize)
    );
  }

  const target = Math.min(room.config.maxPlayers, eligiblePlayers.length);
  // UNIFORM quay đồng đều trong pool đủ điều kiện: giữ nguyên sure-pick, không dùng trọng số.
  const weights =
    mode === 'RECENT_WINDOW'
      ? new Map(profiles.map((profile) => [profile.playerId, profile.weight]))
      : undefined;
  const guaranteedIds = new Set(
    profiles.filter((profile) => profile.guaranteed).map((profile) => profile.playerId)
  );

  return {
    topPlayers: selectTopPlayers(eligiblePlayers, target, { weights, guaranteedIds }),
    profiles,
  };
}
