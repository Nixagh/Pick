import { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import type { CosmeticRarity, GachaPullItem } from '@banpick/shared';

const RARITY_ORDER: CosmeticRarity[] = ['COMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];

/** Thứ tự độ hiếm tăng dần; món càng quý càng đứng sau. */
export const rarityRank = (rarity: CosmeticRarity): number => RARITY_ORDER.indexOf(rarity);

export const RARITY_GLOW: Record<CosmeticRarity, string> = {
  COMMON: 'rgba(148, 163, 184, 0.45)',
  RARE: 'rgba(56, 189, 248, 0.55)',
  EPIC: 'rgba(167, 139, 250, 0.6)',
  LEGENDARY: 'rgba(251, 191, 36, 0.7)',
  MYTHIC: 'rgba(217, 70, 239, 0.75)',
};

export const sortByRarity = (items: GachaPullItem[]): GachaPullItem[] =>
  [...items].sort(
    (a, b) => rarityRank(a.definition.rarity) - rarityRank(b.definition.rarity),
  );

// Modal gacha nằm ở z-[120] nên bắn confetti vào canvas riêng có z-index cao hơn,
// không dùng canvas toàn cục (đã bị các màn hình khác tạo sẵn ở z-thấp).
let burstCanvas: HTMLCanvasElement | null = null;
const getBurst = () => {
  if (typeof document === 'undefined') return null;
  if (!burstCanvas) {
    burstCanvas = document.createElement('canvas');
    burstCanvas.style.cssText =
      'position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:200';
    document.body.appendChild(burstCanvas);
  }
  return confetti.create(burstCanvas, { resize: true, useWorker: false });
};

/** Chỉ Huyền thoại trở lên mới bắn confetti. */
export const burstForRarity = (rarity: CosmeticRarity): void => {
  const rank = rarityRank(rarity);
  if (rank < 3) return;
  const fire = getBurst();
  if (!fire) return;
  fire({
    particleCount: rarity === 'MYTHIC' ? 180 : 90,
    spread: rarity === 'MYTHIC' ? 110 : 75,
    origin: { y: 0.55 },
    disableForReducedMotion: true,
  });
};

export const usePrefersReducedMotion = (): boolean => {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!query) return;
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
};

const AUTO_SKIP_KEY = 'banpick.gacha.autoSkip';
const SKIP_COUNT_KEY = 'banpick.gacha.skipCount';
const AUTO_SKIP_AFTER = 3;

const readCount = (): number => {
  try {
    return Number(window.localStorage.getItem(SKIP_COUNT_KEY)) || 0;
  } catch {
    return 0;
  }
};

export const readAutoSkip = (): boolean => {
  try {
    return window.localStorage.getItem(AUTO_SKIP_KEY) === '1';
  } catch {
    return false;
  }
};

/** Ghi nhận một lần bấm Bỏ qua; trả về true khi đã đủ ngưỡng để tự bỏ qua luôn. */
export const registerSkip = (): boolean => {
  const next = readCount() + 1;
  try {
    window.localStorage.setItem(SKIP_COUNT_KEY, String(next));
    if (next >= AUTO_SKIP_AFTER) window.localStorage.setItem(AUTO_SKIP_KEY, '1');
  } catch {
    return false;
  }
  return next >= AUTO_SKIP_AFTER;
};

export const resetAutoSkip = (): void => {
  try {
    window.localStorage.removeItem(AUTO_SKIP_KEY);
    window.localStorage.removeItem(SKIP_COUNT_KEY);
  } catch {}
};
