import { Schema, model, Document } from 'mongoose';
import {
  DEFAULT_SPIN_EVENT_PROBABILITIES,
  FullWindowParticipationPolicy,
  SpinEventProbabilities,
  SpinMode,
  SpinTheme,
} from '@banpick/shared';

export const SPIN_CONFIG_KEY = 'default';

export interface ISpinConfig extends Document {
  key: string;
  eventProbabilities: SpinEventProbabilities;
  defaultSpinMode: SpinMode;
  defaultTheme: SpinTheme;
  selectionHistoryWindow: number;
  selectionFullWindowPolicy: FullWindowParticipationPolicy;
  selectionWeights?: number[];
  selectionZeroGuarantee?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const SpinEventProbabilitiesSchema = new Schema<SpinEventProbabilities>(
  {
    ufo: { type: Number, required: true },
    lightning: { type: Number, required: true },
    sunbeam: { type: Number, required: true },
    police: { type: Number, required: true },
    tornado: { type: Number, required: true },
    // Hai sự kiện thêm sau này: bản ghi cũ không có, mặc định phải tự bù khi ghi.
    skibidi: { type: Number, default: DEFAULT_SPIN_EVENT_PROBABILITIES.skibidi },
    hunter: { type: Number, default: DEFAULT_SPIN_EVENT_PROBABILITIES.hunter },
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
    // Dãy % trọng số theo k = 1..N. Bản ghi cũ chưa có → hydrate tự sinh từ công thức gốc.
    selectionWeights: { type: [Number], default: undefined },
    selectionZeroGuarantee: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false },
);

export const SpinConfigModel = model<ISpinConfig>('SpinConfig', SpinConfigSchema);
