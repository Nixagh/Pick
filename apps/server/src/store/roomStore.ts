import { RoomState } from '@banpick/shared';

export class RoomStore {
  private static instance: RoomStore;
  private rooms: Map<string, RoomState> = new Map();
  private socketToPlayerMap: Map<string, { roomCode: string; playerId: string }> = new Map();
  // Secret phiên của từng player, chỉ lưu trong RAM và không bao giờ gửi cho người khác
  private playerTokens: Map<string, string> = new Map();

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

  public setPlayerToken(playerId: string, token: string): void {
    this.playerTokens.set(playerId, token);
  }

  public getPlayerToken(playerId: string): string | undefined {
    return this.playerTokens.get(playerId);
  }

  public clearPlayerToken(playerId: string): void {
    this.playerTokens.delete(playerId);
  }

  public cleanupFinishedRooms(maxAgeMs: number): string[] {
    const cutoff = Date.now() - maxAgeMs;
    const removed: string[] = [];
    for (const [code, room] of this.rooms) {
      if (room.status !== 'FINISHED') continue;
      const finishedAt = room.matchSummary?.finishedAt || room.serverTimeMs;
      if (finishedAt > cutoff) continue;
      this.rooms.delete(code);
      room.allPlayers.forEach((player) => this.playerTokens.delete(player.id));
      removed.push(code);
    }
    return removed;
  }
}
