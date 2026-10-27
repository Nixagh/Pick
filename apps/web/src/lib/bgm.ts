import {
  getAudio,
  getAudioPreferences,
  getMusicPlaybackVolume,
  onAudioReady,
  subscribeAudioPreferences,
  unlockAudio,
} from './audioEngine';
import {
  BgmPlaybackMode,
  BgmSlot,
  getBgmConfigVersion,
  resolveBgmSlot,
  subscribeBgmConfig,
  subscribeBgmUserPrefs,
} from './bgmLibrary';

export type MusicTrack = BgmSlot;

interface TrackConfig {
  bpm: number;
  chords: number[][];
  melody: number[][];
  gain: number;
  padType: OscillatorType;
  leadType: OscillatorType;
}

const TRACKS: Record<MusicTrack, TrackConfig> = {
  lobby: {
    bpm: 72,
    chords: [
      [48, 55, 59, 64],
      [45, 52, 55, 60],
      [41, 48, 52, 57],
      [43, 50, 52, 59],
    ],
    melody: [
      [72, 76, 79, 76],
      [69, 72, 76, 72],
      [65, 69, 72, 69],
      [67, 71, 74, 71],
    ],
    gain: 0.14,
    padType: 'sine',
    leadType: 'triangle',
  },
  draft: {
    bpm: 96,
    chords: [
      [45, 52, 57, 64],
      [41, 48, 53, 60],
      [43, 50, 55, 62],
      [40, 47, 52, 59],
    ],
    melody: [
      [69, 72, 76, 72],
      [65, 69, 72, 69],
      [67, 71, 74, 71],
      [64, 67, 72, 67],
    ],
    gain: 0.13,
    padType: 'sawtooth',
    leadType: 'triangle',
  },
  summary: {
    bpm: 84,
    chords: [
      [41, 53, 57, 60],
      [48, 55, 60, 64],
      [43, 50, 55, 59],
      [45, 52, 57, 60],
    ],
    melody: [
      [65, 69, 72, 77],
      [72, 76, 79, 84],
      [67, 71, 74, 79],
      [69, 72, 76, 81],
    ],
    gain: 0.16,
    padType: 'triangle',
    leadType: 'sine',
  },
};

const LOOKAHEAD_SECONDS = 3;
const SCHEDULER_INTERVAL_MS = 240;

interface Voice {
  osc: OscillatorNode;
  gain: GainNode;
}

interface ProceduralSession {
  kind: 'proc';
  slot: BgmSlot;
  signature: string;
  output: GainNode;
  voices: Set<Voice>;
  schedulerId: number;
  nextChordAt: number;
  nextMelodyAt: number;
  chordIndex: number;
  melodyStep: number;
}

interface CustomSession {
  kind: 'custom';
  slot: BgmSlot;
  signature: string;
  audio: HTMLAudioElement;
  playlist: string[];
  mode: BgmPlaybackMode;
  index: number;
  failures: number;
  attempt: number;
  fadeTimer: number;
  stopTimer: number;
}

type MusicSession = ProceduralSession | CustomSession;

let desiredSlot: BgmSlot | null = null;
let session: MusicSession | null = null;
let playerInstalled = false;
let suspended = false;
let ducked = false;
const suspensionReasons = new Set<string>();

// Nhạc nền hạ còn 1/4 khi countdown nước cuối cần nhường chỗ cho tiếng đếm.
const DUCK_RATIO = 0.25;

const musicTargetVolume = (): number => {
  const level = getMusicPlaybackVolume();
  return ducked ? level * DUCK_RATIO : level;
};

const duckGainFor = (level: number): number => (ducked ? level * DUCK_RATIO : level);

const midiToFreq = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

const shuffle = <T,>(list: T[]): T[] => {
  const copy = [...list];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
};

const slotSignature = (slot: BgmSlot): string => {
  const resolved = resolveBgmSlot(slot);
  if (!resolved) return `builtin|${getBgmConfigVersion()}`;
  return `custom|${resolved.key}|${resolved.tracks.map((track) => track.url).join('|')}`;
};

