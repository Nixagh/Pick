import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { Types } from 'mongoose';
import { config } from '../../config';
import {
  BGM_SLOTS,
  BgmConfigModel,
  BgmSlot,
  BgmTrackModel,
  IBgmTrack,
} from '../../models/Bgm.model';
import { HttpError } from '../../utils/httpError';
import {
  BgmSlotConfigInput,
  normalizeAudioUpload,
  normalizeBgmRemoteUrl,
  normalizeBgmTrackName,
} from './bgmValidation';

const CONFIG_KEY = 'default';
const PUBLIC_MEDIA_PREFIX = '/media/bgm';

interface AdminTrackView {
  id: string;
  name: string;
  kind: 'url' | 'file';
  url: string | null;
  originalName?: string;
  mimeType?: string;
  size?: number;
  createdAt: Date;
}

interface PublicTrackView {
  id: string;
  name: string;
  url: string;
}

type SlotView<T> = Record<BgmSlot, T>;

const publicTrackUrl = (track: IBgmTrack): string | null => {
  if (track.kind === 'url') return track.url || null;
  if (!track.storageKey) return null;
  return `${PUBLIC_MEDIA_PREFIX}/${encodeURIComponent(track.storageKey)}`;
};

const adminTrackView = (track: IBgmTrack): AdminTrackView => ({
  id: String(track._id),
  name: track.name,
  kind: track.kind,
  url: publicTrackUrl(track),
  ...(track.originalName ? { originalName: track.originalName } : {}),
  ...(track.mimeType ? { mimeType: track.mimeType } : {}),
  ...(typeof track.size === 'number' ? { size: track.size } : {}),
  createdAt: track.createdAt,
});

const slotView = (source?: { mode?: string; trackIds?: string[] } | null): BgmSlotConfigInput => ({
  mode:
    source?.mode === 'single' || source?.mode === 'shuffle' || source?.mode === 'sequence'
      ? source.mode
      : 'sequence',
  trackIds: Array.isArray(source?.trackIds) ? [...source.trackIds] : [],
});

const DEFAULT_SLOT_CONFIG = { mode: 'sequence', trackIds: [] };

