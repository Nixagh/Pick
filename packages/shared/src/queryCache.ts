export interface CachedQueryEntry<T> {
  data: T;
  updatedAt: number;
}

export interface QueryCacheOptions {
  maxEntries?: number;
}

/**
 * Cache GET in-memory dùng chung cho các màn danh sách.
 * - Gộp request đang bay theo key.
 * - LRU giới hạn số key.
 * - invalidate/clear không để request cũ ghi đè lại cache.
 */
export class QueryCache {
  private entries = new Map<string, CachedQueryEntry<unknown>>();
  private inflight = new Map<string, Promise<CachedQueryEntry<unknown>>>();
  private listeners = new Set<(prefix: string) => void>();
  private epoch = 0;
  private readonly maxEntries: number;

  constructor(options: QueryCacheOptions = {}) {
    this.maxEntries = Math.max(1, Math.trunc(options.maxEntries ?? 50));
  }

  get<T>(key: string): CachedQueryEntry<T> | null {
    const entry = this.entries.get(key) as CachedQueryEntry<T> | undefined;
    if (!entry) return null;
    // Touch để key vừa đọc được coi là mới nhất trong LRU.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry;
  }

  set<T>(key: string, data: T): CachedQueryEntry<T> {
    const entry: CachedQueryEntry<T> = { data, updatedAt: Date.now() };
    this.entries.set(key, entry as CachedQueryEntry<unknown>);
    this.trim();
    return entry;
  }

  isFresh(key: string, ttlMs: number): boolean {
    const entry = this.entries.get(key);
    return !!entry && Date.now() - entry.updatedAt < ttlMs;
  }

  async fetch<T>(key: string, fetcher: () => Promise<T>): Promise<CachedQueryEntry<T>> {
    const existing = this.inflight.get(key);
    if (existing) return existing as Promise<CachedQueryEntry<T>>;

    const epoch = this.epoch;

    const promise: Promise<CachedQueryEntry<T>> = fetcher()
      .then((data) => {
        const entry: CachedQueryEntry<T> = { data, updatedAt: Date.now() };
        if (this.epoch === epoch) {
          this.entries.set(key, entry as CachedQueryEntry<unknown>);
          this.trim();
        }
        return entry;
      })
      .finally(() => {
        if (this.inflight.get(key) === promise) this.inflight.delete(key);
      });

    this.inflight.set(key, promise as Promise<CachedQueryEntry<unknown>>);
    return promise;
  }

  invalidate(prefix: string): void {
    // Tăng epoch cho mọi request đang bay: kết quả cũ không được ghi đè cache.
    this.epoch += 1;
    for (const key of [...this.entries.keys()]) {
      if (key.startsWith(prefix)) this.entries.delete(key);
    }
    for (const key of [...this.inflight.keys()]) {
      if (key.startsWith(prefix)) this.inflight.delete(key);
    }
    this.notify(prefix);
  }

  clear(): void {
    this.epoch += 1;
    this.entries.clear();
    this.inflight.clear();
    this.notify('');
  }

  /** Lắng nghe invalidate/clear; hook dùng để refetch dữ liệu đang hiển thị. */
  subscribe(listener: (prefix: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(prefix: string): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(prefix);
      } catch (error) {
        console.error('queryCache listener error:', error);
      }
    }
  }

  size(): number {
    return this.entries.size;
  }

  private trim(): void {
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) return;
      this.entries.delete(oldest);
    }
  }
}

export const queryCache = new QueryCache();

export const invalidateQueryCache = (prefix: string): void => {
  queryCache.invalidate(prefix);
};

export const clearQueryCache = (): void => {
  queryCache.clear();
};
