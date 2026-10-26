import { RoomRepository } from '../repositories/RoomRepository';

export class MongoStore {
  private static instance: MongoStore;
  private roomRepository: RoomRepository;

  private constructor() {
    this.roomRepository = new RoomRepository();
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

  public async getAllFinishedRooms(): Promise<any[]> {
    return await this.roomRepository.findFinishedRooms();
  }

  public async findRecentParticipationRooms(windowSize: number, excludedCode?: string): Promise<any[]> {
    return await this.roomRepository.findRecentParticipationRooms(windowSize, excludedCode);
  }

  public async getAllFinishedRankings(): Promise<any[]> {
    return await this.roomRepository.findAllFinishedRankings();
  }

  public async getFinishedRoomsPaginated(page: number, limit: number): Promise<{ rooms: any[]; total: number }> {
    return await this.roomRepository.findFinishedRoomsPaginated(page, limit);
  }

  public async getFinishedRoomById(id: string): Promise<any | null> {
    return await this.roomRepository.findFinishedRoomById(id);
  }

  public async deleteFinishedRoomById(id: string): Promise<boolean> {
    return await this.roomRepository.deleteFinishedRoomById(id);
  }

  public async updateMatchResult(id: string, winningTeamId: string | null): Promise<boolean> {
    return await this.roomRepository.updateMatchResult(id, winningTeamId);
  }
}

export const mongoStore = MongoStore.getInstance();