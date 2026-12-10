import {
  BetRulesByFormat,
  calculateMatchBalance,
  CaptainInfo,
  ClanRollResult,
  DEFAULT_ROOM_CONFIG,
  normalizeBetRulesByFormat,
  normalizePaymentRulesByFormat,
  PaymentRulesByFormat,
  Player,
  ResolvedTeamFormat,
  resolveSeriesFormat,
  RoomConfig,
  RoomState,
  TEAM_COLOR_PALETTE,
  Team,
  TeamFormat,
} from '@banpick/shared';
import { v4 as uuidv4 } from 'uuid';
import { lockRankingRound } from './room/ranking';

export interface OfflineMatchPlayerInput {
  /** Khóa do client dùng để tham chiếu người chơi trong các đợt xếp hạng. */
  key: string;
  displayName: string;
  userId?: string;
  score?: number;
  isCaptain?: boolean;
}

export interface OfflineMatchTeamInput {
  name: string;
  color?: string;
  players: OfflineMatchPlayerInput[];
}

export interface OfflineMatchBetInput {
  displayName: string;
  teamId: string;
  userId?: string;
  avatarUrl?: string;
}

export interface OfflineMatchClanInput {
  rollNumber: number;
  clanIds: string[];
}

export interface OfflineMatchRankingInput {
  roundNumber: number;
  playerKeys: string[];
}

export interface OfflineMatchInput {
  code: string;
  hostId: string;
  hostName: string;
  playedAt: number;
  teams: OfflineMatchTeamInput[];
  bets?: OfflineMatchBetInput[];
  clanResults?: OfflineMatchClanInput[];
  ranking: OfflineMatchRankingInput[];
  /**
   * Thể thức và luật đóng băng theo trận nhập tay. Để trống thì trận coi như trận cũ
   * (thiếu snapshot) nên UI báo "dùng luật kèo cũ" đúng như trước khi có cấu hình.
   */
  teamFormat?: TeamFormat;
  resolvedTeamFormat?: ResolvedTeamFormat;
  betRules?: BetRulesByFormat;
  paymentRules?: PaymentRulesByFormat;
}

export interface OfflineAccountSnapshot {
  id: string;
  displayName: string;
  score: number;
  avatarUrl?: string;
  gameId?: string;
}

const clampScore = (value: number | undefined, fallback = 15): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(30, Math.max(0, Math.round(value * 10) / 10));
};

const normalizeName = (raw: string, fallback: string): string => {
  const name = String(raw || '').trim();
  return name ? name.slice(0, 30) : fallback;
};

/**
 * Dựng RoomState FINISHED từ dữ liệu admin nhập tay: chia đội bắt buộc,
 * kèo và Tộc/Hệ có thể bỏ trống, 3 đợt xếp hạng bắt buộc và được khóa ngay.
 */
