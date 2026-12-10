import { Types } from 'mongoose';
import { CosmeticDefinitionModel, ICosmeticDefinition } from '../models/CosmeticDefinition.model';
import {
  CosmeticOwnershipModel,
  CosmeticOwnershipSource,
} from '../models/CosmeticOwnership.model';
import { CosmeticConfigModel, COSMETIC_CONFIG_KEY } from '../models/CosmeticConfig.model';
import {
  CosmeticTokenKind,
  CosmeticTokenTransactionModel,
} from '../models/CosmeticTokenTransaction.model';
import {
  CosmeticGachaPullModel,
  IGachaPullResultRecord,
} from '../models/CosmeticGachaPull.model';
import { UserModel } from '../models/User.model';
import type { CosmeticConfig, PlayerCosmetics } from '@banpick/shared';

const toObjectId = (value: string): Types.ObjectId | null =>
  Types.ObjectId.isValid(value) ? new Types.ObjectId(value) : null;

export interface CosmeticUserState {
  tokens: number;
  equipped: PlayerCosmetics;
  pity: { sinceLegendary: number; sinceMythic: number; totalPulls: number };
}

export class CosmeticRepository {
  async listActiveDefinitions(): Promise<ICosmeticDefinition[]> {
    return CosmeticDefinitionModel.find({ active: true })
      .sort({ category: 1, rarity: 1, sortOrder: 1, _id: 1 })
      .lean<ICosmeticDefinition[]>();
  }

  async listDefinitions(): Promise<ICosmeticDefinition[]> {
    return CosmeticDefinitionModel.find()
      .sort({ category: 1, rarity: 1, sortOrder: 1, _id: 1 })
      .lean<ICosmeticDefinition[]>();
  }

  async findDefinitionsByIds(itemIds: string[]): Promise<ICosmeticDefinition[]> {
    if (itemIds.length === 0) return [];
    return CosmeticDefinitionModel.find({ itemId: { $in: itemIds } }).lean<ICosmeticDefinition[]>();
  }

  async createDefinition(data: Partial<ICosmeticDefinition>): Promise<ICosmeticDefinition> {
    const doc = await CosmeticDefinitionModel.create(data);
    return doc.toObject() as ICosmeticDefinition;
  }

  async updateDefinition(
    itemId: string,
    updates: Partial<ICosmeticDefinition>,
  ): Promise<ICosmeticDefinition | null> {
    return CosmeticDefinitionModel.findOneAndUpdate(
      { itemId },
      { $set: updates },
      { returnDocument: 'after', lean: true },
    );
  }

  async deleteDefinition(itemId: string): Promise<boolean> {
    const result = await CosmeticDefinitionModel.deleteOne({ itemId });
    return result.deletedCount > 0;
  }

  async getOwnedIds(userId: string): Promise<string[]> {
    const objectId = toObjectId(userId);
    if (!objectId) return [];
    const rows = await CosmeticOwnershipModel.find({ userId: objectId })
      .select('itemId')
      .lean<{ itemId: string }[]>();
    return rows.map((row) => row.itemId);
  }

  async insertOwnership(
    userId: string,
    itemId: string,
    source: CosmeticOwnershipSource = 'GACHA',
  ): Promise<boolean> {
    const objectId = toObjectId(userId);
    if (!objectId) return false;
    try {
      await CosmeticOwnershipModel.create({ userId: objectId, itemId, source });
      return true;
    } catch (err: any) {
      if (err?.code === 11000) return false;
      throw err;
    }
  }

  async getUserState(userId: string): Promise<CosmeticUserState | null> {
    const objectId = toObjectId(userId);
    if (!objectId) return null;
    const doc = await UserModel.findById(objectId)
      .select('gachaTokens equippedCosmetics gachaPity')
      .lean<any>();
    if (!doc) return null;
    return {
      tokens: Number(doc.gachaTokens) || 0,
      equipped: {
        ...(doc.equippedCosmetics?.frameId ? { frameId: doc.equippedCosmetics.frameId } : {}),
        ...(doc.equippedCosmetics?.accessoryId
          ? { accessoryId: doc.equippedCosmetics.accessoryId }
          : {}),
        ...(doc.equippedCosmetics?.nameplateId
          ? { nameplateId: doc.equippedCosmetics.nameplateId }
          : {}),
        ...(doc.equippedCosmetics?.nameColorId
          ? { nameColorId: doc.equippedCosmetics.nameColorId }
          : {}),
        ...(doc.equippedCosmetics?.nameFontId
          ? { nameFontId: doc.equippedCosmetics.nameFontId }
          : {}),
      },
      pity: {
        sinceLegendary: Number(doc.gachaPity?.sinceLegendary) || 0,
        sinceMythic: Number(doc.gachaPity?.sinceMythic) || 0,
        totalPulls: Number(doc.gachaPity?.totalPulls) || 0,
      },
    };
  }

  async setEquippedSlot(
    userId: string,
    slot: keyof PlayerCosmetics,
    itemId: string | null,
  ): Promise<PlayerCosmetics | null> {
    const objectId = toObjectId(userId);
    if (!objectId) return null;
    const update = itemId
      ? { $set: { [`equippedCosmetics.${slot}`]: itemId, updatedAt: new Date() } }
      : { $unset: { [`equippedCosmetics.${slot}`]: 1 }, $set: { updatedAt: new Date() } };
    const doc = await UserModel.findByIdAndUpdate(objectId, update, {
      returnDocument: 'after',
      lean: true,
    });
    return doc?.equippedCosmetics
      ? { ...doc.equippedCosmetics }
      : {};
  }

