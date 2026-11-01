import { Types } from 'mongoose';
import { CosmeticDefinitionModel } from '../../models/CosmeticDefinition.model';
import { CosmeticOwnershipModel } from '../../models/CosmeticOwnership.model';
import { CosmeticGachaPullModel } from '../../models/CosmeticGachaPull.model';
import { UserModel } from '../../models/User.model';

export interface CosmeticMetricStats {
  ownedCount: number;
  categoryCount: number;
  legendaryPlusCount: number;
  mythicPlusCount: number;
  gachaPulls: number;
  equippedSlots: number;
}

const emptyStats = (): CosmeticMetricStats => ({
  ownedCount: 0,
  categoryCount: 0,
  legendaryPlusCount: 0,
  mythicPlusCount: 0,
  gachaPulls: 0,
  equippedSlots: 0,
});

const toObjectIds = (userIds: string[]): Types.ObjectId[] =>
  userIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));

/**
 * Tổng hợp metric ngoại trang cho badge. Chỉ tính definition đang active,
 * không tính preset FREE và bỏ ownership trỏ tới definition đã xoá.
 */
export const buildCosmeticMetricStats = async (
  userIds: string[]
): Promise<Map<string, CosmeticMetricStats>> => {
  const uniqueIds = [...new Set(userIds.filter(Boolean))];
  const stats = new Map(uniqueIds.map((id) => [id, emptyStats()]));
  const objectIds = toObjectIds(uniqueIds);
  if (objectIds.length === 0) return stats;

  const [definitions, ownership, pullRows, users] = await Promise.all([
    CosmeticDefinitionModel.find({ active: true })
      .select('itemId category rarity')
      .lean<{ itemId: string; category: string; rarity: string }[]>(),
    CosmeticOwnershipModel.find({ userId: { $in: objectIds } })
      .select('userId itemId')
      .lean<{ userId: Types.ObjectId; itemId: string }[]>(),
    CosmeticGachaPullModel.aggregate<{ _id: Types.ObjectId; pulls: number }>([
      { $match: { userId: { $in: objectIds } } },
      { $group: { _id: '$userId', pulls: { $sum: '$count' } } },
    ]),
    UserModel.find({ _id: { $in: objectIds } })
      .select('equippedCosmetics')
      .lean<{ _id: Types.ObjectId; equippedCosmetics?: Record<string, string> }[]>(),
  ]);

  const definitionsById = new Map(
    definitions
      .filter((definition) => definition.rarity !== 'FREE')
      .map((definition) => [definition.itemId, definition])
  );
  const categoriesByUser = new Map<string, Set<string>>();

  for (const row of ownership) {
    const userId = row.userId.toString();
    const definition = definitionsById.get(row.itemId);
    const entry = stats.get(userId);
    if (!definition || !entry) continue;

    entry.ownedCount += 1;
    if (definition.rarity === 'LEGENDARY' || definition.rarity === 'MYTHIC') {
      entry.legendaryPlusCount += 1;
    }
    if (definition.rarity === 'MYTHIC') entry.mythicPlusCount += 1;
    const categories = categoriesByUser.get(userId) || new Set<string>();
    categories.add(definition.category);
    categoriesByUser.set(userId, categories);
  }

  for (const [userId, categories] of categoriesByUser) {
    const entry = stats.get(userId);
    if (entry) entry.categoryCount = categories.size;
  }

  for (const row of pullRows) {
    const entry = stats.get(row._id.toString());
    if (entry) entry.gachaPulls = Number(row.pulls) || 0;
  }

  for (const user of users) {
    const entry = stats.get(user._id.toString());
    if (!entry) continue;
    entry.equippedSlots = Object.values(user.equippedCosmetics || {}).filter(Boolean).length;
  }

  return stats;
};
