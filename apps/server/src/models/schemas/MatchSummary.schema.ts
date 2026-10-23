import { Schema, Document } from 'mongoose';
import { DraftHistoryEntrySchema } from './DraftState.schema';

export interface IMatchSummary extends Document {
  teams: any[];
  teamScores: Array<{ teamIndex: number; name: string; score: number }>;
  scoreDiff: number;
  balanceTier: 'FAIR' | 'BALANCED' | 'SKILL_GAP';
  finishedAt: number;
  draftHistory?: any[];
  durationMs?: number;
  clanResults?: any[];
  winningTeamId?: string | null;
  ranking?: any;
}

export const MatchSummarySchema = new Schema<IMatchSummary>({
  teams: { type: [Object], required: true },
  teamScores: { type: [{ teamIndex: Number, name: String, score: Number }], required: true },
  scoreDiff: { type: Number, required: true },
  balanceTier: { type: String, enum: ['FAIR', 'BALANCED', 'SKILL_GAP'], required: true },
  finishedAt: { type: Number, required: true },
  draftHistory: { type: [Object] },
  durationMs: { type: Number },
  clanResults: { type: [Object] },
  winningTeamId: { type: String, default: null },
  ranking: { type: Object },
});