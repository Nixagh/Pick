import React from 'react';
import { BetEntry } from '@banpick/shared';
import { Clock } from 'lucide-react';
import { PlayerAvatar } from './PlayerAvatar';
import { TeamView } from '../lib/teamUi';

interface BetDetailListProps {
  bets: BetEntry[];
  teams: TeamView[];
  highlightPlayerId?: string | null;
}

const formatBetTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

export const BetDetailList: React.FC<BetDetailListProps> = ({
  bets,
  teams,
  highlightPlayerId,
}) => {
  const groups = teams.map((team) => ({
    team,
    entries: bets.filter((b) => b.teamId === team.id),
  }));

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {groups.map(({ team, entries }) => {
        const { palette } = team;
        return (
          <div
            key={team.id}
            className={`rounded-lg border p-3 space-y-2 ${palette.panel}`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-xs font-bold ${palette.text}`}>{team.name}</span>
              <span className={`text-[10px] font-mono ${palette.text}`}>{entries.length} người</span>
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
                        className="h-6 w-6 border border-slate-700"
                      />
                      <span className="min-w-0 flex-1 truncate font-medium text-slate-200">
                        {bet.displayName}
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
