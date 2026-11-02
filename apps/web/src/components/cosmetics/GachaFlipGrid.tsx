import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { GachaPullItem } from '@banpick/shared';
import { playSfx } from '../../lib/sfx';
import { burstForRarity, rarityRank } from '../../lib/gachaFx';
import { GachaResultCard } from './GachaResultCard';

const STEP_MS = 150;
const SETTLE_MS = 700;

interface GachaFlipGridProps {
  /** Đã sắp xếp theo độ hiếm tăng dần nên thẻ quý nhất lật sau cùng. */
  items: GachaPullItem[];
  instant: boolean;
  skip: boolean;
  onDone: () => void;
}

export const GachaFlipGrid: React.FC<GachaFlipGridProps> = ({
  items,
  instant,
  skip,
  onDone,
}) => {
  const [revealed, setRevealed] = useState(instant ? items.length : 0);
  const doneRef = useRef(false);
  const fxFromRef = useRef(instant ? items.length : 0);
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (instant || skip) {
      setRevealed(items.length);
      return;
    }
    const timer = window.setInterval(() => {
      setRevealed((value) => Math.min(items.length, value + 1));
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [instant, skip, items.length]);

  useEffect(() => {
    if (instant || skip) {
      fxFromRef.current = revealed;
      return;
    }
    for (let index = fxFromRef.current; index < revealed; index += 1) {
      const rarity = items[index]?.definition.rarity;
      if (!rarity) continue;
      const rank = rarityRank(rarity);
      if (rank >= 3) {
        playSfx('spin.winner');
        burstForRarity(rarity);
      } else if (rank === 2) playSfx('ui.success');
      else playSfx('ui.click');
    }
    fxFromRef.current = revealed;
  }, [revealed, instant, skip, items]);

  useEffect(() => {
    if (doneRef.current || revealed < items.length) return;
    doneRef.current = true;
    const timer = window.setTimeout(() => onDoneRef.current(), instant || skip ? 0 : SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [revealed, items.length, instant, skip]);

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {items.map((item, index) =>
        index < revealed ? (
          <div key={`${item.definition.id}-${index}`} className="animate-gacha-flip">
            <GachaResultCard item={item} animate={false} />
          </div>
        ) : (
          <div
            key={`${item.definition.id}-${index}-closed`}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/50 p-2.5"
          >
            <div className="relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-lg bg-slate-950/60">
              <Sparkles className="h-5 w-5 text-slate-500" />
              <div className="animate-shine-sweep pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent" />
            </div>
            <div className="h-5 w-4/5 rounded bg-slate-700/60" />
            <div className="h-3 w-1/2 rounded bg-slate-700/50" />
            <div className="h-4 w-12 rounded bg-slate-700/50" />
          </div>
        )
      )}
    </div>
  );
};
