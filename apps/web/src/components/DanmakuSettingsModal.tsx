import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getDanmakuSettings,
  saveDanmakuSettings,
  DanmakuSettings,
} from './LiveDanmakuOverlay';
import { Sliders, X, Check } from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';

interface DanmakuSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DanmakuSettingsModal: React.FC<DanmakuSettingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [settings, setSettings] = useState<DanmakuSettings>(getDanmakuSettings);
  const containerRef = useModalA11y<HTMLDivElement>(onClose, { active: isOpen });

  if (!isOpen) return null;

  const handleToggle = (checked: boolean) => {
    const updated = { ...settings, enabled: checked };
    setSettings(updated);
    saveDanmakuSettings(updated);
  };

  const handleSpeedChange = (speedVal: number) => {
    const updated = { ...settings, speed: speedVal };
    setSettings(updated);
    saveDanmakuSettings(updated);
  };

  const handleFontSizeChange = (sizeVal: number) => {
    const updated = { ...settings, fontSize: sizeVal };
    setSettings(updated);
    saveDanmakuSettings(updated);
  };

  const handleOpacityChange = (opacityVal: number) => {
    const updated = { ...settings, opacity: opacityVal };
    setSettings(updated);
    saveDanmakuSettings(updated);
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Cài đặt chữ chạy chat"
        className="relative w-full max-w-sm mx-auto my-auto bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-white font-bold text-sm">
            <Sliders className="w-4 h-4 text-brand-400" />
            <span>Cài Đặt Chữ Chạy Chat</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cài đặt chữ chạy"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toggle on/off */}
        <div className="flex items-center justify-between p-3 rounded-xl bg-slate-950/60 border border-slate-800">
          <div>
            <div className="font-semibold text-xs text-white">Chữ chạy trên màn hình</div>
            <div className="text-[10px] text-slate-400">Hiển thị tin nhắn bay ngang khi ai đó chat</div>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => handleToggle(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-10 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500"></div>
          </label>
        </div>

        {/* Speed */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-semibold text-slate-300">
            <span>Tốc độ chạy:</span>
            <span className="text-brand-400 font-mono">
              {settings.speed <= 6 ? 'Nhanh (6s)' : settings.speed <= 10 ? 'Vừa (9s)' : 'Chậm (14s)'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Nhanh', val: 6 },
              { label: 'Chuẩn', val: 9 },
              { label: 'Chậm', val: 14 },
            ].map((sp) => (
              <button
                key={sp.val}
                type="button"
                onClick={() => handleSpeedChange(sp.val)}
                className={`py-1.5 text-xs font-bold rounded-lg border transition-all ${
                  settings.speed === sp.val
                    ? 'bg-brand-500/20 text-brand-300 border-brand-500'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700'
                }`}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>

        {/* Font size */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-semibold text-slate-300">
            <span>Kích thước chữ:</span>
            <span className="text-brand-400 font-mono">{settings.fontSize}px</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Nhỏ', size: 13 },
              { label: 'Vừa', size: 15 },
              { label: 'Lớn', size: 18 },
            ].map((f) => (
              <button
                key={f.size}
                type="button"
                onClick={() => handleFontSizeChange(f.size)}
                className={`py-1.5 text-xs font-bold rounded-lg border transition-all ${
                  settings.fontSize === f.size
                    ? 'bg-brand-500/20 text-brand-300 border-brand-500'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Opacity */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-semibold text-slate-300">
            <span>Độ mờ / trong suốt:</span>
            <span className="text-brand-400 font-mono">{Math.round(settings.opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min="0.3"
            max="1.0"
            step="0.05"
            value={settings.opacity}
            onChange={(e) => handleOpacityChange(parseFloat(e.target.value))}
            className="w-full accent-brand-500 bg-slate-800 cursor-pointer h-1.5 rounded-lg"
          />
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 bg-brand-500 hover:bg-brand-400 text-slate-950 font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>Xong</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
