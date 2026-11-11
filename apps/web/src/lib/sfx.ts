import { getAudio, isSfxAudible } from './audioEngine';

export type SfxName =
  | 'ui.click'
  | 'ui.success'
  | 'ui.error'
  | 'ui.warning'
  | 'lobby.join'
  | 'lobby.surePick'
  | 'spin.start'
  | 'spin.panic'
  | 'spin.freeze'
  | 'spin.feint'
  | 'spin.lock'
  | 'spin.winner'
  | 'capture.ufo'
  | 'capture.lightning'
  | 'capture.sunbeam'
  | 'capture.police'
  | 'capture.tornado'
  | 'capture.skibidi'
  | 'skibidi.gurgle'
  | 'skibidi.launch'
  | 'capture.hunter'
  | 'draft.turn'
  | 'draft.tick'
  | 'draft.pick'
  | 'draft.timeout'
  | 'draft.autoPick'
  | 'bet.place'
  | 'bet.locked'
  | 'ranking.save'
  | 'ranking.lock'
  | 'ranking.sync'
  | 'celebrate'
  | 'series.win';

interface NoteOptions {
  freq: number;
  endFreq?: number;
  type?: OscillatorType;
  start: number;
  duration: number;
  volume?: number;
  attack?: number;
  lowpass?: number;
}

const playNote = (
  ctx: AudioContext,
  dest: AudioNode,
  { freq, endFreq, type = 'sine', start, duration, volume = 0.16, attack, lowpass }: NoteOptions
) => {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(1, freq), start);
  if (endFreq !== undefined && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), start + duration);
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + (attack ?? 0.008));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  let tail: AudioNode = osc;
  if (lowpass) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lowpass, start);
    osc.connect(filter);
    tail = filter;
  }
  tail.connect(gain);
  gain.connect(dest);
  osc.start(start);
  osc.stop(start + duration + 0.03);
  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {}
  };
};

let cachedNoise: { ctx: AudioContext; buffer: AudioBuffer } | null = null;

const getNoiseBuffer = (ctx: AudioContext): AudioBuffer => {
  if (cachedNoise?.ctx === ctx) return cachedNoise.buffer;
  const length = Math.floor(ctx.sampleRate);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  cachedNoise = { ctx, buffer };
  return buffer;
};

interface NoiseOptions {
  start: number;
  duration: number;
  volume?: number;
  fromFreq?: number;
  toFreq?: number;
  type?: BiquadFilterType;
}

const playNoise = (
  ctx: AudioContext,
  dest: AudioNode,
  { start, duration, volume = 0.1, fromFreq = 2000, toFreq, type = 'bandpass' }: NoiseOptions
) => {
  const source = ctx.createBufferSource();
  source.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = 1.1;
  filter.frequency.setValueAtTime(Math.max(40, fromFreq), start);
  if (toFreq !== undefined && toFreq !== fromFreq) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, toFreq), start + duration);
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.05, duration / 3));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  source.start(start);
  source.stop(start + duration + 0.02);
  source.onended = () => {
    try {
      source.disconnect();
      gain.disconnect();
    } catch {}
  };
};

type Player = (ctx: AudioContext, dest: AudioNode, start: number) => void;

