import React, { useEffect, useRef } from 'react';
import type { MiniGameControlProps } from './types';

export const ReactionGame: React.FC<MiniGameControlProps> = ({
  game,
  canPlay,
  submitted,
  serverNow,
  onSubmit,
}) => {
  const greenAt = game.startAtMs + (game.greenDelayMs || 0);
  const waiting = serverNow < greenAt;
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (canPlay && !waiting && !submitted) buttonRef.current?.focus();
  }, [canPlay, waiting, submitted]);

  return (
    <div className="flex flex-col items-center gap-3 py-1">
      <p className="text-center text-xs text-slate-300">
        {waiting ? 'Chờ đèn xanh rồi bấm thật nhanh...' : 'ĐÈN XANH! BẤM NGAY!'}
      </p>
      <button
        ref={buttonRef}
        type="button"
        autoFocus
        disabled={!canPlay || waiting || submitted}
        onClick={() => onSubmit({ score: 0 })}
        className={`flex h-32 w-32 items-center justify-center rounded-full border-4 text-base font-black transition-all ${
          waiting
            ? 'border-slate-700 bg-slate-800 text-slate-500'
            : 'border-emerald-400 bg-emerald-500 text-slate-950 shadow-xl shadow-emerald-500/30 active:scale-95'
        } disabled:opacity-60`}
      >
        {submitted ? 'ĐÃ GỬI' : waiting ? 'CHỜ...' : 'BẤM!'}
      </button>
    </div>
  );
};
