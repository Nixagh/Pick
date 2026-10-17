import React from 'react';
import { useRoomStore } from '../store/useRoomStore';

export const ChatRunner: React.FC = () => {
  const { roomState } = useRoomStore();
  const config = roomState?.config?.chatConfig;

  if (!config || !config.enabled || !config.message?.trim()) {
    return null;
  }

  // Duration in seconds: default 15s, or convert from config
  const durationSec = config.speed > 0 ? (config.speed > 100 ? config.speed / 1000 : config.speed) : 15;

  return (
    <div className="fixed top-0 left-0 w-full overflow-hidden z-50 pointer-events-none py-1.5 bg-slate-950/70 backdrop-blur-sm border-b border-slate-800/60 shadow-md">
      <div
        className="whitespace-nowrap font-semibold text-sm tracking-wide animate-runner"
        style={{
          animation: `runner ${durationSec}s linear infinite`,
          opacity: config.opacity ?? 0.9,
          color: config.color || '#38bdf8',
          textShadow: '0 0 12px rgba(56, 189, 248, 0.4)',
        }}
      >
        📢 {config.message}
      </div>
    </div>
  );
};
