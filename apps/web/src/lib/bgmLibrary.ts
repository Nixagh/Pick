export type BgmSlot = 'lobby' | 'draft' | 'summary';
export type BgmEditableSlot = Exclude<BgmSlot, 'draft'>;
export type BgmPlaybackMode = 'single' | 'sequence' | 'shuffle';
export type BgmUserSource = 'admin' | 'custom';

export interface BgmServerTrack {
  id: string;
  name: string;
  url: string;
}

export interface BgmSlotPool {
  mode: BgmPlaybackMode;
  tracks: BgmServerTrack[];
}

export type BgmServerSlots = Record<BgmSlot, BgmSlotPool>;

export interface BgmServerConfig {
  version: string;
  slots: BgmServerSlots;
}

export interface BgmUserSlot {
  source: BgmUserSource;
  mode: BgmPlaybackMode;
  trackIds: string[];
}

export type BgmUserPrefs = Record<BgmEditableSlot, BgmUserSlot>;

export interface ResolvedBgmSlot {
  slot: BgmSlot;
  mode: BgmPlaybackMode;
  tracks: BgmServerTrack[];
  key: string;
}

const STORAGE_KEY = 'banpick_bgm_user_prefs_v1';
const SERVER_CONFIG_STORAGE_KEY = 'banpick_bgm_server_config_v1';
const BACKEND_URL = (import.meta.env.VITE_BACKEND_URL || '').replace(/\/+$/, '');
const CONFIG_TTL_MS = 60_000;
const CONFIG_POLL_MS = 20_000;

const MODES: BgmPlaybackMode[] = ['single', 'sequence', 'shuffle'];

const defaultUserSlot = (): BgmUserSlot => ({
  source: 'admin',
  mode: 'sequence',
  trackIds: [],
});

const defaultUserPrefs = (): BgmUserPrefs => ({
  lobby: defaultUserSlot(),
  summary: defaultUserSlot(),
});

const parseMode = (value: unknown): BgmPlaybackMode =>
  MODES.includes(value as BgmPlaybackMode) ? (value as BgmPlaybackMode) : 'sequence';

const absoluteUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const url = value.trim();
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/')) return `${BACKEND_URL}${url}`;
  return null;
};

const sanitizeServerTrack = (value: unknown): BgmServerTrack | null => {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<BgmServerTrack>;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : '';
  const url = absoluteUrl(raw.url);
  if (!name || !url) return null;
  return { id: raw.id, name, url };
};

const sanitizeSlotPool = (value: unknown): BgmSlotPool => {
  if (!value || typeof value !== 'object') return { mode: 'sequence', tracks: [] };
  const raw = value as Partial<BgmSlotPool>;
  const tracks = Array.isArray(raw.tracks)
    ? raw.tracks
        .map(sanitizeServerTrack)
        .filter((track): track is BgmServerTrack => track !== null)
        .filter((track, index, list) => list.findIndex((item) => item.id === track.id) === index)
    : [];
  return { mode: parseMode(raw.mode), tracks };
};

const sanitizeServerConfig = (value: unknown): BgmServerConfig | null => {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { version?: unknown; slots?: Record<string, unknown> };
  const version = raw.version === undefined || raw.version === null ? '0' : String(raw.version);
  const slots = raw.slots as Record<string, unknown> | undefined;
  return {
    version,
    slots: {
      lobby: sanitizeSlotPool(slots?.lobby),
      draft: sanitizeSlotPool(slots?.draft),
      summary: sanitizeSlotPool(slots?.summary),
    },
  };
};

const readCachedServerConfig = (): { config: BgmServerConfig; savedAt: number } | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SERVER_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as { config?: unknown; savedAt?: unknown };
    const config = sanitizeServerConfig(cached.config);
    const savedAt = Number(cached.savedAt);
    if (!config || !Number.isFinite(savedAt) || savedAt <= 0) return null;
    return { config, savedAt };
  } catch {
    return null;
  }
};

const sanitizeUserSlot = (value: unknown): BgmUserSlot => {
  const raw = value && typeof value === 'object' ? (value as Partial<BgmUserSlot>) : {};
  const trackIds = Array.isArray(raw.trackIds)
    ? raw.trackIds.filter(
        (id, index, list): id is string =>
          typeof id === 'string' && id.length > 0 && list.indexOf(id) === index,
      )
    : [];
  return {
    source: raw.source === 'custom' ? 'custom' : 'admin',
    mode: parseMode(raw.mode),
    trackIds: trackIds.slice(0, 50),
  };
};

const sanitizeUserPrefs = (value: unknown): BgmUserPrefs => {
  if (!value || typeof value !== 'object') return defaultUserPrefs();
  const raw = value as Partial<BgmUserPrefs>;
  return {
    lobby: sanitizeUserSlot(raw.lobby),
    summary: sanitizeUserSlot(raw.summary),
  };
};

const readUserPrefs = (): BgmUserPrefs => {
  if (typeof window === 'undefined') return defaultUserPrefs();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultUserPrefs();
    return sanitizeUserPrefs(JSON.parse(raw));
  } catch {
    return defaultUserPrefs();
  }
};

