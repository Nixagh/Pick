import React, { useEffect, useState } from "react";
import { useRoomStore } from "../store/useRoomStore";
import { Sparkles, Dices } from "lucide-react";
import { PlayerAvatar } from "./PlayerAvatar";
import { PlayerName } from "./PlayerName";
import { PlayerTierBadge } from "./PlayerTierBadge";
import { RoomPlayerInfoButton } from "./room/RoomPlayerInfoButton";
import { playSfx } from "../lib/sfx";

const SpinningDots: React.FC = () => {
  const [dots, setDots] = useState("");

  useEffect(() => {
    const interval = setInterval(() => {
      setDots((prev) => (prev.length >= 3 ? "" : prev + "."));
    }, 400);
    return () => clearInterval(interval);
  }, []);

  return <>{dots}</>;
};

export const SpinView: React.FC = () => {
  const { roomState, myPlayerId } = useRoomStore();

  useEffect(() => {
    playSfx("spin.start");
    const interval = window.setInterval(() => playSfx("spin.feint"), 900);
    return () => window.clearInterval(interval);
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
          Đang ngẫu nhiên chọn Top {roomState.config.maxPlayers} người chơi
          <SpinningDots />
        </h2>
        <p className="text-slate-400 text-sm max-w-md mx-auto">
          Hệ thống đang xáo trộn danh sách người chơi trong phòng để chọn ra
          những chiến binh bước vào sàn đấu Ban/Pick.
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
              className={`px-5 py-4 bg-slate-900/90 border ${
                player.isSurePick 
                  ? 'border-emerald-500/70 shadow-emerald-500/30 bg-emerald-950/20' 
                  : 'border-purple-500/30 shadow-purple-500/10'
              } shadow-xl rounded-2xl flex items-center gap-3 animate-bounce ${
                player.id === myPlayerId
                  ? "outline outline-2 outline-emerald-300 outline-offset-2 shadow-emerald-400/30 bg-purple-950/60"
                  : ""
              }`}
            >
              <div className="relative">
                <PlayerAvatar
                  displayName={player.displayName}
                  avatarUrl={player.avatarUrl}
                  cosmetics={player.cosmetics}
                  className={`h-10 w-10 rounded-xl border ${
                    player.isSurePick 
                      ? 'border-emerald-500/40' 
                      : 'border-purple-500/40'
                  }`}
                />
                <span className="absolute -bottom-1 -right-1 rounded bg-purple-700 px-1 text-[9px] font-bold text-white">
                  {idx + 1}
                </span>
                {player.isSurePick && (
                  <span className="absolute -top-2 -right-2 bg-emerald-500 text-white text-[8px] font-bold px-1.5 py-0.5 rounded-full border-2 border-slate-900 shadow-sm">
                    ✅
                  </span>
                )}
              </div>
              <div className="text-left">
                <div className="flex items-center gap-2 flex-wrap">
                  <PlayerName
                    displayName={player.displayName}
                    cosmetics={player.cosmetics}
                    className="text-sm font-bold"
                  />
                  <PlayerTierBadge
                    tier={roomState.tierByPlayerId?.[player.id]}
                    compact
                    className="bg-purple-500/20 text-purple-400 border-purple-500/30"
                  />
                  <RoomPlayerInfoButton player={player} />
                </div>
                <p className="text-xs text-purple-400 font-mono">
                  Điểm: {player.score}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-center gap-2 text-slate-500 text-xs font-mono">
        <Dices className="w-4 h-4 animate-spin text-purple-400" />
        <span>
          Thuật toán ngẫu nhiên công bằng dựa trên Fisher-Yates Shuffle
        </span>
      </div>
    </div>
  );
};
