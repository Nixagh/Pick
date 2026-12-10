import React, { useState } from 'react';
import { ChevronRight, GripVertical } from 'lucide-react';
import { CALC_STEP_LABELS, CalcStep } from '@banpick/shared';

/**
 * Chip thứ tự bước tính — kéo trái→phải để đổi thứ tự trích tiền, bấm chip Bet để đổi trong T ⇄ cộng ngoài T.
 * Phím mũi trái/phải cũng dời chip nên bàn phím không bị loại khỏi luồng chỉnh.
 */
export const CalcStepChips: React.FC<{
  steps: CalcStep[];
  betInPot: boolean;
  onChange: (steps: CalcStep[], betInPot: boolean) => void;
}> = ({ steps, betInPot, onChange }) => {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const move = (from: number, to: number): void => {
    if (!Number.isInteger(from) || to < 0 || to >= steps.length || from === to) return;
    const next = [...steps];
    const [picked] = next.splice(from, 1);
    next.splice(to, 0, picked);
    onChange(next, betInPot);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {steps.map((step, index) => (
        <React.Fragment key={step}>
          {index > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-600" />}
          <button
            type="button"
            draggable
            onDragStart={(event) => {
              setDragging(index);
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', String(index));
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(index);
            }}
            onDragLeave={() => setOver((prev) => (prev === index ? null : prev))}
            onDrop={(event) => {
              event.preventDefault();
              move(Number(event.dataTransfer.getData('text/plain')), index);
              setDragging(null);
              setOver(null);
            }}
            onDragEnd={() => {
              setDragging(null);
              setOver(null);
            }}
            onClick={() => step === 'BET' && onChange(steps, !betInPot)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') {
                event.preventDefault();
                move(index, index - 1);
              } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                move(index, index + 1);
              }
            }}
            title={
              step === 'BET'
                ? 'Kéo để đổi thứ tự · bấm để đổi bet trong T ⇄ cộng ngoài T'
                : 'Kéo hoặc dùng phím mũi tên để đổi thứ tự bước tính'
            }
            className={`flex select-none items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-grab active:cursor-grabbing ${
              step === 'BET' && !betInPot
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                : 'border-slate-700 bg-slate-950 text-slate-200'
            } ${dragging === index ? 'opacity-50' : ''} ${
              over === index && dragging !== null && dragging !== index ? 'ring-1 ring-brand-400' : ''
            }`}
          >
            <GripVertical className="h-3.5 w-3.5 text-slate-600" />
            <span className="text-slate-500">{index + 1}.</span>
            {CALC_STEP_LABELS[step]}
            {step === 'BET' && (
              <span className="rounded bg-slate-900 px-1 text-[10px] text-slate-400">
                {betInPot ? 'trong T' : 'ngoài T'}
              </span>
            )}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
};
