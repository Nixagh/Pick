import { Schema } from 'mongoose';
import type { BetFormatRules, BetRulesByFormat, ResolvedTeamFormat } from '@banpick/shared';

export const BetRuleSchema = new Schema<BetFormatRules>(
  {
    betEnabled: { type: Boolean, default: true },
    handicapFactor: { type: Number, default: 0.5, min: 0, max: 5 },
    betWinRanks: { type: [Number], default: [1] },
    betTiePolicy: {
      type: String,
      enum: ['MERGE_SPLIT', 'STRICT_ORDER', 'VOID_GROUP'],
      default: 'MERGE_SPLIT',
    },
  },
  { _id: false },
);

export const BetRulesByFormatSchema = new Schema<BetRulesByFormat>(
  {
    SOLO: { type: BetRuleSchema, required: true },
    DUO: { type: BetRuleSchema, required: true },
    SQUAD: { type: BetRuleSchema, required: true },
  },
  { _id: false },
);

export const RandomFormatWeightsSchema = new Schema<Record<ResolvedTeamFormat, number>>(
  {
    SOLO: { type: Number, required: true, min: 0, max: 100 },
    DUO: { type: Number, required: true, min: 0, max: 100 },
    SQUAD: { type: Number, required: true, min: 0, max: 100 },
  },
  { _id: false },
);
