import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ROUND_STATS_EQUIP_SLOTS, roundStatsQualityIndex } from '@banpick/shared';
import {
  qualityTone,
  roundStatsAssetUrl,
  type RoundStatsBoardUnit,
  type RoundStatsDictResponse,
} from '../../lib/roundStatsApi';

interface UnitImageProps {
  /** Ảnh chính (vd card tướng); nếu thiếu/lỗi sẽ thử ảnh fallback rồi mới tới chữ cái đầu. */
  name?: string | null;
  fallbackName?: string | null;
  fallbackText: string;
  quality: unknown;
  className?: string;
}

/** Ảnh quân/trang bị/tộc hệ có fallback nhiều tầng khi upstream 404 (card tướng thiếu → icon face). */
export const UnitImage: React.FC<UnitImageProps> = ({
  name,
  fallbackName,
  fallbackText,
  quality,
  className = '',
}) => {
  const candidates = [name, fallbackName].filter(
    (value, index, list): value is string => !!value && list.indexOf(value) === index,
  );
  const [stage, setStage] = useState(0);
  useEffect(() => setStage(0), [name, fallbackName]);

  const tone = qualityTone(quality);
  const current = candidates[stage];
  const url = current ? roundStatsAssetUrl(current, 'zzq') : null;
  const index = roundStatsQualityIndex(quality);
  if (url) {
    return (
      <img
        src={url}
        alt=""
        aria-hidden="true"
        loading="lazy"
        onError={() => setStage((value) => value + 1)}
        className={`object-contain ${className}`}
      />
    );
  }
  return (
    <span
      className={`flex items-center justify-center rounded font-black uppercase ${tone.bg} ${tone.text} ${className}`}
      style={{ fontSize: `${Math.max(9, 10 + index * 2)}px` }}
      aria-hidden="true"
    >
      {(fallbackText || '#').slice(0, 1)}
    </span>
  );
};

export const championOf = (
  chessId: number,
  dict: RoundStatsDictResponse | null,
): RoundStatsDictResponse['champions'][string] | undefined => dict?.champions[String(chessId)];

/** Tên hiển thị của quân; luôn có giá trị dù catalog thiếu id. */
export const championName = (chessId: number, dict: RoundStatsDictResponse | null): string =>
  championOf(chessId, dict)?.name || `Quân #${chessId}`;

export const synergyName = (
  kind: 'race' | 'career',
  id: number,
  dict: RoundStatsDictResponse | null,
): string => dict?.synergy[`${kind}:${id}`]?.name || `${kind === 'race' ? 'Tộc' : 'Hệ'} #${id}`;

export const BOARD_COLS = 8;
export const BOARD_ROWS = 4;

interface TooltipState {
  unit: RoundStatsBoardUnit;
  left: number;
  top: number;
  above: boolean;
}

