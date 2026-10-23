type TimeoutCallback = (roomCode: string) => void;

export class TimerManager {
  private static instance: TimerManager;
  private timers: Map<string, NodeJS.Timeout> = new Map();

  private constructor() {}

  public static getInstance(): TimerManager {
    if (!TimerManager.instance) {
      TimerManager.instance = new TimerManager();
    }
    return TimerManager.instance;
  }

  public setTurnTimer(roomCode: string, durationSeconds: number, callback: TimeoutCallback): void {
    this.clearTurnTimer(roomCode);

    const timeout = setTimeout(() => {
      this.timers.delete(roomCode.toUpperCase());
      try {
        callback(roomCode.toUpperCase());
      } catch (err) {
        console.error(`Turn timer callback failed for room ${roomCode}:`, err);
      }
    }, durationSeconds * 1000);

    this.timers.set(roomCode.toUpperCase(), timeout);
  }

  public clearTurnTimer(roomCode: string): void {
    const existing = this.timers.get(roomCode.toUpperCase());
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(roomCode.toUpperCase());
    }
  }
}