const ensureConfig = async () => {
  const existing = await BgmConfigModel.findOne({ key: CONFIG_KEY });
  if (existing) return existing;

  try {
    return await BgmConfigModel.findOneAndUpdate(
      { key: CONFIG_KEY },
      {
        $setOnInsert: {
          key: CONFIG_KEY,
          lobby: { ...DEFAULT_SLOT_CONFIG, trackIds: [] },
          draft: { ...DEFAULT_SLOT_CONFIG, trackIds: [] },
          summary: { ...DEFAULT_SLOT_CONFIG, trackIds: [] },
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );
  } catch {
    const fallback = await BgmConfigModel.findOne({ key: CONFIG_KEY });
    if (!fallback) throw new HttpError('Không khởi tạo được cấu hình nhạc nền', 500);
    return fallback;
  }
};

const assertTrackIdsExist = async (trackIds: string[]): Promise<void> => {
  if (trackIds.length === 0) return;
  const existing = await BgmTrackModel.find({ _id: { $in: trackIds } })
    .select('_id')
    .lean();
  if (existing.length !== new Set(trackIds).size) {
    throw new HttpError('Có bài nhạc không tồn tại hoặc đã bị xóa', 400);
  }
};

const requireTrack = async (id: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw new HttpError('Mã bài nhạc không hợp lệ', 400);
  }
  const track = await BgmTrackModel.findById(id);
  if (!track) throw new HttpError('Không tìm thấy bài nhạc', 404);
  return track;
};

const removeStoredFile = async (track: IBgmTrack): Promise<void> => {
  if (track.kind !== 'file' || !track.storageKey) return;
  const filePath = path.join(config.bgmUploadDir, path.basename(track.storageKey));
  try {
    await fs.unlink(filePath);
  } catch (error: any) {
    if (error?.code !== 'ENOENT') {
      console.warn(`Không xóa được tệp nhạc ${track.storageKey}:`, error?.message || error);
    }
  }
};

export const bgmService = {
  async getAdminState() {
    const [tracks, configDoc] = await Promise.all([
      BgmTrackModel.find().sort({ createdAt: -1 }),
      ensureConfig(),
    ]);
    const trackIds = new Set(tracks.map((track) => String(track._id)));
    const slots = {} as SlotView<BgmSlotConfigInput>;
    for (const slot of BGM_SLOTS) {
      const slotConfig = slotView(configDoc[slot]);
      slots[slot] = {
        mode: slotConfig.mode,
        trackIds: slotConfig.trackIds.filter((id) => trackIds.has(id)),
      };
    }

    return {
      tracks: tracks.map(adminTrackView),
      slots,
      maxFileBytes: config.bgmMaxFileBytes,
    };
  },

  async getPublicConfig() {
    const [tracks, configDoc] = await Promise.all([
      BgmTrackModel.find(),
      ensureConfig(),
    ]);
    const byId = new Map(tracks.map((track) => [String(track._id), track]));

    const slots = {} as SlotView<{ mode: string; tracks: PublicTrackView[] }>;
    for (const slot of BGM_SLOTS) {
      const slotConfig = slotView(configDoc[slot]);
      const allowed: PublicTrackView[] = [];
      for (const id of slotConfig.trackIds) {
        const track = byId.get(id);
        if (!track) continue;
        const url = publicTrackUrl(track);
        if (!url) continue;
        allowed.push({ id, name: track.name, url });
      }
      slots[slot] = { mode: slotConfig.mode, tracks: allowed };
    }

    const latest = Math.max(
      configDoc.updatedAt?.getTime() ?? 0,
      ...tracks.map((track) => track.updatedAt?.getTime() ?? 0),
      0,
    );

    return { version: String(latest), slots };
  },

  async createUrlTrack(input: { name: unknown; url: unknown }) {
    const track = await BgmTrackModel.create({
      name: normalizeBgmTrackName(input.name),
      kind: 'url',
      url: normalizeBgmRemoteUrl(input.url),
    });
    return adminTrackView(track);
  },

  async createFileTrack(input: {
    name: unknown;
    filename: unknown;
    mimeType: unknown;
    data: Buffer;
  }) {
    if (!Buffer.isBuffer(input.data) || input.data.length === 0) {
      throw new HttpError('Tệp nhạc rỗng hoặc không hợp lệ', 400);
    }
    if (input.data.length > config.bgmMaxFileBytes) {
      const maxMb = Math.floor(config.bgmMaxFileBytes / (1024 * 1024));
      throw new HttpError(`Tệp nhạc vượt quá giới hạn ${maxMb} MB`, 413);
    }

    const { extension, mimeType } = normalizeAudioUpload(input.filename, input.mimeType);
    const name = normalizeBgmTrackName(input.name);
    const storageKey = `${Date.now()}-${crypto.randomUUID()}${extension}`;
    const filePath = path.join(config.bgmUploadDir, storageKey);

    await fs.mkdir(config.bgmUploadDir, { recursive: true });
    await fs.writeFile(filePath, input.data);

    try {
      const track = await BgmTrackModel.create({
        name,
        kind: 'file',
        storageKey,
        originalName:
          typeof input.filename === 'string'
            ? path.basename(input.filename).slice(0, 200)
            : undefined,
        mimeType,
        size: input.data.length,
      });
      return adminTrackView(track);
    } catch (error) {
      await fs.unlink(filePath).catch(() => undefined);
      throw error;
    }
  },

  async updateTrack(id: string, input: { name?: unknown; url?: unknown }) {
    const track = await requireTrack(id);
    const changes: Record<string, unknown> = {};

    if (input.name !== undefined) {
      changes.name = normalizeBgmTrackName(input.name);
    }
    if (input.url !== undefined) {
      if (track.kind !== 'url') {
        throw new HttpError('Chỉ bài nhạc dạng URL mới sửa được đường dẫn', 400);
      }
      changes.url = normalizeBgmRemoteUrl(input.url);
    }
    if (Object.keys(changes).length === 0) {
      throw new HttpError('Không có thông tin nào cần cập nhật', 400);
    }

    const updated = await BgmTrackModel.findByIdAndUpdate(
      track._id,
      { $set: changes },
      { new: true, runValidators: true },
    );
    if (!updated) throw new HttpError('Không tìm thấy bài nhạc', 404);
    return adminTrackView(updated);
  },

  async deleteTrack(id: string) {
    const track = await requireTrack(id);
    await track.deleteOne();
    await removeStoredFile(track);

    const pull = Object.fromEntries(
      BGM_SLOTS.map((slot) => [`${slot}.trackIds`, String(track._id)]),
    );
    await BgmConfigModel.updateMany({}, { $pull: pull }).catch(() => undefined);

    return { success: true };
  },

  async updateConfig(input: Partial<Record<BgmSlot, BgmSlotConfigInput>>) {
    const allTrackIds = [...new Set(Object.values(input).flatMap((slot) => slot?.trackIds ?? []))];
    await assertTrackIdsExist(allTrackIds);

    const set = Object.fromEntries(
      Object.entries(input).map(([slot, value]) => [slot, value]),
    );
    await BgmConfigModel.findOneAndUpdate(
      { key: CONFIG_KEY },
      { $set: set },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );

    return bgmService.getAdminState();
  },
};
