import { RoomRepository } from '../repositories/RoomRepository';
import { UserRepository } from '../repositories/UserRepository';
import type { RoundStatsRoomLink, SeasonRange } from '@banpick/shared';

export class MongoStore {
  private static instance: MongoStore;
  private roomRepository: RoomRepository;
  private userRepository: UserRepository;

  private constructor() {
    this.roomRepository = new RoomRepository();
    this.userRepository = new UserRepository();
  }

  public static getInstance(): MongoStore {
    if (!MongoStore.instance) {
      MongoStore.instance = new MongoStore();
    }
    return MongoStore.instance;
  }

  // Room methods
  public async getRoom(roomCode: string): Promise<any | null> {
    return await this.roomRepository.findByCode(roomCode.toUpperCase());
  }

  public async saveRoomWhenFinished(room: any): Promise<void> {
    if (room.status === 'FINISHED' && room.matchSummary) {
      await this.roomRepository.saveFinishedRoom(room);
    }
  }

  public async getAllFinishedRooms(range?: SeasonRange | null): Promise<any[]> {
    return await this.roomRepository.findFinishedRooms(range);
  }

  public async findRecentParticipationRooms(windowSize: number, excludedCode?: string): Promise<any[]> {
    return await this.roomRepository.findRecentParticipationRooms(windowSize, excludedCode);
  }

  public async findUserCreatedAtByUserIds(userIds: string[]): Promise<Map<string, number>> {
    const rows = await this.userRepository.findCreationTimesByIds(userIds);
    return new Map(rows.map((row) => [row.userId, row.createdAt]));
  }

  public async getAllFinishedRankings(): Promise<any[]> {
    return await this.roomRepository.findAllFinishedRankings();
  }

  public async getAllFinishedBadgeActivity(): Promise<any[]> {
    return await this.roomRepository.findAllFinishedBadgeActivity();
  }

  public async getFinishedRoomSummaries(
    limit: number,
    range?: SeasonRange | null,
  ): Promise<any[]> {
    return await this.roomRepository.findFinishedRoomSummaries(limit, range);
  }

  public async getFinishedRoomsPaginated(
    page: number,
    limit: number,
    range?: SeasonRange | null,
  ): Promise<{ rooms: any[]; total: number }> {
    return await this.roomRepository.findFinishedRoomsPaginated(page, limit, range);
  }

  public async findRoomsWithPvpId(
    page: number,
    limit: number,
    opts: { search?: string | null; range?: SeasonRange | null } = {},
  ): Promise<{ rooms: any[]; total: number }> {
    return await this.roomRepository.findRoomsWithPvpId(page, limit, opts);
  }

  public async findFinishedRoomsWithBets(): Promise<any[]> {
    return await this.roomRepository.findFinishedRoomsWithBets();
  }

  public async findRoomLinkByPvpId(pvpId: string): Promise<RoundStatsRoomLink | null> {
    return await this.roomRepository.findRoomLinkByPvpId(pvpId);
  }

  public async getFinishedRoomById(id: string): Promise<any | null> {
    return await this.roomRepository.findFinishedRoomById(id);
  }

  public async deleteFinishedRoomById(id: string): Promise<boolean> {
    return await this.roomRepository.deleteFinishedRoomById(id);
  }

}

export const mongoStore = MongoStore.getInstance();