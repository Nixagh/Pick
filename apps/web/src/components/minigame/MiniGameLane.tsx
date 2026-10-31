import React from 'react';
import { CaptainInfo } from '@banpick/shared';
import { PlayerAvatar } from '../PlayerAvatar';
import { PlayerName } from '../PlayerName';
import type { MiniGameLaneStatus } from './types';

interface Props {
  captain: CaptainInfo;
  isMe: boolean;
  status: MiniGameLaneStatus;
  isWinner: boolean;
  finished: boolean;
  children: React.ReactNode;
}

const STATUS_STYLES: Record<MiniGameLaneStatus, string> = {
  IDLE: 'border-slate-700 bg-slate-800/60 text-slate-400',
  PLAYING: 'border-purple-500/40 bg-purple-500/10 text-purple-200',
  DONE: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
};

const STATUS_LABELS: Record<MiniGameLaneStatus, string> = {
  IDLE: 'Chờ',
  PLAYING: 'Đang chơi',
  DONE: 'Đã chốt',
};

export const MiniGameLane: React.FC<Props> = ({
  captain,
  isMe,
  status,
  isWinner,
  finished,
  children,
}) => {
  const borderClass = finished
    ? isWinner
      ? 'border-emerald-500/50 bg-emerald-500/5'
      : 'border-slate-800 bg-slate-950/50'
    : isMe
      ? 'border-purple-500/40 bg-slate-950/70'
      : 'border-slate-800 bg-slate-950/40';

  return (
    <div className={`flex flex-col gap-3 rounded-2xl border p-3 sm:p-4 transition-colors ${borderClass}`}>
      <div className="flex min-w-0 items-center gap-2.5">
        <PlayerAvatar
          displayName={captain.displayName}
          avatarUrl={captain.avatarUrl}
          cosmetics={captain.cosmetics}
          className="h-10 w-10 shrink-0 rounded-full border border-slate-700"
        />
        <div className="min-w-0 flex-1">
          <PlayerName
            displayName={captain.displayName}
            cosmetics={captain.cosmetics}
            className="truncate text-sm font-bold text-white"
          />
          <p className="text-[10px] text-slate-500">
            Đội {captain.teamIndex}
            {isMe ? ' · Bạn' : ''}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
            finished && isWinner
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : STATUS_STYLES[status]
          }`}
        >
          {finished && isWinner ? 'THẮNG' : STATUS_LABELS[status]}
        </span>
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
};
