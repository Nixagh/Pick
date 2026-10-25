import { Schema, model, Document } from 'mongoose';

export const BGM_SLOTS = ['lobby', 'draft', 'summary'] as const;
export type BgmSlot = (typeof BGM_SLOTS)[number];

export const BGM_PLAYBACK_MODES = ['single', 'sequence', 'shuffle'] as const;
export type BgmPlaybackMode = (typeof BGM_PLAYBACK_MODES)[number];

export type BgmTrackKind = 'url' | 'file';

export interface IBgmTrack extends Document {
  name: string;
  kind: BgmTrackKind;
  url?: string;
  storageKey?: string;
  originalName?: string;
  mimeType?: string;
  size?: number;
  createdAt: Date;
  updatedAt: Date;
}

const BgmTrackSchema = new Schema<IBgmTrack>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    kind: { type: String, enum: ['url', 'file'], required: true },
    url: { type: String, trim: true },
    storageKey: { type: String },
    originalName: { type: String },
    mimeType: { type: String },
    size: { type: Number },
  },
  { timestamps: true, versionKey: false },
);

export const BgmTrackModel = model<IBgmTrack>('BgmTrack', BgmTrackSchema);

export interface IBgmSlotConfig {
  mode: BgmPlaybackMode;
  trackIds: string[];
}

export interface IBgmConfig extends Document {
  key: string;
  lobby: IBgmSlotConfig;
  draft: IBgmSlotConfig;
  summary: IBgmSlotConfig;
  createdAt: Date;
  updatedAt: Date;
}

const BgmSlotConfigSchema = new Schema<IBgmSlotConfig>(
  {
    mode: { type: String, enum: BGM_PLAYBACK_MODES, default: 'sequence' },
    trackIds: { type: [String], default: [] },
  },
  { _id: false },
);

const BgmConfigSchema = new Schema<IBgmConfig>(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    lobby: { type: BgmSlotConfigSchema, default: () => ({}) },
    draft: { type: BgmSlotConfigSchema, default: () => ({}) },
    summary: { type: BgmSlotConfigSchema, default: () => ({}) },
  },
  { timestamps: true, versionKey: false },
);

export const BgmConfigModel = model<IBgmConfig>('BgmConfig', BgmConfigSchema);
