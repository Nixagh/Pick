import React, { useEffect, useRef } from 'react';

interface TugTapProps {
  canPlay: boolean;
  submitted: boolean;
  taps: number;
  onTap: () => void;
}

export const TugTap: React.FC<TugTapProps> = ({ canPlay, submitted, taps, onTap }) => {
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (canPlay && !submitted) buttonRef.current?.focus();
  }, [canPlay, submitted]);

  const tap = () => {
    if (!canPlay || submitted) return;
    onTap();
  };

  return (
    <div className="flex flex-col items-center gap-2 py-1">
      <button
        ref={buttonRef}
        type="button"
        autoFocus
        disabled={!canPlay || submitted}
        onPointerDown={(event) => {
          event.preventDefault();
          tap();
        }}
        onKeyDown={(event) => {
          if (event.code !== 'Space' && event.code !== 'Enter') return;
          event.preventDefault();
          if (event.repeat) return;
          tap();
        }}
        className="flex h-28 w-full max-w-[220px] select-none touch-none items-center justify-center rounded-2xl border-2 border-amber-400/60 bg-amber-500/20 text-2xl font-black text-amber-200 transition active:scale-95 active:bg-amber-500/40 disabled:opacity-50"
      >
        {submitted ? 'ĐÃ CHỐT' : 'BẤM!'}
      </button>
      <p className="font-mono text-sm font-bold text-white">
        {taps} <span className="text-[10px] font-normal text-slate-500">lần bấm</span>
      </p>
      <p className="text-center text-[10px] text-slate-500">
        Bấm chuột hoặc phím Space liên tục để kéo dây.
      </p>
    </div>
  );
};

interface TugRopeProps {
  leftValue: number;
  rightValue: number;
  leftLabel: string;
  rightLabel: string;
}

export const TugRope: React.FC<TugRopeProps> = ({
  leftValue,
  rightValue,
  leftLabel,
  rightLabel,
}) => {
  const total = leftValue + rightValue;
  const ratio = total > 0 ? leftValue / total : 0.5;
  const markerLeft = Math.max(3, Math.min(97, ratio * 100));

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-950/60 px-3 py-3">
      <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold">
        <span className="text-indigo-300">{leftLabel} · {leftValue}</span>
        <span className="text-rose-300">{rightLabel} · {rightValue}</span>
      </div>
      <div className="relative h-6 overflow-hidden rounded-full border border-slate-700 bg-gradient-to-r from-indigo-500/30 via-slate-800 to-rose-500/30">
        <div className="absolute inset-y-0 left-1/2 w-px bg-slate-500/60" />
        <div
          className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-amber-400 shadow-lg transition-[left] duration-150"
          style={{ left: `${markerLeft}%` }}
        />
      </div>
      <p className="mt-1 text-center text-[10px] text-slate-500">
        Kéo dây về phía đội mình càng xa càng tốt.
      </p>
    </div>
  );
};
