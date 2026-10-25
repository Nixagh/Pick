import {
  CaptainInfo,
  Player,
  resolveTeamColor,
  resolveTeamName,
  RoomState,
  Team,
} from '@banpick/shared';
import { shuffle } from '../../utils/random';

const byScoreDesc = (a: Player, b: Player): number =>
  b.score !== a.score ? b.score - a.score : a.displayName.localeCompare(b.displayName);

/**
 * Tier theo đúng quy ước của PlayerTierBadge: nửa điểm cao là Tier 2,
 * nửa điểm thấp (mạnh hơn vì điểm thấp = mạnh) là Tier 1.
 */
export const splitPlayersByTier = (
  participants: Player[]
): { tier1: Player[]; tier2: Player[] } => {
  const sorted = [...participants].sort(byScoreDesc);
  const tier2Count = Math.ceil(sorted.length / 2);
  return { tier2: sorted.slice(0, tier2Count), tier1: sorted.slice(tier2Count) };
};

/**
 * Chia người chơi vào các đội, lệch sĩ số tối đa 1 người.
 * Rải đều Tier 1 trước rồi mới tới Tier 2; thứ tự trong mỗi tier là ngẫu nhiên.
 */
export const buildBalancedTeamSlots = (participants: Player[], numTeams: number): Player[][] => {
  if (!Number.isInteger(numTeams) || numTeams < 2) {
    throw new Error('Số đội chia tự động phải từ 2 trở lên');
  }
  if (participants.length < numTeams) {
    throw new Error(`Cần tối thiểu ${numTeams} người chơi để chia đủ ${numTeams} đội`);
  }

  const { tier1, tier2 } = splitPlayersByTier(participants);
  const baseSize = Math.floor(participants.length / numTeams);
  const extraTeams = new Set(
    shuffle(Array.from({ length: numTeams }, (_, index) => index)).slice(
      0,
      participants.length % numTeams
    )
  );
  const targetSizes = Array.from(
    { length: numTeams },
    (_, index) => baseSize + (extraTeams.has(index) ? 1 : 0)
  );

  const slots: Player[][] = Array.from({ length: numTeams }, () => []);
  for (const tier of [shuffle(tier1), shuffle(tier2)]) {
    for (const player of tier) {
      const eligible = targetSizes
        .map((target, teamIndex) => (slots[teamIndex].length < target ? teamIndex : -1))
        .filter((teamIndex) => teamIndex >= 0);
      const minSize = Math.min(...eligible.map((teamIndex) => slots[teamIndex].length));
      const candidates = eligible.filter((teamIndex) => slots[teamIndex].length === minSize);
      slots[shuffle(candidates)[0]].push(player);
    }
  }
  return slots;
};

/** Đội trưởng là người mạnh nhất (điểm thấp nhất) trong đội. */
const pickCaptain = (players: Player[]): Player =>
  [...players].sort((a, b) => a.score - b.score || a.displayName.localeCompare(b.displayName))[0];

/** Áp đội hình chia tự động vào room: gán đội, màu, sĩ số và đội trưởng. */
export const applyAutoAssignedTeams = (room: RoomState, participants: Player[]): void => {
  if (participants.length !== room.spinResultPlayerIds.length) {
    throw new Error('Danh sách chia đội không khớp kết quả quay số');
  }

  const slots = buildBalancedTeamSlots(participants, room.config.numCaptains);
  const teams: Record<string, Team> = {};
  const captains: CaptainInfo[] = [];

  slots.forEach((teamPlayers, index) => {
    const teamId = `team_${index + 1}`;
    const color = resolveTeamColor(room.config, index);
    const captain = pickCaptain(teamPlayers);

    teamPlayers.forEach((player) => {
      player.teamId = teamId;
      player.teamColor = color;
      player.isCaptain = player.id === captain.id;
      player.status = player.isCaptain ? 'CAPTAIN' : 'PICKED';
      player.pickedAt = Date.now();
    });

    teams[teamId] = {
      id: teamId,
      teamIndex: index + 1,
      name: resolveTeamName(room.config, index),
      captainId: captain.id,
      players: teamPlayers,
      totalScore:
        Math.round(teamPlayers.reduce((sum, player) => sum + player.score, 0) * 10) / 10,
    };

    captains.push({
      playerId: captain.id,
      displayName: captain.displayName,
      teamIndex: index + 1,
      score: captain.score,
      avatarUrl: captain.avatarUrl,
    });
  });

  room.teams = teams;
  room.captains = captains;
  room.selectedCaptainIds = captains.map((captain) => captain.playerId);
  room.availablePlayerIds = [];
  room.draftState = null;
};
