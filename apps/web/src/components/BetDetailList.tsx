import React from 'react';
import { BetEntry, BetSettlement } from '@banpick/shared';
import { Clock, Trophy } from 'lucide-react';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerName } from './PlayerName';
import { TeamView } from '../lib/teamUi';

interface BetDetailListProps {
  bets: BetEntry[];
  teams: TeamView[];
  highlightPlayerId?: string | null;
  settlement?: BetSettlement | null;
}

const formatBetTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

export const BetDetailList: React.FC<BetDetailListProps> = ({
  bets,
  teams,
  highlightPlayerId,
  settlement,
}) => {
  const groups = teams.map((team) => ({
    team,
    entries: bets.filter((b) => b.teamId === team.id),
    line: settlement?.state === 'READY'
      ? settlement.teams.find((item) => item.teamId === team.id)
      : null,
  }));

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {groups.map(({ team, entries, line }) => {
        const { palette } = team;
        const isBetLoser = !!settlement && settlement.state === 'READY' && !settlement.isDraw && settlement.winningTeamId !== team.id;
        const isBetWinner = !!settlement && settlement.state === 'READY' && settlement.winningTeamId === team.id;
        const detail = line
          ? `Điểm gốc ${line.finalPoints}${line.handicap > 0 ? ` + handicap ${line.handicap}` : ''} = ${line.betPoints} điểm kèo`
          : undefined;
        return (
          <div
            key={team.id}
            title={detail}
            className={`rounded-lg border p-3 space-y-2 transition-all ${palette.panel} ${
              isBetLoser ? 'opacity-45 grayscale border-slate-800' : ''
            } ${isBetWinner ? 'ring-1 ring-emerald-400/40' : ''}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-bold ${palette.text}`}>{team.name}</span>
              <span className="flex items-center gap-1.5">
                {line && (
                  <span className={`text-[10px] font-mono font-bold ${isBetWinner ? 'text-emerald-300' : isBetLoser ? 'text-slate-500' : palette.text}`}>
                    {line.betPoints} điểm kèo
                    {isBetWinner && <Trophy className="ml-0.5 inline h-3 w-3" />}
                  </span>
                )}
                <span className={`text-[10px] font-mono ${palette.text}`}>{entries.length} người</span>
              </span>
            </div>
            {entries.length === 0 ? (
              <p className="text-[11px] italic text-slate-500">Chưa có ai đặt kèo.</p>
            ) : (
              <ul className="space-y-1.5">
                {entries.map((bet) => {
                  const isMe = !!highlightPlayerId && bet.playerId === highlightPlayerId;
                  return (
                    <li
                      key={bet.playerId}
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs ${
                        isMe
                          ? `${palette.bgSoft} ${palette.borderStrong}`
                          : 'bg-slate-950/70 border-slate-800'
                      }`}
                    >
                      <PlayerAvatar
                        displayName={bet.displayName}
                        avatarUrl={bet.avatarUrl}
                        cosmetics={bet.cosmetics}
                        className="h-6 w-6 rounded-full border border-slate-700"
                      />
                      <span className="min-w-0 flex-1 truncate font-medium text-slate-200">
                        <PlayerName displayName={bet.displayName} cosmetics={bet.cosmetics} className="font-medium" />
                      </span>
                      {isMe && (
                        <span className={`shrink-0 rounded px-1 text-[10px] font-bold ${palette.text}`}>Bạn</span>
                      )}
                      <span className="shrink-0 flex items-center gap-1 text-[10px] font-mono text-slate-500">
                        <Clock className="w-3 h-3" />
                        {formatBetTime(bet.timestamp)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
};
