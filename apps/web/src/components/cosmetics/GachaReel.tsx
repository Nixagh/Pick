import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  CosmeticDefinitionView,
  CosmeticRarity,
  GachaPullItem,
} from '@banpick/shared';
import { BADGE_RARITY_STYLES } from '../../lib/badgeUi';
import { resolveCosmeticAssetUrl } from '../../lib/cosmeticApi';
import { playSfx } from '../../lib/sfx';
import { burstForRarity, RARITY_GLOW, rarityRank } from '../../lib/gachaFx';
import { CosmeticPreview } from './CosmeticPreview';

const STRIP_LENGTH = 44;
const TARGET_INDEX = 38;
const GAP = 8;
const PAD = 12;
const DURATION_MS = 5200;
const SETTLE_MS = 850;

interface GachaReelProps {
  item: GachaPullItem;
  pool: CosmeticDefinitionView[];
  weights: Record<CosmeticRarity, number>;
  skip: boolean;
  onDone: () => void;
}

const ReelArt: React.FC<{ def: CosmeticDefinitionView }> = ({ def }) => {
  // CosmeticPreview dùng ảnh lazy: trong dải quay bằng transform, ô chưa "cuộn" tới
  // sẽ không bao giờ được tải nên ở đây tải chủ động.
  if ((def.category === 'FRAME' || def.category === 'ACCESSORY') && def.assetUrl) {
    return (
      <img
        src={resolveCosmeticAssetUrl(def.assetUrl)}
        alt=""
        decoding="async"
        className={def.category === 'FRAME' ? 'h-[86%] w-[86%] object-contain' : 'h-[70%] w-[70%] object-contain'}
      />
    );
  }
  return <CosmeticPreview item={def} />;
};

const buildStrip = (
  target: CosmeticDefinitionView,
  pool: CosmeticDefinitionView[],
  weights: Record<CosmeticRarity, number>
): CosmeticDefinitionView[] => {
  const byRarity = new Map<CosmeticRarity, CosmeticDefinitionView[]>();
  for (const def of pool) {
    if (def.id === target.id) continue;
    const bucket = byRarity.get(def.rarity);
    if (bucket) bucket.push(def);
    else byRarity.set(def.rarity, [def]);
  }
  const rarities = [...byRarity.keys()];
  const total = rarities.reduce((sum, rarity) => sum + Math.max(0, weights[rarity] ?? 1), 0);

  const pickDummy = (): CosmeticDefinitionView => {
    if (rarities.length === 0 || total <= 0) return target;
    let roll = Math.random() * total;
    let chosen = rarities[0];
    for (const rarity of rarities) {
      roll -= Math.max(0, weights[rarity] ?? 1);
      if (roll <= 0) {
        chosen = rarity;
        break;
      }
    }
    const bucket = byRarity.get(chosen) ?? pool;
    return bucket[Math.floor(Math.random() * bucket.length)] ?? target;
  };

  return Array.from({ length: STRIP_LENGTH }, (_, index) =>
    index === TARGET_INDEX ? target : pickDummy()
  );
};

