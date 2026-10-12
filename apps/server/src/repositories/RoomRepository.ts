import { RoomModel, IRoom } from '../models/Room.model';
import { RoomState, Player, CaptainInfo, Team, DraftState, MatchSummary } from '@banpick/shared';
import { UserModel, IUser } from '../models/User.model';
import { Types } from 'mongoose';

export class RoomRepository {
  async findUserById(userId: string): Promise<any | null> {
    const userDoc = await UserModel.findOne({ externalId: userId }).lean<IUser>();
    if (!userDoc) return null;
    return this.mapToUser(userDoc);
  }

  async upsertUser(userId: string, displayName: string, score: number, avatarUrl?: string): Promise<any> {
    const userDoc = await UserModel.findOneAndUpdate(
      { externalId: userId },
      {
        displayName,
        score,
        avatarUrl,
        $setOnInsert: {
          externalId: userId,
          createdAt: new Date(),
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    return this.mapToUser(userDoc);
  }

  async saveFinishedRoom(room: RoomState): Promise<void> {
    const roomDoc = await RoomModel.findOneAndUpdate(
      { code: room.code.toUpperCase() },
      this.mapToMongoDoc(room),
      { upsert: true }
    );
  }

  async findFinishedRooms(): Promise<any[]> {
    const roomDocs = await RoomModel.find({ status: 'FINISHED' }).sort({ 'matchSummary.finishedAt': -1 }).limit(50).lean();
    return roomDocs.map(doc => this.mapToRoomState(doc));
  }

  private mapToUser(doc: IUser): any {
    return {
      externalId: doc.externalId,
      displayName: doc.displayName,
      score: doc.score,
      avatarUrl: doc.avatarUrl,
      createdAt: doc.createdAt,
    };
  }

  private mapToRoomState(doc: any): any {
    const teamEntries = doc.teams.map((t: any) => [t.id, {
      id: t.id,
      teamIndex: t.teamIndex,
      name: t.name,
      captainId: t.captainId.toString(),
      players: t.players,
      totalScore: t.totalScore,
    }]);

    return {
      code: doc.code,
      hostId: doc.hostId.toString(),
      hostDisplayName: doc.hostDisplayName,
      status: doc.status,
      config: doc.config,
      allPlayers: doc.players,
      spinResultPlayerIds: doc.spinResultPlayerIds,
      selectedCaptainIds: doc.selectedCaptainIds,
      availablePlayerIds: doc.availablePlayerIds,
      captains: doc.captains,
      teams: Object.fromEntries(teamEntries),
      draftState: doc.draftState,
      matchSummary: doc.matchSummary,
      serverTimeMs: doc.serverTimeMs || Date.now(),
    };
  }

  private mapToMongoDoc(room: RoomState): any {
    return {
      code: room.code.toUpperCase(),
      hostId: room.hostId,
      hostDisplayName: room.hostDisplayName,
      status: room.status,
      config: room.config,
      players: room.allPlayers,
      spinResultPlayerIds: room.spinResultPlayerIds,
      selectedCaptainIds: room.selectedCaptainIds,
      availablePlayerIds: room.availablePlayerIds,
      captains: room.captains,
      teams: Object.values(room.teams),
      draftState: room.draftState,
      matchSummary: room.matchSummary,
      serverTimeMs: room.serverTimeMs || Date.now(),
    };
  }
}