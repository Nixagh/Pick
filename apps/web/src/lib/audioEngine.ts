export interface AudioPreferences {
  sfxEnabled: boolean;
  musicEnabled: boolean;
  volume: number;
}

export interface AudioBuses {
  ctx: AudioContext;
  master: GainNode;
  sfx: GainNode;
  music: GainNode;
}

const STORAGE_KEY = 'banpick_sound_prefs';

const DEFAULT_PREFERENCES: AudioPreferences = {
  sfxEnabled: true,
  musicEnabled: true,
  volume: 0.7,
};

const clampVolume = (value: number): number => {
  if (!Number.isFinite(value)) return DEFAULT_PREFERENCES.volume;
  return Math.min(1, Math.max(0, value));
};

const readPreferences = (): AudioPreferences => {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<AudioPreferences>;
    return {
      sfxEnabled: parsed.sfxEnabled !== false,
      musicEnabled: parsed.musicEnabled !== false,
      volume: clampVolume(Number(parsed.volume ?? DEFAULT_PREFERENCES.volume)),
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

const preferenceListeners = new Set<(prefs: AudioPreferences) => void>();
const readyListeners = new Set<() => void>();

export const getAudioPreferences = (): AudioPreferences => preferences;

const applyGains = () => {
  if (!context || !masterGain || !sfxGain || !musicGain) return;
  const now = context.currentTime;
  masterGain.gain.setTargetAtTime(preferences.volume, now, 0.02);
  sfxGain.gain.setTargetAtTime(preferences.sfxEnabled ? 1 : 0, now, 0.02);
  musicGain.gain.setTargetAtTime(preferences.musicEnabled ? 1 : 0, now, 0.12);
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
    volume: patch.volume === undefined ? preferences.volume : clampVolume(patch.volume),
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
  masterGain.gain.value = preferences.volume;
  sfxGain.gain.value = preferences.sfxEnabled ? 1 : 0;
  musicGain.gain.value = preferences.musicEnabled ? 1 : 0;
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
