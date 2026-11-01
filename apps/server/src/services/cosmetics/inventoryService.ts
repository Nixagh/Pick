import {
  DEFAULT_COSMETIC_ITEM_BY_CATEGORY,
  type CosmeticCategory,
  type CosmeticInventoryView,
  type PlayerCosmetics,
} from '@banpick/shared';
import { cosmeticRepository } from '../../repositories/CosmeticRepository';
import { emitDataChanged } from '../dataEvents';
import { invalidateLeaderboardSourceCache } from '../leaderboard/sourceCache';
import { recalculateCosmeticBadgesForUser } from '../badges/cosmeticBadgeService';

const SLOT_BY_CATEGORY: Record<string, { slot: keyof PlayerCosmetics; category: CosmeticCategory }> = {
  frame: { slot: 'frameId', category: 'FRAME' },
  accessory: { slot: 'accessoryId', category: 'ACCESSORY' },
  nameplate: { slot: 'nameplateId', category: 'NAMEPLATE' },
  nameColor: { slot: 'nameColorId', category: 'NAME_COLOR' },
  nameFont: { slot: 'nameFontId', category: 'NAME_FONT' },
};

export const cosmeticInventoryService = {
  async getInventory(userId: string): Promise<CosmeticInventoryView> {
    const [ownedIds, state] = await Promise.all([
      cosmeticRepository.getOwnedIds(userId),
      cosmeticRepository.getUserState(userId),
    ]);
    if (!state) throw new Error('Không tìm thấy tài khoản');
    const definitions = await cosmeticRepository.findDefinitionsByIds(ownedIds);
    const ownedByCategory: CosmeticInventoryView['ownedByCategory'] = {};
    for (const definition of definitions) {
      const bucket = ownedByCategory[definition.category] || [];
      bucket.push(definition.itemId);
      ownedByCategory[definition.category] = bucket;
    }
    return {
      ownedIds,
      ownedByCategory,
      equipped: state.equipped,
      tokens: state.tokens,
      pity: state.pity,
    };
  },

  async equip(userId: string, slotKey: string, itemId: string | null): Promise<PlayerCosmetics> {
    const entry = SLOT_BY_CATEGORY[slotKey];
    if (!entry) throw new Error('Vị trí trang bị không hợp lệ');

    if (itemId) {
      const defaultId = DEFAULT_COSMETIC_ITEM_BY_CATEGORY[entry.category];
      const isDefault = !!defaultId && itemId === defaultId;
      if (!isDefault) {
        const definitions = await cosmeticRepository.findDefinitionsByIds([itemId]);
        const definition = definitions[0];
        if (!definition || !definition.active || definition.category !== entry.category) {
          throw new Error('Vật phẩm không hợp lệ hoặc đã ngừng bán');
        }
        const ownedIds = await cosmeticRepository.getOwnedIds(userId);
        if (!ownedIds.includes(itemId)) {
          throw new Error('Bạn chưa sở hữu vật phẩm này');
        }
      }
    }

    const equipped = await cosmeticRepository.setEquippedSlot(userId, entry.slot, itemId);
    if (!equipped) throw new Error('Không tìm thấy tài khoản');
    invalidateLeaderboardSourceCache();
    emitDataChanged(['profile']);
    void recalculateCosmeticBadgesForUser(userId);
    return equipped;
  },

  async grantItem(userId: string, itemId: string, source: 'ADMIN' | 'DEFAULT' = 'ADMIN'): Promise<boolean> {
    const definitions = await cosmeticRepository.findDefinitionsByIds([itemId]);
    if (definitions.length === 0) throw new Error('Không tìm thấy vật phẩm');
    const created = await cosmeticRepository.insertOwnership(userId, itemId, source);
    if (created) {
      invalidateLeaderboardSourceCache();
      emitDataChanged(['profile']);
      void recalculateCosmeticBadgesForUser(userId);
    }
    return created;
  },

  async adjustTokens(userId: string, amount: number, note: string): Promise<number> {
    const delta = Math.trunc(Number(amount));
    if (!Number.isFinite(delta) || delta === 0) throw new Error('Số token điều chỉnh không hợp lệ');
    const tokens = await cosmeticRepository.addTokens(userId, delta);
    if (tokens === null) throw new Error('Không tìm thấy tài khoản');
    await cosmeticRepository.recordTransaction({
      userId,
      kind: 'ADMIN_ADJUST',
      amount: delta,
      note: note.slice(0, 300),
    });
    emitDataChanged(['account', 'cosmetics']);
    return tokens;
  },
};
