import { create } from 'zustand';
import {
  getAudioPreferences,
  setAudioPreferences,
} from '../lib/audioEngine';

interface SoundState {
  sfxEnabled: boolean;
  musicEnabled: boolean;
  volume: number;
  setSfxEnabled: (enabled: boolean) => void;
  setMusicEnabled: (enabled: boolean) => void;
  setVolume: (volume: number) => void;
}

export const useSoundStore = create<SoundState>((set) => ({
  ...getAudioPreferences(),
  setSfxEnabled: (enabled) => {
    setAudioPreferences({ sfxEnabled: enabled });
    set({ sfxEnabled: enabled });
  },
  setMusicEnabled: (enabled) => {
    setAudioPreferences({ musicEnabled: enabled });
    set({ musicEnabled: enabled });
  },
  setVolume: (volume) => {
    setAudioPreferences({ volume });
    set({ volume: getAudioPreferences().volume });
  },
}));
