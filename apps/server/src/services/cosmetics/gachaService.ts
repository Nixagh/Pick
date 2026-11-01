import {
  COSMETIC_CATEGORIES,
  COSMETIC_RARITIES,
  pickWeighted,
  type CosmeticConfig,
  type CosmeticDefinitionView,
  type CosmeticRarity,
  type GachaPityState,
  type GachaPullItem,
  type GachaPullResponse,
} from '@banpick/shared';
import { cosmeticRepository } from '../../repositories/CosmeticRepository';
import { cosmeticConfigService } from './configService';
import { toCosmeticDefinitionView } from './catalogService';
import { emitDataChanged } from '../dataEvents';
import { recalculateCosmeticBadgesForUser } from '../badges/cosmeticBadgeService';

const REQUEST_ID_REGEX = /^[A-Za-z0-9_-]{8,80}$/;

const RARITY_LEVEL: Record<CosmeticRarity, number> = {
  COMMON: 0,
  RARE: 1,
  EPIC: 2,
  LEGENDARY: 3,
  MYTHIC: 4,
};

type ForcedRarity = 'EPIC_PLUS' | 'LEGENDARY_PLUS' | 'MYTHIC';

const rarityAllowed = (rarity: CosmeticRarity, forced?: ForcedRarity): boolean => {
  if (!forced) return true;
  if (forced === 'MYTHIC') return rarity === 'MYTHIC';
  if (forced === 'LEGENDARY_PLUS') return RARITY_LEVEL[rarity] >= RARITY_LEVEL.LEGENDARY;
  return RARITY_LEVEL[rarity] >= RARITY_LEVEL.EPIC;
};

const forcedForPity = (pity: GachaPityState, config: CosmeticConfig): ForcedRarity | undefined => {
  if (pity.sinceMythic + 1 >= config.gacha.pity.mythicAfter) return 'MYTHIC';
  if (pity.sinceLegendary + 1 >= config.gacha.pity.legendaryAfter) return 'LEGENDARY_PLUS';
  return undefined;
};

const advancePity = (pity: GachaPityState, rarity: CosmeticRarity): GachaPityState => {
  const next: GachaPityState = {
    sinceLegendary: pity.sinceLegendary + 1,
    sinceMythic: pity.sinceMythic + 1,
    totalPulls: pity.totalPulls + 1,
  };
  if (rarity === 'LEGENDARY') next.sinceLegendary = 0;
  if (rarity === 'MYTHIC') {
    next.sinceLegendary = 0;
    next.sinceMythic = 0;
  }
  return next;
};

/**
 * Chọn một definition từ pool theo trọng số nhóm → độ hiếm → item.
 * Nếu forced không còn ứng viên thì fallback bỏ ràng buộc forced.
 */
export const pickGachaDefinition = (
  pool: CosmeticDefinitionView[],
  config: CosmeticConfig,
  random: () => number,
  forced?: ForcedRarity,
): CosmeticDefinitionView | null => {
  if (pool.length === 0) return null;
  let candidates = forced ? pool.filter((item) => rarityAllowed(item.rarity, forced)) : pool;
  if (candidates.length === 0) candidates = pool;

  const categories = COSMETIC_CATEGORIES.filter((category) =>
    candidates.some((item) => item.category === category),
  );
  let category = pickWeighted(
    categories.map((item) => ({ item, weight: config.gacha.categoryWeights[item] })),
    random,
  );
  if (!category) {
    category = categories[Math.floor(random() * categories.length)] ?? null;
  }
  if (!category) return null;

  const inCategory = candidates.filter((item) => item.category === category);
  const rarities = COSMETIC_RARITIES.filter((rarity) =>
    inCategory.some((item) => item.rarity === rarity),
  );
  let rarity = pickWeighted(
    rarities.map((item) => ({ item, weight: config.gacha.rarityWeights[item] })),
    random,
  );
  if (!rarity) {
    rarity = rarities[Math.floor(random() * rarities.length)] ?? null;
  }
  if (!rarity) return null;

  const items = inCategory.filter((item) => item.rarity === rarity);
  return items[Math.floor(random() * items.length)] ?? null;
};

const pickDuplicate = (
  all: CosmeticDefinitionView[],
  config: CosmeticConfig,
  random: () => number,
  forced?: ForcedRarity,
): CosmeticDefinitionView | null =>
  pickGachaDefinition(all, config, random, forced) ?? all[Math.floor(random() * all.length)] ?? null;

const toResponse = async (
  userId: string,
  requestId: string,
  pulls: GachaPullItem[],
): Promise<GachaPullResponse> => {
  const state = await cosmeticRepository.getUserState(userId);
  return {
    requestId,
    pulls,
    tokens: state?.tokens ?? 0,
    pity: state?.pity ?? { sinceLegendary: 0, sinceMythic: 0, totalPulls: 0 },
  };
};

