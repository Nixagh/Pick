import React from 'react';
import { RankedMatch, SeriesRanking, TEAM_COLOR_PALETTE } from '@banpick/shared';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerName } from './PlayerName';
import { Check, Lock, Trophy } from 'lucide-react';
import { getTeamPalette } from '../lib/teamUi';

const teamBadgeClass = (color?: string): string => {
  const palette = getTeamPalette(color);
  return `${palette.bgSoft} ${palette.text} border ${palette.border}`;
};

interface RankingHistorySectionProps {
  ranking?: SeriesRanking | null;
  teamColors?: Record<string, string>;
}

export const RankingHistorySection: React.FC<RankingHistorySectionProps> = ({
  ranking,
  teamColors,
}) => {
  const matches = [...(ranking?.matches || [])].sort((a, b) => a.roundNumber - b.roundNumber);
  if (!ranking || matches.length === 0) return null;

  const teamResults = ranking.teamResults || [];
  const finalized = !!ranking.finalizedAt && teamResults.length > 0;
  const lockedCount = matches.filter((match) => match.status === 'LOCKED').length;

  const teamNameById = new Map<string, string>();
  [...teamResults, ...matches.flatMap((match) => match.teamResults || [])].forEach((team) => {
    if (team?.teamId && !teamNameById.has(team.teamId)) {
      teamNameById.set(team.teamId, team.teamName);
    }
  });

  // Không có cấu hình màu (modal chỉ nhận ranking) thì suy ra theo team_N.
  const colorFor = (teamId?: string): string | undefined => {
    if (!teamId) return undefined;
    if (teamColors?.[teamId]) return teamColors[teamId];
    const index = parseInt(teamId.replace(/^team_/, ''), 10);
    return Number.isFinite(index) && index > 0
      ? TEAM_COLOR_PALETTE[(index - 1) % TEAM_COLOR_PALETTE.length]
      : undefined;
  };

  const winningTeamName = ranking.winningTeamId ? teamNameById.get(ranking.winningTeamId) : null;

  return (
    <div className="space-y-4 p-4 rounded-xl bg-slate-950/60 border border-indigo-500/20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
          <Trophy className="w-3.5 h-3.5" /> Kết quả xếp hạng ({lockedCount}/3 trận đã khóa)
        </h4>
        {finalized && (
          <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full flex items-center gap-1">
            <Check className="w-3 h-3" /> Đã chốt series
          </span>
        )}
      </div>

      {finalized && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[...teamResults]
              .sort((a, b) => a.rank - b.rank)
              .map((teamResult) => (
                <div
                  key={teamResult.teamId}
                  className={`p-3 rounded-xl border ${teamBadgeClass(colorFor(teamResult.teamId))}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-xs">
                      #{teamResult.rank} {teamResult.teamName}
                    </span>
                    <span className="text-xl font-black tabular-nums">{teamResult.totalPoints}</span>
                  </div>
                  <p className="text-[10px] opacity-80 mt-1">
                    {teamResult.wins} thắng · {teamResult.losses} thua · {teamResult.draws} hòa
                  </p>
                </div>
              ))}
          </div>

          <div
            className={`rounded-lg border px-3 py-2 text-xs font-bold ${
              ranking.winningTeamId
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}
          >
            {winningTeamName ? `${winningTeamName} thắng series` : 'Series hòa'}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {matches.map((match) => (
          <MatchCard key={match.roundNumber} match={match} teamNameById={teamNameById} />
        ))}
      </div>

      {finalized && ranking.playerResults && ranking.playerResults.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800">
                <th className="py-2 pr-3 font-bold">#</th>
                <th className="py-2 pr-3 font-bold">Người chơi</th>
                <th className="py-2 pr-3 font-bold">Đội</th>
                <th className="py-2 pr-3 font-bold text-right">Điểm hạng</th>
                <th className="py-2 pr-3 font-bold text-right">W-L-D</th>
                <th className="py-2 font-bold text-right">Trận</th>
              </tr>
            </thead>
            <tbody>
              {ranking.playerResults.map((playerResult, index) => (
                <tr key={playerResult.playerId} className="border-b border-slate-800/60 last:border-0">
                  <td className="py-2 pr-3 text-slate-500 font-mono">{index + 1}</td>
                  <td className="py-2 pr-3">
                    <div className="flex items-center gap-2">
                      <PlayerAvatar
                        displayName={playerResult.displayName}
                        avatarUrl={playerResult.avatarUrl}
                        className="h-7 w-7 border border-slate-700"
                      />
                      <PlayerName displayName={playerResult.displayName} cosmetics={playerResult.cosmetics} className="font-semibold text-white" />
                    </div>
                  </td>
                  <td className="py-2 pr-3 text-slate-300">
                    {(playerResult.teamId && teamNameById.get(playerResult.teamId)) || '—'}
                  </td>
                  <td className="py-2 pr-3 text-right font-black text-white tabular-nums">
                    {playerResult.totalPoints}
                  </td>
                  <td className="py-2 pr-3 text-right font-mono text-slate-300">
                    {playerResult.wins}-{playerResult.losses}-{playerResult.draws}
                  </td>
                  <td className="py-2 text-right text-slate-400">{playerResult.matchesPlayed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const MatchCard: React.FC<{ match: RankedMatch; teamNameById: Map<string, string> }> = ({
  match,
  teamNameById,
}) => {
  const entries = [...match.entries].sort((a, b) => a.placement - b.placement);
  const isLocked = match.status === 'LOCKED';

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black text-white">Đợt {match.roundNumber}</span>
        <span
          className={`text-[10px] font-bold flex items-center gap-1 ${
            isLocked ? 'text-emerald-300' : 'text-amber-300'
          }`}
        >
          {isLocked ? <Lock className="w-3 h-3" /> : null}
          {isLocked ? 'Đã khóa' : 'Nháp'}
        </span>
      </div>

      <div className="space-y-1">
        {entries.map((entry) => (
          <div key={entry.playerId} className="flex items-center gap-2 text-xs">
            <span
              className={`w-5 h-5 shrink-0 rounded flex items-center justify-center text-[10px] font-black border ${
                entry.placement === 1
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                  : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
            >
              {entry.placement}
            </span>
            <PlayerAvatar
              displayName={entry.displayName}
              avatarUrl={entry.avatarUrl}
              className="h-6 w-6 border border-slate-700"
            />
            <span className="min-w-0 flex-1 truncate text-slate-200"><PlayerName displayName={entry.displayName} cosmetics={entry.cosmetics} className="text-slate-200" /></span>
            <span className="shrink-0 text-[10px] text-slate-500">
              {(entry.teamId && teamNameById.get(entry.teamId)) || '—'}
            </span>
          </div>
        ))}
      </div>

      <div className="space-y-1 pt-1 border-t border-slate-800">
        {match.teamResults.map((teamResult) => (
          <div key={teamResult.teamId} className="flex items-center justify-between gap-2 text-[10px]">
            <span className="truncate text-slate-400">
              {teamNameById.get(teamResult.teamId) || teamResult.teamName}
            </span>
            <span
              className={`font-bold ${
                teamResult.result === 'WIN'
                  ? 'text-emerald-300'
                  : teamResult.result === 'LOSS'
                    ? 'text-rose-300'
                    : 'text-amber-300'
              }`}
            >
              {teamResult.totalPoints} ·{' '}
              {teamResult.result === 'WIN' ? 'Thắng' : teamResult.result === 'LOSS' ? 'Thua' : 'Hòa'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