const cachedServerConfig = readCachedServerConfig();
let serverConfig: BgmServerConfig | null = cachedServerConfig?.config ?? null;
let userPrefs = readUserPrefs();
let loadedAt = cachedServerConfig?.savedAt ?? 0;
let loadPromise: Promise<boolean> | null = null;

const configListeners = new Set<() => void>();
const userPrefListeners = new Set<() => void>();

export const getBgmServerConfig = (): BgmServerConfig | null => serverConfig;

export const getBgmConfigVersion = (): string => serverConfig?.version ?? '0';

export const subscribeBgmConfig = (listener: () => void): (() => void) => {
  configListeners.add(listener);
  return () => {
    configListeners.delete(listener);
  };
};

const loadServerConfig = async (): Promise<boolean> => {
  try {
    const response = await fetch(`${BACKEND_URL}/api/bgm/config`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return false;
    const next = sanitizeServerConfig(await response.json());
    if (!next) return false;

    const changed = !serverConfig || serverConfig.version !== next.version;
    serverConfig = next;
    loadedAt = Date.now();
    try {
      window.localStorage.setItem(
        SERVER_CONFIG_STORAGE_KEY,
        JSON.stringify({ config: next, savedAt: loadedAt }),
      );
    } catch {
      // Keep the in-memory config usable if storage is unavailable or full.
    }
    if (changed) configListeners.forEach((listener) => listener());
    return true;
  } catch {
    return false;
  }
};

export const refreshBgmConfig = (force = false): Promise<boolean> => {
  if (!force && loadPromise) return loadPromise;
  if (!force && serverConfig && Date.now() - loadedAt < CONFIG_TTL_MS) {
    return Promise.resolve(true);
  }
  loadPromise = loadServerConfig().finally(() => {
    loadPromise = null;
  });
  return loadPromise;
};

/** Lấy cấu hình mới nhất từ server, bỏ qua TTL. Dùng khi tab quay lại foreground hoặc admin vừa đổi cấu hình. */
export const syncBgmConfig = (): Promise<boolean> => {
  if (loadPromise) return loadPromise;
  loadPromise = loadServerConfig().finally(() => {
    loadPromise = null;
  });
  return loadPromise;
};

export const getBgmUserPrefs = (): BgmUserPrefs => userPrefs;

export const getBgmUserSlot = (slot: BgmEditableSlot): BgmUserSlot => userPrefs[slot];

export const subscribeBgmUserPrefs = (listener: () => void): (() => void) => {
  userPrefListeners.add(listener);
  return () => {
    userPrefListeners.delete(listener);
  };
};

const persistUserPrefs = () => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(userPrefs));
  } catch {}
};

export const setBgmUserSlot = (slot: BgmEditableSlot, patch: Partial<BgmUserSlot>): void => {
  userPrefs = {
    ...userPrefs,
    [slot]: sanitizeUserSlot({ ...userPrefs[slot], ...patch }),
  };
  persistUserPrefs();
  userPrefListeners.forEach((listener) => listener());
};

export const resetBgmUserSlot = (slot: BgmEditableSlot): void => {
  userPrefs = { ...userPrefs, [slot]: defaultUserSlot() };
  persistUserPrefs();
  userPrefListeners.forEach((listener) => listener());
};

/** Lựa chọn thực tế: Ban/Pick luôn theo admin; lobby/summary cho phép người dùng tự chọn trong danh sách admin mở. */
export const resolveBgmSlot = (slot: BgmSlot): ResolvedBgmSlot | null => {
  if (!serverConfig) return null;
  const pool = serverConfig.slots[slot];
  if (!pool || pool.tracks.length === 0) return null;

  let mode = pool.mode;
  let tracks = pool.tracks;

  if (slot !== 'draft') {
    const selection = userPrefs[slot];
    if (selection.source === 'custom') {
      const byId = new Map(pool.tracks.map((track) => [track.id, track]));
      const picks = selection.trackIds
        .map((id) => byId.get(id))
        .filter((track): track is BgmServerTrack => !!track);
      if (picks.length > 0) {
        mode = selection.mode;
        tracks = picks;
      }
    }
  }

  if (mode === 'single') tracks = tracks.slice(0, 1);
  return {
    slot,
    mode,
    tracks,
    key: `${serverConfig.version}|${mode}|${tracks.map((track) => track.id).join(',')}`,
  };
};

if (typeof window !== 'undefined') {
  // Dùng cache ngay khi mở app, chỉ gọi API khi cache đã quá TTL; modal vẫn có thể buộc tải mới.
  const syncVisible = () => {
    if (document.hidden) return;
    void refreshBgmConfig();
  };
  window.addEventListener('focus', syncVisible);
  document.addEventListener('visibilitychange', syncVisible);
  window.setInterval(syncVisible, CONFIG_POLL_MS);

  void refreshBgmConfig().then((ok) => {
    if (!ok) window.setTimeout(() => void syncBgmConfig(), 5_000);
  });
}
