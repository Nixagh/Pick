import {
  CaptainInfo,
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

/**
 * RANDOM_SAME_TIER: captain đầu được bốc từ toàn bộ Top; các captain tiếp theo ưu tiên
 * cùng nửa điểm với captain đầu. Điểm thấp là mạnh; nếu tier không đủ người thì dùng tier còn lại.
 */
export const pickTieredCaptainIds = (
  topPlayers: Player[],
  numCaptains: number,
  nextInt?: (maxExclusive: number) => number
): string[] => {
  const sorted = [...topPlayers].sort(byScoreAsc);
  if (!Number.isInteger(numCaptains) || numCaptains < 1) {
    throw new Error('Số lượng đội trưởng phải lớn hơn 0');
  }
  if (sorted.length < numCaptains) {
    throw new Error('Không đủ người chơi để chọn đội trưởng');
  }

  // Điểm thấp là mạnh trong AutoChess; chia nhóm theo thứ hạng điểm như trước.
  const strongHalf = sorted.slice(0, Math.ceil(sorted.length / 2));
  const rest = sorted.slice(strongHalf.length);
  const takeRandom = (pool: Player[]): Player => {
    const randomized = nextInt ? shuffle(pool, nextInt) : shuffle(pool);
    const selected = randomized[0];
    const selectedIndex = pool.findIndex((player) => player.id === selected.id);
    pool.splice(selectedIndex, 1);
    return selected;
  };

  // Captain đầu tiên được bốc đều từ toàn bộ danh sách, không ưu tiên tier nào.
  const allPlayers = [...sorted];
  const firstCaptain = takeRandom(allPlayers);
  const firstTier = strongHalf.some((player) => player.id === firstCaptain.id) ? strongHalf : rest;
  const otherTier = firstTier === strongHalf ? rest : strongHalf;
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
    return pickTieredCaptainIds(topPlayers, room.config.numCaptains);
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