  async deductTokens(userId: string, cost: number): Promise<number | null> {
    const objectId = toObjectId(userId);
    if (!objectId || cost < 0) return null;
    if (cost === 0) {
      const state = await this.getUserState(userId);
      return state?.tokens ?? null;
    }
    const doc = await UserModel.findOneAndUpdate(
      { _id: objectId, gachaTokens: { $gte: cost } },
      { $inc: { gachaTokens: -cost }, $set: { updatedAt: new Date() } },
      { returnDocument: 'after', lean: true },
    );
    return doc ? Number(doc.gachaTokens) || 0 : null;
  }

  async addTokens(userId: string, amount: number): Promise<number | null> {
    const objectId = toObjectId(userId);
    if (!objectId || amount === 0) return null;
    const doc = await UserModel.findByIdAndUpdate(
      objectId,
      { $inc: { gachaTokens: amount }, $set: { updatedAt: new Date() } },
      { returnDocument: 'after', lean: true },
    );
    return doc ? Number(doc.gachaTokens) || 0 : null;
  }

  async setPity(
    userId: string,
    pity: { sinceLegendary: number; sinceMythic: number; totalPulls: number },
  ): Promise<void> {
    const objectId = toObjectId(userId);
    if (!objectId) return;
    await UserModel.updateOne(
      { _id: objectId },
      { $set: { gachaPity: pity, updatedAt: new Date() } },
    );
  }

  async getConfig(): Promise<CosmeticConfig | null> {
    const doc = await CosmeticConfigModel.findOne({ key: COSMETIC_CONFIG_KEY }).lean<any>();
    return doc?.config ?? null;
  }

  async saveConfig(config: CosmeticConfig, updatedBy?: string): Promise<void> {
    await CosmeticConfigModel.findOneAndUpdate(
      { key: COSMETIC_CONFIG_KEY },
      { $set: { config, updatedBy: updatedBy || '' } },
      { upsert: true },
    );
  }

  async recordTransaction(input: {
    userId: string;
    kind: CosmeticTokenKind;
    amount: number;
    roomCode?: string;
    requestId?: string;
    itemIds?: string[];
    note?: string;
    dedupeKey?: string;
  }): Promise<boolean> {
    const objectId = toObjectId(input.userId);
    if (!objectId) return false;
    try {
      await CosmeticTokenTransactionModel.create({
        userId: objectId,
        kind: input.kind,
        amount: input.amount,
        roomCode: input.roomCode,
        requestId: input.requestId,
        itemIds: input.itemIds,
        note: input.note,
        dedupeKey: input.dedupeKey,
      });
      return true;
    } catch (err: any) {
      if (err?.code === 11000) return false;
      throw err;
    }
  }

  /**
   * Các khoản thưởng thắng kèo còn hiệu lực của một trận. Dòng đã thu hồi mất `dedupeKey`
   * nên không xuất hiện ở đây, nhờ vậy admin sửa kèo qua lại vẫn cấp lại được cho cùng người.
   */
  async listBetWinGrants(roomCode: string): Promise<Array<{ id: string; userId: string; amount: number }>> {
    const rows = await CosmeticTokenTransactionModel.find({
      roomCode: roomCode.toUpperCase(),
      kind: 'REWARD_BET_WIN',
      dedupeKey: { $exists: true, $type: 'string' },
    })
      .select('_id userId amount')
      .lean<any[]>();
    return rows
      .filter((row) => Number(row.amount) > 0)
      .map((row) => ({
        id: String(row._id),
        userId: String(row.userId),
        amount: Number(row.amount) || 0,
      }));
  }

  /**
   * Thu một khoản đã cấp: trừ đúng số token đã cộng, ghi dòng ADMIN_ADJUST âm cho sổ không mất dấu,
   * rồi gỡ `dedupeKey` của dòng cũ để cấp lại về sau không bị chặn.
   */
  async revokeTokenGrant(
    grant: { id: string; userId: string; amount: number },
    roomCode: string,
    note: string,
  ): Promise<boolean> {
    const objectId = toObjectId(grant.userId);
    if (!objectId || grant.amount <= 0) return false;
    const tokens = await this.addTokens(grant.userId, -grant.amount);
    if (tokens === null) return false;
    await CosmeticTokenTransactionModel.updateOne(
      { _id: grant.id, kind: 'REWARD_BET_WIN' },
      { $unset: { dedupeKey: 1 }, $set: { note: note.slice(0, 300) } },
    );
    await CosmeticTokenTransactionModel.create({
      userId: objectId,
      kind: 'ADMIN_ADJUST',
      amount: -grant.amount,
      roomCode: roomCode.toUpperCase(),
      note: note.slice(0, 300),
    });
    return true;
  }

  async findGachaPull(requestId: string): Promise<any | null> {
    return CosmeticGachaPullModel.findOne({ requestId }).lean<any>();
  }

  async createGachaPull(input: {
    requestId: string;
    userId: string;
    count: number;
    cost: number;
    results: IGachaPullResultRecord[];
    tokensAfter: number;
  }): Promise<void> {
    const objectId = toObjectId(input.userId);
    if (!objectId) return;
    await CosmeticGachaPullModel.create({
      requestId: input.requestId,
      userId: objectId,
      count: input.count,
      cost: input.cost,
      results: input.results,
      status: 'COMPLETED',
      tokensAfter: input.tokensAfter,
    });
  }

  async hasTransactionForReward(
    userId: string,
    kind: CosmeticTokenKind,
    roomCode: string,
  ): Promise<boolean> {
    const objectId = toObjectId(userId);
    if (!objectId) return false;
    const count = await CosmeticTokenTransactionModel.countDocuments({
      userId: objectId,
      kind,
      roomCode,
    });
    return count > 0;
  }
}

export const cosmeticRepository = new CosmeticRepository();
