import React from 'react';
import { Music2, Volume2 } from 'lucide-react';
import { useSoundStore } from '../store/useSoundStore';
import { playSfx } from '../lib/sfx';

export const SoundSettingsPanel: React.FC = () => {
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
    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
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

  return (
    <div className="space-y-3">
      {renderGroup({
        icon: <Volume2 className="h-4 w-4 shrink-0 text-emerald-400" />,
        title: 'Hiệu ứng',
        hint: 'Click, pick, còi, trống...',
        enabled: sfxEnabled,
        volume: sfxVolume,
        onToggle: () => setSfxEnabled(!sfxEnabled),
        onVolume: setSfxVolume,
        toggleLabel: 'Bật hoặc tắt hiệu ứng âm thanh',
      })}
      {renderGroup({
        icon: <Music2 className="h-4 w-4 shrink-0 text-purple-400" />,
        title: 'Nhạc nền',
        hint: 'Lobby, Ban/Pick và tổng kết',
        enabled: musicEnabled,
        volume: musicVolume,
        onToggle: () => setMusicEnabled(!musicEnabled),
        onVolume: setMusicVolume,
        toggleLabel: 'Bật hoặc tắt nhạc nền',
      })}
    </div>
  );
};
