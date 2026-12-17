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

  async createAuthUser(
    username: string,
    passwordHash: string,
    displayName: string,
    gameId?: string
  ): Promise<any> {
    const userDoc = await UserModel.create({
      username: username.trim().toLowerCase(),
      passwordHash,
      displayName,
      score: 15,
      role: 'PLAYER',
      ...(gameId ? { gameId } : {}),
    });
    return this.mapToUser(userDoc);
  }

  async updateAuthProfile(
    userId: string,
    updates: { displayName?: string; score?: number; avatarUrl?: string | null; gameId?: string | null }
  ): Promise<any | null> {
    if (!Types.ObjectId.isValid(userId)) return null;

    const set: Record<string, any> = { updatedAt: new Date() };
    const unset: Record<string, 1> = {};
    if (updates.displayName !== undefined) set.displayName = updates.displayName;
    if (updates.score !== undefined) set.score = updates.score;
    if (updates.avatarUrl === null) unset.avatarUrl = 1;
    else if (updates.avatarUrl !== undefined) set.avatarUrl = updates.avatarUrl;
    if (updates.gameId === null) unset.gameId = 1;
    else if (updates.gameId !== undefined) set.gameId = updates.gameId;

    const update: Record<string, any> = { $set: set };
    if (Object.keys(unset).length > 0) update.$unset = unset;

    const doc = await UserModel.findOneAndUpdate({ _id: userId }, update, {
      returnDocument: 'after',
      lean: true,
    });
    return doc ? this.mapToUser(doc) : null;
  }

  async updateScore(userId: string, score: number): Promise<void> {
    if (!Types.ObjectId.isValid(userId)) return;
    await UserModel.updateOne({ _id: userId }, { $set: { score, updatedAt: new Date() } });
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

  async findCreationTimesByIds(
    userIds: string[]
  ): Promise<Array<{ userId: string; createdAt: number }>> {
    const ids = [...new Set(userIds)].filter((id) => Types.ObjectId.isValid(id));
    if (ids.length === 0) return [];
    const docs = await UserModel.find({ _id: { $in: ids } })
      .select('_id createdAt')
      .lean<IUser[]>();
    return docs.flatMap((doc) => {
      const raw: unknown = doc.createdAt;
      const createdAt = raw instanceof Date
        ? raw.getTime()
        : typeof raw === 'number'
          ? raw
          : Date.parse(String(raw ?? ''));
      return Number.isFinite(createdAt)
        ? [{ userId: String(doc._id), createdAt }]
        : [];
    });
  }

  async findByIds(userIds: string[]): Promise<any[]> {
    const ids = [...new Set(userIds)].filter((id) => Types.ObjectId.isValid(id));
    if (ids.length === 0) return [];
    const docs = await UserModel.find({ _id: { $in: ids } })
      .select('username role displayName score avatarUrl gameId manualRanking equippedCosmetics')
      .lean<IUser[]>();
    return docs.map((doc) => this.mapToUser(doc));
  }

  async findProfilesByIds(
    userIds: string[]
  ): Promise<
    Array<{ id: string; displayName: string; avatarUrl?: string; cosmetics?: Record<string, string> }>
  > {
    const ids = [...new Set(userIds)].filter((id) => Types.ObjectId.isValid(id));
    if (ids.length === 0) return [];
    const docs = await UserModel.find({ _id: { $in: ids } })
      .select('displayName avatarUrl equippedCosmetics')
      .lean<IUser[]>();
    return docs.map((doc) => ({
      id: String(doc._id),
      displayName: doc.displayName,
      ...(doc.avatarUrl ? { avatarUrl: doc.avatarUrl } : {}),
      ...(doc.equippedCosmetics ? { cosmetics: { ...doc.equippedCosmetics } } : {}),
    }));
  }

  async findAccounts(): Promise<any[]> {
    const userDocs = await UserModel.find({ username: { $exists: true, $ne: null } })
      // Snapshot leaderboard/badge/roster chỉ cần danh tính: bỏ hash + pity để khỏi kéo vô việc.
      .select('-passwordHash -gachaPity')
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
    search?: string
  ): Promise<{ users: any[]; total: number }> {
    const conditions: Record<string, any>[] = [];
    if (search && search.trim()) {
      const pattern = { $regex: escapeRegex(search.trim()), $options: 'i' };
      conditions.push({ $or: [{ displayName: pattern }, { gameId: pattern }] });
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
    if (!Types.ObjectId.isValid(userId)) return false;
    const res = await UserModel.deleteOne({ _id: userId });
    return res.deletedCount > 0;
  }

  private mapToUser(doc: IUser): any {
    return {
      id: doc._id?.toString(),
      username: doc.username,
      role: doc.role || 'PLAYER',
      displayName: doc.displayName,
      score: doc.score,
      avatarUrl: doc.avatarUrl,
      gameId: doc.gameId,
      gachaTokens: Number(doc.gachaTokens) || 0,
      cosmetics: doc.equippedCosmetics ? { ...doc.equippedCosmetics } : undefined,
      manualRanking: doc.manualRanking
        ? {
            wins: doc.manualRanking.wins || 0,
            losses: doc.manualRanking.losses || 0,
            draws: doc.manualRanking.draws || 0,
            points: Array.isArray(doc.manualRanking.points) ? [...doc.manualRanking.points] : [],
            updatedAt: doc.manualRanking.updatedAt,
          }
        : undefined,
      createdAt: doc.createdAt,
    };
  }
}