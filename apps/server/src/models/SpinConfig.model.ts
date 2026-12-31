import { Schema, model, Document } from 'mongoose';
import {
  DEFAULT_SPIN_EVENT_PROBABILITIES,
  FullWindowParticipationPolicy,
  BetFormatRules,
  PaymentFormatRules,
  ResolvedTeamFormat,
  SpinEventProbabilities,
  SpinMode,
  SpinTheme,
} from '@banpick/shared';

import { BetRulesByFormatSchema, RandomFormatWeightsSchema } from './schemas/BetRules.schema';
import { PaymentRulesByFormatSchema } from './schemas/PaymentRules.schema';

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
  selectionLossStreakRest?: boolean;
  selectionLossStreakCount?: number;
  randomFormatWeights?: Partial<Record<ResolvedTeamFormat, number>>;
  /** Ngẫu nhiên ra "Đội" có cho đội trưởng pick hay vẫn chia theo bậc. */
  randomSquadCaptainDraft?: boolean;
  betRules?: Partial<Record<ResolvedTeamFormat, BetFormatRules>>;
  paymentRules?: Partial<Record<ResolvedTeamFormat, PaymentFormatRules>>;
  /** Số trận gần nhất dùng để tính điểm TB và tier, hoặc 'ALL' = toàn bộ trận. */
  tierWindowSize?: number | 'ALL';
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
    // Thêm sau này: bản ghi cũ chưa có thì hydrate tự bù mặc định.
    selectionLossStreakRest: { type: Boolean, default: true },
    selectionLossStreakCount: { type: Number, default: 3, min: 2, max: 10 },
    randomFormatWeights: { type: RandomFormatWeightsSchema, default: undefined },
    randomSquadCaptainDraft: { type: Boolean, default: undefined },
    betRules: { type: BetRulesByFormatSchema, default: undefined },
    paymentRules: { type: PaymentRulesByFormatSchema, default: undefined },
    // Mixed vì nhận cả số (số trận) lẫn chuỗi 'ALL'; hydrate tự chuẩn hoá giá trị cũ.
    tierWindowSize: { type: Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true, versionKey: false },
);

export const SpinConfigModel = model<ISpinConfig>('SpinConfig', SpinConfigSchema);
