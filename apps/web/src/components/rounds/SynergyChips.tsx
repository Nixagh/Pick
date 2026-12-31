import React from 'react';
import type { RoundStatsSynergy } from '@banpick/shared';
import type { RoundStatsDictResponse } from '../../lib/roundStatsApi';
import { synergyName, UnitImage } from './BoardGrid';

interface Props {
  synergies: RoundStatsSynergy[];
  dict: RoundStatsDictResponse | null;
  compact?: boolean;
  emptyText?: string;
}

/** Dòng tộc & hệ đang kích hoạt của chủ bàn. */
export const SynergyChips: React.FC<Props> = ({
  synergies,
  dict,
  compact = false,
  emptyText = 'Chưa kích hoạt tộc/hệ',
}) => {
  const active = [...synergies]
    .filter((entry) => entry.curLevel > 0)
    .sort((a, b) => b.curLevel - a.curLevel || a.kind.localeCompare(b.kind) || a.id - b.id);
  if (active.length === 0) {
    return <p className="text-[10px] text-slate-600">{emptyText}</p>;
  }
  return (
    <div className={`flex flex-wrap ${compact ? 'gap-1' : 'gap-1.5'}`}>
      {active.map((entry) => {
        const isRace = entry.kind === 'race';
        return (
          <span
            key={entry.key}
            title={synergyName(entry.kind, entry.id, dict)}
            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-bold ${
              compact ? 'text-[9px]' : 'text-[10px]'
            } ${
              isRace
                ? 'border-sky-500/30 bg-sky-500/10 text-sky-200'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            <UnitImage
              name={dict?.synergy[entry.key]?.icon}
              fallbackText={synergyName(entry.kind, entry.id, dict)}
              quality={null}
              className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'}
            />
            <span className="max-w-[110px] truncate">{synergyName(entry.kind, entry.id, dict)}</span>
            <span className="font-mono text-white/80">
              {entry.curLevel}
              {entry.maxLevel > 0 ? `/${entry.maxLevel}` : ''}
            </span>
          </span>
        );
      })}
    </div>
  );
};
