import { randomUUID } from 'crypto';
import { Types } from 'mongoose';
import { UserModel, IUser } from '../models/User.model';
import { escapeRegex } from '../utils/playerName';

export class UserRepository {
  async findAuthById(userId: string): Promise<any | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    const userDoc = await UserModel.findById(userId).lean<IUser>();
    return userDoc ? this.mapToUser(userDoc) : null;
  }

  async findByUsername(username: string): Promise<any | null> {
    const userDoc = await UserModel.findOne({ username: username.trim().toLowerCase() }).lean<IUser>();
    if (!userDoc) return null;
    return { ...this.mapToUser(userDoc), passwordHash: userDoc.passwordHash };
  }

  async createAuthUser(username: string, passwordHash: string, displayName: string): Promise<any> {
    const userDoc = await UserModel.create({
      externalId: `auth:${randomUUID()}`,
      username: username.trim().toLowerCase(),
      passwordHash,
      displayName,
      score: 15,
      role: 'PLAYER',
    });
    return this.mapToUser(userDoc);
  }

  async updateAuthProfile(
    userId: string,
    updates: { displayName?: string; score?: number; avatarUrl?: string | null }
  ): Promise<any | null> {
    if (!Types.ObjectId.isValid(userId)) return null;

    const set: Record<string, any> = { updatedAt: new Date() };
    const unset: Record<string, 1> = {};
    if (updates.displayName !== undefined) set.displayName = updates.displayName;
    if (updates.score !== undefined) set.score = updates.score;
    if (updates.avatarUrl === null) unset.avatarUrl = 1;
    else if (updates.avatarUrl !== undefined) set.avatarUrl = updates.avatarUrl;

    const update: Record<string, any> = { $set: set };
    if (Object.keys(unset).length > 0) update.$unset = unset;

    const doc = await UserModel.findOneAndUpdate({ _id: userId }, update, {
      returnDocument: 'after',
      lean: true,
    });
    return doc ? this.mapToUser(doc) : null;
  }

  async markLegacyLinked(userId: string, profileName: string): Promise<any | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    const doc = await UserModel.findOneAndUpdate(
      { _id: userId, legacyLinked: { $ne: true } },
      {
        legacyLinked: true,
        legacyProfileName: profileName,
        legacyLinkedAt: new Date(),
        updatedAt: new Date(),
      },
      { returnDocument: 'after', lean: true }
    );
    return doc ? this.mapToUser(doc) : null;
  }

  async resetLegacyLink(userId: string): Promise<boolean> {
    const res = await UserModel.updateOne(
      { externalId: userId, username: { $exists: true } },
      {
        $set: { legacyLinked: false, updatedAt: new Date() },
        $unset: { legacyProfileName: 1, legacyLinkedAt: 1 },
      }
    );
    return res.matchedCount > 0;
  }

  async searchLegacy(
    search: string,
    page = 1,
    limit = 10
  ): Promise<{ users: any[]; total: number }> {
    const term = search.trim();
    const conditions: Record<string, any>[] = [
      { externalId: { $not: /^auth:/ } },
      { $or: [{ username: { $exists: false } }, { username: null }] },
      { displayName: { $ne: 'Người chơi' } },
    ];
    if (term) {
      conditions.push({ displayName: { $regex: escapeRegex(term), $options: 'i' } });
    }

    const safePage = Math.max(1, Math.trunc(page) || 1);
    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 10, 1), 50);
    const query = { $and: conditions };

    const [total, docs] = await Promise.all([
      UserModel.countDocuments(query),
      UserModel.find(query)
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .lean<IUser[]>(),
    ]);
    return { users: docs.map((doc) => this.mapToUser(doc)), total };
  }

  async findLegacyByExternalId(externalId: string): Promise<any | null> {
    if (/^auth:/.test(externalId)) return null;
    const doc = await UserModel.findOne({
      externalId,
      $or: [{ username: { $exists: false } }, { username: null }],
    }).lean<IUser>();
    return doc ? this.mapToUser(doc) : null;
  }

  async findLegacyByExternalIds(externalIds: string[]): Promise<any[]> {
    const ids = [...new Set(externalIds.map((id) => String(id || '').trim()))].filter(
      (id) => id && !/^auth:/.test(id)
    );
    if (ids.length === 0) return [];
    const docs = await UserModel.find({
      externalId: { $in: ids },
      $or: [{ username: { $exists: false } }, { username: null }],
    }).lean<IUser[]>();
    return docs.map((doc) => this.mapToUser(doc));
  }

  async deleteLegacyByExternalIds(externalIds: string[]): Promise<number> {
    const ids = externalIds.filter((id) => id && !/^auth:/.test(id));
    if (ids.length === 0) return 0;
    const res = await UserModel.deleteMany({
      externalId: { $in: ids },
      $or: [{ username: { $exists: false } }, { username: null }],
    });
    return res.deletedCount || 0;
  }

  async updatePasswordHash(userId: string, passwordHash: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(userId)) return false;
    const res = await UserModel.updateOne({ _id: userId }, { passwordHash, updatedAt: new Date() });
    return res.matchedCount > 0;
  }

  async findPasswordHashById(userId: string): Promise<string | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    const userDoc = await UserModel.findById(userId).select('passwordHash').lean<IUser>();
    return userDoc?.passwordHash || null;
  }

  async setProfileId(userId: string, profileId: Types.ObjectId | null): Promise<boolean> {
    if (!Types.ObjectId.isValid(userId)) return false;
    const update = profileId
      ? { profileId, updatedAt: new Date() }
      : { $unset: { profileId: 1 }, updatedAt: new Date() };
    const res = await UserModel.updateOne({ _id: userId }, update);
    return res.matchedCount > 0;
  }

  async findByDisplayName(displayName: string): Promise<any | null> {
    const userDoc = await UserModel.findOne({ displayName }).lean<IUser>();
    if (!userDoc) return null;
    return this.mapToUser(userDoc);
  }

  async findByExcelName(excelName: string): Promise<any | null> {
    // First try to find by displayName
    let user = await this.findByDisplayName(excelName);
    if (user) return user;
    
    // Then try to find by mapping (will be implemented)
    return null;
  }

  async findAll(): Promise<any[]> {
    const userDocs = await UserModel.find().sort({ createdAt: -1 }).lean<IUser[]>();
    return userDocs.map(doc => this.mapToUser(doc));
  }

  async findAccounts(): Promise<any[]> {
    const userDocs = await UserModel.find({ username: { $exists: true, $ne: null } })
      .sort({ createdAt: -1 })
      .lean<IUser[]>();
    return userDocs.map(doc => this.mapToUser(doc));
  }

  async setManualRanking(
    userId: string,
    manualRanking: { wins: number; losses: number; draws: number; points: number[] }
  ): Promise<any | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    const doc = await UserModel.findOneAndUpdate(
      { _id: userId, username: { $exists: true, $ne: null } },
      {
        $set: {
          manualRanking: { ...manualRanking, updatedAt: new Date() },
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after', lean: true }
    );
    return doc ? this.mapToUser(doc) : null;
  }

  async clearManualRanking(userId: string): Promise<any | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    const doc = await UserModel.findOneAndUpdate(
      { _id: userId, username: { $exists: true, $ne: null } },
      { $unset: { manualRanking: 1 }, $set: { updatedAt: new Date() } },
      { returnDocument: 'after', lean: true }
    );
    return doc ? this.mapToUser(doc) : null;
  }

  async findPaginated(
    page: number,
    limit: number,
    search?: string,
    type: 'new' | 'legacy' | 'all' = 'all'
  ): Promise<{ users: any[]; total: number }> {
    const conditions: Record<string, any>[] = [];
    if (type === 'new') {
      conditions.push({ username: { $exists: true, $ne: null } });
    } else if (type === 'legacy') {
      conditions.push(
        { externalId: { $not: /^auth:/ } },
        { $or: [{ username: { $exists: false } }, { username: null }] }
      );
    }
    if (search && search.trim()) {
      conditions.push({ displayName: { $regex: escapeRegex(search.trim()), $options: 'i' } });
    }
    const query = conditions.length ? { $and: conditions } : {};

    const [total, docs] = await Promise.all([
      UserModel.countDocuments(query),
      UserModel.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<IUser[]>(),
    ]);

    return {
      users: docs.map(doc => this.mapToUser(doc)),
      total,
    };
  }

  async deleteUser(userId: string): Promise<boolean> {
    const res = await UserModel.deleteOne({ externalId: userId });
    return res.deletedCount > 0;
  }

  async updateScore(userId: string, score: number): Promise<any | null> {
    const userDoc = await UserModel.findOneAndUpdate(
      { externalId: userId },
      { score },
      { returnDocument: 'after' }
    );
    return userDoc ? this.mapToUser(userDoc) : null;
  }

  private mapToUser(doc: IUser): any {
    return {
      id: doc._id?.toString(),
      externalId: doc.externalId,
      username: doc.username,
      role: doc.role || 'PLAYER',
      profileId: doc.profileId?.toString(),
      displayName: doc.displayName,
      score: doc.score,
      avatarUrl: doc.avatarUrl,
      manualRanking: doc.manualRanking
        ? {
            wins: doc.manualRanking.wins || 0,
            losses: doc.manualRanking.losses || 0,
            draws: doc.manualRanking.draws || 0,
            points: Array.isArray(doc.manualRanking.points) ? [...doc.manualRanking.points] : [],
            updatedAt: doc.manualRanking.updatedAt,
          }
        : undefined,
      legacyLinked: doc.legacyLinked === true,
      legacyProfileName: doc.legacyProfileName,
      legacyLinkedAt: doc.legacyLinkedAt,
      createdAt: doc.createdAt,
    };
  }
}