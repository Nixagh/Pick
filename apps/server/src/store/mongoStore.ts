import { RoomRepository } from '../repositories/RoomRepository';

export class MongoStore {
  private static instance: MongoStore;
  private repository: RoomRepository;

  private constructor() {
    this.repository = new RoomRepository();
  }

  public static getInstance(): MongoStore {
    if (!MongoStore.instance) {
      MongoStore.instance = new MongoStore();
    }
    return MongoStore.instance;
  }

  public async getUser(userId: string): Promise<any | null> {
    return await this.repository.findUserById(userId);
  }

  public async saveUser(userId: string, displayName: string, score: number, avatarUrl?: string): Promise<any> {
    return await this.repository.upsertUser(userId, displayName, score, avatarUrl);
  }

  public async saveRoomWhenFinished(room: any): Promise<void> {
    if (room.status === 'FINISHED' && room.matchSummary) {
      await this.repository.saveFinishedRoom(room);
    }
  }

  public async getAllFinishedRooms(): Promise<any[]> {
    return await this.repository.findFinishedRooms();
  }
}

export const mongoStore = MongoStore.getInstance();