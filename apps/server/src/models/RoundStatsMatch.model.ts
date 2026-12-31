import { Schema, model, Document } from 'mongoose';

export interface IRoundStatsMatch extends Document {
  pvpId: string;
  server: string;
  mode: number;
  matchTime: number;
  maxRound: number;
  fetchedAt: number;
  catalogVersion?: string;
  /** JSON đã chuẩn hoá (RoundStatsNormalized) nén gzip. */
  normalizedGz: Buffer;
  /** Payload gốc campInfo + CDN round, nén gzip; chỉ để đối chiếu/debug, không trả ra client. */
  rawGz: Buffer;
  rawSize: number;
  createdAt: Date;
  updatedAt: Date;
}

const RoundStatsMatchSchema = new Schema<IRoundStatsMatch>(
  {
    pvpId: { type: String, required: true, unique: true },
    server: { type: String, default: 'global' },
    mode: { type: Number, default: 0 },
    matchTime: { type: Number, default: 0 },
    maxRound: { type: Number, default: 0 },
    fetchedAt: { type: Number, required: true },
    catalogVersion: { type: String, default: undefined },
    normalizedGz: { type: Buffer, required: true },
    rawGz: { type: Buffer, required: true },
    rawSize: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false },
);

RoundStatsMatchSchema.index({ matchTime: -1 });

export const RoundStatsMatchModel = model<IRoundStatsMatch>('RoundStatsMatch', RoundStatsMatchSchema);
