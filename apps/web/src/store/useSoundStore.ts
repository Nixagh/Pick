import { create } from 'zustand';
import {
  getAudioPreferences,
  setAudioPreferences,
  type AudioPreferences,
} from '../lib/audioEngine';

type SoundState = AudioPreferences & {
  setSfxEnabled: (enabled: boolean) => void;
  setMusicEnabled: (enabled: boolean) => void;
  setSfxVolume: (volume: number) => void;
  setMusicVolume: (volume: number) => void;
};

export const useSoundStore = create<SoundState>((set) => {
  const apply = (patch: Partial<AudioPreferences>) => {
    setAudioPreferences(patch);
    set(getAudioPreferences());
  };

  return {
    ...getAudioPreferences(),
    setSfxEnabled: (enabled) => apply({ sfxEnabled: enabled }),
    setMusicEnabled: (enabled) => apply({ musicEnabled: enabled }),
    setSfxVolume: (volume) => apply({ sfxVolume: volume }),
    setMusicVolume: (volume) => apply({ musicVolume: volume }),
  };
});
