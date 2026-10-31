import {
  COSMETIC_CATEGORIES,
  COSMETIC_RARITIES,
  DEFAULT_COSMETIC_CONFIG,
  type CosmeticCategory,
  type CosmeticConfig,
  type CosmeticRarity,
} from '@banpick/shared';
import { CosmeticConfigModel, COSMETIC_CONFIG_KEY } from '../../models/CosmeticConfig.model';
import { emitDataChanged } from '../dataEvents';

const CACHE_TTL_MS = 30_000;

let cached: { config: CosmeticConfig; at: number } | null = null;

const clone = (config: CosmeticConfig): CosmeticConfig => ({
  rewards: { ...config.rewards },
  gacha: {
    ...config.gacha,
    categoryWeights: { ...config.gacha.categoryWeights },
    rarityWeights: { ...config.gacha.rarityWeights },
    duplicateRefund: { ...config.gacha.duplicateRefund },
    pity: { ...config.gacha.pity },
  },
});

const integer = (value: unknown, fallback: number, min: number, max = 1_000_000): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(Math.max(Math.trunc(value), min), max);
};

const decimal = (value: unknown, fallback: number, min = 0, max = 1_000_000): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(Math.max(value, min), max);
};

/**
 * Chuẩn hóa config từ client/admin: bỏ field lạ, ép kiểu, áp giới hạn an toàn.
 * Trả về config đầy đủ và ném lỗi nếu vi phạm ràng buộc nghiệp vụ.
 */
export const normalizeCosmeticConfig = (raw: any): CosmeticConfig => {
  const base = DEFAULT_COSMETIC_CONFIG;
  const source = raw && typeof raw === 'object' ? raw : {};
  const rewards = source.rewards && typeof source.rewards === 'object' ? source.rewards : {};
  const gacha = source.gacha && typeof source.gacha === 'object' ? source.gacha : {};

  const next: CosmeticConfig = {
    rewards: {
      participation: integer(rewards.participation, base.rewards.participation, 0, 100_000),
      win: integer(rewards.win, base.rewards.win, 0, 100_000),
      betWin: integer(rewards.betWin, base.rewards.betWin, 0, 100_000),
    },
    gacha: {
      singleCost: integer(gacha.singleCost, base.gacha.singleCost, 0, 100_000),
      tenPullCost: integer(gacha.tenPullCost, base.gacha.tenPullCost, 0, 1_000_000),
      categoryWeights: {} as Record<CosmeticCategory, number>,
      rarityWeights: {} as Record<CosmeticRarity, number>,
      duplicateRefund: {} as Record<CosmeticRarity, number>,
      pity: {
        legendaryAfter: integer(gacha.pity?.legendaryAfter, base.gacha.pity.legendaryAfter, 1, 10_000),
        mythicAfter: integer(gacha.pity?.mythicAfter, base.gacha.pity.mythicAfter, 1, 10_000),
      },
      tenPullEpicGuarantee:
        typeof gacha.tenPullEpicGuarantee === 'boolean'
          ? gacha.tenPullEpicGuarantee
          : base.gacha.tenPullEpicGuarantee,
    },
  };

  for (const category of COSMETIC_CATEGORIES) {
    next.gacha.categoryWeights[category] = decimal(
      gacha.categoryWeights?.[category],
      base.gacha.categoryWeights[category],
    );
  }
  for (const rarity of COSMETIC_RARITIES) {
    next.gacha.rarityWeights[rarity] = decimal(
      gacha.rarityWeights?.[rarity],
      base.gacha.rarityWeights[rarity],
    );
    next.gacha.duplicateRefund[rarity] = integer(
      gacha.duplicateRefund?.[rarity],
      base.gacha.duplicateRefund[rarity],
      0,
      100_000,
    );
  }

  if (next.gacha.singleCost > 0 && next.gacha.tenPullCost > next.gacha.singleCost * 10) {
    throw new Error('Giá 10 lượt không được vượt quá 10 lần giá 1 lượt');
  }
  const categoryTotal = Object.values(next.gacha.categoryWeights).reduce((sum, value) => sum + value, 0);
  if (categoryTotal <= 0) {
    throw new Error('Tổng trọng số nhóm phải lớn hơn 0');
  }
  const rarityTotal = Object.values(next.gacha.rarityWeights).reduce((sum, value) => sum + value, 0);
  if (rarityTotal <= 0) {
    throw new Error('Tổng trọng số độ hiếm phải lớn hơn 0');
  }
  if (next.gacha.singleCost > 0) {
    for (const rarity of COSMETIC_RARITIES) {
      if (next.gacha.duplicateRefund[rarity] > next.gacha.singleCost) {
        throw new Error(`Hoàn token trùng ${rarity} không được vượt quá giá 1 lượt`);
      }
    }
  }

  return next;
};

const ensureDocument = async (): Promise<CosmeticConfig> => {
  const existing = await CosmeticConfigModel.findOne({ key: COSMETIC_CONFIG_KEY }).lean<any>();
  if (existing?.config) return normalizeCosmeticConfig(existing.config);

  await CosmeticConfigModel.updateOne(
    { key: COSMETIC_CONFIG_KEY },
    { $setOnInsert: { key: COSMETIC_CONFIG_KEY, config: DEFAULT_COSMETIC_CONFIG } },
    { upsert: true },
  );
  return clone(DEFAULT_COSMETIC_CONFIG);
};

export const cosmeticConfigService = {
  async getConfig(): Promise<CosmeticConfig> {
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return clone(cached.config);
    const config = await ensureDocument();
    cached = { config, at: Date.now() };
    return clone(config);
  },

  async updateConfig(raw: unknown, updatedBy?: string): Promise<CosmeticConfig> {
    const current = await this.getConfig();
    const merged = normalizeCosmeticConfig({
      rewards: { ...current.rewards, ...(raw as any)?.rewards },
      gacha: {
        ...current.gacha,
        ...(raw as any)?.gacha,
        categoryWeights: {
          ...current.gacha.categoryWeights,
          ...(raw as any)?.gacha?.categoryWeights,
        },
        rarityWeights: {
          ...current.gacha.rarityWeights,
          ...(raw as any)?.gacha?.rarityWeights,
        },
        duplicateRefund: {
          ...current.gacha.duplicateRefund,
          ...(raw as any)?.gacha?.duplicateRefund,
        },
        pity: { ...current.gacha.pity, ...(raw as any)?.gacha?.pity },
      },
    });

    await CosmeticConfigModel.updateOne(
      { key: COSMETIC_CONFIG_KEY },
      { $set: { config: merged, updatedBy: updatedBy || '' } },
      { upsert: true },
    );
    cached = { config: merged, at: Date.now() };
    emitDataChanged(['cosmetics']);
    return clone(merged);
  },

  invalidate(): void {
    cached = null;
  },

  getDefaults(): CosmeticConfig {
    return clone(DEFAULT_COSMETIC_CONFIG);
  },
};
