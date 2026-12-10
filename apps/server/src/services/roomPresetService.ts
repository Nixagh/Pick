import { RoomPreset, RoomPresetConfig, RoomState } from '@banpick/shared';
import { Types } from 'mongoose';
import { RoomPresetModel } from '../models/RoomPreset.model';
import { RoomPresetConfigSchema } from '../dtos/roomPreset';
import { HttpError } from '../utils/httpError';

const PRESET_CONFIG_KEYS = [
  'teamFormat',
  'maxPlayers',
  'numCaptains',
  'captainSelectionMethod',
  'captainTierPickMode',
  'teamAssignmentMode',
  'draftPattern',
  'turnTimeout',
  'firstPickCaptainIndex',
  'team1Name',
  'team2Name',
  'teamNames',
  'teamColors',
  'spinMode',
  'spinTheme',
  'eventProbabilities',
  'playerSelectionMode',
  'playerSelectionWindowSize',
  'playerSelectionFullWindowPolicy',
  'playerSelectionWeights',
  'playerSelectionZeroGuarantee',
  'playerSelectionLossStreakRest',
  'playerSelectionLossStreakCount',
  'randomFormatWeights',
  'betRules',
  'paymentRules',
  'minigameEnabled',
  'minigameMode',
  'clanPickMode',
  'clanPickAllowDuplicates',
] as const;

/** Dựng lại config chỉ từ các key hợp lệ của RoomConfig — chống field lạ trong DB. */
export const sanitizePresetConfig = (raw: unknown): RoomPresetConfig => {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const picked: Record<string, unknown> = {};
  for (const key of PRESET_CONFIG_KEYS) {
    if (source[key] !== undefined) picked[key] = source[key];
  }
  const parsed = RoomPresetConfigSchema.safeParse(picked);
  if (!parsed.success) {
    throw new HttpError(
      `Preset không hợp lệ: ${parsed.error.issues[0]?.message || 'sai định dạng'}`,
      400
    );
  }
  return parsed.data as RoomPresetConfig;
};

const assertPresetCapacity = (config: RoomPresetConfig): void => {
  if (config.maxPlayers !== undefined && config.numCaptains !== undefined) {
    if (config.numCaptains > config.maxPlayers) {
      throw new HttpError('Số đội trưởng không được lớn hơn số người vào Top', 400);
    }
  }
};

const toPreset = (doc: any): RoomPreset => ({
  id: String(doc._id),
  name: doc.name,
  description: doc.description || undefined,
  order: Number(doc.order) || 0,
  config: sanitizePresetConfig(doc.config),
});

export interface RoomConfigSnapshot {
  code: string;
  status: RoomState['status'];
  config: RoomPresetConfig;
}

export class RoomPresetService {
  public async list(): Promise<RoomPreset[]> {
    const docs = await RoomPresetModel.find().sort({ order: 1, createdAt: 1 }).lean();
    return docs.map(toPreset);
  }

  public async getById(id: string): Promise<RoomPreset | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const doc = await RoomPresetModel.findById(id).lean();
    return doc ? toPreset(doc) : null;
  }

  /** Chụp toàn bộ config của phòng đang cấu hình để admin lưu thành preset. */
  public snapshotFromRoom(room: RoomState): RoomConfigSnapshot {
    const clone = JSON.parse(JSON.stringify(room.config)) as RoomPresetConfig;
    return {
      code: room.code,
      status: room.status,
      config: sanitizePresetConfig(clone),
    };
  }

  public async create(input: {
    name: string;
    description?: string;
    order?: number;
    config: unknown;
  }): Promise<RoomPreset> {
    const config = sanitizePresetConfig(input.config);
    assertPresetCapacity(config);
    const count = await RoomPresetModel.countDocuments();
    const doc = await RoomPresetModel.create({
      name: input.name,
      description: input.description,
      order: input.order ?? count,
      config,
    } as any);
    return toPreset(doc.toObject());
  }

  public async update(
    id: string,
    input: { name: string; description?: string; order?: number; config: unknown }
  ): Promise<RoomPreset | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const config = sanitizePresetConfig(input.config);
    assertPresetCapacity(config);
    const doc = await RoomPresetModel.findByIdAndUpdate(
      id,
      { $set: { name: input.name, description: input.description, order: input.order, config } },
      { new: true }
    ).lean();
    return doc ? toPreset(doc) : null;
  }

  public async delete(id: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(id)) return false;
    const result = await RoomPresetModel.deleteOne({ _id: id });
    return result.deletedCount === 1;
  }

  public async deleteAll(): Promise<number> {
    const result = await RoomPresetModel.deleteMany({});
    return result.deletedCount || 0;
  }
}

export const roomPresetService = new RoomPresetService();
