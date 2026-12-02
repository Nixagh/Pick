import { RoomPreset, RoomPresetConfig } from '@banpick/shared';
import { Types } from 'mongoose';
import { RoomPresetModel } from '../models/RoomPreset.model';
import { RoomPresetConfigSchema } from '../dtos/roomPreset';
import { HttpError } from '../utils/httpError';

/** Preset mặc định khi DB chưa có bản ghi nào — không cần seed/migration. */
export const DEFAULT_ROOM_PRESETS: RoomPreset[] = [
  {
    id: 'default:2v2-nhanh',
    name: '2v2 nhanh',
    description: '2 đội · Top 4 · đếm ngược 20 giây',
    order: 0,
    config: {
      maxPlayers: 4,
      numCaptains: 2,
      teamAssignmentMode: 'CAPTAIN_DRAFT',
      captainSelectionMethod: 'RANDOM',
      draftPattern: [1, 2, 1],
      turnTimeout: 20,
      firstPickCaptainIndex: 0,
      team1Name: 'Team Xanh',
      team2Name: 'Team Đỏ',
      teamColors: ['blue', 'red'],
      spinMode: 'TRADITIONAL',
      spinTheme: 'GLOOMY',
      minigameEnabled: false,
      clanPickMode: 'HOST_REROLL',
      clanPickAllowDuplicates: false,
      playerSelectionMode: 'RECENT_WINDOW',
    },
  },
  {
    id: 'default:4-doi-8-nguoi',
    name: '4 đội · 8 người',
    description: 'SanHai tranh bá · Top 8 · Snake 1-2-1-1-1',
    order: 1,
    config: {
      maxPlayers: 8,
      numCaptains: 4,
      teamAssignmentMode: 'CAPTAIN_DRAFT',
      captainSelectionMethod: 'RANDOM',
      draftPattern: [1, 2, 1, 1, 1],
      turnTimeout: 30,
      firstPickCaptainIndex: 0,
      team1Name: 'Team 1',
      team2Name: 'Team 2',
      teamNames: ['Team 1', 'Team 2', 'Team 3', 'Team 4'],
      teamColors: ['blue', 'red', 'emerald', 'amber'],
      spinMode: 'TRADITIONAL',
      spinTheme: 'GLOOMY',
      minigameEnabled: true,
      minigameMode: 'FIRST_PICK',
      clanPickMode: 'HOST_REROLL',
      clanPickAllowDuplicates: false,
      playerSelectionMode: 'RECENT_WINDOW',
    },
  },
  {
    id: 'default:giao-luu-12',
    name: 'Giao lưu · 12 người',
    description: '2 đội 6v6 · chia đội tự động theo Tier',
    order: 2,
    config: {
      maxPlayers: 12,
      numCaptains: 2,
      teamAssignmentMode: 'AUTO_TIER',
      captainSelectionMethod: 'RANDOM',
      draftPattern: [1, 2, 1, 1, 1],
      turnTimeout: 30,
      firstPickCaptainIndex: 0,
      team1Name: 'Team Xanh',
      team2Name: 'Team Đỏ',
      teamColors: ['blue', 'red'],
      spinMode: 'NEW_V2',
      spinTheme: 'NIGHT',
      minigameEnabled: false,
      clanPickMode: 'HOST_REROLL',
      clanPickAllowDuplicates: false,
      playerSelectionMode: 'RECENT_WINDOW',
    },
  },
];

const PRESET_CONFIG_KEYS = [
  'maxPlayers',
  'numCaptains',
  'captainSelectionMethod',
  'captainTierPickMode',
  'teamAssignmentMode',
  'playerSelectionMode',
  'minigameEnabled',
  'minigameMode',
  'clanPickMode',
  'clanPickAllowDuplicates',
  'draftPattern',
  'turnTimeout',
  'firstPickCaptainIndex',
  'team1Name',
  'team2Name',
  'teamNames',
  'teamColors',
  'spinMode',
  'spinTheme',
] as const;

/**
 * Dựng lại config chỉ từ whitelist field host được phép — chống dữ liệu admin cũ/hỏng
 * mang theo field ngoài quyền (event %, trọng số chọn Top...).
 */
export const sanitizePresetConfig = (raw: unknown): RoomPresetConfig => {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const picked: Record<string, unknown> = {};
  for (const key of PRESET_CONFIG_KEYS) {
    if (source[key] !== undefined) picked[key] = source[key];
  }
  const parsed = RoomPresetConfigSchema.safeParse(picked);
  if (!parsed.success) {
    throw new HttpError(`Preset không hợp lệ: ${parsed.error.issues[0]?.message || 'sai định dạng'}`, 400);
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

export class RoomPresetService {
  public async list(): Promise<RoomPreset[]> {
    const docs = await RoomPresetModel.find().sort({ order: 1, createdAt: 1 }).lean();
    if (!docs.length) return DEFAULT_ROOM_PRESETS;
    return docs.map(toPreset);
  }

  public async getById(id: string): Promise<RoomPreset | null> {
    if (id.startsWith('default:')) {
      return DEFAULT_ROOM_PRESETS.find((preset) => preset.id === id) || null;
    }
    if (!Types.ObjectId.isValid(id)) return null;
    const doc = await RoomPresetModel.findById(id).lean();
    return doc ? toPreset(doc) : null;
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
    });
    return toPreset(doc.toObject());
  }

  public async update(
    id: string,
    input: { name: string; description?: string; order?: number; config: unknown }
  ): Promise<RoomPreset | null> {
    if (id.startsWith('default:') || !Types.ObjectId.isValid(id)) return null;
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
    if (id.startsWith('default:') || !Types.ObjectId.isValid(id)) return false;
    const result = await RoomPresetModel.deleteOne({ _id: id });
    return result.deletedCount === 1;
  }

  /** Xóa toàn bộ bản ghi để quay về bộ preset mặc định trong code. */
  public async deleteAll(): Promise<number> {
    const result = await RoomPresetModel.deleteMany({});
    return result.deletedCount || 0;
  }
}

export const roomPresetService = new RoomPresetService();