const trackVoice = (target: ProceduralSession, osc: OscillatorNode, gain: GainNode) => {
  const voice: Voice = { osc, gain };
  target.voices.add(voice);
  osc.onended = () => {
    target.voices.delete(voice);
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {}
  };
};

const playPad = (
  ctx: AudioContext,
  target: ProceduralSession,
  notes: number[],
  start: number,
  duration: number,
) => {
  const config = TRACKS[target.slot];
  notes.forEach((midi, index) => {
    const osc = ctx.createOscillator();
    osc.type = config.padType;
    osc.frequency.setValueAtTime(midiToFreq(midi), start);
    osc.detune.setValueAtTime(index % 2 === 0 ? -4 : 4, start);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.055, start + 0.85);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(target.output);
    osc.start(start);
    osc.stop(start + duration + 0.05);
    trackVoice(target, osc, gain);
  });
};

const playPluck = (
  ctx: AudioContext,
  target: ProceduralSession,
  midi: number,
  start: number,
) => {
  const config = TRACKS[target.slot];
  const osc = ctx.createOscillator();
  osc.type = config.leadType;
  osc.frequency.setValueAtTime(midiToFreq(midi), start);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.055, start + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.7);

  osc.connect(gain);
  gain.connect(target.output);
  osc.start(start);
  osc.stop(start + 1.75);
  trackVoice(target, osc, gain);
};

const scheduleAhead = (active: ProceduralSession) => {
  const audio = getAudio();
  if (!audio || session !== active) return;

  const config = TRACKS[active.slot];
  const beat = 60 / config.bpm;
  const now = audio.ctx.currentTime;
  const horizon = now + LOOKAHEAD_SECONDS;

  // Tab bị throttle có thể khiến con trỏ lùi xa; kéo về hiện tại để tránh phát bù hàng loạt nốt.
  const earliest = now + 0.05;
  if (active.nextChordAt < earliest) active.nextChordAt = earliest;
  if (active.nextMelodyAt < earliest) active.nextMelodyAt = earliest;

  while (active.nextChordAt < horizon) {
    const chord = config.chords[active.chordIndex % config.chords.length];
    playPad(audio.ctx, active, chord, active.nextChordAt, beat * 4);
    active.chordIndex += 1;
    active.nextChordAt += beat * 4;
  }

  while (active.nextMelodyAt < horizon) {
    const bar = Math.floor(active.melodyStep / 4) % config.melody.length;
    const notes = config.melody[bar];
    playPluck(audio.ctx, active, notes[active.melodyStep % 4], active.nextMelodyAt);
    active.melodyStep += 1;
    active.nextMelodyAt += beat;
  }
};

const fadeCustom = (
  target: CustomSession,
  to: number,
  seconds: number,
  requireActive: boolean,
) => {
  if (target.fadeTimer) {
    window.clearInterval(target.fadeTimer);
    target.fadeTimer = 0;
  }
  const from = target.audio.volume;
  const startedAt = performance.now();
  const duration = Math.max(1, seconds * 1000);
  const clampedTarget = Math.min(1, Math.max(0, to));

  target.fadeTimer = window.setInterval(() => {
    if (requireActive && session !== target) {
      window.clearInterval(target.fadeTimer);
      target.fadeTimer = 0;
      return;
    }
    const progress = Math.min(1, (performance.now() - startedAt) / duration);
    try {
      target.audio.volume = from + (clampedTarget - from) * progress;
    } catch {}
    if (progress >= 1) {
      window.clearInterval(target.fadeTimer);
      target.fadeTimer = 0;
    }
  }, 50);
};

/** Hạ/khôi phục nhạc nền tạm thời để tiếng đếm ngược nước cuối nổi lên. */
export const setMusicDucked = (value: boolean): void => {
  if (ducked === value) return;
  ducked = value;
  if (!session) return;

  if (session.kind === 'custom') {
    fadeCustom(session, musicTargetVolume(), 0.25, true);
    return;
  }

  const audio = getAudio();
  if (!audio) return;
  const level = duckGainFor(TRACKS[session.slot].gain);
  try {
    session.output.gain.setTargetAtTime(level, audio.ctx.currentTime, 0.08);
  } catch {}
};

