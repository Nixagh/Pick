import { Schema, Types } from 'mongoose';
import { PlayerSchema } from './Player.schema';

export interface ITeam {
  id: string;
  teamIndex: number;
  name: string;
  captainId: Types.ObjectId | string;
  players: Types.Array<Types.Subdocument>;
  totalScore: number;
}

export const TeamSchema = new Schema<ITeam>({
  id: { type: String, required: true },
  teamIndex: { type: Number, required: true },
  name: { type: String, required: true },
  captainId: { type: Schema.Types.Mixed, required: true },
  players: [PlayerSchema],
  totalScore: { type: Number, required: true },
});