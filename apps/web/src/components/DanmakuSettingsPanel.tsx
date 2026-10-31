import React, { useState } from 'react';
import {
  getDanmakuSettings,
  saveDanmakuSettings,
  DanmakuSettings,
} from './LiveDanmakuOverlay';

export const DanmakuSettingsPanel: React.FC = () => {
  const [settings, setSettings] = useState<DanmakuSettings>(getDanmakuSettings);

  const update = (next: DanmakuSettings) => {
    setSettings(next);
    saveDanmakuSettings(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-3">
        <div>
          <div className="text-xs font-semibold text-white">Chữ chạy trên màn hình</div>
          <div className="text-[10px] text-slate-400">Hiển thị tin nhắn bay ngang khi ai đó chat</div>
        </div>
        <label className="relative inline-flex cursor-pointer items-center">
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(event) => update({ ...settings, enabled: event.target.checked })}
            className="peer sr-only"
          />
          <div className="h-5 w-10 rounded-full bg-slate-800 after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:border after:border-slate-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-brand-500 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus:outline-none" />
        </label>
      </div>

      <div className="space-y-1.5">
        <div className="flex justify-between text-xs font-semibold text-slate-300">
          <span>Tốc độ chạy:</span>
          <span className="font-mono text-brand-400">
            {settings.speed <= 6 ? 'Nhanh (6s)' : settings.speed <= 10 ? 'Vừa (9s)' : 'Chậm (14s)'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: 'Nhanh', val: 6 },
            { label: 'Chuẩn', val: 9 },
            { label: 'Chậm', val: 14 },
          ].map((option) => (
            <button
              key={option.val}
              type="button"
              onClick={() => update({ ...settings, speed: option.val })}
              className={`rounded-lg border py-1.5 text-xs font-bold transition-all ${
                settings.speed === option.val
                  ? 'border-brand-500 bg-brand-500/20 text-brand-300'
                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex justify-between text-xs font-semibold text-slate-300">
          <span>Kích thước chữ:</span>
          <span className="font-mono text-brand-400">{settings.fontSize}px</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: 'Nhỏ', size: 13 },
            { label: 'Vừa', size: 15 },
            { label: 'Lớn', size: 18 },
          ].map((option) => (
            <button
              key={option.size}
              type="button"
              onClick={() => update({ ...settings, fontSize: option.size })}
              className={`rounded-lg border py-1.5 text-xs font-bold transition-all ${
                settings.fontSize === option.size
                  ? 'border-brand-500 bg-brand-500/20 text-brand-300'
                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex justify-between text-xs font-semibold text-slate-300">
          <span>Độ mờ / trong suốt:</span>
          <span className="font-mono text-brand-400">{Math.round(settings.opacity * 100)}%</span>
        </div>
        <input
          type="range"
          min="0.3"
          max="1.0"
          step="0.05"
          value={settings.opacity}
          onChange={(event) => update({ ...settings, opacity: parseFloat(event.target.value) })}
          className="h-1.5 w-full cursor-pointer rounded-lg bg-slate-800 accent-brand-500"
        />
      </div>
    </div>
  );
};