const cleanupCustomAudio = (target: CustomSession) => {
  try {
    target.audio.pause();
    target.audio.removeAttribute('src');
    target.audio.load();
  } catch {}
};

const stopSession = (target: MusicSession, fadeSeconds: number) => {
  if (session === target) session = null;

  if (target.kind === 'proc') {
    if (target.schedulerId !== 0) {
      window.clearInterval(target.schedulerId);
      target.schedulerId = 0;
    }

    const ctx = target.output.context;
    const now = ctx.currentTime;
    try {
      target.output.gain.cancelScheduledValues(now);
      target.output.gain.setValueAtTime(Math.max(0.0001, target.output.gain.value), now);
      target.output.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds);
    } catch {}

    const cleanup = () => {
      target.voices.forEach((voice) => {
        try {
          voice.osc.stop();
        } catch {}
      });
      target.voices.clear();
      try {
        target.output.disconnect();
      } catch {}
    };

    if (fadeSeconds <= 0) cleanup();
    else window.setTimeout(cleanup, fadeSeconds * 1000 + 120);
    return;
  }

  target.attempt += 1;
  target.audio.onended = null;
  target.audio.onerror = null;
  if (target.stopTimer) {
    window.clearTimeout(target.stopTimer);
    target.stopTimer = 0;
  }
  if (target.fadeTimer) {
    window.clearInterval(target.fadeTimer);
    target.fadeTimer = 0;
  }

  if (fadeSeconds <= 0) {
    cleanupCustomAudio(target);
    return;
  }

  fadeCustom(target, 0, fadeSeconds, false);
  target.stopTimer = window.setTimeout(
    () => cleanupCustomAudio(target),
    fadeSeconds * 1000 + 80,
  );
};

const failCustom = (active: CustomSession) => {
  if (session !== active) return;
  active.attempt += 1;
  active.failures += 1;
  if (active.fadeTimer) {
    window.clearInterval(active.fadeTimer);
    active.fadeTimer = 0;
  }
  try {
    active.audio.pause();
  } catch {}

  if (active.failures >= Math.max(1, active.playlist.length)) {
    const slot = active.slot;
    stopSession(active, 0.2);
    // Chữ ký khác để startDesired lần sau (mở tab, đổi cấu hình) thử lại nhạc của admin
    startProcedural(slot, `fallback|${slotSignature(slot)}`);
    return;
  }

  active.index = (active.index + 1) % active.playlist.length;
  window.setTimeout(() => {
    if (session === active) loadCustomTrack(active);
  }, 140);
};

const advanceCustom = (active: CustomSession) => {
  if (session !== active) return;
  active.attempt += 1;
  active.failures = 0;
  active.index += 1;
  if (active.index >= active.playlist.length) {
    if (active.mode === 'shuffle' && active.playlist.length > 1) {
      active.playlist = shuffle(active.playlist);
    }
    active.index = 0;
  }
  loadCustomTrack(active);
};

function loadCustomTrack(active: CustomSession) {
  if (session !== active) return;
  active.attempt += 1;
  const attempt = active.attempt;
  const audio = active.audio;
  const url = active.playlist[active.index];
  if (!url) {
    failCustom(active);
    return;
  }

  audio.onended = null;
  audio.onerror = null;
  audio.loop = active.playlist.length === 1;
  audio.preload = 'auto';
  audio.src = url;
  audio.volume = 0;

  audio.onended = () => {
    if (session === active && active.attempt === attempt) advanceCustom(active);
  };
  audio.onerror = () => {
    if (session === active && active.attempt === attempt) failCustom(active);
  };

  const playPromise = audio.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(() => {
      if (session === active && active.attempt === attempt) failCustom(active);
    });
  }

  fadeCustom(active, musicTargetVolume(), 0.9, true);
}

