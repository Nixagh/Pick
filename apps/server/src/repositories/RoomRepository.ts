import { RoomModel, IRoom } from '../models/Room.model';
import { RoomState, type SeasonRange } from '@banpick/shared';
import { Types } from 'mongoose';

/**
 * Điều kiện Mongo cho lịch sử trận theo mùa: dùng thời điểm hoàn tất trận (finishedAt)
 * để phân trang ở DB vẫn gọn; bảng xếp hạng lọc theo lockedAt của series nên hai bên
 * gần như trùng nhau (trận đã chốt ranking có finalizedAt ≈ finishedAt).
 */
export const buildFinishedHistoryQuery = (
  range?: SeasonRange | null,
): Record<string, any> => {
  const query: Record<string, any> = { status: 'FINISHED' };
  if (range) {
    query['matchSummary.finishedAt'] =
      range.end === Number.POSITIVE_INFINITY
        ? { $gte: range.start }
        : { $gte: range.start, $lt: range.end };
  }
  return query;
};

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Điều kiện Mongo cho danh sách phòng đã lưu pvpId (nguồn để mở Round statistics):
 * chỉ phòng FINISHED có ít nhất một đợt mang pvpId kiểu chuỗi khác rỗng, lọc theo mùa và
 * tìm theo mã trận / tên đội / tên host khi người dùng gõ ô tìm.
 *
 * Phải dùng $elemMatch vì `matches` là mảng: gộp `$exists` + `$nin` trên đường dẫn lồng
 * (vd 'matches.pvpId') sẽ bị đánh giá theo cả mảng, chỉ cần một đợt có pvpId null là
 * MongoDB loại luôn tài liệu.
 */
export const buildRoomsWithPvpIdQuery = (
  range?: SeasonRange | null,
  search?: string | null,
): Record<string, any> => {
  const query: Record<string, any> = {
    ...buildFinishedHistoryQuery(range),
    'matchSummary.ranking.matches': { $elemMatch: { pvpId: { $type: 'string', $ne: '' } } },
  };
  const term = (search || '').trim();
  if (term) {
    const rx = new RegExp(escapeRegex(term), 'i');
    query.$or = [
      { code: rx },
      { 'config.team1Name': rx },
      { 'config.team2Name': rx },
      { hostDisplayName: rx },
    ];
  }
  return query;
};

/**
 * Chuyển tài liệu Room (chỉ projection) thành liên kết lưu kèm Round statistics:
 * mã trận, thời điểm kết thúc, tên hai đội và danh sách pvpId của mọi đợt trong trận.
 * Trả null khi phòng không có đợt nào mang đúng pvpId đang xem.
 */
