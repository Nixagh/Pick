import {
  FullWindowParticipationPolicy,
  isFullWindowRestRequired,
  isZeroWindowGuaranteed,
  Player,
  PlayerSelectionConfig,
  PlayerSelectionMode,
  PlayerSelectionProfile,
  PlayerSelectionPreview,
  resolveFullWindowPolicy,
  resolvePlayerSelectionMode,
  resolvePlayerSelectionWeight,
  resolvePlayerSelectionWindowSize,
  resolveSelectionWeights,
  resolveZeroWindowGuarantee,
  RoomState,
} from '@banpick/shared';
import { mongoStore } from '../../store/mongoStore';
import { selectTopPlayers } from './spin';

interface ProjectionPlayer {
  id?: string;
  userId?: string;
  displayName?: string;
}

interface ParticipationRoomProjection {
  players?: ProjectionPlayer[];
  spinResultPlayerIds?: string[];
}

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

/**
 * Key dùng chung giữa nhiều ứng viên không đủ tin cậy để phạt.
 * Người có userId vẫn dùng user key chính xác; fallback legacy chỉ dùng khi key không mơ hồ.
 */
export const buildPlayerSelectionProfiles = (
  candidates: readonly Player[],
  recentRooms: readonly ParticipationRoomProjection[],
  config: PlayerSelectionConfig
): PlayerSelectionProfile[] => {
  const mode = resolvePlayerSelectionMode(config);
  const windowSize = resolvePlayerSelectionWindowSize(config);
  const policy = resolveFullWindowPolicy(config);
  const weights = resolveSelectionWeights(config);
  // UNIFORM không đọc lịch sử nên guarantee cũng vô nghĩa ở mode đó.
  const zeroGuarantee = mode === 'RECENT_WINDOW' && resolveZeroWindowGuarantee(config);
  const roomKeys = recentRooms.map(extractRoomParticipantKeys);

  const keyOwners = new Map<string, number>();
  const candidateKeys = candidates.map((player) => {
    const keys = getIdentityKeys(player);
    for (const key of keys) keyOwners.set(key, (keyOwners.get(key) ?? 0) + 1);
    return { player, keys };
  });

  return candidateKeys.map(({ player, keys }) => {
    const reliableKeys = keys.filter((key) => keyOwners.get(key) === 1);
    const recentCount = reliableKeys.length
      ? roomKeys.reduce((count, set) => (reliableKeys.some((key) => set.has(key)) ? count + 1 : count), 0)
      : 0;
    const restRequired = isFullWindowRestRequired(recentCount, windowSize, policy);
    const ambiguousIdentity = reliableKeys.length === 0 && keys.length > 0;
    return {
      playerId: player.id,
      recentCount,
      windowSize,
      weight: mode === 'UNIFORM' ? 1 : resolvePlayerSelectionWeight(recentCount, weights),
      eligible: !restRequired,
      restRequired,
      ambiguousIdentity,
      guaranteed: isZeroWindowGuaranteed(recentCount, {
        enabled: zeroGuarantee,
        eligible: !restRequired,
        ambiguousIdentity,
      }),
    };
  });
};

export const getCandidatePlayers = (room: RoomState): Player[] => {
  const selected = room.lobbyParticipantIds;
  if (!selected || selected.length === 0) return [...room.allPlayers];
  const selectedIds = new Set(selected);
  return room.allPlayers.filter((player) => selectedIds.has(player.id));
};

const loadRecentRooms = (roomCode: string, windowSize: number): Promise<ParticipationRoomProjection[]> =>
  mongoStore.findRecentParticipationRooms(windowSize, roomCode);

export async function getPlayerSelectionPreview(room: RoomState): Promise<PlayerSelectionPreview> {
  const mode = resolvePlayerSelectionMode(room.config);
  const windowSize = resolvePlayerSelectionWindowSize(room.config);
  const policy = resolveFullWindowPolicy(room.config);
  if (mode === 'UNIFORM') {
    return { mode, windowSize, policy, profiles: [] };
  }

  try {
    const candidates = getCandidatePlayers(room);
    const recentRooms = await loadRecentRooms(room.code, windowSize);
    return {
      mode,
      windowSize,
      policy,
      profiles: buildPlayerSelectionProfiles(candidates, recentRooms, room.config),
    };
  } catch (err) {
    console.error('Không đọc được lịch sử cân bằng lượt chơi cho preview:', err);
    return { mode, windowSize, policy, profiles: [], unavailable: true };
  }
}

export interface PreparedSpinSelection {
  topPlayers: Player[];
  profiles: PlayerSelectionProfile[];
}

export async function selectTopPlayersWithHistory(
  room: RoomState,
  candidatePlayers: readonly Player[]
): Promise<PreparedSpinSelection> {
  const mode: PlayerSelectionMode = resolvePlayerSelectionMode(room.config);
  const windowSize = resolvePlayerSelectionWindowSize(room.config);
  const policy: FullWindowParticipationPolicy = resolveFullWindowPolicy(room.config);
  const targetLimit = Math.min(room.config.maxPlayers, candidatePlayers.length);

  if (mode === 'UNIFORM') {
    return {
      topPlayers: selectTopPlayers([...candidatePlayers], targetLimit),
      profiles: [],
    };
  }

  const needsHistory =
    policy === 'REST' ||
    resolveZeroWindowGuarantee(room.config) ||
    candidatePlayers.length > targetLimit;
  const recentRooms = needsHistory ? await loadRecentRooms(room.code, windowSize) : [];
  const profiles = needsHistory
    ? buildPlayerSelectionProfiles(candidatePlayers, recentRooms, room.config)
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

  if (eligiblePlayers.length < room.config.numCaptains) {
    const restCount = candidatePlayers.length - eligiblePlayers.length;
    throw new Error(
      `Chỉ còn ${eligiblePlayers.length}/${candidatePlayers.length} người đủ điều kiện quay`
      + (restCount > 0 ? ` (${restCount} người đang phải nghỉ vì đủ ${windowSize}/${windowSize} trận)` : '')
      + `; cần tối thiểu ${room.config.numCaptains} người`
    );
  }

  const target = Math.min(room.config.maxPlayers, eligiblePlayers.length);
  const weights = new Map(
    profiles.map((profile) => [profile.playerId, profile.weight])
  );
  const guaranteedIds = new Set(
    profiles.filter((profile) => profile.guaranteed).map((profile) => profile.playerId)
  );

  return {
    topPlayers: selectTopPlayers(eligiblePlayers, target, { weights, guaranteedIds }),
    profiles,
  };
}
