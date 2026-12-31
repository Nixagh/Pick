import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatDamage, type RoundStatsRound } from '../../lib/roundStatsApi';

interface Props {
  rounds: RoundStatsRound[];
  highlightRound?: number;
  onRoundSelect?: (round: number) => void;
}

interface HoverState {
  index: number;
  left: number;
  top: number;
}

const WIDTH = 360;
const HEIGHT = 96;
const PADDING = 6;

/**
 * Biểu đồ luỹ tiến sát thương gây ra / hứng theo round, vẽ SVG thuần không thư viện.
 * SVG kéo full chiều ngang (preserveAspectRatio="none") nên tỉ lệ chuột ↔ round chính xác ở mọi
 * khổ màn hình; nét vẽ dùng non-scaling-stroke và điểm đánh dấu là lớp HTML đặt theo phần trăm.
 */
export const DpsCumulativeChart: React.FC<Props> = ({ rounds, highlightRound, onRoundSelect }) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<HoverState | null>(null);
  const data = useMemo(() => {
    let dealt = 0;
    let taken = 0;
    return [...rounds]
      .sort((a, b) => a.round - b.round)
      .map((row) => {
        dealt += row.dealt;
        taken += row.taken;
        return {
          round: row.round,
          dealt,
          taken,
          roundDealt: row.dealt,
          roundTaken: row.taken,
        };
      });
  }, [rounds]);

  const maxValue = Math.max(1, ...data.map((point) => Math.max(point.dealt, point.taken)));
  const innerWidth = WIDTH - PADDING * 2;
  /** Toạ độ viewBox của một cột round (nét vẽ và lớp HTML phải dùng chung công thức này). */
  const viewBoxX = (index: number): number =>
    PADDING + (data.length > 1 ? (index / (data.length - 1)) * innerWidth : innerWidth / 2);
  const xPct = (index: number): number => (viewBoxX(index) / WIDTH) * 100;
  const yPct = (value: number): number =>
    ((HEIGHT - PADDING - (value / maxValue) * (HEIGHT - PADDING * 2)) / HEIGHT) * 100;
  const path = (key: 'dealt' | 'taken'): string =>
    data
      .map((point, index) => {
        const y = HEIGHT - PADDING - (point[key] / maxValue) * (HEIGHT - PADDING * 2);
        return `${index === 0 ? 'M' : 'L'}${viewBoxX(index).toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const pointFromEvent = (clientX: number): HoverState | null => {
    const box = boxRef.current;
    if (!box) return null;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0) return null;
    // Đổi ngược đúng công thức viewBoxX vì SVG bị kéo giãn theo phương ngang.
    const viewBoxValue = ((clientX - rect.left) / rect.width) * WIDTH;
    const ratio = (viewBoxValue - PADDING) / innerWidth;
    const index = Math.min(data.length - 1, Math.max(0, Math.round(ratio * (data.length - 1))));
    const point = data[index];
    const topValue = Math.max(point.dealt, point.taken);
    return {
      index,
      left: rect.left + (xPct(index) / 100) * rect.width,
      top: Math.max(96, rect.top + (yPct(topValue) / 100) * rect.height - 8),
    };
  };

  if (data.length < 2) return null;
  const activeIndex = hover?.index ?? (highlightRound ? data.findIndex((point) => point.round === highlightRound) : -1);
  const active = activeIndex >= 0 ? data[activeIndex] : null;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5">
      <div className="mb-1 flex items-center justify-between text-[10px] text-slate-500">
        <span className="font-bold uppercase tracking-wider">
          Sát thương luỹ tiến
          {active && <span className="ml-1.5 font-mono text-sky-300">round {active.round}</span>}
        </span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="h-1.5 w-3 rounded-full bg-amber-400" /> Gây ra
          </span>
          <span className="flex items-center gap-1">
            <span className="h-1.5 w-3 rounded-full bg-rose-400" /> Hứng
          </span>
        </span>
      </div>
      <div
        ref={boxRef}
        className="relative h-24 w-full"
        onMouseMove={(event) => {
          const next = pointFromEvent(event.clientX);
          if (next) setHover(next);
        }}
        onMouseLeave={() => setHover(null)}
        onClick={(event) => {
          const next = pointFromEvent(event.clientX);
          if (next && onRoundSelect) onRoundSelect(data[next.index].round);
        }}
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          className="block h-full w-full"
          role="img"
          aria-label="Biểu đồ sát thương luỹ tiến theo round"
        >
          <path
            d={path('taken')}
            fill="none"
            stroke="#fb7185"
            strokeWidth="1.8"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={path('dealt')}
            fill="none"
            stroke="#fbbf24"
            strokeWidth="1.8"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {activeIndex >= 0 && (
          <>
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 w-px ${hover ? 'bg-sky-400' : 'bg-sky-400/70'}`}
              style={{ left: `${xPct(activeIndex)}%` }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-950 bg-amber-400"
              style={{ left: `${xPct(activeIndex)}%`, top: `${yPct(data[activeIndex].dealt)}%` }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-950 bg-rose-400"
              style={{ left: `${xPct(activeIndex)}%`, top: `${yPct(data[activeIndex].taken)}%` }}
            />
          </>
        )}
      </div>
      {hover && active &&
        createPortal(
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-[140] w-52 -translate-x-1/2 -translate-y-full rounded-xl border border-slate-700 bg-slate-950/95 p-2.5 text-[10px] shadow-2xl shadow-black/60 backdrop-blur-sm"
            style={{ left: hover.left, top: hover.top }}
          >
            <p className="font-mono text-[11px] font-black text-white">Round {active.round}</p>
            <ul className="mt-1 space-y-0.5">
              <li className="flex justify-between gap-2">
                <span className="text-amber-300">Gây ra round này</span>
                <span className="font-mono font-bold text-slate-100">{formatDamage(active.roundDealt)}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span className="text-rose-300">Hứng round này</span>
                <span className="font-mono font-bold text-slate-100">{formatDamage(active.roundTaken)}</span>
              </li>
              <li className="mt-1 flex justify-between gap-2 border-t border-slate-800 pt-1">
                <span className="text-slate-500">Luỹ tiến gây</span>
                <span className="font-mono font-bold text-amber-200">{formatDamage(active.dealt)}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span className="text-slate-500">Luỹ tiến hứng</span>
                <span className="font-mono font-bold text-rose-200">{formatDamage(active.taken)}</span>
              </li>
            </ul>
          </div>,
          document.body,
        )}
      <div className="mt-0.5 flex justify-between text-[9px] text-slate-600">
        <span>Round {data[0].round}</span>
        <span>{onRoundSelect ? 'hover để xem, bấm để mở round' : 'hover để xem số liệu'}</span>
        <span>Round {data[data.length - 1].round}</span>
      </div>
    </div>
  );
};