export const GachaReel: React.FC<GachaReelProps> = ({ item, pool, weights, skip, onDone }) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  // Mặc định chỉ cần chốt lượt quay; hiệu ứng dưới đây ghi đè bằng bản dừng hẳn dải quay.
  const finishRef = useRef<() => void>(() => onDoneRef.current());
  const [size, setSize] = useState({ width: 0, cell: 96 });
  const [landed, setLanded] = useState(false);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (skip) finishRef.current();
  }, [skip]);

  // Dải ô chỉ dựng một lần cho mỗi lượt quay: mount lại theo requestId nên dữ liệu
  // không đổi giữa chừng, kể cả khi catalogue được admin sửa và store refresh.
  const [strip] = useState(() => buildStrip(item.definition, pool, weights));

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => {
      const width = frame.getBoundingClientRect().width;
      const cell = width < 380 ? 68 : width < 520 ? 84 : 96;
      setSize({ width, cell });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    const stripEl = stripRef.current;
    if (!stripEl || size.width === 0) return;

    const stride = size.cell + GAP;
    const targetCenter = PAD + TARGET_INDEX * stride + size.cell / 2;
    // Dừng lệch tâm một chút như mở hộp thật, vẫn đủ gần để ô thắng nằm dưới marker.
    const maxOffset = Math.max(
      0,
      targetCenter - size.width / 2 + (Math.random() - 0.5) * size.cell * 0.45
    );

    let raf = 0;
    let settleTimer = 0;
    let startedAt = 0;
    let previousOffset = 0;
    let previousCell = -1;
    let finished = false;

    const place = (offset: number) => {
      stripEl.style.transform = `translate3d(${-offset}px, 0, 0)`;
    };

    const finish = (withFx: boolean) => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      if (!withFx) {
        onDoneRef.current();
        return;
      }
      place(maxOffset);
      stripEl.style.filter = '';
      playSfx('spin.lock');
      if (rarityRank(item.definition.rarity) >= 3) {
        playSfx('spin.winner');
        burstForRarity(item.definition.rarity);
      }
      setLanded(true);
      settleTimer = window.setTimeout(() => onDoneRef.current(), SETTLE_MS);
    };

    finishRef.current = () => finish(false);
    if (skip) {
      finish(false);
      return;
    }

    const step = (now: number) => {
      if (!startedAt) startedAt = now;
      const progress = Math.min(1, (now - startedAt) / DURATION_MS);
      const offset = maxOffset * (1 - (1 - progress) ** 4);
      place(offset);

      const speed = offset - previousOffset;
      stripEl.style.filter =
        speed > stride * 0.3 ? `blur(${Math.min(2.4, speed / stride)}px)` : '';
      previousOffset = offset;

      const cellIndex = Math.floor((offset + size.width / 2) / stride);
      if (cellIndex !== previousCell) {
        previousCell = cellIndex;
        playSfx('ui.click');
      }

      if (progress < 1) raf = requestAnimationFrame(step);
      else finish(true);
    };

    raf = requestAnimationFrame(step);
    // Tab ẩn hoặc máy yếu thì rAF có thể bị treo hẳn: watchdog đồng hồ thật vẫn chốt kết quả.
    const watchdog = window.setTimeout(() => finish(true), DURATION_MS + 500);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(watchdog);
      window.clearTimeout(settleTimer);
    };
    // Bỏ qua khi quay lại ô khác: component được mount lại theo requestId của lượt quay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, item.definition.id]);

  const glow = RARITY_GLOW[item.definition.rarity];

  return (
    <div className="relative">
      <div
        ref={frameRef}
        className="relative overflow-hidden rounded-xl border border-slate-700 bg-slate-950/70 py-3"
      >
        <div
          ref={stripRef}
          className="flex gap-2 will-change-transform"
          style={{ paddingLeft: PAD }}
        >
          {strip.map((def, index) => (
            <div
              key={`${def.id}-${index}`}
              className={`flex shrink-0 items-center justify-center rounded-lg border ${
                BADGE_RARITY_STYLES[def.rarity]
              }`}
              style={{ width: size.cell, height: size.cell }}
            >
              <ReelArt def={def} />
            </div>
          ))}
        </div>

        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-amber-300/80" />
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div
            className={`rounded-xl border-2 ${landed ? 'animate-gacha-land' : ''}`}
            style={{
              width: size.cell + 6,
              height: size.cell + 6,
              borderColor: landed ? glow : 'rgba(148, 163, 184, 0.25)',
              boxShadow: landed ? `0 0 24px 6px ${glow}` : 'none',
              transition: 'border-color 200ms ease, box-shadow 200ms ease',
            }}
          />
        </div>
        <div className="pointer-events-none absolute inset-y-0 left-0 w-14 bg-gradient-to-r from-slate-950/90 to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-14 bg-gradient-to-l from-slate-950/90 to-transparent" />
      </div>
    </div>
  );
};
