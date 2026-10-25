export interface AudioPreferences {
  sfxEnabled: boolean;
  musicEnabled: boolean;
  sfxVolume: number;
  musicVolume: number;
}

export interface AudioBuses {
  ctx: AudioContext;
  master: GainNode;
  sfx: GainNode;
  music: GainNode;
}

const STORAGE_KEY = 'banpick_sound_prefs';

// Mở app không bất ngờ làm ồn: hai loại âm thanh đều bắt đầu ở mức rất thấp.
const DEFAULT_VOLUME = 0.05;

// Mức sàn cho bus SFX khi countdown nước cuối cần nổi trên mọi cấu hình.
const URGENT_SFX_FLOOR = 0.45;

const DEFAULT_PREFERENCES: AudioPreferences = {
  sfxEnabled: true,
  musicEnabled: true,
  sfxVolume: DEFAULT_VOLUME,
  musicVolume: DEFAULT_VOLUME,
};

const clampVolume = (value: number, fallback: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;

const readPreferences = (): AudioPreferences => {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<AudioPreferences> & { volume?: number };
    // Bản cũ chỉ có một âm lượng chung nên giữ mức đó cho cả hai loại khi nâng cấp
    const legacyVolume = clampVolume(Number(parsed.volume), DEFAULT_VOLUME);
    return {
      sfxEnabled: parsed.sfxEnabled !== false,
      musicEnabled: parsed.musicEnabled !== false,
      sfxVolume: clampVolume(Number(parsed.sfxVolume), legacyVolume),
      musicVolume: clampVolume(Number(parsed.musicVolume), legacyVolume),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
};

let preferences = readPreferences();
let context: AudioContext | null = null;
let masterGain: GainNode | null = null;
let sfxGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let readyNotified = false;
let urgentSfx = false;

const preferenceListeners = new Set<(prefs: AudioPreferences) => void>();
const readyListeners = new Set<() => void>();

export const getAudioPreferences = (): AudioPreferences => preferences;

/** Mức volume phát trực tiếp cho <audio>: tắt tiếng hoặc mức 0 đều ra 0. */
export const getMusicPlaybackVolume = (): number =>
  preferences.musicEnabled ? preferences.musicVolume : 0;

export const isSfxAudible = (): boolean =>
  urgentSfx || (preferences.sfxEnabled && preferences.sfxVolume > 0);

/**
 * Những giây cuối của lượt chọn là tín hiệu khẩn: nâng sàn bus SFX để
 * tiếng đếm vẫn kêu rõ cả khi người dùng đã tắt hiệu ứng hoặc để mức rất thấp.
 */
export const setUrgentSfx = (value: boolean): void => {
  if (urgentSfx === value) return;
  urgentSfx = value;
  applyGains();
};

const sfxBusLevel = (): number => {
  const level = preferences.sfxEnabled ? preferences.sfxVolume : 0;
  return urgentSfx ? Math.max(level, URGENT_SFX_FLOOR) : level;
};

const applyGains = () => {
  if (!context || !sfxGain || !musicGain) return;
  const now = context.currentTime;
  sfxGain.gain.setTargetAtTime(sfxBusLevel(), now, 0.02);
  musicGain.gain.setTargetAtTime(
    preferences.musicEnabled ? preferences.musicVolume : 0,
    now,
    0.12,
  );
};

const persistPreferences = () => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {}
};

export const setAudioPreferences = (patch: Partial<AudioPreferences>): void => {
  preferences = {
    sfxEnabled: patch.sfxEnabled ?? preferences.sfxEnabled,
    musicEnabled: patch.musicEnabled ?? preferences.musicEnabled,
    sfxVolume:
      patch.sfxVolume === undefined
        ? preferences.sfxVolume
        : clampVolume(patch.sfxVolume, preferences.sfxVolume),
    musicVolume:
      patch.musicVolume === undefined
        ? preferences.musicVolume
        : clampVolume(patch.musicVolume, preferences.musicVolume),
  };
  persistPreferences();
  applyGains();
  preferenceListeners.forEach((listener) => listener(preferences));
};

export const subscribeAudioPreferences = (
  listener: (prefs: AudioPreferences) => void,
): (() => void) => {
  preferenceListeners.add(listener);
  return () => {
    preferenceListeners.delete(listener);
  };
};

/** Báo khi AudioContext chạy được lần đầu (sau cú chạm/ phím đầu tiên của người dùng). */
export const onAudioReady = (listener: () => void): (() => void) => {
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
};

const createContext = (): AudioContext | null => {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  const created = new Ctor();
  masterGain = created.createGain();
  sfxGain = created.createGain();
  musicGain = created.createGain();
  sfxGain.connect(masterGain);
  musicGain.connect(masterGain);
  masterGain.connect(created.destination);
  masterGain.gain.value = 1;
  sfxGain.gain.value = sfxBusLevel();
  musicGain.gain.value = preferences.musicEnabled ? preferences.musicVolume : 0;
  return created;
};

export const isAudioUnlocked = (): boolean => !!context && context.state === 'running';

export const getAudio = (): AudioBuses | null => {
  if (!context || !masterGain || !sfxGain || !musicGain) return null;
  if (context.state !== 'running') return null;
  return { ctx: context, master: masterGain, sfx: sfxGain, music: musicGain };
};

export const unlockAudio = async (): Promise<boolean> => {
  if (typeof window === 'undefined') return false;
  if (!context) context = createContext();
  if (!context) return false;

  if (context.state === 'suspended') {
    try {
      await context.resume();
    } catch {
      return false;
    }
  }
  if (context.state !== 'running') return false;

  if (!readyNotified) {
    readyNotified = true;
    readyListeners.forEach((listener) => listener());
  }
  return true;
};
