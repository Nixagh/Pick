import React from 'react';
import type { GachaPullItem } from '@banpick/shared';
import { BADGE_RARITY_LABELS, BADGE_RARITY_STYLES } from '../../lib/badgeUi';
import { CosmeticPreview } from './CosmeticPreview';

interface GachaResultCardProps {
  item: GachaPullItem;
  index?: number;
  /** Lưới lật thẻ đã tự animate khi mở nên thẻ con không chạy pop-in nữa. */
  animate?: boolean;
  className?: string;
}

export const GachaResultCard: React.FC<GachaResultCardProps> = ({
  item,
  index = 0,
  animate = true,
  className = '',
}) => (
  <div
    className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 ${
      animate ? 'animate-pop-in' : ''
    } ${BADGE_RARITY_STYLES[item.definition.rarity]} ${className}`}
    style={animate ? { animationDelay: `${Math.min(index * 50, 350)}ms` } : undefined}
  >
    <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-slate-950/60">
      <CosmeticPreview item={item.definition} />
    </div>
    <span className="line-clamp-2 text-center text-[10px] font-bold leading-tight text-white">
      {item.definition.name}
    </span>
    <span className="text-[9px] font-semibold uppercase tracking-wide">
      {BADGE_RARITY_LABELS[item.definition.rarity]}
    </span>
    {item.isNew ? (
      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
        MỚI
      </span>
    ) : (
      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-300">
        Trùng +{item.refund}
      </span>
    )}
  </div>
);