const UnitTooltip: React.FC<{ state: TooltipState; dict: RoundStatsDictResponse | null }> = ({ state, dict }) => {
  const { unit } = state;
  const champ = championOf(unit.chessId, dict);
  const tone = qualityTone(champ?.quality);
  const slots = Array.from({ length: ROUND_STATS_EQUIP_SLOTS }, (_, index) => {
    const equipId = unit.equipIds[index];
    if (!equipId) return null;
    const equip = dict?.equipment[String(equipId)];
    return { equipId, equip };
  });
  const tags = [
    ...(champ?.races || []).map((id) => ({ kind: 'race' as const, id, name: synergyName('race', id, dict) })),
    ...(champ?.careers || []).map((id) => ({ kind: 'career' as const, id, name: synergyName('career', id, dict) })),
  ];

  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-[140] w-72 rounded-xl border border-slate-700 bg-slate-950/95 p-3 shadow-2xl shadow-black/60 backdrop-blur-sm"
      style={{
        left: state.left,
        top: state.top,
        transform: state.above ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
      }}
    >
      <div className="flex items-start gap-2.5">
        <span className={`flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border ${tone.border} ${tone.bg}`}>
          <UnitImage
            name={champ?.card}
            fallbackName={champ?.icon}
            fallbackText={champ?.name || String(unit.chessId)}
            quality={champ?.quality}
            className="h-full w-full p-0.5"
          />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate text-sm font-black text-white">{champ?.name || `Quân #${unit.chessId}`}</p>
            <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase ${tone.border} ${tone.bg} ${tone.text}`}>
              {tone.label}
            </span>
          </div>
          <p className="mt-0.5 text-[10px] font-bold text-amber-300">
            {unit.star > 0 && <span>{'★'.repeat(unit.star)} </span>}
            {typeof champ?.cost === 'number' ? `${champ.cost} vàng` : ''}
          </p>
          {tags.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {tags.map((tag) => (
                <span
                  key={`${tag.kind}:${tag.id}`}
                  className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${
                    tag.kind === 'race'
                      ? 'border-sky-500/30 bg-sky-500/10 text-sky-200'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  }`}
                >
                  <UnitImage
                    name={dict?.synergy[`${tag.kind}:${tag.id}`]?.icon}
                    fallbackText={tag.name}
                    quality={null}
                    className="h-3 w-3"
                  />
                  {tag.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="mt-2 space-y-1 border-t border-slate-800 pt-2">
        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
          Trang bị ({unit.equipIds.length}/{ROUND_STATS_EQUIP_SLOTS})
        </p>
        <ul className="grid grid-cols-2 gap-x-2 gap-y-1">
          {slots.map((slot, index) => {
            if (!slot) {
              return (
                <li key={`empty-${index}`} className="flex items-center gap-1.5 text-[10px] text-slate-600">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-dashed border-slate-800 text-[8px]">
                    –
                  </span>
                  Trống
                </li>
              );
            }
            const equipTone = qualityTone(slot.equip?.quality);
            return (
              <li
                key={`${slot.equipId}-${index}`}
                className={`flex min-w-0 items-center gap-1.5 rounded border px-1 py-0.5 text-[10px] text-slate-200 ${equipTone.border} ${equipTone.bg}`}
              >
                <UnitImage
                  name={slot.equip?.icon}
                  fallbackText={slot.equip?.name || String(slot.equipId)}
                  quality={slot.equip?.quality}
                  className="h-5 w-5 shrink-0"
                />
                <span className="truncate">{slot.equip?.name || `Trang bị #${slot.equipId}`}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>,
    document.body,
  );
};

interface BoardGridProps {
  units: RoundStatsBoardUnit[];
  dict: RoundStatsDictResponse | null;
  compact?: boolean;
  emptyText?: string;
}

/**
 * Lưới đội hình luôn đủ 8 cột × 4 dãy, xếp theo toạ độ thật với trục y lật ngược
 * (y = 0 ở dãy dưới cùng, y = 3 ở dãy trên) giống bàn trong game; proto3 bỏ field 0
 * nên quân ở y = 0 phải suy ra từ field vắng mặt. Mouse hover mở bảng thông tin lớn.
 */
export const BoardGrid: React.FC<BoardGridProps> = ({ units, dict, compact = false, emptyText = 'Không có quân' }) => {
  const [tip, setTip] = useState<TooltipState | null>(null);

  if (units.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/50 px-2 py-3 text-center text-[10px] text-slate-500">
        {emptyText}
      </div>
    );
  }

  const cols = Math.max(BOARD_COLS, ...units.map((unit) => unit.x + 1));
  const rows = Math.max(BOARD_ROWS, ...units.map((unit) => unit.y + 1));
  const grid: Array<Array<RoundStatsBoardUnit | null>> = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => null)
  );
  for (const unit of units) {
    const col = Math.min(cols - 1, Math.max(0, unit.x));
    const row = Math.min(rows - 1, Math.max(0, unit.y));
    if (!grid[row][col]) grid[row][col] = unit;
  }

  const showTip = (unit: RoundStatsBoardUnit, element: HTMLElement): void => {
    const rect = element.getBoundingClientRect();
    const left = Math.min(Math.max(156, rect.left + rect.width / 2), window.innerWidth - 156);
    const above = rect.top > 300;
    setTip({
      unit,
      left,
      top: above ? rect.top - 8 : rect.bottom + 8,
      above,
    });
  };

  // y = rows-1 ở trên cùng, giảm dần về y = 0 ở dưới cùng.
  const displayRows = grid.slice().reverse();

  return (
    <>
      <div
        className={`grid w-full ${compact ? 'gap-0.5' : 'gap-1'}`}
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {displayRows.map((row, displayRowIndex) =>
          row.map((unit, colIndex) => {
            if (!unit) {
              return (
                <div
                  key={`${displayRowIndex}-${colIndex}`}
                  className={`aspect-square rounded-md border border-slate-900/80 bg-slate-950/40 ${compact ? 'min-h-[18px]' : 'min-h-[26px]'}`}
                  aria-hidden="true"
                />
              );
            }
            const champ = championOf(unit.chessId, dict);
            const tone = qualityTone(champ?.quality);
            return (
              <button
                key={`${displayRowIndex}-${colIndex}`}
                type="button"
                aria-label={`${champ?.name || `Quân #${unit.chessId}`} ${'★'.repeat(unit.star)}`}
                onMouseEnter={(event) => showTip(unit, event.currentTarget)}
                onMouseLeave={() => setTip(null)}
                onFocus={(event) => showTip(unit, event.currentTarget)}
                onBlur={() => setTip(null)}
                className={`relative flex aspect-square items-center justify-center rounded-md border ${tone.border} ${tone.bg} ${compact ? 'min-h-[18px]' : 'min-h-[26px]'} transition-colors hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50`}
              >
                <UnitImage
                  name={champ?.card}
                  fallbackName={champ?.icon}
                  fallbackText={champ?.name || String(unit.chessId)}
                  quality={champ?.quality}
                  className={compact ? 'h-full w-full p-0.5' : 'h-full w-full p-1'}
                />
                {unit.star > 0 && (
                  <span
                    className={`absolute -bottom-0.5 left-1/2 -translate-x-1/2 rounded bg-slate-950/85 px-0.5 font-bold leading-none text-amber-300 ${
                      compact ? 'text-[6px]' : 'text-[8px]'
                    }`}
                  >
                    {'★'.repeat(unit.star)}
                  </span>
                )}
                {unit.equipIds.length > 0 && (
                  <span className="absolute right-0.5 top-0.5 flex gap-[1px]">
                    {unit.equipIds.slice(0, 3).map((equipId, index) => (
                      <span
                        key={`${equipId}-${index}`}
                        className={`h-1 w-1 rounded-full ${qualityTone(dict?.equipment[String(equipId)]?.quality).pip}`}
                      />
                    ))}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
      {tip && <UnitTooltip state={tip} dict={dict} />}
    </>
  );
};
