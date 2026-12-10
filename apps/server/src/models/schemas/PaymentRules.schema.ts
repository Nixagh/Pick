import { Schema } from 'mongoose';
import { BET_UNIT_PERCENT_DEFAULT, CALC_STEPS } from '@banpick/shared';
import type { PaymentFormatRules, PaymentRulesByFormat } from '@banpick/shared';

export const PaymentFormatRulesSchema = new Schema<PaymentFormatRules>(
  {
    rankShares: { type: [Number], required: true },
    paymentOrder: {
      type: String,
      enum: ['BET_FIRST', 'RANK_FIRST', 'SEPARATE'],
      default: 'BET_FIRST',
    },
    betLossFallback: {
      type: String,
      enum: ['TO_LOSER_TEAMS', 'LEAVE_EMPTY'],
      default: 'TO_LOSER_TEAMS',
    },
    betUnitPercent: { type: Number, min: 0, max: 100, default: BET_UNIT_PERCENT_DEFAULT },
    // Mảng String mặc định là [] nên phải để undefined: luật cũ phải thiếu hẳn trường này.
    calcSteps: { type: [String], enum: CALC_STEPS, default: undefined },
    betInPot: { type: Boolean, default: undefined },
  },
  { _id: false },
);

export const PaymentRulesByFormatSchema = new Schema<PaymentRulesByFormat>(
  {
    SOLO: { type: PaymentFormatRulesSchema, required: true },
    DUO: { type: PaymentFormatRulesSchema, required: true },
    SQUAD: { type: PaymentFormatRulesSchema, required: true },
  },
  { _id: false },
);