export const mapRoomLink = (
  doc: any,
  pvpId: string,
): { roomCode: string; finishedAt: number | null; teamNames: string[]; rounds: Array<{ round: number; pvpId: string }> } | null => {
  const matches = Array.isArray(doc?.matchSummary?.ranking?.matches)
    ? doc.matchSummary.ranking.matches
    : [];
  const rounds = matches
    .map((match: any) => ({
      round: Number(match?.roundNumber) || 0,
      pvpId: typeof match?.pvpId === 'string' ? match.pvpId.trim() : '',
    }))
    .filter((entry: any) => entry.round > 0 && entry.pvpId)
    .sort((a: any, b: any) => a.round - b.round);
  if (!doc?.code || !rounds.some((entry: any) => entry.pvpId === pvpId)) return null;
  return {
    roomCode: String(doc.code),
    finishedAt: Number(doc.matchSummary?.finishedAt) || Number(doc.createdAt) || null,
    teamNames: [doc.config?.team1Name, doc.config?.team2Name]
      .map((name: any) => (typeof name === 'string' ? name.trim() : ''))
      .filter(Boolean),
    rounds,
  };
};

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

  async codeExists(code: string): Promise<boolean> {
    const found = await RoomModel.exists({ code: code.toUpperCase() });
    return !!found;
  }

  async saveFinishedRoom(room: RoomState): Promise<void> {
    const doc = this.mapToMongoDoc(room);

    // Legacy read-compat: field không còn UI/API ghi nhưng không xóa kết quả cũ khi lưu lại phòng.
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

  async findFinishedRooms(range?: SeasonRange | null): Promise<any[]> {
    const query = buildFinishedHistoryQuery(range);
    const roomDocs = await RoomModel.find(query).sort({ 'matchSummary.finishedAt': -1, createdAt: -1 }).limit(100).lean();
    return roomDocs.map(doc => this.mapToRoomState(doc));
  }

  /** Chỉ lấy dữ liệu cần thiết để đếm số lần vào Top và suy ra kết quả thắng/thua, tránh tải toàn bộ lịch sử. */
  async findRecentParticipationRooms(windowSize: number, excludedCode?: string): Promise<any[]> {
    const query: Record<string, any> = {
      status: 'FINISHED',
      'spinResultPlayerIds.0': { $exists: true },
    };
    if (excludedCode) query.code = { $ne: excludedCode.toUpperCase() };

    return RoomModel.find(query)
      .select(
        'code createdAt players.id players.userId players.displayName spinResultPlayerIds matchSummary.finishedAt matchSummary.ranking'
      )
      .sort({ 'matchSummary.finishedAt': -1, createdAt: -1, code: 1 })
      .limit(Math.max(0, Math.trunc(windowSize)))
      .lean();
  }

  async findAllFinishedRankings(): Promise<any[]> {
    return RoomModel.find({ status: 'FINISHED' })
      .select('code hostId config.teamFormat config.resolvedTeamFormat config.numCaptains teams.id captains matchSummary.finishedAt matchSummary.ranking')
      .sort({ 'matchSummary.finishedAt': -1, createdAt: -1 })
      .lean();
  }

  /**
   * Chỉ những phòng FINISHED có kèo, kèm đội thắng của ranking. Nguồn ranking cho bảng xếp
   * hạng cố ý không select `bets` (nặng, không dùng), nên recap năm lấy riêng từ đây.
   */
  async findFinishedRoomsWithBets(): Promise<any[]> {
    return RoomModel.find({ status: 'FINISHED', 'bets.0': { $exists: true } })
      .select('_id code bets matchSummary.ranking.winningTeamId')
      .lean();
  }

  /** Nguồn riêng cho huy hiệu hoạt động: kèo, minigame, tộc/hệ và ánh xạ captain → tài khoản. */
  async findAllFinishedBadgeActivity(): Promise<any[]> {
    return RoomModel.find({ status: 'FINISHED' })
      .select(
        [
          'code',
          'hostId',
          'bets',
          'config.teamFormat',
          'config.resolvedTeamFormat',
          'config.numCaptains',
          'config.betRules',
          'betsLocked',
          'captains',
          'players.id',
          'players.userId',
          'teams.id',
          'teams.name',
          'teams.totalScore',
          'matchSummary.finishedAt',
          'matchSummary.ranking',
          'matchSummary.winningTeamId',
          'matchSummary.minigames',
          'matchSummary.clanResults',
        ].join(' ')
      )
      .sort({ 'matchSummary.finishedAt': -1, createdAt: -1 })
      .lean();
  }

  /**
   * Bản nhẹ cho ô chọn trận của bảng chia tiền: dropdown chỉ cần mã, thời điểm chốt và tên đội,
   * không phải tải kèo/hạng/poster của cả trang. Lọc theo mùa bằng finishedAt như lịch sử trận.
   */
  async findFinishedRoomSummaries(
    limit: number,
    range?: SeasonRange | null,
  ): Promise<Array<{ id: string; code: string; finishedAt: number; teams: Array<{ id: string; name: string }> }>> {
    const roomDocs = await RoomModel.find(buildFinishedHistoryQuery(range))
      .select('code matchSummary.finishedAt teams.id teams.name teams.teamIndex')
      .sort({ 'matchSummary.finishedAt': -1, createdAt: -1, code: 1 })
      .limit(Math.max(1, Math.trunc(limit)))
      .lean<any[]>();

    return roomDocs.map((doc) => ({
      id: String(doc._id ?? doc.code),
      code: doc.code,
      finishedAt: Number(doc.matchSummary?.finishedAt ?? 0),
      teams: [...(doc.teams || [])]
        .filter((team: any) => !!team?.id)
        .sort((a: any, b: any) => (a.teamIndex || 0) - (b.teamIndex || 0))
        .map((team: any) => ({ id: String(team.id), name: team.name })),
    }));
  }

  async findFinishedRoomsPaginated(
    page: number,
    limit: number,
    range?: SeasonRange | null,
  ): Promise<{ rooms: any[]; total: number }> {
    const query = buildFinishedHistoryQuery(range);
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

  /** Danh sách phòng đã có pvpId, mới nhất trước, chỉ lấy trường cần cho danh sách chọn trận. */
  async findRoomsWithPvpId(
    page: number,
    limit: number,
    opts: { search?: string | null; range?: SeasonRange | null } = {},
  ): Promise<{ rooms: any[]; total: number }> {
    const query = buildRoomsWithPvpIdQuery(opts.range, opts.search);
    const [total, roomDocs] = await Promise.all([
      RoomModel.countDocuments(query),
      RoomModel.find(query)
        .select(
          'code hostDisplayName createdAt config.team1Name config.team2Name matchSummary.finishedAt matchSummary.ranking.matches',
        )
        .sort({ 'matchSummary.finishedAt': -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);
    return { rooms: roomDocs, total };
  }

  /** Tìm phòng chứa pvpId (mọi đợt) để lưu liên kết chuyển đợt nhanh trong trang chi tiết. */
  async findRoomLinkByPvpId(pvpId: string): Promise<any | null> {
    const doc = await RoomModel.findOne({ 'matchSummary.ranking.matches.pvpId': pvpId })
      .select('code createdAt config.team1Name config.team2Name matchSummary.finishedAt matchSummary.ranking.matches')
      .lean();
    return mapRoomLink(doc, pvpId);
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
      posterUrl: doc.posterUrl,
      posterThumbUrl: doc.posterThumbUrl,
      posterVersion: doc.posterVersion,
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
      posterUrl: room.posterUrl,
      posterThumbUrl: room.posterThumbUrl,
      posterVersion: room.posterVersion,
      serverTimeMs: room.serverTimeMs || Date.now(),
    };
  }
}