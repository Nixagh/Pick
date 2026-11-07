import React, { useEffect, useMemo, useState } from 'react';
import {
  COSMETIC_CATEGORY_LABELS,
  DEFAULT_COSMETIC_ITEM_BY_CATEGORY,
  NAMEPLATE_PRESETS,
  NAME_COLOR_PRESETS,
  NAME_FONT_PRESETS,
  type CosmeticCategory,
  type CosmeticDefinitionView,
  type PlayerCosmetics,
} from '@banpick/shared';
import { Coins, Loader2, Lock, Sparkles } from 'lucide-react';
import { useCosmeticInventory } from '../../hooks/useCosmeticInventory';
import { useCosmeticMap } from '../../lib/cosmeticCatalog';
import { useAuthStore } from '../../store/useAuthStore';
import { useRoomStore } from '../../store/useRoomStore';
import { socket } from '../../socket';
import { equipCosmetic } from '../../lib/cosmeticApi';
import { notify } from '../../store/useToastStore';
import { BADGE_RARITY_LABELS, BADGE_RARITY_STYLES } from '../../lib/badgeUi';
import { PlayerAvatar } from '../PlayerAvatar';
import { PlayerName } from '../PlayerName';
import { CosmeticPreview } from './CosmeticPreview';
import { CosmeticTryOnModal } from './CosmeticTryOnModal';
import { CosmeticHistoryModal } from './CosmeticHistoryModal';
import { GachaModal } from './GachaModal';

const CATEGORY_ORDER: CosmeticCategory[] = [
  'FRAME',
  'ACCESSORY',
  'NAMEPLATE',
  'NAME_COLOR',
  'NAME_FONT',
];

const PAGE_SIZE = 24;

const SLOT_BY_CATEGORY: Record<CosmeticCategory, string> = {
  FRAME: 'frame',
  ACCESSORY: 'accessory',
  NAMEPLATE: 'nameplate',
  NAME_COLOR: 'nameColor',
  NAME_FONT: 'nameFont',
};

const EQUIPPED_KEY_BY_CATEGORY: Record<CosmeticCategory, keyof PlayerCosmetics> = {
  FRAME: 'frameId',
  ACCESSORY: 'accessoryId',
  NAMEPLATE: 'nameplateId',
  NAME_COLOR: 'nameColorId',
  NAME_FONT: 'nameFontId',
};

const freePresetsFor = (category: CosmeticCategory): CosmeticDefinitionView[] => {
  if (category === 'NAMEPLATE') {
    return NAMEPLATE_PRESETS.filter((preset) => preset.rarity === 'FREE').map((preset) => ({
      id: preset.key,
      name: preset.name,
      category,
      rarity: 'COMMON',
      styleKey: preset.key,
      active: true,
      sortOrder: -1,
    }));
  }
  if (category === 'NAME_COLOR') {
    return NAME_COLOR_PRESETS.filter((preset) => preset.rarity === 'FREE').map((preset) => ({
      id: preset.key,
      name: preset.name,
      category,
      rarity: 'COMMON',
      styleKey: preset.key,
      active: true,
      sortOrder: -1,
    }));
  }
  if (category === 'NAME_FONT') {
    return NAME_FONT_PRESETS.filter((preset) => preset.rarity === 'FREE').map((preset) => ({
      id: preset.key,
      name: preset.name,
      category,
      rarity: 'COMMON',
      styleKey: preset.key,
      active: true,
      sortOrder: -1,
    }));
  }
  return [];
};

interface ItemCardProps {
  item: CosmeticDefinitionView;
  owned: boolean;
  equipped: boolean;
  free?: boolean;
  busy: boolean;
  onEquip: () => void;
  onTry: () => void;
}

