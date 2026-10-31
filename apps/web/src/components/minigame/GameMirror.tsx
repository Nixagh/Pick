import React, { useMemo } from 'react';
import {
  buildStopTarget,
  getMiniGameDefinition,
  type MiniGameState,
  type MiniGameSubmission,
} from '@banpick/shared';
import { describeMiniGameSubmission, typingProgressPercent } from './helpers';
import type { MiniGameLaneStatus } from './types';

interface Props {
  game: MiniGameState;
  value: number;
  status: MiniGameLaneStatus;
  submission?: MiniGameSubmission;
}

const ProgressBar: React.FC<{ percent: number }> = ({ percent }) => (
  <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
    <div
      className="h-full rounded-full bg-purple-500 transition-[width] duration-150"
      style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
    />
  </div>
);

export const GameMirror: React.FC<Props> = ({ game, value, status, submission }) => {
  const target = useMemo(
    () => (game.game === 'STOP_BAR' ? buildStopTarget(game.seed) : 0),
    [game.game, game.seed]
  );

  if (status === 'DONE' && submission) {
    return (
      <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2.5">
        <p className="text-[10px] text-slate-500">Đã chốt</p>
        <p className="font-mono text-sm font-bold text-emerald-200">
          {describeMiniGameSubmission(game, submission)}
          {submission.autoCompleted ? ' · hết giờ' : ''}
        </p>
      </div>
    );
  }

  if (game.game === 'REACTION') {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5">
        <p className="text-[10px] text-slate-500">Trạng thái</p>
        <p className="text-sm font-bold text-slate-200">
          {status === 'PLAYING' ? 'Đang chờ đèn xanh...' : 'Chờ bắt đầu'}
        </p>
      </div>
    );
  }

  if (game.game === 'MATH') {
    const total = getMiniGameDefinition('MATH').questionCount ?? 3;
    const answered = Math.min(total, Math.max(0, Math.round(value)));
    return (
      <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5">
        <div className="flex items-center justify-between text-[10px] text-slate-500">
          <span>Đã điền</span>
          <span className="font-mono font-bold text-white">
            {answered}/{total}
          </span>
        </div>
        <ProgressBar percent={(answered / total) * 100} />
      </div>
    );
  }

  if (game.game === 'TYPING') {
    const percent = typingProgressPercent(value);
    return (
      <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5">
        <div className="flex items-center justify-between text-[10px] text-slate-500">
          <span>Tiến độ gõ</span>
          <span className="font-mono font-bold text-white">{percent}%</span>
        </div>
        <ProgressBar percent={percent} />
      </div>
    );
  }

  if (game.game === 'TUG') {
    const taps = Math.max(0, Math.round(value));
    return (
      <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5">
        <div className="flex items-center justify-between text-[10px] text-slate-500">
          <span>Lực kéo</span>
          <span className="font-mono font-bold text-white">{taps}</span>
        </div>
        <ProgressBar percent={taps / 2} />
      </div>
    );
  }

  const shownValue = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5">
      <div className="relative h-4 overflow-hidden rounded-full border border-slate-700 bg-slate-900">
        <div
          className="absolute inset-y-0 border-x border-emerald-400/50 bg-emerald-500/20"
          style={{ left: `${Math.max(0, target - 4)}%`, width: '8%' }}
        />
        <div
          className="absolute top-1/2 h-3 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white"
          style={{ left: `${shownValue}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[10px] text-slate-500">
        <span>Mốc {target}%</span>
        <span className="font-mono font-bold text-white">{shownValue}%</span>
      </div>
    </div>
  );
};
