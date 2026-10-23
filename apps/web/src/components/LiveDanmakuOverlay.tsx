import React, { useEffect, useState } from 'react';
import { socket } from '../socket';
import { ChatMessage } from '@banpick/shared';

export interface DanmakuSettings {
  enabled: boolean;
  speed: number;   // Duration in seconds for item to cross screen (e.g. 6s = fast, 10s = normal, 16s = slow)
  fontSize: number; // 12, 14, 16, 20
  opacity: number;  // 0.3 to 1.0
}

const DEFAULT_SETTINGS: DanmakuSettings = {
  enabled: true,
  speed: 9,
  fontSize: 15,
  opacity: 0.95,
};

export const getDanmakuSettings = (): DanmakuSettings => {
  try {
    const raw = localStorage.getItem('danmaku_settings');
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {}
  return DEFAULT_SETTINGS;
};

export const saveDanmakuSettings = (settings: DanmakuSettings) => {
  try {
    localStorage.setItem('danmaku_settings', JSON.stringify(settings));
    window.dispatchEvent(new Event('danmaku_settings_changed'));
  } catch {}
};

interface FlyingBullet {
  id: string;
  displayName: string;
  text: string;
  topPercent: number; // e.g. 10%, 20%, 30%...
  createdAt: number;
}

export const LiveDanmakuOverlay: React.FC = () => {
  const [settings, setSettings] = useState<DanmakuSettings>(getDanmakuSettings);
  const [bullets, setBullets] = useState<FlyingBullet[]>([]);

  useEffect(() => {
    const onSettingsChanged = () => {
      setSettings(getDanmakuSettings());
    };
    window.addEventListener('danmaku_settings_changed', onSettingsChanged);
    return () => window.removeEventListener('danmaku_settings_changed', onSettingsChanged);
  }, []);

  useEffect(() => {
    setBullets([]);
  }, [settings.enabled, settings.speed]);

  useEffect(() => {
    if (!settings.enabled) return;

    // 5 vertical lanes to prevent text overlap (15%, 25%, 35%, 45%, 55%)
    const lanes = [12, 22, 32, 42, 52];
    let laneIndex = 0;
    const timers = new Set<number>();

    const handleChatMessage = (msg: ChatMessage) => {
      const top = lanes[laneIndex % lanes.length];
      laneIndex++;

      const newBullet: FlyingBullet = {
        id: msg.id || `${Date.now()}_${Math.random()}`,
        displayName: msg.displayName,
        text: msg.text,
        topPercent: top,
        createdAt: Date.now(),
      };

      setBullets((prev) => [...prev, newBullet]);

      // Remove after animation completes (settings.speed + 1 second buffer)
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        setBullets((prev) => prev.filter((b) => b.id !== newBullet.id));
      }, (settings.speed + 1) * 1000);
      timers.add(timer);
    };

    socket.on('CHAT_MESSAGE', handleChatMessage);
    return () => {
      socket.off('CHAT_MESSAGE', handleChatMessage);
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, [settings.enabled, settings.speed]);

  if (!settings.enabled) return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-40 overflow-hidden">
      {bullets.map((b) => (
        <div
          key={b.id}
          className="absolute whitespace-nowrap font-bold flex items-center gap-1.5 px-3 py-1 rounded-full shadow-lg border border-slate-700/60 bg-slate-950/80 text-white animate-danmaku"
          style={{
            top: `${b.topPercent}%`,
            fontSize: `${settings.fontSize}px`,
            opacity: settings.opacity,
            animation: `danmaku ${settings.speed}s linear forwards`,
            textShadow: '0 2px 4px rgba(0,0,0,0.8)',
          }}
        >
          <span className="text-amber-400 font-extrabold text-[0.85em]">
            {b.displayName}:
          </span>
          <span className="text-white font-medium">{b.text}</span>
        </div>
      ))}
    </div>
  );
};
