import { RoomState } from '@banpick/shared';

export class RoomStore {
  private static instance: RoomStore;
  private rooms: Map<string, RoomState> = new Map();
  private socketToPlayerMap: Map<string, { roomCode: string; playerId: string }> = new Map();

  private constructor() {}

  public static getInstance(): RoomStore {
    if (!RoomStore.instance) {
      RoomStore.instance = new RoomStore();
    }
    return RoomStore.instance;
  }

  public getRoom(roomCode: string): RoomState | undefined {
    return this.rooms.get(roomCode.toUpperCase());
  }

  public saveRoom(room: RoomState): void {
    room.serverTimeMs = Date.now();
    this.rooms.set(room.code.toUpperCase(), room);
  }

  public deleteRoom(roomCode: string): void {
    this.rooms.delete(roomCode.toUpperCase());
  }

  public registerSocket(socketId: string, roomCode: string, playerId: string): void {
    this.socketToPlayerMap.set(socketId, { roomCode: roomCode.toUpperCase(), playerId });
  }

  public unregisterSocket(socketId: string): { roomCode: string; playerId: string } | undefined {
    const entry = this.socketToPlayerMap.get(socketId);
    if (entry) {
      this.socketToPlayerMap.delete(socketId);
    }
    return entry;
  }

  public getSocketEntry(socketId: string): { roomCode: string; playerId: string } | undefined {
    return this.socketToPlayerMap.get(socketId);
  }

  public isPlayerConnected(playerId: string): boolean {
    for (const entry of this.socketToPlayerMap.values()) {
      if (entry.playerId === playerId) {
        return true;
      }
    }
    return false;
  }

  public getAllRooms(): RoomState[] {
    return Array.from(this.rooms.values());
  }
}
