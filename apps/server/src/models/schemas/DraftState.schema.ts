import { Schema, Types } from 'mongoose';

export interface IDraftHistoryEntry {
  captainId: Types.ObjectId | string;
  captainName?: string;
  pickedPlayerId: string;
  pickedPlayerName: string;
  teamIndex: number;
  timestamp: number;
  isAutoPick?: boolean;
}

export const DraftHistoryEntrySchema = new Schema<IDraftHistoryEntry>({
  captainId: { type: Schema.Types.Mixed, required: true },
  captainName: { type: String },
  pickedPlayerId: { type: String, required: true },
  pickedPlayerName: { type: String, required: true },
  teamIndex: { type: Number, required: true },
  timestamp: { type: Number, required: true },
  isAutoPick: { type: Boolean },
});

export interface IDraftState {
  currentStepIndex: number;
  currentCaptainIndex: number;
  currentTurnCaptainId: string;
  picksRemainingInStep: number;
  turnDeadlineMs: number;
  firstPickCaptainIndex: number;
  history: IDraftHistoryEntry[];
}

export const DraftStateSchema = new Schema<IDraftState>({
  currentStepIndex: { type: Number, required: true },
  currentCaptainIndex: { type: Number, required: true },
  currentTurnCaptainId: { type: String, required: true },
  picksRemainingInStep: { type: Number, required: true },
  turnDeadlineMs: { type: Number, required: true },
  firstPickCaptainIndex: { type: Number, required: true },
  history: [DraftHistoryEntrySchema],
});