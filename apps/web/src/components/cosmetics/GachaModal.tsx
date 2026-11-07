import React, { useCallback, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Coins, Loader2, Sparkles, X } from 'lucide-react';
import type { CosmeticRarity, GachaPullResponse } from '@banpick/shared';
import { useModalA11y } from '../../hooks/useModalA11y';
import { BADGE_RARITY_LABELS, BADGE_RARITY_STYLES } from '../../lib/badgeUi';
import { CosmeticPreview } from './CosmeticPreview';
import {
  useCosmeticCatalog,
  useCosmeticConfig,
  useCosmeticMap,
} from '../../lib/cosmeticCatalog';
import { newId } from '../../lib/browser';
import { useCosmeticInventory } from '../../hooks/useCosmeticInventory';
import { useAuthStore } from '../../store/useAuthStore';
import { pullGacha } from '../../lib/cosmeticApi';
import { notify } from '../../store/useToastStore';
import { playSfx } from '../../lib/sfx';
import {
  readAutoSkip,
  registerSkip,
  resetAutoSkip,
  sortByRarity,
  usePrefersReducedMotion,
} from '../../lib/gachaFx';
import { GachaFlipGrid } from './GachaFlipGrid';
import { GachaReel } from './GachaReel';
import { GachaResultCard } from './GachaResultCard';

interface GachaModalProps {
  open: boolean;
  onClose: () => void;
  onOpenCollection?: () => void;
}

type PullPhase = 'idle' | 'reel' | 'flip' | 'done';

