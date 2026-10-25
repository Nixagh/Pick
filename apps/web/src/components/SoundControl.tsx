import React, { useEffect, useRef, useState } from 'react';
import { Music2, SlidersHorizontal, Volume1, Volume2, VolumeX } from 'lucide-react';
import { unlockAudio } from '../lib/audioEngine';
import { playSfx } from '../lib/sfx';
import { useSoundStore } from '../store/useSoundStore';
import { BgmSettingsModal } from './BgmSettingsModal';

export const SoundControl: React.FC = () => {
  const { sfxEnabled, musicEnabled, volume, setSfxEnabled, setMusicEnabled, setVolume } =
    useSoundStore();
  const [isOpen, setIsOpen] = useState(false);
  const [isBgmOpen, setIsBgmOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const isMuted = !sfxEnabled && !musicEnabled;

  const renderToggle = (enabled: boolean, onToggle: () => void, label: string) => (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={label}
      onClick={() => {
        onToggle();
        playSfx('ui.click');
      }}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
        enabled ? 'bg-brand-500' : 'bg-slate-700'
      }`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
          enabled ? 'left-[18px]' : 'left-0.5'
        }`}
      />
    </button>
  );

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => {
          setIsOpen((previous) => !previous);
          void unlockAudio();
          playSfx('ui.click');
        }}
        title="Cài đặt âm thanh"
        aria-label="Cài đặt âm thanh"
        aria-expanded={isOpen}
        className={`p-2 rounded-lg border transition-all flex items-center gap-1.5 text-xs font-semibold ${
          isMuted
            ? 'bg-slate-800 text-slate-500 border-slate-700 hover:text-slate-300 hover:bg-slate-700'
            : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white hover:bg-slate-700'
        }`}
      >
        {isMuted ? (
          <VolumeX className="w-4 h-4 text-slate-500" />
        ) : (
          <Volume2 className="w-4 h-4 text-brand-400" />
        )}
        <span className="hidden lg:inline">Âm thanh</span>
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-2 z-50 w-64 rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl shadow-slate-950/60 animate-confirm-in">
          <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Âm thanh
            </span>
            <span className="text-[10px] text-slate-500">Tùy chỉnh</span>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-emerald-400" />
                <div>
                  <p className="text-xs font-semibold text-white">Hiệu ứng</p>
                  <p className="text-[10px] text-slate-500">Click, pick, còi, trống...</p>
                </div>
              </div>
              {renderToggle(sfxEnabled, () => setSfxEnabled(!sfxEnabled), 'Bật hiệu ứng âm thanh')}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Music2 className="w-4 h-4 text-purple-400" />
                <div>
                  <p className="text-xs font-semibold text-white">Nhạc nền</p>
                  <p className="text-[10px] text-slate-500">Lobby, Ban/Pick và tổng kết</p>
                </div>
              </div>
              {renderToggle(musicEnabled, () => setMusicEnabled(!musicEnabled), 'Bật nhạc nền')}
            </div>

            <button
              type="button"
              onClick={() => {
                setIsBgmOpen(true);
                setIsOpen(false);
                void unlockAudio();
                playSfx('ui.click');
              }}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-left transition-colors hover:border-slate-700 hover:bg-slate-800/60 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 text-purple-400" />
                <span>
                  <span className="block text-xs font-semibold text-white">Tùy chọn nhạc nền</span>
                  <span className="block text-[10px] text-slate-500">
                    Chọn bài lobby và tổng kết
                  </span>
                </span>
              </span>
              <span className="text-[10px] font-semibold text-brand-300">Mở</span>
            </button>

            <div className="border-t border-slate-800 pt-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <Volume1 className="w-3.5 h-3.5 text-slate-400" /> Âm lượng
                </span>
                <span className="font-mono text-[11px] text-brand-300">
                  {Math.round(volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(volume * 100)}
                onChange={(event) => setVolume(Number(event.target.value) / 100)}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-700 accent-brand-400"
                aria-label="Âm lượng tổng"
              />
            </div>
          </div>
        </div>
      )}

      <BgmSettingsModal isOpen={isBgmOpen} onClose={() => setIsBgmOpen(false)} />
    </div>
  );
};
