import React from 'react';
import { BetEntry } from '@banpick/shared';
import { Clock } from 'lucide-react';
import { PlayerAvatar } from './PlayerAvatar';

interface BetDetailListProps {
  bets: BetEntry[];
  team1Name: string;
  team2Name: string;
  highlightPlayerId?: string | null;
}

const formatBetTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

export const BetDetailList: React.FC<BetDetailListProps> = ({
  bets,
  team1Name,
  team2Name,
  highlightPlayerId,
}) => {
  const groups = [
    { id: 'team_1' as const, name: team1Name, entries: bets.filter((b) => b.teamId === 'team_1') },
    { id: 'team_2' as const, name: team2Name, entries: bets.filter((b) => b.teamId === 'team_2') },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {groups.map((group) => {
        const isTeam1 = group.id === 'team_1';
        const accentText = isTeam1 ? 'text-blue-300' : 'text-rose-300';
        return (
          <div
            key={group.id}
            className={`rounded-lg border p-3 space-y-2 ${
              isTeam1 ? 'bg-blue-950/20 border-blue-500/20' : 'bg-rose-950/20 border-rose-500/20'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-xs font-bold ${accentText}`}>{group.name}</span>
              <span className={`text-[10px] font-mono ${accentText}`}>{group.entries.length} người</span>
            </div>
            {group.entries.length === 0 ? (
              <p className="text-[11px] italic text-slate-500">Chưa có ai đặt kèo.</p>
            ) : (
              <ul className="space-y-1.5">
                {group.entries.map((bet) => {
                  const isMe = !!highlightPlayerId && bet.playerId === highlightPlayerId;
                  return (
                    <li
                      key={bet.playerId}
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs ${
                        isMe
                          ? isTeam1
                            ? 'bg-blue-500/10 border-blue-500/40'
                            : 'bg-rose-500/10 border-rose-500/40'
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
                        <span className={`shrink-0 rounded px-1 text-[10px] font-bold ${accentText}`}>Bạn</span>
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
