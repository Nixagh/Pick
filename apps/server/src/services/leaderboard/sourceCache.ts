import { mongoStore } from '../../store/mongoStore';
import { invalidateBadgeActivityCache } from '../badges/activityStats';
import { UserRepository } from '../../repositories/UserRepository';

export const LEADERBOARD_SOURCE_TTL_MS = 6 * 60 * 60 * 1000;

export interface LeaderboardSource {
  rooms: any[];
  users: any[];
  version: number;
}

type Loader<T> = () => Promise<T>;

/** Snapshot rooms + users dùng chung cho leaderboard, cheat sheet và account stats. */
export class LeaderboardSourceCache {
  private cached: { value: LeaderboardSource; expiresAt: number } | null = null;
  private inflight: Promise<LeaderboardSource> | null = null;
  private generation = 0;

  constructor(
    private readonly loadRooms: Loader<any[]>,
    private readonly loadUsers: Loader<any[]>,
    private readonly ttlMs = LEADERBOARD_SOURCE_TTL_MS,
    private readonly now: () => number = Date.now,
  ) {}

  async get(): Promise<LeaderboardSource> {
    if (this.cached && this.cached.expiresAt > this.now()) return this.cached.value;

    if (!this.inflight) {
      const generation = this.generation;
      const tracked: Promise<LeaderboardSource> = this.load()
        .then((value) => {
          // Bỏ qua kết quả của lần tải cũ nếu cache vừa bị xóa trong lúc đang query.
          if (generation === this.generation) {
            this.cached = { value, expiresAt: this.now() + this.ttlMs };
          }
          return value;
        })
        .finally(() => {
          if (this.inflight === tracked) this.inflight = null;
        });
      this.inflight = tracked;
    }

    return this.inflight;
  }

  invalidate(): void {
    this.generation += 1;
    this.cached = null;
    this.inflight = null;
  }

  private async load(): Promise<LeaderboardSource> {
    const [rooms, users] = await Promise.all([this.loadRooms(), this.loadUsers()]);
    return { rooms, users, version: this.now() };
  }
}

const userRepository = new UserRepository();

export const leaderboardSourceCache = new LeaderboardSourceCache(
  () => mongoStore.getAllFinishedRankings(),
  () => userRepository.findAccounts(),
);

export const getLeaderboardSource = (): Promise<LeaderboardSource> =>
  leaderboardSourceCache.get();

export const invalidateLeaderboardSourceCache = (): void => {
  leaderboardSourceCache.invalidate();
  // Huy hiệu hoạt động đọc nguồn phòng riêng nên phải xóa cache theo cùng nhịp.
  invalidateBadgeActivityCache();
};
