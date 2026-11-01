import { useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  DEFAULT_COSMETIC_CONFIG,
  type CosmeticConfig,
  type CosmeticDefinitionView,
} from '@banpick/shared';
import { fetchCosmeticCatalog, fetchCosmeticConfig } from './cosmeticApi';

const createStore = <T,>(load: () => Promise<T>, initial: T) => {
  let snapshot = initial;
  let inFlight: Promise<T> | null = null;
  let loaded = false;
  const listeners = new Set<() => void>();

  const notify = () => listeners.forEach((listener) => listener());
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot() {
      return snapshot;
    },
    /** Chỉ gọi server khi chưa có dữ liệu; mỗi mount của component không tạo request mới. */
    ensureLoaded(): Promise<T> {
      if (loaded) return Promise.resolve(snapshot);
      if (inFlight) return inFlight;
      inFlight = load()
        .then((value) => {
          loaded = true;
          snapshot = value;
          notify();
          return value;
        })
        .finally(() => {
          inFlight = null;
        });
      return inFlight;
    },
    invalidate() {
      loaded = false;
      snapshot = initial;
      notify();
    },
  };
};

const catalogStore = createStore<CosmeticDefinitionView[]>(fetchCosmeticCatalog, []);
const configStore = createStore<CosmeticConfig>(
  async () => {
    try {
      return await fetchCosmeticConfig();
    } catch {
      return DEFAULT_COSMETIC_CONFIG;
    }
  },
  DEFAULT_COSMETIC_CONFIG,
);

export const invalidateCosmeticCache = (): void => {
  configStore.invalidate();
  void configStore.ensureLoaded();
};

/** Chỉ gọi khi danh mục definition thay đổi (admin sửa/thêm/xóa món). */
export const invalidateCosmeticCatalog = (): void => {
  catalogStore.invalidate();
  void catalogStore.ensureLoaded();
};

export const useCosmeticCatalog = (): CosmeticDefinitionView[] => {
  const items = useSyncExternalStore(
    catalogStore.subscribe,
    catalogStore.getSnapshot,
    catalogStore.getSnapshot,
  );
  useEffect(() => {
    void catalogStore.ensureLoaded().catch(() => undefined);
  }, []);
  return items;
};

export const useCosmeticConfig = (): CosmeticConfig => {
  const config = useSyncExternalStore(
    configStore.subscribe,
    configStore.getSnapshot,
    configStore.getSnapshot,
  );
  useEffect(() => {
    void configStore.ensureLoaded().catch(() => undefined);
  }, []);
  return config;
};

export const useCosmeticMap = (): Map<string, CosmeticDefinitionView> => {
  const items = useCosmeticCatalog();
  return useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
};