const ItemCard: React.FC<ItemCardProps> = ({
  item,
  owned,
  equipped,
  free,
  busy,
  onEquip,
  onTry,
}) => (
  <div className="relative">
    <button
      type="button"
      disabled={busy || (!owned && !free)}
      onClick={onEquip}
      title={owned || free ? `Trang bị ${item.name}` : 'Chưa sở hữu'}
      className={`relative flex w-full flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition ${
        equipped
          ? 'border-emerald-400 bg-emerald-500/10 ring-1 ring-emerald-400/40'
          : owned || free
            ? `${BADGE_RARITY_STYLES[item.rarity]} hover:bg-slate-800/80`
            : 'border-slate-800 bg-slate-950/50 opacity-60'
      } ${busy ? 'cursor-wait' : ''}`}
    >
      <div className="relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-lg bg-slate-950/60">
        <CosmeticPreview item={item} className={!owned && !free ? 'opacity-60' : ''} />
        {!owned && !free && (
          <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-slate-950/85 text-slate-300 shadow">
            <Lock className="h-3 w-3" />
          </span>
        )}
      </div>
      <span className="line-clamp-2 text-[10px] font-bold leading-tight text-white">{item.name}</span>
      <span className="text-[9px] font-semibold uppercase tracking-wide">
        {free ? 'Miễn phí' : BADGE_RARITY_LABELS[item.rarity]}
      </span>
      {equipped && (
        <span className="absolute right-1 top-1 rounded bg-emerald-400 px-1 text-[8px] font-black text-slate-950">
          ĐANG DÙNG
        </span>
      )}
    </button>
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onTry();
      }}
      title={`Thử ${item.name}`}
      className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full border border-slate-600 bg-slate-900 px-2 py-0.5 text-[9px] font-bold text-slate-300 transition-colors hover:border-brand-500/60 hover:text-white"
    >
      Thử
    </button>
  </div>
);