const PLAYERS: Record<SfxName, Player> = {
  'ui.click': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 540, endFreq: 720, type: 'triangle', start, duration: 0.06, volume: 0.08 });
  },
  'ui.success': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 523.25, type: 'triangle', start, duration: 0.16, volume: 0.11 });
    playNote(ctx, dest, { freq: 659.25, type: 'triangle', start: start + 0.08, duration: 0.16, volume: 0.11 });
    playNote(ctx, dest, { freq: 783.99, type: 'triangle', start: start + 0.16, duration: 0.22, volume: 0.12 });
  },
  'ui.error': (ctx, dest, start) => {
    playNote(ctx, dest, {
      freq: 220,
      endFreq: 130,
      type: 'sawtooth',
      start,
      duration: 0.3,
      volume: 0.1,
      lowpass: 900,
    });
  },
  'ui.warning': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 660, type: 'square', start, duration: 0.1, volume: 0.06, lowpass: 1800 });
    playNote(ctx, dest, { freq: 660, type: 'square', start: start + 0.16, duration: 0.1, volume: 0.06, lowpass: 1800 });
  },
  'lobby.join': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 360, endFreq: 720, type: 'sine', start, duration: 0.18, volume: 0.1 });
    playNote(ctx, dest, { freq: 900, type: 'triangle', start: start + 0.05, duration: 0.1, volume: 0.05 });
  },
  'lobby.surePick': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 880, type: 'triangle', start, duration: 0.1, volume: 0.09 });
    playNote(ctx, dest, { freq: 1174.66, type: 'triangle', start: start + 0.07, duration: 0.18, volume: 0.1 });
  },
  'spin.start': (ctx, dest, start) => {
    playNoise(ctx, dest, { start, duration: 0.7, fromFreq: 320, toFreq: 4200, volume: 0.11 });
    playNote(ctx, dest, { freq: 130, endFreq: 620, type: 'sine', start, duration: 0.65, volume: 0.1 });
  },
  'spin.panic': (ctx, dest, start) => {
    [784, 988, 784].forEach((freq, index) => {
      playNote(ctx, dest, {
        freq,
        type: 'square',
        start: start + index * 0.1,
        duration: 0.08,
        volume: 0.055,
        lowpass: 2200,
      });
    });
  },
  'spin.freeze': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 1320, endFreq: 520, type: 'triangle', start, duration: 0.5, volume: 0.08 });
    playNote(ctx, dest, { freq: 1760, endFreq: 880, type: 'sine', start: start + 0.05, duration: 0.4, volume: 0.04 });
  },
  'spin.feint': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 1180, type: 'square', start, duration: 0.035, volume: 0.04, lowpass: 3200 });
  },
  'spin.lock': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 140, endFreq: 65, type: 'sine', start, duration: 0.35, volume: 0.16 });
    playNoise(ctx, dest, { start, duration: 0.09, fromFreq: 2600, volume: 0.06, type: 'highpass' });
  },
  'spin.winner': (ctx, dest, start) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
      playNote(ctx, dest, {
        freq,
        type: 'triangle',
        start: start + index * 0.09,
        duration: 0.4,
        volume: 0.11,
      });
    });
    playNoise(ctx, dest, { start, duration: 0.5, fromFreq: 3200, toFreq: 6000, volume: 0.04, type: 'highpass' });
  },
  'capture.ufo': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 320, endFreq: 1320, type: 'sine', start, duration: 0.65, volume: 0.1 });
    playNote(ctx, dest, { freq: 326, endFreq: 1340, type: 'triangle', start: start + 0.02, duration: 0.6, volume: 0.05 });
    playNoise(ctx, dest, { start: start + 0.15, duration: 0.5, fromFreq: 900, toFreq: 2600, volume: 0.04 });
  },
  'capture.lightning': (ctx, dest, start) => {
    playNoise(ctx, dest, { start, duration: 0.28, fromFreq: 6000, toFreq: 700, volume: 0.14 });
    playNote(ctx, dest, { freq: 110, endFreq: 55, type: 'sawtooth', start, duration: 0.3, volume: 0.12, lowpass: 600 });
  },
  'capture.sunbeam': (ctx, dest, start) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq) => {
      playNote(ctx, dest, { freq, type: 'sine', start, duration: 0.75, volume: 0.06, attack: 0.06 });
    });
    playNoise(ctx, dest, { start, duration: 0.6, fromFreq: 4200, toFreq: 7000, volume: 0.03, type: 'highpass' });
  },
  'capture.police': (ctx, dest, start) => {
    [0, 0.36].forEach((offset) => {
      playNote(ctx, dest, {
        freq: 740,
        type: 'square',
        start: start + offset,
        duration: 0.18,
        volume: 0.045,
        lowpass: 1600,
      });
      playNote(ctx, dest, {
        freq: 590,
        type: 'square',
        start: start + offset + 0.18,
        duration: 0.18,
        volume: 0.045,
        lowpass: 1600,
      });
    });
  },
  'capture.tornado': (ctx, dest, start) => {
    playNoise(ctx, dest, { start, duration: 0.75, fromFreq: 400, toFreq: 3000, volume: 0.09 });
    playNote(ctx, dest, { freq: 180, endFreq: 900, type: 'sine', start, duration: 0.8, volume: 0.07 });
  },
  'capture.skibidi': (ctx, dest, start) => {
    // Cuốn xuống: sục nước đi dần từ âm cao xuống trầm, rồi một tiếng "bõm".
    playNoise(ctx, dest, { start, duration: 1.15, fromFreq: 2200, toFreq: 260, volume: 0.1 });
    playNote(ctx, dest, { freq: 430, endFreq: 88, type: 'sine', start, duration: 1.15, volume: 0.09, lowpass: 900 });
    playNote(ctx, dest, { freq: 70, endFreq: 44, type: 'triangle', start: start + 1.1, duration: 0.22, volume: 0.14 });
    // Phóng ngược lên: cầu trượt đi lên nhanh kèm chút bọt nước.
    playNote(ctx, dest, { freq: 160, endFreq: 880, type: 'sine', start: start + 1.35, duration: 0.5, volume: 0.1 });
    playNoise(ctx, dest, {
      start: start + 1.4,
      duration: 0.4,
      fromFreq: 500,
      toFreq: 3600,
      volume: 0.05,
      type: 'highpass',
    });
  },
  'skibidi.gurgle': (ctx, dest, start) => {
    // Nước ngập tới gối rồi rút: ba bọt khí đi xuống, kết bằng tiếng "ực" trầm.
    [620, 470, 350].forEach((freq, index) => {
      playNote(ctx, dest, {
        freq,
        endFreq: freq * 0.55,
        type: 'sine',
        start: start + index * 0.09,
        duration: 0.14,
        volume: 0.07,
        lowpass: 1400,
      });
    });
    playNote(ctx, dest, { freq: 150, endFreq: 78, type: 'triangle', start: start + 0.28, duration: 0.2, volume: 0.08, lowpass: 600 });
  },
  'skibidi.launch': (ctx, dest, start) => {
    // Motif "da-da-da" ngắn + bọt nước bắn theo lúc model bay lên.
    [392, 392, 523.25].forEach((freq, index) => {
      playNote(ctx, dest, {
        freq,
        type: 'square',
        start: start + index * 0.1,
        duration: 0.1,
        volume: 0.06,
        lowpass: 2400,
      });
    });
    playNote(ctx, dest, { freq: 783.99, type: 'triangle', start: start + 0.3, duration: 0.3, volume: 0.08 });
    [0, 0.12, 0.24].forEach((offset, index) => {
      playNoise(ctx, dest, {
        start: start + 0.3 + offset,
        duration: 0.1,
        fromFreq: 2400 + index * 700,
        toFreq: 900,
        volume: 0.04,
      });
    });
  },
  'capture.hunter': (ctx, dest, start) => {
    // Kính nhắm "tách" một cái rồi mới nổ súng, vỏ đạn rơi loảng xoảng.
    playNote(ctx, dest, { freq: 2100, type: 'square', start, duration: 0.03, volume: 0.04, lowpass: 3400 });
    playNoise(ctx, dest, { start: start + 0.09, duration: 0.16, fromFreq: 5200, toFreq: 620, volume: 0.17 });
    playNote(ctx, dest, {
      freq: 120,
      endFreq: 42,
      type: 'sawtooth',
      start: start + 0.09,
      duration: 0.28,
      volume: 0.14,
      lowpass: 420,
    });
    playNote(ctx, dest, { freq: 1750, endFreq: 1320, type: 'triangle', start: start + 0.4, duration: 0.22, volume: 0.05 });
  },
  'draft.turn': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 587.33, type: 'triangle', start, duration: 0.14, volume: 0.1 });
    playNote(ctx, dest, { freq: 880, type: 'triangle', start: start + 0.1, duration: 0.2, volume: 0.11 });
  },
  'draft.tick': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 1046.5, type: 'square', start, duration: 0.04, volume: 0.05, lowpass: 3000 });
  },
  'draft.pick': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 740, type: 'triangle', start, duration: 0.12, volume: 0.12 });
    playNote(ctx, dest, { freq: 1108.73, type: 'triangle', start: start + 0.06, duration: 0.16, volume: 0.08 });
  },
  'draft.timeout': (ctx, dest, start) => {
    playNote(ctx, dest, {
      freq: 240,
      endFreq: 150,
      type: 'sawtooth',
      start,
      duration: 0.45,
      volume: 0.1,
      lowpass: 700,
    });
  },
  'draft.autoPick': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 500, endFreq: 300, type: 'square', start, duration: 0.14, volume: 0.05, lowpass: 1800 });
    playNote(ctx, dest, { freq: 880, type: 'square', start: start + 0.1, duration: 0.08, volume: 0.04, lowpass: 2600 });
  },
  'bet.place': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 1046.5, type: 'sine', start, duration: 0.12, volume: 0.09 });
    playNote(ctx, dest, { freq: 1568, type: 'sine', start: start + 0.06, duration: 0.2, volume: 0.08 });
  },
  'bet.locked': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 170, endFreq: 90, type: 'sine', start, duration: 0.3, volume: 0.14 });
    playNoise(ctx, dest, { start, duration: 0.1, fromFreq: 2200, volume: 0.055, type: 'highpass' });
  },
  'ranking.save': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 523.25, type: 'triangle', start, duration: 0.14, volume: 0.09 });
    playNote(ctx, dest, { freq: 698.46, type: 'triangle', start: start + 0.08, duration: 0.2, volume: 0.1 });
  },
  'ranking.lock': (ctx, dest, start) => {
    playNote(ctx, dest, { freq: 200, endFreq: 95, type: 'sine', start, duration: 0.35, volume: 0.15 });
    playNote(ctx, dest, { freq: 1240, type: 'square', start: start + 0.04, duration: 0.05, volume: 0.04, lowpass: 3200 });
  },
  'ranking.sync': (ctx, dest, start) => {
    playNoise(ctx, dest, { start, duration: 0.35, fromFreq: 700, toFreq: 3400, volume: 0.07 });
    playNote(ctx, dest, { freq: 1046.5, type: 'sine', start: start + 0.22, duration: 0.16, volume: 0.08 });
  },
  celebrate: (ctx, dest, start) => {
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, index) => {
      playNote(ctx, dest, {
        freq,
        type: 'triangle',
        start: start + index * 0.1,
        duration: 0.55,
        volume: 0.1,
      });
    });
    playNoise(ctx, dest, { start, duration: 0.8, fromFreq: 3000, toFreq: 7000, volume: 0.05, type: 'highpass' });
  },
  'series.win': (ctx, dest, start) => {
    [392, 523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, index) => {
      playNote(ctx, dest, {
        freq,
        type: 'triangle',
        start: start + index * 0.12,
        duration: 0.7,
        volume: 0.1,
      });
    });
    [523.25, 659.25, 783.99, 1046.5].forEach((freq) => {
      playNote(ctx, dest, { freq, type: 'sine', start: start + 0.72, duration: 1.1, volume: 0.05, attack: 0.08 });
    });
  },
};

const MIN_INTERVAL_MS: Partial<Record<SfxName, number>> = {
  'ui.click': 60,
  'draft.tick': 350,
  'spin.feint': 110,
  'lobby.join': 90,
};

const lastPlayedAt = new Map<SfxName, number>();

export const playSfx = (name: SfxName): void => {
  const audio = getAudio();
  if (!audio || !isSfxAudible()) return;

  const now = performance.now();
  const minInterval = MIN_INTERVAL_MS[name] ?? 30;
  if (now - (lastPlayedAt.get(name) ?? 0) < minInterval) return;
  lastPlayedAt.set(name, now);

  PLAYERS[name](audio.ctx, audio.sfx, audio.ctx.currentTime + 0.01);
};
