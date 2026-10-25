import React, { useEffect, useRef, useState } from 'react';
import { Music2, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { unlockAudio } from '../lib/audioEngine';
import { playSfx } from '../lib/sfx';
import { useSoundStore } from '../store/useSoundStore';
import { BgmSettingsModal } from './BgmSettingsModal';

export const SoundControl: React.FC = () => {
  const {
    sfxEnabled,
    musicEnabled,
    sfxVolume,
    musicVolume,
    setSfxEnabled,
    setMusicEnabled,
    setSfxVolume,
    setMusicVolume,
  } = useSoundStore();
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

  const renderGroup = (group: {
    icon: React.ReactNode;
    title: string;
    hint: string;
    enabled: boolean;
    volume: number;
    onToggle: () => void;
    onVolume: (value: number) => void;
    toggleLabel: string;
  }) => (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {group.icon}
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">{group.title}</p>
            <p className="truncate text-[10px] text-slate-500">{group.hint}</p>
          </div>
        </div>
        {renderToggle(group.enabled, group.onToggle, group.toggleLabel)}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(group.volume * 100)}
          onChange={(event) => group.onVolume(Number(event.target.value) / 100)}
          disabled={!group.enabled}
          className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-slate-700 accent-brand-400 disabled:cursor-not-allowed disabled:opacity-40"
          aria-label={`Âm lượng ${group.title.toLowerCase()}`}
        />
        <span className="w-9 shrink-0 text-right font-mono text-[11px] text-brand-300">
          {Math.round(group.volume * 100)}%
        </span>
      </div>
    </div>
  );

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
    <div className="flex items-center gap-1.5">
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
          <span className="hidden xl:inline">Âm thanh</span>
        </button>

        {isOpen && (
          <div className="absolute right-0 top-full mt-2 z-50 w-64 rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl shadow-slate-950/60 animate-confirm-in">
            <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Âm thanh
              </span>
              <span className="text-[10px] text-slate-500">Tùy chỉnh</span>
            </div>

            <div className="space-y-4">
              {renderGroup({
                icon: <Volume2 className="w-4 h-4 shrink-0 text-emerald-400" />,
                title: 'Hiệu ứng',
                hint: 'Click, pick, còi, trống...',
                enabled: sfxEnabled,
                volume: sfxVolume,
                onToggle: () => setSfxEnabled(!sfxEnabled),
                onVolume: setSfxVolume,
                toggleLabel: 'Bật hoặc tắt hiệu ứng âm thanh',
              })}

              <div className="border-t border-slate-800" />

              {renderGroup({
                icon: <Music2 className="w-4 h-4 shrink-0 text-purple-400" />,
                title: 'Nhạc nền',
                hint: 'Lobby, Ban/Pick và tổng kết',
                enabled: musicEnabled,
                volume: musicVolume,
                onToggle: () => setMusicEnabled(!musicEnabled),
                onVolume: setMusicVolume,
                toggleLabel: 'Bật hoặc tắt nhạc nền',
              })}
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          setIsBgmOpen(true);
          void unlockAudio();
          playSfx('ui.click');
        }}
        title="Chọn nhạc nền lobby và tổng kết"
        aria-label="Chọn nhạc nền"
        className="flex items-center gap-1.5 rounded-lg border border-purple-500/30 bg-purple-500/10 px-2.5 py-2 text-xs font-semibold text-purple-200 transition-colors hover:bg-purple-500/20 hover:text-white cursor-pointer"
      >
        <SlidersHorizontal className="w-4 h-4" />
        <span className="hidden xl:inline">Chọn nhạc nền</span>
      </button>

      <BgmSettingsModal isOpen={isBgmOpen} onClose={() => setIsBgmOpen(false)} />
    </div>
  );
};