export const CosmeticCollectionSection: React.FC = () => {
  const { inventory, setInventory, loading, error, reload } = useCosmeticInventory();
  const catalog = useCosmeticMap();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const roomCode = useRoomStore((state) => state.roomState?.code);
  const [category, setCategory] = useState<CosmeticCategory>('FRAME');
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [gachaOpen, setGachaOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [tryItem, setTryItem] = useState<{
    item: CosmeticDefinitionView;
    owned: boolean;
    free: boolean;
  } | null>(null);
  const [page, setPage] = useState(1);

  const equipped = inventory?.equipped || user?.cosmetics || {};

  const items = useMemo(() => {
    const ownedIds = new Set(
      inventory?.ownedByCategory?.[category] ||
        (inventory?.ownedIds || []).filter((id) => catalog.get(id)?.category === category),
    );
    const free = freePresetsFor(category);
    const freeIds = new Set(free.map((item) => item.id));
    const owned = [...catalog.values()].filter(
      (item) => item.category === category && ownedIds.has(item.id),
    );
    if (ownedOnly) return owned;
    const locked = [...catalog.values()].filter(
      (item) =>
        item.category === category &&
        item.active &&
        !ownedIds.has(item.id) &&
        !freeIds.has(item.id),
    );
    return [...free, ...owned, ...locked].sort((a, b) => a.sortOrder - b.sortOrder);
  }, [catalog, category, inventory?.ownedIds, inventory?.ownedByCategory, ownedOnly]);

  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const visibleItems = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [category, ownedOnly]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const handleEquip = async (item: CosmeticDefinitionView, free: boolean) => {
    if (!inventory) return;
    setBusyId(item.id);
    try {
      await equipCosmetic(
        SLOT_BY_CATEGORY[category] as 'frame' | 'accessory' | 'nameplate' | 'nameColor' | 'nameFont',
        item.id,
      );
      const nextEquipped = { ...equipped, [EQUIPPED_KEY_BY_CATEGORY[category]]: item.id };
      setInventory({ ...inventory, equipped: nextEquipped });
      if (user) setUser({ ...user, cosmetics: nextEquipped });
      if (roomCode) {
        socket.emit('SYNC_ROOM_COSMETICS', { roomCode }, () => undefined);
      }
      void free;
    } catch (err) {
      notify.error(err instanceof Error ? err.message : 'Không trang bị được vật phẩm');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnequip = async () => {
    if (!inventory) return;
    const slot = SLOT_BY_CATEGORY[category] as 'frame' | 'accessory' | 'nameplate' | 'nameColor' | 'nameFont';
    const defaultId = DEFAULT_COSMETIC_ITEM_BY_CATEGORY[category] ?? null;
    setBusyId('__unequip__');
    try {
      await equipCosmetic(slot, defaultId);
      const next = { ...equipped };
      delete next[EQUIPPED_KEY_BY_CATEGORY[category]];
      if (defaultId) next[EQUIPPED_KEY_BY_CATEGORY[category]] = defaultId;
      setInventory({ ...inventory, equipped: next });
      if (user) setUser({ ...user, cosmetics: next });
      if (roomCode) socket.emit('SYNC_ROOM_COSMETICS', { roomCode }, () => undefined);
    } catch (err) {
      notify.error(err instanceof Error ? err.message : 'Không bỏ trang bị được');
    } finally {
      setBusyId(null);
    }
  };

  if (!user) return null;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            <Sparkles className="h-4 w-4 text-fuchsia-300" />
            Bộ sưu tập của tôi
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Trang bị khung avatar, vật phẩm sau tên, nameplate, màu và font chữ. Hiển thị ở mọi màn.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-200">
            <Coins className="h-3.5 w-3.5" />
            {inventory?.tokens ?? user.gachaTokens ?? 0} token
          </span>
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            Lịch sử
          </button>
          <button
            type="button"
            onClick={() => setGachaOpen(true)}
            className="rounded-lg border border-fuchsia-500/40 bg-fuchsia-500/10 px-3 py-1.5 text-xs font-bold text-fuchsia-200 hover:bg-fuchsia-500/20"
          >
            Quay gacha
          </button>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
        <PlayerAvatar
          displayName={user.displayName}
          avatarUrl={user.avatarUrl}
          cosmetics={equipped}
          className="h-12 w-12 rounded-full border border-slate-700"
        />
        <div className="min-w-0">
          <PlayerName
            displayName={user.displayName}
            cosmetics={equipped}
            className="text-base font-bold text-white"
          />
          <p className="text-[11px] text-slate-400">Xem trước bộ nhận diện hiện tại</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {CATEGORY_ORDER.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setCategory(value)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
              category === value
                ? 'border-brand-500/40 bg-brand-500/15 text-brand-300'
                : 'border-transparent text-slate-400 hover:bg-slate-800 hover:text-white'
            }`}
          >
            {COSMETIC_CATEGORY_LABELS[value]}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-1.5 text-[11px] text-slate-400">
          <input
            type="checkbox"
            checked={ownedOnly}
            onChange={(event) => setOwnedOnly(event.target.checked)}
            className="accent-emerald-400"
          />
          Chỉ hiện đã sở hữu
        </label>
      </div>

      {loading && (
        <p className="mt-3 flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang tải tủ đồ...
        </p>
      )}
      {error && <p className="mt-3 text-xs text-rose-300">{error}</p>}

      <div className="mt-2 flex justify-end">
        <button
          type="button"
          disabled={busyId !== null}
          onClick={() => void handleUnequip()}
          className="rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          Bỏ trang bị {COSMETIC_CATEGORY_LABELS[category].toLowerCase()}
        </button>
      </div>

      {items.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
          Chưa có vật phẩm nào trong nhóm này. Quay gacha để mở khoá.
        </p>
      ) : (
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
          {visibleItems.map((item) => {
            const freeIds = new Set(freePresetsFor(category).map((preset) => preset.id));
            const isFree = freeIds.has(item.id);
            const owned =
              isFree ||
              Boolean(
                inventory?.ownedByCategory?.[category]?.includes(item.id) ||
                  inventory?.ownedIds.includes(item.id),
              );
            return (
              <ItemCard
                key={item.id}
                item={item}
                owned={owned}
                free={isFree}
                equipped={equipped[EQUIPPED_KEY_BY_CATEGORY[category]] === item.id}
                busy={busyId === item.id}
                onEquip={() => void handleEquip(item, isFree)}
                onTry={() => setTryItem({ item, owned, free: isFree })}
              />
            );
          })}
        </div>
      )}

      {pageCount > 1 && (
        <div className="mt-3 flex items-center justify-center gap-2 text-xs">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-semibold text-slate-300 disabled:opacity-40"
          >
            Trước
          </button>
          <span className="text-slate-400">
            Trang {page}/{pageCount} · {items.length} vật phẩm
          </span>
          <button
            type="button"
            disabled={page >= pageCount}
            onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-semibold text-slate-300 disabled:opacity-40"
          >
            Sau
          </button>
        </div>
      )}

      {historyOpen && <CosmeticHistoryModal onClose={() => setHistoryOpen(false)} />}

      {tryItem && (
        <CosmeticTryOnModal
          item={tryItem.item}
          category={category}
          equipped={equipped}
          displayName={user.displayName}
          avatarUrl={user.avatarUrl}
          owned={tryItem.owned}
          busy={busyId === tryItem.item.id}
          onEquip={() => {
            void handleEquip(tryItem.item, tryItem.free);
            setTryItem(null);
          }}
          onClose={() => setTryItem(null)}
        />
      )}

      <GachaModal
        open={gachaOpen}
        onClose={() => {
          setGachaOpen(false);
          void reload();
        }}
        onOpenCollection={() => {
          setGachaOpen(false);
          void reload();
        }}
      />
    </section>
  );
};
