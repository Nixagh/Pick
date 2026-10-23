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

  async searchLegacy(search: string, limit = 20): Promise<any[]> {
    const term = search.trim();
    const conditions: Record<string, any>[] = [
      { externalId: { $not: /^auth:/ } },
      { $or: [{ username: { $exists: false } }, { username: null }] },
      { displayName: { $ne: 'Người chơi' } },
    ];
    if (term) {
      conditions.push({ displayName: { $regex: escapeRegex(term), $options: 'i' } });
    }

    const docs = await UserModel.find({ $and: conditions })
      .sort({ createdAt: -1 })
      .limit(Math.min(Math.max(limit, 1), 50))
      .lean<IUser[]>();
    return docs.map((doc) => this.mapToUser(doc));
  }

  async findLegacyByExternalId(externalId: string): Promise<any | null> {
    if (/^auth:/.test(externalId)) return null;
    const doc = await UserModel.findOne({
      externalId,
      $or: [{ username: { $exists: false } }, { username: null }],
    }).lean<IUser>();
    return doc ? this.mapToUser(doc) : null;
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

  async findPaginated(page: number, limit: number, search?: string): Promise<{ users: any[]; total: number }> {
    const query: any = {};
    if (search && search.trim()) {
      query.displayName = { $regex: search.trim(), $options: 'i' };
    }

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
      legacyLinked: doc.legacyLinked === true,
      legacyProfileName: doc.legacyProfileName,
      legacyLinkedAt: doc.legacyLinkedAt,
      createdAt: doc.createdAt,
    };
  }
}