import { RoomModel, IRoom } from '../models/Room.model';
import { RoomState, RoomStatus, Player, CaptainInfo, Team, DraftState, MatchSummary } from '@banpick/shared';
import { Types } from 'mongoose';
import { normalizePlayerName } from '../utils/playerName';

export class RoomRepository {
  async findByCode(code: string): Promise<any | null> {
    const roomDoc = await RoomModel.findOne({ code: code.toUpperCase() }).lean<IRoom>();
    if (!roomDoc) return null;
    return this.mapToRoomState(roomDoc);
  }

  async findAll(): Promise<any[]> {
    const roomDocs = await RoomModel.find().lean<IRoom[]>();
    return roomDocs.map(doc => this.mapToRoomState(doc));
  }

  async saveFinishedRoom(room: RoomState): Promise<void> {
    const doc = this.mapToMongoDoc(room);

    // Không ghi đè kết quả thắng/thua admin đã cập nhật bằng giá trị null
    if (doc.matchSummary && doc.matchSummary.winningTeamId == null) {
      const existing = await RoomModel.findOne({ code: doc.code })
        .select('matchSummary.winningTeamId')
        .lean<any>();
      const existingWinner = existing?.matchSummary?.winningTeamId;
      if (existingWinner) {
        doc.matchSummary.winningTeamId = existingWinner;
      }
    }

    await RoomModel.findOneAndUpdate(
      { code: doc.code },
      { $set: doc },
      { upsert: true }
    );
  }

  async findFinishedRooms(): Promise<any[]> {
    const query: { status: RoomStatus } = { status: 'FINISHED' };
    const roomDocs = await RoomModel.find(query).sort({ 'matchSummary.finishedAt': -1, createdAt: -1 }).limit(100).lean();
    return roomDocs.map(doc => this.mapToRoomState(doc));
  }

  async findAllFinishedRankings(): Promise<any[]> {
    return RoomModel.find({ status: 'FINISHED' })
      .select('code matchSummary.finishedAt matchSummary.ranking')
      .sort({ 'matchSummary.finishedAt': -1, createdAt: -1 })
      .lean();
  }

  async findFinishedRoomsPaginated(page: number, limit: number): Promise<{ rooms: any[]; total: number }> {
    const query: { status: RoomStatus } = { status: 'FINISHED' };
    const [total, roomDocs] = await Promise.all([
      RoomModel.countDocuments(query),
      RoomModel.find(query)
        .sort({ 'matchSummary.finishedAt': -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    return {
      rooms: roomDocs.map(doc => this.mapToRoomState(doc)),
      total,
    };
  }

  async findFinishedRoomById(id: string): Promise<any | null> {
    try {
      let query: any;
      if (Types.ObjectId.isValid(id)) {
        query = { _id: id };
      } else {
        query = { code: id.toUpperCase() };
      }
      const roomDoc = await RoomModel.findOne(query).lean();
      if (!roomDoc) return null;
      return this.mapToRoomState(roomDoc);
    } catch {
      return null;
    }
  }

  async deleteFinishedRoomById(id: string): Promise<boolean> {
    try {
      let query: any;
      if (Types.ObjectId.isValid(id)) {
        query = { _id: id };
      } else {
        query = { code: id.toUpperCase() };
      }
      const res = await RoomModel.deleteOne(query);
      return res.deletedCount > 0;
    } catch {
      return false;
    }
  }

  async updateMatchResult(id: string, winningTeamId: string | null): Promise<boolean> {
    try {
      let query: any;
      if (Types.ObjectId.isValid(id)) {
        query = { _id: id };
      } else {
        query = { code: id.toUpperCase() };
      }
      const res = await RoomModel.updateOne(query, {
        $set: { 'matchSummary.winningTeamId': winningTeamId }
      });
      return res.matchedCount > 0;
    } catch {
      return false;
    }
  }

  async updateRanking(id: string, ranking: any): Promise<boolean> {
    try {
      let query: any;
      if (Types.ObjectId.isValid(id)) {
        query = { _id: id };
      } else {
        query = { code: id.toUpperCase() };
      }
      const res = await RoomModel.updateOne(query, {
        $set: { 'matchSummary.ranking': ranking },
      });
      return res.matchedCount > 0;
    } catch {
      return false;
    }
  }

  /**
   * Đổi danh tính trong dữ liệu xếp hạng của các trận đã lưu sang tài khoản mới.
   * Điểm hạng (placement) được giữ nguyên vì là snapshot tại thời điểm chơi.
   */
  async rewriteRankingIdentities(
    nameKeys: string[],
    identity: { playerId: string; displayName: string; avatarUrl?: string | null }
  ): Promise<number> {
    const keySet = new Set(nameKeys.map((name) => normalizePlayerName(name)).filter(Boolean));
    if (keySet.size === 0) return 0;

    const rooms = await RoomModel.find({
      status: 'FINISHED',
      'matchSummary.ranking': { $exists: true },
    })
      .select('matchSummary.ranking')
      .lean<any[]>();

    const rewriteEntry = (entry: any): any => {
      const key = normalizePlayerName(entry?.displayName || '');
      if (!keySet.has(key)) return entry;
      return {
        ...entry,
        playerId: identity.playerId,
        displayName: identity.displayName,
        ...(identity.avatarUrl ? { avatarUrl: identity.avatarUrl } : {}),
      };
    };

    const operations: any[] = [];
    for (const room of rooms) {
      const ranking = room?.matchSummary?.ranking;
      if (!ranking || !Array.isArray(ranking.matches)) continue;

      let changed = false;
      const matches = ranking.matches.map((match: any) => {
        if (!Array.isArray(match?.entries)) return match;
        const entries = match.entries.map(rewriteEntry);
        if (entries.some((entry: any, index: number) => entry !== match.entries[index])) {
          changed = true;
          return { ...match, entries };
        }
        return match;
      });
      if (!changed) continue;

      const nextRanking = { ...ranking, matches };
      if (Array.isArray(ranking.playerResults)) {
        nextRanking.playerResults = ranking.playerResults.map(rewriteEntry);
      }

      operations.push({
        updateOne: {
          filter: { _id: room._id },
          update: { $set: { 'matchSummary.ranking': nextRanking } },
        },
      });
    }

    if (operations.length > 0) {
      await RoomModel.bulkWrite(operations);
    }
    return operations.length;
  }

  private mapToRoomState(doc: any): any {
    const teamEntries = (doc.teams || []).map((t: any) => [t.id, {
      id: t.id,
      teamIndex: t.teamIndex,
      name: t.name,
      captainId: t.captainId ? t.captainId.toString() : '',
      players: t.players,
      totalScore: t.totalScore,
    }]);

    return {
      _id: doc._id?.toString(),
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
      bets: doc.bets || [],
      betsLocked: doc.betsLocked || false,
      betsLockedAt: doc.betsLockedAt,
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
      bets: room.bets || [],
      betsLocked: room.betsLocked === true,
      betsLockedAt: room.betsLockedAt,
      serverTimeMs: room.serverTimeMs || Date.now(),
    };
  }
}