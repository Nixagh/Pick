import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildStopTarget } from '@banpick/shared';
import type { MiniGameControlProps } from './types';

const CHARGE_CYCLE_MS = 2_400;

const clampValue = (value: number) => Math.max(0, Math.min(100, value));

export const StopBarGame: React.FC<MiniGameControlProps> = ({
  game,
  canPlay,
  submitted,
  onProgress,
  onSubmit,
}) => {
  const target = useMemo(() => buildStopTarget(game.seed), [game.seed]);
  const [holding, setHolding] = useState(false);
  const [releasedValue, setReleasedValue] = useState(0);
  const holdingRef = useRef(false);
  const holdStartRef = useRef(0);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (canPlay && !submitted) buttonRef.current?.focus();
  }, [canPlay, submitted]);

  const chargeValue = () => {
    const elapsed = Math.max(0, Date.now() - holdStartRef.current);
    return clampValue((elapsed % CHARGE_CYCLE_MS) / CHARGE_CYCLE_MS * 100);
  };

  const value = holding ? chargeValue() : releasedValue;
  const roundedValue = Math.round(value * 10) / 10;

  useEffect(() => {
    if (!holding) return;
    onProgress(roundedValue);
  }, [holding, roundedValue, onProgress]);

  const start = () => {
    if (!canPlay || submitted || holdingRef.current) return;
    holdingRef.current = true;
    holdStartRef.current = Date.now();
    setHolding(true);
    setReleasedValue(0);
    onProgress(0);
  };

  const release = () => {
    if (!holdingRef.current) return;
    const finalValue = chargeValue();
    holdingRef.current = false;
    setHolding(false);
    setReleasedValue(finalValue);
    onProgress(Math.round(finalValue * 10) / 10);
    if (!canPlay || submitted) return;
    onSubmit({
      score: Math.min(100, Math.round(Math.abs(finalValue - target))),
      value: finalValue,
    });
  };

  const releasedError = submitted
    ? Math.min(100, Math.round(Math.abs(releasedValue - target)))
    : null;

  return (
    <div className="space-y-3">
      <div className="relative h-7 overflow-hidden rounded-full border border-slate-700 bg-slate-900">
        <div
          className="absolute inset-y-0 border-x border-emerald-400/50 bg-emerald-500/20"
          style={{ left: `${Math.max(0, target - 4)}%`, width: '8%' }}
        />
        <div className="absolute inset-y-0 left-1/2 w-px bg-slate-600/60" />
        <div
          className="absolute top-1/2 h-5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
          style={{ left: `${roundedValue}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[10px] text-slate-500">
        <span>Mốc {target}%</span>
        <span className="font-mono font-bold text-white">{roundedValue}%</span>
      </div>
      <button
        ref={buttonRef}
        type="button"
        autoFocus
        disabled={!canPlay || submitted}
        onPointerDown={(event) => {
          event.preventDefault();
          start();
        }}
        onPointerUp={(event) => {
          event.preventDefault();
          release();
        }}
        onPointerLeave={release}
        onPointerCancel={release}
        onKeyDown={(event) => {
          if (event.code !== 'Space' && event.code !== 'Enter') return;
          event.preventDefault();
          if (event.repeat) return;
          start();
        }}
        onKeyUp={(event) => {
          if (event.code !== 'Space' && event.code !== 'Enter') return;
          event.preventDefault();
          release();
        }}
        className={`w-full select-none touch-none rounded-xl border-2 px-3 py-3 text-sm font-black transition ${
          holding
            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
            : 'border-purple-500/50 bg-purple-500/10 text-purple-200 hover:bg-purple-500/20'
        } disabled:opacity-50`}
      >
        {submitted ? 'ĐÃ CHỐT' : holding ? 'THẢ ĐỂ CHỐT' : 'GIỮ ĐỂ NẠP'}
      </button>
      <p className="text-center text-[10px] text-slate-500">
        {releasedError !== null
          ? `Lệch ${releasedError}% so với mốc ${target}%.`
          : 'Giữ chuột hoặc Space, thả khi thanh nằm trong vùng xanh.'}
      </p>
    </div>
  );
};
