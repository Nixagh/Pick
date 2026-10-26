import { Schema, model, Document } from 'mongoose';
import type { FullWindowParticipationPolicy, SpinMode, SpinTheme } from '@banpick/shared';

export const SPIN_CONFIG_KEY = 'default';

export interface ISpinEventProbabilities {
  ufo: number;
  lightning: number;
  sunbeam: number;
  police: number;
  tornado: number;
}

export interface ISpinConfig extends Document {
  key: string;
  eventProbabilities: ISpinEventProbabilities;
  defaultSpinMode: SpinMode;
  defaultTheme: SpinTheme;
  selectionHistoryWindow: number;
  selectionFullWindowPolicy: FullWindowParticipationPolicy;
  createdAt: Date;
  updatedAt: Date;
}

const SpinEventProbabilitiesSchema = new Schema<ISpinEventProbabilities>(
  {
    ufo: { type: Number, required: true },
    lightning: { type: Number, required: true },
    sunbeam: { type: Number, required: true },
    police: { type: Number, required: true },
    tornado: { type: Number, required: true },
  },
  { _id: false },
);

const SpinConfigSchema = new Schema<ISpinConfig>(
  {
    key: { type: String, required: true, unique: true, default: SPIN_CONFIG_KEY },
    eventProbabilities: { type: SpinEventProbabilitiesSchema, required: true },
    defaultSpinMode: { type: String, enum: ['TRADITIONAL', 'NEW_V2'], required: true },
    defaultTheme: { type: String, enum: ['DAY', 'NIGHT', 'GLOOMY'], required: true },
    selectionHistoryWindow: { type: Number, required: true, default: 5, min: 1, max: 20 },
    selectionFullWindowPolicy: {
      type: String,
      enum: ['ALLOW', 'REST'],
      required: true,
      default: 'ALLOW',
    },
  },
  { timestamps: true, versionKey: false },
);

export const SpinConfigModel = model<ISpinConfig>('SpinConfig', SpinConfigSchema);
