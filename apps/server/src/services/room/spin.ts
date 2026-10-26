import {
  CaptainInfo,
  CaptainTierPickMode,
  ensureTeamColors,
  Player,
  resolveTeamName,
  RoomState,
  SpinResult,
  Team,
} from '@banpick/shared';
import { spinEngineService } from '../spinEngineService';
import { shuffle } from '../../utils/random';

/** Sure pick luôn vào Top trước, phần còn lại bốc ngẫu nhiên cho tới khi đủ maxPlayers. */
export const selectTopPlayers = (candidatePlayers: Player[], maxPlayers: number): Player[] => {
  const shuffledSure = shuffle(candidatePlayers.filter((p) => p.isSurePick));
  const shuffledOthers = shuffle(candidatePlayers.filter((p) => !p.isSurePick));

  const topPlayers: Player[] = [];
  for (const player of [...shuffledSure, ...shuffledOthers]) {
    if (topPlayers.length < maxPlayers) topPlayers.push(player);
  }
  return topPlayers;
};

/** Chế độ NEW_V2 cần soạn sự kiện + mồi quay trước khi phát animation. */
export const buildSpinResult = (
  room: RoomState,
  topPlayerIds: string[],
  candidateIds: string[]
): SpinResult | undefined => {
  if (room.config.spinMode !== 'NEW_V2') return undefined;

  const feints = topPlayerIds.flatMap((winnerId, index) =>
    spinEngineService.generateFeints(winnerId, candidateIds, index)
  );

  return {
    winnerIds: topPlayerIds,
    event: spinEngineService.rollEvent(room.config.eventProbabilities),
    feints,
    theme: room.config.spinTheme || 'GLOOMY',
  };
};

const byScoreAsc = (a: Player, b: Player): number =>
  a.score !== b.score ? a.score - b.score : a.displayName.localeCompare(b.displayName);

const splitCaptainTiers = (players: Player[]): { tier1: Player[]; tier2: Player[] } => {
  const sorted = [...players].sort(byScoreAsc);
  const tier1Size = Math.ceil(sorted.length / 2);
  return {
    tier1: sorted.slice(0, tier1Size),
    tier2: sorted.slice(tier1Size),
  };
};

/** Kiểm tra Tier được chọn có đủ người trước khi bắt đầu quay. */
export const assertCaptainTierCapacity = (
  topPlayers: Player[],
  numCaptains: number,
  mode: CaptainTierPickMode
): void => {
  if (mode === 'RANDOM') return;
  const { tier1, tier2 } = splitCaptainTiers(topPlayers);
  const selectedTier = mode === 'TIER_1' ? tier1 : tier2;
  if (selectedTier.length < numCaptains) {
    const tierLabel = mode === 'TIER_1' ? 'Tier 1 (nhóm điểm thấp)' : 'Tier 2 (nhóm điểm cao)';
    throw new Error(
      `${tierLabel} chỉ có ${selectedTier.length} người chơi; cần tối thiểu ${numCaptains} người để chọn đội trưởng`
    );
  }
};

/**
 * RANDOM chọn Captain đầu tiên từ toàn bộ Top, các Captain sau cùng tier với người đầu.
 * TIER_1/TIER_2 chọn toàn bộ Captain từ tier điểm thấp/cao tương ứng.
 */
export const pickTieredCaptainIds = (
  topPlayers: Player[],
  numCaptains: number,
  mode: CaptainTierPickMode = 'RANDOM',
  nextInt?: (maxExclusive: number) => number
): string[] => {
  if (!Number.isInteger(numCaptains) || numCaptains < 1) {
    throw new Error('Số lượng đội trưởng phải lớn hơn 0');
  }
  const { tier1, tier2 } = splitCaptainTiers(topPlayers);
  const sorted = [...tier1, ...tier2];
  if (sorted.length < numCaptains) {
    throw new Error('Không đủ người chơi để chọn đội trưởng');
  }

  const takeRandom = (pool: Player[]): Player => {
    const randomized = nextInt ? shuffle(pool, nextInt) : shuffle(pool);
    const selected = randomized[0];
    const selectedIndex = pool.findIndex((player) => player.id === selected.id);
    pool.splice(selectedIndex, 1);
    return selected;
  };

  if (mode !== 'RANDOM') {
    assertCaptainTierCapacity(sorted, numCaptains, mode);
    const selectedTier = mode === 'TIER_1' ? [...tier1] : [...tier2];
    return Array.from({ length: numCaptains }, () => takeRandom(selectedTier).id);
  }

  // Captain đầu tiên được bốc đều từ toàn bộ danh sách, không ưu tiên tier nào.
  const allPlayers = [...sorted];
  const firstCaptain = takeRandom(allPlayers);
  const firstTier = tier1.some((player) => player.id === firstCaptain.id) ? tier1 : tier2;
  const otherTier = firstTier === tier1 ? tier2 : tier1;
  const preferredPool = firstTier.filter((player) => player.id !== firstCaptain.id);
  const fallbackPool = [...otherTier];
  const captainIds = [firstCaptain.id];

  while (captainIds.length < numCaptains) {
    // Giữ các captain còn lại cùng tier với captain đầu tiên khi có thể.
    // Nếu tier đó đã hết người, lấy tier còn lại để vẫn chọn đủ captain khác nhau.
    const pool = preferredPool.length > 0 ? preferredPool : fallbackPool;
    if (pool.length === 0) break;
    captainIds.push(takeRandom(pool).id);
  }
  return captainIds;
};

export const pickCaptainIds = (room: RoomState, topPlayers: Player[]): string[] => {
  if (room.config.captainSelectionMethod === 'RANDOM_SAME_TIER') {
    return pickTieredCaptainIds(
      topPlayers,
      room.config.numCaptains,
      room.config.captainTierPickMode ?? 'RANDOM'
    );
  }
  return shuffle(room.spinResultPlayerIds).slice(0, room.config.numCaptains);
};

/** Gán đội trưởng theo thứ tự danh sách: người 1 → team_1, người 2 → team_2, ... */
export const applyCaptains = (room: RoomState, captainIds: string[]): void => {
  const teamsRecord: Record<string, Team> = {};
  const captainsList: CaptainInfo[] = [];
  const colors = ensureTeamColors(room.config);

  captainIds.forEach((captainId, idx) => {
    const player = room.allPlayers.find((p) => p.id === captainId);
    if (!player) return;

    player.isCaptain = true;
    player.status = 'CAPTAIN';
    player.teamId = `team_${idx + 1}`;
    player.teamColor = colors[idx];

    captainsList.push({
      playerId: player.id,
      displayName: player.displayName,
      teamIndex: idx + 1,
      score: player.score,
      avatarUrl: player.avatarUrl,
    });

    teamsRecord[`team_${idx + 1}`] = {
      id: `team_${idx + 1}`,
      teamIndex: idx + 1,
      name: resolveTeamName(room.config, idx),
      captainId: player.id,
      players: [player],
      totalScore: player.score,
    };
  });

  room.captains = captainsList;
  room.teams = teamsRecord;
  room.availablePlayerIds = room.spinResultPlayerIds.filter((id) => !captainIds.includes(id));
};
