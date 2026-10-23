import { Types } from 'mongoose';
import { PlayerProfileModel, IPlayerProfile, ProfileClaimStatus } from '../models/PlayerProfile.model';
import { escapeRegex } from '../utils/playerName';

export interface ProfileRecord {
  id: string;
  canonicalName: string;
  displayName: string;
  aliases: string[];
  avatarUrl?: string;
  userId?: string;
  claimStatus: ProfileClaimStatus;
  mergedInto?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const mapProfile = (doc: any): ProfileRecord => ({
  id: doc._id?.toString(),
  canonicalName: doc.canonicalName,
  displayName: doc.displayName,
  aliases: doc.aliases || [],
  avatarUrl: doc.avatarUrl,
  userId: doc.userId?.toString(),
  claimStatus: doc.claimStatus || 'UNCLAIMED',
  mergedInto: doc.mergedInto?.toString(),
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

export class PlayerProfileRepository {
  async findAll(): Promise<ProfileRecord[]> {
    const docs = await PlayerProfileModel.find().lean<IPlayerProfile[]>();
    return docs.map(mapProfile);
  }

  async findById(profileId: string): Promise<ProfileRecord | null> {
    if (!Types.ObjectId.isValid(profileId)) return null;
    const doc = await PlayerProfileModel.findById(profileId).lean<IPlayerProfile>();
    return doc ? mapProfile(doc) : null;
  }

  async findByUserId(userId: string): Promise<ProfileRecord | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    const doc = await PlayerProfileModel.findOne({
      userId: new Types.ObjectId(userId),
      claimStatus: { $ne: 'MERGED' },
    }).lean<IPlayerProfile>();
    return doc ? mapProfile(doc) : null;
  }

  async findNameOwner(name: string): Promise<ProfileRecord | null> {
    const doc = await PlayerProfileModel.findOne({
      claimStatus: { $ne: 'MERGED' },
      $or: [{ canonicalName: name }, { aliases: name }],
    }).lean<IPlayerProfile>();
    return doc ? mapProfile(doc) : null;
  }

  async search(search: string, limit = 50): Promise<ProfileRecord[]> {
    const query: any = { claimStatus: { $ne: 'MERGED' } };
    const term = search.trim();
    if (term) {
      const regex = new RegExp(escapeRegex(term), 'i');
      query.$or = [{ displayName: regex }, { canonicalName: regex }, { aliases: regex }];
    }
    const docs = await PlayerProfileModel.find(query)
      .sort({ updatedAt: -1 })
      .limit(limit)
      .lean<IPlayerProfile[]>();
    return docs.map(mapProfile);
  }

  async upsertByName(
    canonicalName: string,
    displayName: string,
    avatarUrl?: string
  ): Promise<ProfileRecord> {
    const update: any = {
      $setOnInsert: {
        canonicalName,
        displayName,
        aliases: [],
        claimStatus: 'UNCLAIMED',
      },
    };
    if (avatarUrl) update.$set = { avatarUrl };

    const doc = await PlayerProfileModel.findOneAndUpdate({ canonicalName }, update, {
      upsert: true,
      returnDocument: 'after',
      lean: true,
    });
    return mapProfile(doc);
  }

  async updateMeta(
    profileId: string,
    updates: { displayName?: string; avatarUrl?: string | null }
  ): Promise<ProfileRecord | null> {
    if (!Types.ObjectId.isValid(profileId)) return null;

    const set: Record<string, any> = { updatedAt: new Date() };
    const unset: Record<string, 1> = {};
    if (updates.displayName !== undefined) set.displayName = updates.displayName;
    if (updates.avatarUrl === null) unset.avatarUrl = 1;
    else if (updates.avatarUrl !== undefined) set.avatarUrl = updates.avatarUrl;

    const update: Record<string, any> = { $set: set };
    if (Object.keys(unset).length > 0) update.$unset = unset;

    const doc = await PlayerProfileModel.findByIdAndUpdate(profileId, update, {
      returnDocument: 'after',
      lean: true,
    });
    return doc ? mapProfile(doc) : null;
  }

  async addAlias(profileId: string, alias: string): Promise<ProfileRecord | null> {
    if (!Types.ObjectId.isValid(profileId)) return null;
    const doc = await PlayerProfileModel.findByIdAndUpdate(
      profileId,
      { $addToSet: { aliases: alias }, $set: { updatedAt: new Date() } },
      { returnDocument: 'after', lean: true }
    );
    return doc ? mapProfile(doc) : null;
  }

  async removeAlias(profileId: string, alias: string): Promise<ProfileRecord | null> {
    if (!Types.ObjectId.isValid(profileId)) return null;
    const doc = await PlayerProfileModel.findByIdAndUpdate(
      profileId,
      { $pull: { aliases: alias }, $set: { updatedAt: new Date() } },
      { returnDocument: 'after', lean: true }
    );
    return doc ? mapProfile(doc) : null;
  }

  async setClaim(profileId: string, userId: Types.ObjectId | null): Promise<ProfileRecord | null> {
    if (!Types.ObjectId.isValid(profileId)) return null;
    const doc = await PlayerProfileModel.findByIdAndUpdate(
      profileId,
      userId
        ? { userId, claimStatus: 'CLAIMED', updatedAt: new Date() }
        : { $unset: { userId: 1 }, claimStatus: 'UNCLAIMED', updatedAt: new Date() },
      { returnDocument: 'after', lean: true }
    );
    return doc ? mapProfile(doc) : null;
  }

  async markMerged(sourceId: string, targetId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(sourceId) || !Types.ObjectId.isValid(targetId)) return false;
    const res = await PlayerProfileModel.updateOne(
      { _id: sourceId },
      { claimStatus: 'MERGED', mergedInto: new Types.ObjectId(targetId), updatedAt: new Date() }
    );
    return res.matchedCount > 0;
  }

  async clearUserProfile(userId: string): Promise<void> {
    if (!Types.ObjectId.isValid(userId)) return;
    await PlayerProfileModel.updateOne(
      { userId: new Types.ObjectId(userId), claimStatus: { $ne: 'MERGED' } },
      { $unset: { userId: 1 }, claimStatus: 'UNCLAIMED', updatedAt: new Date() }
    );
  }
}
