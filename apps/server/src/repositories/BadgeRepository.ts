import { Types } from 'mongoose';
import { BadgeDefinitionModel, IBadgeDefinition } from '../models/BadgeDefinition.model';
import { BadgeAwardModel, IBadgeAward } from '../models/BadgeAward.model';

const normalizeCode = (code: string): string => code.trim().toUpperCase();

export class BadgeRepository {
  async listDefinitionsPaginated(
    page: number,
    limit: number
  ): Promise<{
    definitions: IBadgeDefinition[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 10, 1), 100);
    const total = await BadgeDefinitionModel.countDocuments({});
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const safePage = Math.min(Math.max(Math.trunc(page) || 1, 1), totalPages);
    const definitions = await BadgeDefinitionModel.find()
      .sort({ sortOrder: 1, createdAt: 1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit);
    return { definitions, total, page: safePage, totalPages };
  }

  async listActiveDefinitions(): Promise<IBadgeDefinition[]> {
    return BadgeDefinitionModel.find({ active: true }).sort({ sortOrder: 1, createdAt: 1 });
  }

  async findDefinitionById(id: string): Promise<IBadgeDefinition | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return BadgeDefinitionModel.findById(id);
  }

  async findDefinitionByCode(code: string): Promise<IBadgeDefinition | null> {
    return BadgeDefinitionModel.findOne({ code: normalizeCode(code) });
  }

  async createDefinition(data: Partial<IBadgeDefinition>): Promise<IBadgeDefinition> {
    return BadgeDefinitionModel.create(data);
  }

  async updateDefinition(
    id: string,
    changes: Record<string, unknown>
  ): Promise<IBadgeDefinition | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return BadgeDefinitionModel.findOneAndUpdate(
      { _id: id },
      { $set: changes },
      { returnDocument: 'after' }
    );
  }

  async deleteDefinition(id: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(id)) return false;
    const result = await BadgeDefinitionModel.deleteOne({ _id: id });
    return result.deletedCount > 0;
  }

  async countActiveAwardsByBadge(): Promise<Map<string, number>> {
    const rows = await BadgeAwardModel.aggregate<{ _id: string; count: number }>([
      { $match: { revokedAt: null } },
      { $group: { _id: '$badgeCode', count: { $sum: 1 } } },
    ]);
    return new Map(rows.map((row) => [row._id, row.count]));
  }

  async countActiveAwards(badgeCode: string, seasonId = 'ALL'): Promise<number> {
    return BadgeAwardModel.countDocuments({
      badgeCode: normalizeCode(badgeCode),
      seasonId,
      revokedAt: null,
    });
  }

  async listActiveAwardsForUsers(
    userIds: string[],
    seasonId = 'ALL'
  ): Promise<IBadgeAward[]> {
    const ids = [...new Set(userIds.map((id) => String(id)).filter(Boolean))];
    if (ids.length === 0) return [];
    return BadgeAwardModel.find({
      userId: { $in: ids },
      seasonId,
      revokedAt: null,
    }).sort({ awardedAt: -1 });
  }

  async listActiveAwardsForUser(userId: string, seasonId = 'ALL'): Promise<IBadgeAward[]> {
    return BadgeAwardModel.find({ userId, seasonId, revokedAt: null }).sort({
      awardedAt: -1,
    });
  }

  async listActiveAwardsForBadge(
    badgeCode: string,
    seasonId = 'ALL'
  ): Promise<IBadgeAward[]> {
    return BadgeAwardModel.find({
      badgeCode: normalizeCode(badgeCode),
      seasonId,
      revokedAt: null,
    }).sort({ awardedAt: -1 });
  }

  async listAwardsForBadge(
    badgeCode: string,
    page: number,
    limit: number,
    seasonId = 'ALL'
  ): Promise<{ awards: IBadgeAward[]; total: number }> {
    const query = { badgeCode: normalizeCode(badgeCode), seasonId };
    const [awards, total] = await Promise.all([
      BadgeAwardModel.find(query)
        .sort({ revokedAt: 1, awardedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      BadgeAwardModel.countDocuments(query),
    ]);
    return { awards, total };
  }

  async findAward(
    badgeCode: string,
    userId: string,
    seasonId = 'ALL'
  ): Promise<IBadgeAward | null> {
    return BadgeAwardModel.findOne({
      badgeCode: normalizeCode(badgeCode),
      userId,
      seasonId,
    });
  }

  /** Chỉ thêm khi chưa từng có award; không tự bật lại award đã bị thu hồi. */
  async insertAutoAwardIfMissing(
    badgeCode: string,
    userId: string,
    seasonId: string,
    metricValue?: number
  ): Promise<boolean> {
    const result = await BadgeAwardModel.updateOne(
      { badgeCode: normalizeCode(badgeCode), userId, seasonId },
      {
        $setOnInsert: {
          badgeCode: normalizeCode(badgeCode),
          userId,
          seasonId,
          source: 'AUTO',
          ...(metricValue === undefined ? {} : { metricValue }),
          awardedAt: new Date(),
          revokedAt: null,
        },
      },
      { upsert: true }
    );
    return result.upsertedCount > 0;
  }

  /** Huy hiệu đương kim: bật lại award đã thu hồi khi người chơi trở lại vị trí hiện tại. */
  async activateAutoAward(
    badgeCode: string,
    userId: string,
    seasonId: string,
    metricValue?: number
  ): Promise<boolean> {
    const code = normalizeCode(badgeCode);
    const active = await BadgeAwardModel.updateOne(
      { badgeCode: code, userId, seasonId, revokedAt: null },
      { $set: { ...(metricValue === undefined ? {} : { metricValue }) } }
    );
    if (active.matchedCount > 0) return false;

    const result = await BadgeAwardModel.updateOne(
      { badgeCode: code, userId, seasonId },
      {
        $set: {
          badgeCode: code,
          userId,
          seasonId,
          source: 'AUTO',
          ...(metricValue === undefined ? {} : { metricValue }),
          awardedAt: new Date(),
          revokedAt: null,
        },
        $unset: { revokedBy: 1, revokeReason: 1 },
      },
      { upsert: true }
    );
    return result.upsertedCount > 0 || result.modifiedCount > 0;
  }

  /** Trao tay: cập nhật hoặc bật lại award đã thu hồi. */
  async grantAward(input: {
    badgeCode: string;
    userId: string;
    seasonId: string;
    metricValue?: number;
    note?: string;
    awardedBy?: string;
  }): Promise<IBadgeAward> {
    const code = normalizeCode(input.badgeCode);
    const award = await BadgeAwardModel.findOneAndUpdate(
      { badgeCode: code, userId: input.userId, seasonId: input.seasonId },
      {
        $set: {
          badgeCode: code,
          userId: input.userId,
          seasonId: input.seasonId,
          source: 'MANUAL',
          ...(input.metricValue === undefined ? {} : { metricValue: input.metricValue }),
          ...(input.note === undefined ? {} : { note: input.note }),
          ...(input.awardedBy === undefined ? {} : { awardedBy: input.awardedBy }),
          awardedAt: new Date(),
          revokedAt: null,
        },
        $unset: { revokedBy: 1, revokeReason: 1 },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
    if (!award) throw new Error('Không lưu được huy hiệu');
    return award;
  }

  async revokeAward(
    badgeCode: string,
    userId: string,
    seasonId: string,
    revokedBy?: string,
    reason?: string
  ): Promise<boolean> {
    const result = await BadgeAwardModel.updateOne(
      { badgeCode: normalizeCode(badgeCode), userId, seasonId, revokedAt: null },
      {
        $set: {
          revokedAt: new Date(),
          ...(revokedBy === undefined ? {} : { revokedBy }),
          ...(reason === undefined ? {} : { revokeReason: reason }),
        },
      }
    );
    return result.matchedCount > 0;
  }

  /** Chế độ SYNC: thu hồi award AUTO không còn đạt điều kiện; giữ nguyên award trao tay. */
  async revokeAutoAwardsNotIn(
    badgeCode: string,
    seasonId: string,
    keepUserIds: string[],
    revokedBy: string,
    reason: string
  ): Promise<number> {
    const result = await BadgeAwardModel.updateMany(
      {
        badgeCode: normalizeCode(badgeCode),
        seasonId,
        revokedAt: null,
        source: 'AUTO',
        userId: { $nin: keepUserIds },
      },
      { $set: { revokedAt: new Date(), revokedBy, revokeReason: reason } }
    );
    return result.modifiedCount;
  }

  /** Huy hiệu đương kim: chỉ giữ đúng danh sách hiện tại, thu hồi cả award cũ. */
  async revokeAllAwardsNotIn(
    badgeCode: string,
    seasonId: string,
    keepUserIds: string[],
    revokedBy: string,
    reason: string
  ): Promise<number> {
    const result = await BadgeAwardModel.updateMany(
      {
        badgeCode: normalizeCode(badgeCode),
        seasonId,
        revokedAt: null,
        userId: { $nin: keepUserIds },
      },
      { $set: { revokedAt: new Date(), revokedBy, revokeReason: reason } }
    );
    return result.modifiedCount;
  }

  async hasAnyAward(badgeCode: string): Promise<boolean> {
    const found = await BadgeAwardModel.exists({ badgeCode: normalizeCode(badgeCode) });
    return !!found;
  }
}
