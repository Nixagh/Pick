import { CaptainInfo, Player, RoomState, SpinResult, Team } from '@banpick/shared';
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
 * RANDOM_SAME_TIER: điểm thấp là mạnh nên đội trưởng được bốc từ nửa điểm thấp (Tier 1).
 * Ưu tiên đủ đội trưởng trong cùng nửa; nếu nửa đó không đủ thì lấy tiếp phần còn lại.
 */
const pickTieredCaptainIds = (topPlayers: Player[], numCaptains: number): string[] => {
  const sorted = [...topPlayers].sort(byScoreAsc);
  if (sorted.length < numCaptains) {
    throw new Error('Không đủ người chơi để chọn đội trưởng');
  }

  const strongHalf = sorted.slice(0, Math.ceil(sorted.length / 2));
  const rest = sorted.slice(strongHalf.length);
  const takeRandom = (pool: Player[]): Player => pool.splice(Math.floor(Math.random() * pool.length), 1)[0];

  const captainIds = [takeRandom(strongHalf).id];
  while (captainIds.length < numCaptains) {
    const pool = strongHalf.length > 0 ? strongHalf : rest;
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

/** Gán đội trưởng theo thứ tự danh sách: người 1 → team_1, người 2 → team_2. */
export const applyCaptains = (room: RoomState, captainIds: string[]): void => {
  const teamsRecord: Record<string, Team> = {};
  const captainsList: CaptainInfo[] = [];
  const team1Color = room.config.teamColors?.[0] || 'blue';
  const team2Color = room.config.teamColors?.[1] || 'red';

  captainIds.forEach((captainId, idx) => {
    const player = room.allPlayers.find((p) => p.id === captainId);
    if (!player) return;

    player.isCaptain = true;
    player.status = 'CAPTAIN';
    player.teamId = `team_${idx + 1}`;
    player.teamColor = idx === 0 ? team1Color : team2Color;

    captainsList.push({
      playerId: player.id,
      displayName: player.displayName,
      teamIndex: idx + 1,
      score: player.score,
      avatarUrl: player.avatarUrl,
    });

    const customName = idx === 0 ? room.config.team1Name : room.config.team2Name;
    teamsRecord[`team_${idx + 1}`] = {
      id: `team_${idx + 1}`,
      teamIndex: idx + 1,
      name: customName?.trim() ? customName.trim() : `Đội ${player.displayName}`,
      captainId: player.id,
      players: [player],
      totalScore: player.score,
    };
  });

  room.captains = captainsList;
  room.teams = teamsRecord;
  room.availablePlayerIds = room.spinResultPlayerIds.filter((id) => !captainIds.includes(id));
};
