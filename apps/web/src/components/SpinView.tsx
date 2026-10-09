import React, { useEffect, useState } from 'react';
import { useRoomStore } from '../store/useRoomStore';
import { Sparkles, Dices, Users } from 'lucide-react';

export const SpinView: React.FC = () => {
  const { roomState } = useRoomStore();
  const [dots, setDots] = useState('');

  useEffect(() => {
    const interval = setInterval(() => {
      setDots((prev) => (prev.length >= 3 ? '' : prev + '.'));
    }, 400);
    return () => clearInterval(interval);
  }, []);

  if (!roomState) return null;

  const allPlayers = roomState.allPlayers || [];

  return (
    <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-8">
      {/* Title */}
      <div className="space-y-3">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-400 text-sm font-semibold animate-pulse">
          <Sparkles className="w-4 h-4" />
          <span>VÒNG QUAY MAY MẮN AUTOCHESS</span>
        </div>
        <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
          Đang ngẫu nhiên chọn Top {roomState.config.maxPlayers} người chơi{dots}
        </h2>
        <p className="text-slate-400 text-sm max-w-md mx-auto">
          Hệ thống đang xáo trộn danh sách người chơi trong phòng để chọn ra những chiến binh bước vào sàn đấu Ban/Pick.
        </p>
      </div>

      {/* Animated Wheel / Cards Container */}
      <div className="relative py-12">
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-72 h-72 bg-purple-600/20 rounded-full blur-3xl animate-pulse" />
        </div>

        <div className="relative z-10 flex flex-wrap justify-center items-center gap-4 max-w-2xl mx-auto">
          {allPlayers.map((player, idx) => (
            <div
              key={player.id}
              style={{
                animationDelay: `${idx * 150}ms`,
              }}
              className="px-5 py-4 bg-slate-900/90 border border-purple-500/30 shadow-xl shadow-purple-500/10 rounded-2xl flex items-center gap-3 animate-bounce"
            >
              <div className="w-8 h-8 rounded-lg bg-purple-600/30 border border-purple-500/40 flex items-center justify-center font-mono font-bold text-purple-300 text-xs">
                {idx + 1}
              </div>
              <div className="text-left">
                <p className="font-bold text-white text-sm">{player.displayName}</p>
                <p className="text-xs text-purple-400 font-mono">Điểm: {player.score}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-center gap-2 text-slate-500 text-xs font-mono">
        <Dices className="w-4 h-4 animate-spin text-purple-400" />
        <span>Thuật toán ngẫu nhiên công bằng dựa trên Fisher-Yates Shuffle</span>
      </div>
    </div>
  );
};