export const GachaModal: React.FC<GachaModalProps> = ({ open, onClose, onOpenCollection }) => {
  const config = useCosmeticConfig();
  const catalog = useCosmeticMap();
  const catalogList = useCosmeticCatalog();
  const reducedMotion = usePrefersReducedMotion();
  const { inventory, setInventory, reload } = useCosmeticInventory();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const [result, setResult] = useState<GachaPullResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState<PullPhase>('idle');
  const [skipRequested, setSkipRequested] = useState(false);
  const [autoSkip, setAutoSkip] = useState(readAutoSkip);
  const [showPool, setShowPool] = useState(false);
  const containerRef = useModalA11y<HTMLDivElement>(onClose, { active: open });

  React.useEffect(() => {
    if (open) {
      setResult(null);
      setPhase('idle');
      setSkipRequested(false);
      void reload();
    }
    // Chỉ reset khi mở modal; reload đổi theo user sau khi nhận token không được xoá kết quả vừa quay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const tokens = inventory?.tokens ?? user?.gachaTokens ?? 0;
  // Hiển thị theo độ hiếm tăng dần: món quý nhất luôn là thẻ cuối.
  const items = useMemo(
    () =>
      sortByRarity(
        (result?.pulls || []).map((pull) => ({
          ...pull,
          definition: catalog.get(pull.definition.id) || pull.definition,
        })),
      ),
    [result, catalog],
  );

  const isTenPull = items.length > 1;
  const isAnimating = phase === 'reel' || phase === 'flip';
  const busy = loading || isAnimating;

  const ownedIds = useMemo(
    () => new Set(inventory?.ownedIds || []),
    [inventory?.ownedIds]
  );

  const handlePull = async (count: 1 | 10) => {
    if (busy) return;
    const cost = count === 10 ? config.gacha.tenPullCost : config.gacha.singleCost;
    if (tokens < cost) {
      notify.error('Bạn không đủ token để quay');
      return;
    }
    setLoading(true);
    try {
      const response = await pullGacha(count, newId());
      setResult(response);
      setSkipRequested(false);
      const animate = !autoSkip && !reducedMotion;
      setPhase(!animate ? 'done' : count === 10 ? 'flip' : 'reel');
      if (animate) playSfx('spin.start');
      if (inventory) {
        setInventory((previous) => {
          if (!previous) return previous;
          const ownedIds = [...previous.ownedIds];
          const ownedByCategory = { ...previous.ownedByCategory };
          for (const pull of response.pulls) {
            if (!pull.isNew) continue;
            const itemId = pull.definition.id;
            if (!ownedIds.includes(itemId)) ownedIds.push(itemId);
            const category = pull.definition.category;
            const current = ownedByCategory[category] || [];
            if (!current.includes(itemId)) ownedByCategory[category] = [...current, itemId];
          }
          return {
            ...previous,
            ownedIds,
            ownedByCategory,
            tokens: response.tokens,
            pity: response.pity,
          };
        });
      } else {
        await reload();
      }
      if (user) setUser({ ...user, gachaTokens: response.tokens });
    } catch (err) {
      notify.error(err instanceof Error ? err.message : 'Không quay được gacha');
    } finally {
      setLoading(false);
    }
  };

  const handleAnimationDone = useCallback(() => {
    setPhase('done');
    setSkipRequested(false);
  }, []);

  const handleSkip = () => {
    playSfx('ui.click');
    setSkipRequested(true);
    if (registerSkip()) setAutoSkip(true);
  };

  const handleEnableAnimation = () => {
    playSfx('ui.click');
    resetAutoSkip();
    setAutoSkip(false);
  };

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm animate-fade-in">
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="gacha-title"
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="gacha-title" className="flex items-center gap-2 text-lg font-black text-white">
              <Sparkles className="h-5 w-5 text-amber-300" />
              Gacha ngoại trang
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Tham gia trận +{config.rewards.participation} · thắng +{config.rewards.win} · bet đúng +
              {config.rewards.betWin} token.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3">
          <span className="flex items-center gap-2 text-sm font-bold text-amber-200">
            <Coins className="h-4 w-4" />
            {tokens} token
          </span>
          <span className="text-[11px] text-slate-400">
            Pity legendary: {inventory?.pity.sinceLegendary ?? 0}/{config.gacha.pity.legendaryAfter}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handlePull(1)}
            className="rounded-xl border border-brand-500/40 bg-brand-500/10 px-4 py-3 text-sm font-bold text-brand-200 transition hover:bg-brand-500/20 disabled:opacity-60"
          >
            Quay 1 lượt
            <span className="mt-0.5 block text-[11px] font-semibold text-slate-400">
              {config.gacha.singleCost} token
            </span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handlePull(10)}
            className="rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/10 px-4 py-3 text-sm font-bold text-fuchsia-200 transition hover:bg-fuchsia-500/20 disabled:opacity-60"
          >
            Quay 10 lượt
            <span className="mt-0.5 block text-[11px] font-semibold text-slate-400">
              {config.gacha.tenPullCost} token
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowPool((value) => !value)}
          className="mt-3 text-[11px] font-bold text-brand-300 hover:text-brand-200"
        >
          {showPool ? 'Ẩn pool & tỉ lệ' : 'Xem pool & tỉ lệ'}
        </button>

        {showPool && (
          <div className="mt-2 space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex flex-wrap gap-1.5">
              {(['MYTHIC', 'LEGENDARY', 'EPIC', 'RARE', 'COMMON'] as CosmeticRarity[]).map(
                (rarity) => (
                  <span
                    key={rarity}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${BADGE_RARITY_STYLES[rarity]}`}
                  >
                    {BADGE_RARITY_LABELS[rarity]} · {config.gacha.rarityWeights[rarity]}%
                  </span>
                )
              )}
            </div>
            {(['MYTHIC', 'LEGENDARY', 'EPIC', 'RARE', 'COMMON'] as CosmeticRarity[]).map(
              (rarity) => {
                const pool = catalogList.filter(
                  (item) => item.rarity === rarity && item.active !== false
                );
                if (pool.length === 0) return null;
                return (
                  <div key={rarity}>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                      {BADGE_RARITY_LABELS[rarity]} · {pool.length} món
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {pool.map((item) => (
                        <span
                          key={item.id}
                          title={`${item.name}${ownedIds.has(item.id) ? ' · đã sở hữu' : ''}`}
                          className={`flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border bg-slate-950/60 ${
                            ownedIds.has(item.id)
                              ? 'border-emerald-500/50'
                              : 'border-slate-800'
                          }`}
                        >
                          <CosmeticPreview item={item} />
                        </span>
                      ))}
                    </div>
                  </div>
                );
              }
            )}
            <p className="text-[10px] text-slate-500">
              Khung xanh là món đã sở hữu (sẽ được hoàn token theo bảng refund). Pity tăng dần
              tỉ lệ Legendary/Mythic.
            </p>
          </div>
        )}

        {loading && (
          <p className="mt-4 flex items-center justify-center gap-2 text-sm text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin" /> Đang quay...
          </p>
        )}

        {items.length > 0 && phase !== 'idle' && (
          <div className="mt-5">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">
              {isAnimating ? 'Đang mở hộp' : 'Kết quả'}
            </p>

            {isTenPull ? (
              <GachaFlipGrid
                key={result?.requestId}
                items={items}
                instant={!isAnimating}
                skip={skipRequested}
                onDone={handleAnimationDone}
              />
            ) : phase === 'reel' ? (
              <GachaReel
                key={result?.requestId}
                item={items[0]}
                pool={catalogList}
                weights={config.gacha.rarityWeights}
                skip={skipRequested}
                onDone={handleAnimationDone}
              />
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {items.map((item, index) => (
                  <GachaResultCard
                    key={`${item.definition.id}-${index}`}
                    item={item}
                    index={index}
                  />
                ))}
              </div>
            )}

            {isAnimating && (
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={handleSkip}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-700 hover:text-white"
                >
                  Bỏ qua hoạt ảnh
                </button>
              </div>
            )}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
          <p className="text-[11px] text-slate-500">
            Trùng sẽ hoàn token theo độ hiếm; 10 lượt bảo đảm ít nhất 1 món Sử thi.
            {autoSkip && (
              <button
                type="button"
                onClick={handleEnableAnimation}
                className="ml-1.5 text-amber-300 underline hover:text-amber-200"
              >
                Bật lại hoạt ảnh
              </button>
            )}
          </p>
          {onOpenCollection && (
            <button
              type="button"
              onClick={onOpenCollection}
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-700"
            >
              Mở tủ đồ
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