export const buildOfflineRoom = (
  input: OfflineMatchInput,
  accountsById: Map<string, OfflineAccountSnapshot>
): RoomState => {
  if (!Array.isArray(input.teams) || input.teams.length < 2) {
    throw new Error('Cần nhập ít nhất 2 đội');
  }
  if (input.teams.length > 10) {
    throw new Error('Chỉ hỗ trợ tối đa 10 đội');
  }

  const keyToId = new Map<string, string>();
  const usedAccountIds = new Set<string>();
  const teams: Record<string, Team> = {};
  const allPlayers: Player[] = [];
  const captains: CaptainInfo[] = [];
  const teamNames: string[] = [];
  const teamColors: string[] = [];

  // Thể thức Đơn có đội 1 người, hai thể thức kia vẫn bắt buộc tối thiểu 2.
  const effectiveFormat = resolveSeriesFormat({
    teamFormat: input.teamFormat,
    resolvedTeamFormat: input.resolvedTeamFormat,
  });
  const minPlayersPerTeam = effectiveFormat === 'SOLO' ? 1 : 2;

  input.teams.forEach((teamInput, index) => {
    const teamIndex = index + 1;
    const teamId = `team_${teamIndex}`;
    const teamName = normalizeName(teamInput.name, `Đội ${teamIndex}`);
    const color = String(teamInput.color || '').trim() || TEAM_COLOR_PALETTE[index % TEAM_COLOR_PALETTE.length];

    if (!Array.isArray(teamInput.players) || teamInput.players.length < minPlayersPerTeam) {
      throw new Error(`Đội ${teamIndex} cần ít nhất ${minPlayersPerTeam} người chơi`);
    }

    const players: Player[] = teamInput.players.map((playerInput, playerIndex) => {
      const key = String(playerInput.key || '').trim();
      if (!key) throw new Error(`Thiếu mã người chơi ở đội ${teamIndex}`);
      if (keyToId.has(key)) throw new Error(`Mã người chơi bị trùng: ${key}`);

      let account: OfflineAccountSnapshot | undefined;
      if (playerInput.userId) {
        account = accountsById.get(playerInput.userId);
        if (!account) {
          throw new Error(`Không tìm thấy tài khoản của ${playerInput.displayName || key}`);
        }
        if (usedAccountIds.has(account.id)) {
          throw new Error(`Tài khoản ${account.displayName} xuất hiện ở nhiều đội`);
        }
        usedAccountIds.add(account.id);
      }

      const player: Player = {
        id: uuidv4(),
        userId: account?.id,
        displayName: normalizeName(
          account?.displayName || playerInput.displayName,
          `Người chơi ${teamIndex}-${playerIndex + 1}`
        ),
        score: clampScore(playerInput.score ?? account?.score),
        gameId: account?.gameId,
        avatarUrl: account?.avatarUrl,
        isManual: !account,
        status: 'PICKED',
        teamId,
        teamColor: color,
      };
      keyToId.set(key, player.id);
      return player;
    });

    // Chỉ một đội trưởng mỗi đội; mặc định người đầu tiên.
    const captain = players.find((player) => player.isCaptain) || players[0];
    players.forEach((player) => {
      player.isCaptain = player.id === captain.id;
    });

    const totalScore = Math.round(players.reduce((sum, player) => sum + player.score, 0) * 10) / 10;
    teams[teamId] = {
      id: teamId,
      teamIndex,
      name: teamName,
      captainId: captain.id,
      players,
      totalScore,
    };
    allPlayers.push(...players);
    captains.push({
      playerId: captain.id,
      displayName: captain.displayName,
      teamIndex,
      score: captain.score,
      avatarUrl: captain.avatarUrl,
    });
    teamNames.push(teamName);
    teamColors.push(color);
  });

  if (input.ranking.length !== 3) {
    throw new Error('Cần nhập đủ 3 đợt xếp hạng');
  }
  const rounds = [...input.ranking].sort((a, b) => a.roundNumber - b.roundNumber);
  const expectedRounds = [1, 2, 3];
  if (
    rounds.some((round, index) => round.roundNumber !== expectedRounds[index]) ||
    !rounds.every((round) => Array.isArray(round.playerKeys) && round.playerKeys.length === keyToId.size)
  ) {
    throw new Error('Mỗi đợt xếp hạng phải có đủ thứ hạng của tất cả người chơi');
  }

  const bets = (input.bets || []).map((bet, index) => {
    if (!teams[bet.teamId]) {
      throw new Error(`Kèo thứ ${index + 1} chọn đội không hợp lệ`);
    }
    return {
      playerId: bet.userId || `offline_${uuidv4()}`,
      displayName: normalizeName(bet.displayName, `Người chơi ${index + 1}`),
      avatarUrl: bet.avatarUrl,
      teamId: bet.teamId,
      timestamp: input.playedAt,
    };
  });

  const seenClanRounds = new Set<number>();
  const clanResults: ClanRollResult[] = (input.clanResults || []).map((roll) => {
    if (!Number.isInteger(roll.rollNumber) || roll.rollNumber < 1 || roll.rollNumber > 3) {
      throw new Error('Đợt Tộc/Hệ không hợp lệ');
    }
    if (seenClanRounds.has(roll.rollNumber)) {
      throw new Error(`Đợt Tộc/Hệ ${roll.rollNumber} bị trùng`);
    }
    seenClanRounds.add(roll.rollNumber);
    const clanIds = [...new Set(roll.clanIds.map((id) => String(id).trim()).filter(Boolean))];
    if (clanIds.length === 0) {
      throw new Error(`Đợt Tộc/Hệ ${roll.rollNumber} chưa có Tộc/Hệ nào`);
    }
    return { rollNumber: roll.rollNumber, clanIds, rolledAt: input.playedAt };
  });

  const config: RoomConfig = {
    ...DEFAULT_ROOM_CONFIG,
    maxPlayers: allPlayers.length,
    numCaptains: input.teams.length,
    captainSelectionMethod: 'HOST_SELECT',
    draftPattern: [1, 1],
    turnTimeout: 0,
    firstPickCaptainIndex: 0,
    team1Name: teamNames[0],
    team2Name: teamNames[1],
    teamNames,
    teamColors,
    ...(input.teamFormat ? { teamFormat: input.teamFormat } : {}),
    ...(input.resolvedTeamFormat ? { resolvedTeamFormat: input.resolvedTeamFormat } : {}),
    ...(input.betRules ? { betRules: normalizeBetRulesByFormat(input.betRules) } : {}),
    ...(input.paymentRules ? { paymentRules: normalizePaymentRulesByFormat(input.paymentRules) } : {}),
  };

  const summary = calculateMatchBalance(teams);
  summary.finishedAt = input.playedAt;
  summary.clanResults = clanResults;
  summary.winningTeamId = null;
  summary.ranking = { matches: [] };

  const room: RoomState = {
    code: input.code.toUpperCase(),
    hostId: input.hostId,
    hostDisplayName: input.hostName,
    status: 'FINISHED',
    config,
    allPlayers,
    spinResultPlayerIds: allPlayers.map((player) => player.id),
    selectedCaptainIds: captains.map((captain) => captain.playerId),
    availablePlayerIds: [],
    captains,
    teams,
    draftState: null,
    matchSummary: summary,
    bets,
    betsLocked: bets.length > 0,
    betsLockedAt: bets.length > 0 ? input.playedAt : undefined,
    serverTimeMs: Date.now(),
  };

  rounds.forEach((round) => {
    const playerIds = round.playerKeys.map((key) => {
      const id = keyToId.get(key);
      if (!id) throw new Error('Có người chơi trong bảng xếp hạng không thuộc đội hình');
      return id;
    });
    lockRankingRound(room, round.roundNumber, playerIds, 'ADMIN', {
      requireClanReveal: false,
      timestamp: input.playedAt,
    });
  });

  return room;
};

/** Mã trận offline luôn có tiền tố OFF để phân biệt với phòng live. */
export const makeOfflineCodeSuffix = (): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(
    { length: 3 },
    () => chars.charAt(Math.floor(Math.random() * chars.length))
  ).join('');
};
