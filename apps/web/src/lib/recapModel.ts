import {
  resolveEffectiveMatchResult,
  type BadgeView,
  type ClanRollResult,
  type PlayerCosmetics,
  type PlayerTier,
} from '@banpick/shared';
import { buildTeamViews } from './teamUi';
import { clanIdsForRound } from './clanRounds';

export interface RecapPlayer {
  id: string;
  userId?: string;
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  score: number;
  isCaptain: boolean;
  tier?: PlayerTier;
  badges?: BadgeView[];
}

export interface RecapTeam {
  id: string;
  teamIndex: number;
  name: string;
  color: string;
  score: number;
  rank?: number;
  rankingPoints?: number;
  players: RecapPlayer[];
}

export interface RecapClanRound {
  round: number;
  clanIds: string[];
}

export interface RecapModel {
  roomCode: string;
  finishedAt: number;
  winnerTeamId: string | null;
  winnerTeamName: string | null;
  isDraw: boolean;
  scoreDiff: number;
  teams: RecapTeam[];
  clanRounds: RecapClanRound[];
}

export const buildRecapModel = (room: any): RecapModel | null => {
  if (!room) return null;
  const summary = room.matchSummary;
  const rawTeams = Array.isArray(room.teams) ? room.teams : Object.values(room.teams || {});
  const views = buildTeamViews(room.config, rawTeams as any, room.config?.numCaptains);
  if (views.length === 0) return null;

  const ranking = summary?.ranking;
  const rankingTeamResults: any[] = Array.isArray(ranking?.teamResults)
    ? ranking.teamResults
    : [];
  const effective = resolveEffectiveMatchResult({
    ranking,
    winningTeamId: summary?.winningTeamId,
  });
  const winnerTeamId = effective.state === 'WINNER' ? effective.teamId : null;
  const isDraw = effective.state === 'DRAW';
  const winnerTeamName =
    views.find((view) => view.id === winnerTeamId)?.name || null;

  const clanResults: ClanRollResult[] = Array.isArray(summary?.clanResults)
    ? summary.clanResults
    : [];

  const teams: RecapTeam[] = views.map((view) => {
    const team = view.team;
    const rankingResult = rankingTeamResults.find((entry) => entry.teamId === view.id);
    const players: RecapPlayer[] = (team?.players || []).map((player: any) => ({
      id: String(player.id),
      userId: player.userId,
      displayName: player.displayName || 'Người chơi',
      avatarUrl: player.avatarUrl,
      cosmetics: player.cosmetics,
      score: Number(player.score) || 0,
      isCaptain: !!player.isCaptain,
      tier: room.tierByPlayerId?.[player.id] as PlayerTier | undefined,
    }));

    return {
      id: view.id,
      teamIndex: view.teamIndex,
      name: view.name,
      color: view.color,
      score: Number(team?.totalScore) || 0,
      rank: typeof rankingResult?.rank === 'number' ? rankingResult.rank : undefined,
      rankingPoints:
        typeof rankingResult?.totalPoints === 'number' ? rankingResult.totalPoints : undefined,
      players,
    };
  });

  const clanRounds: RecapClanRound[] = clanResults
    .map((result, index) => ({
      round: Number(result.rollNumber) || index + 1,
      clanIds: clanIdsForRound(result),
    }))
    .filter((round) => round.clanIds.length > 0);

  return {
    roomCode: String(room.code || ''),
    finishedAt: Number(summary?.finishedAt) || Number(room.serverTimeMs) || Date.now(),
    winnerTeamId,
    winnerTeamName,
    isDraw,
    scoreDiff: Number(summary?.scoreDiff) || 0,
    teams,
    clanRounds,
  };
};