const startCustomSession = (
  slot: BgmSlot,
  signature: string,
  playlist: string[],
  mode: BgmPlaybackMode,
) => {
  const active: CustomSession = {
    kind: 'custom',
    slot,
    signature,
    audio: new Audio(),
    playlist,
    mode,
    index: 0,
    failures: 0,
    attempt: 0,
    fadeTimer: 0,
    stopTimer: 0,
  };
  session = active;
  loadCustomTrack(active);
};

function startProcedural(slot: BgmSlot, signature: string) {
  const audio = getAudio();
  if (!audio) return;
  if (!getAudioPreferences().musicEnabled) return;

  const config = TRACKS[slot];
  const now = audio.ctx.currentTime;
  const output = audio.ctx.createGain();
  output.gain.setValueAtTime(0.0001, now);
  output.gain.exponentialRampToValueAtTime(duckGainFor(config.gain), now + 1.6);
  output.connect(audio.music);

  const active: ProceduralSession = {
    kind: 'proc',
    slot,
    signature,
    output,
    voices: new Set(),
    schedulerId: 0,
    nextChordAt: now + 0.12,
    nextMelodyAt: now + 0.12,
    chordIndex: 0,
    melodyStep: 0,
  };
  session = active;
  scheduleAhead(active);
  active.schedulerId = window.setInterval(() => scheduleAhead(active), SCHEDULER_INTERVAL_MS);
}

const resumeCustomSession = () => {
  if (!session || session.kind !== 'custom') return;
  if (session.slot !== desiredSlot || session.failures > 0 || session.stopTimer) return;
  if (!session.audio.paused || session.audio.ended) return;
  void session.audio.play().catch(() => {});
};

const startDesired = () => {
  if (!desiredSlot) return;
  if (suspended) return;
  if (!getAudioPreferences().musicEnabled) return;

  const signature = slotSignature(desiredSlot);
  if (session?.slot === desiredSlot && session.signature === signature) return;

  const audio = getAudio();
  if (!audio) return;

  if (session) stopSession(session, 0.6);

  const resolved = resolveBgmSlot(desiredSlot);
  if (resolved && resolved.tracks.length > 0) {
    startCustomSession(
      desiredSlot,
      signature,
      resolved.tracks.map((track) => track.url),
      resolved.mode,
    );
    return;
  }
  startProcedural(desiredSlot, signature);
};

export const setMusicSlot = (slot: BgmSlot | null): void => {
  desiredSlot = slot;
  if (!slot) {
    if (session) stopSession(session, 0.5);
    return;
  }
  startDesired();
};

export const stopMusic = (fadeSeconds = 0.5): void => {
  desiredSlot = null;
  if (session) stopSession(session, fadeSeconds);
};

/** Tắt tiếng tạm thời theo reason để nhiều preview không giành trạng thái của nhau. */
export const setMusicSuspended = (value: boolean, reason = 'default'): void => {
  if (value) suspensionReasons.add(reason);
  else suspensionReasons.delete(reason);

  const next = suspensionReasons.size > 0;
  if (suspended === next) return;
  suspended = next;
  if (suspended) {
    if (session) stopSession(session, 0.3);
    return;
  }
  startDesired();
};

const installPlayerHooks = () => {
  if (playerInstalled) return;
  playerInstalled = true;

  onAudioReady(() => startDesired());

  subscribeAudioPreferences((prefs) => {
    if (!prefs.musicEnabled) {
      if (session) stopSession(session, 0.4);
      return;
    }
    if (session?.kind === 'custom') {
      fadeCustom(session, musicTargetVolume(), 0.15, true);
    }
    startDesired();
  });

  subscribeBgmConfig(() => startDesired());
  subscribeBgmUserPrefs(() => startDesired());

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    void unlockAudio().then((ready) => {
      if (!ready) return;
      resumeCustomSession();
      startDesired();
    });
  });
};

installPlayerHooks();