export const gachaService = {
  async pull(
    userId: string,
    count: number,
    requestId: string,
    options: { random?: () => number } = {},
  ): Promise<GachaPullResponse> {
    if (count !== 1 && count !== 10) throw new Error('Số lượt quay không hợp lệ');
    if (!REQUEST_ID_REGEX.test(String(requestId || ''))) {
      throw new Error('Mã yêu cầu quay không hợp lệ');
    }
    const random = options.random ?? Math.random;

    const existing = await cosmeticRepository.findGachaPull(requestId);
    if (existing) {
      if (String(existing.userId) !== userId) {
        throw new Error('Mã yêu cầu quay đã được dùng');
      }
      const definitions = await cosmeticRepository.findDefinitionsByIds(
        existing.results.map((result: any) => result.itemId),
      );
      const byId = new Map(definitions.map((doc) => [doc.itemId, doc]));
      const pulls: GachaPullItem[] = existing.results.map((result: any) => ({
        definition: byId.get(result.itemId)
          ? toCosmeticDefinitionView(byId.get(result.itemId))
          : {
              id: result.itemId,
              name: result.itemId,
              category: result.category,
              rarity: result.rarity,
              active: true,
              sortOrder: 0,
            },
        isNew: Boolean(result.isNew),
        refund: Number(result.refund) || 0,
      }));
      return toResponse(userId, requestId, pulls);
    }

    const [config, definitions, ownedIds, state] = await Promise.all([
      cosmeticConfigService.getConfig(),
      cosmeticRepository.listActiveDefinitions(),
      cosmeticRepository.getOwnedIds(userId),
      cosmeticRepository.getUserState(userId),
    ]);
    if (!state) throw new Error('Không tìm thấy tài khoản');
    if (definitions.length === 0) throw new Error('Cửa hàng ngoại trang chưa có vật phẩm');

    const cost = count === 10 ? config.gacha.tenPullCost : config.gacha.singleCost;
    const tokensAfterCost = await cosmeticRepository.deductTokens(userId, cost);
    if (tokensAfterCost === null) throw new Error('Bạn không đủ token để quay');

    try {
      const all = definitions.map(toCosmeticDefinitionView);
      const owned = new Set(ownedIds);
      const available = all.filter((item) => !owned.has(item.id));
      const pulls: GachaPullItem[] = [];
      let pity = { ...state.pity };

      for (let index = 0; index < count; index += 1) {
        const forced =
          index === 0 && count === 10 && config.gacha.tenPullEpicGuarantee
            ? 'EPIC_PLUS'
            : forcedForPity(pity, config);
        const chosen = pickGachaDefinition(available, config, random, forced);
        if (chosen && !owned.has(chosen.id)) {
          owned.add(chosen.id);
          const availableIndex = available.findIndex((item) => item.id === chosen.id);
          if (availableIndex >= 0) available.splice(availableIndex, 1);
          pulls.push({ definition: chosen, isNew: true, refund: 0 });
          pity = { ...advancePity(pity, chosen.rarity), totalPulls: pity.totalPulls + 1 };
          continue;
        }

        const duplicate = pickDuplicate(all, config, random, forced);
        if (!duplicate) throw new Error('Không chọn được vật phẩm');
        pulls.push({
          definition: duplicate,
          isNew: false,
          refund: config.gacha.duplicateRefund[duplicate.rarity] || 0,
        });
        pity = { ...advancePity(pity, duplicate.rarity), totalPulls: pity.totalPulls + 1 };
      }

      let refundTotal = 0;
      for (const pull of pulls) {
        if (!pull.isNew) {
          refundTotal += pull.refund;
          continue;
        }
        const inserted = await cosmeticRepository.insertOwnership(userId, pull.definition.id, 'GACHA');
        if (!inserted) {
          pull.isNew = false;
          pull.refund = config.gacha.duplicateRefund[pull.definition.rarity] || 0;
          refundTotal += pull.refund;
        }
      }

      await cosmeticRepository.setPity(userId, pity);
      const tokensAfter =
        refundTotal > 0
          ? ((await cosmeticRepository.addTokens(userId, refundTotal)) ?? tokensAfterCost)
          : tokensAfterCost;

      await cosmeticRepository.recordTransaction({
        userId,
        kind: 'GACHA_PULL',
        amount: -cost,
        requestId,
        itemIds: pulls.filter((item) => item.isNew).map((item) => item.definition.id),
      });
      if (refundTotal > 0) {
        await cosmeticRepository.recordTransaction({
          userId,
          kind: 'GACHA_REFUND',
          amount: refundTotal,
          requestId,
        });
      }

      try {
        await cosmeticRepository.createGachaPull({
          requestId,
          userId,
          count,
          cost,
          results: pulls.map((item) => ({
            itemId: item.definition.id,
            rarity: item.definition.rarity,
            category: item.definition.category,
            isNew: item.isNew,
            refund: item.refund,
          })),
          tokensAfter,
        });
      } catch (err: any) {
        if (err?.code !== 11000) throw err;
      }

      emitDataChanged(['account', 'cosmetics']);
      void recalculateCosmeticBadgesForUser(userId);
      return {
        requestId,
        pulls,
        tokens: tokensAfter,
        pity,
      };
    } catch (error) {
      await cosmeticRepository.addTokens(userId, cost);
      throw error;
    }
  },
};
