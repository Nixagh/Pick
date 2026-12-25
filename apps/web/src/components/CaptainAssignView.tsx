import React, { useState, useEffect, useRef } from "react";
import { useRoomStore } from "../store/useRoomStore";
import { notify } from "../store/useToastStore";
import { socket } from "../socket";
import { playSfx } from "../lib/sfx";
import {
  Crown,
  Play,
  Shield,
  ArrowLeftRight,
} from "lucide-react";
import { PlayerAvatar } from "./PlayerAvatar";
import { PlayerName } from "./PlayerName";
import { PlayerTierBadge } from "./PlayerTierBadge";
import { RoomPlayerInfoButton } from "./room/RoomPlayerInfoButton";
import { MinigameView } from "./MinigameView";
import { buildTeamViews } from "../lib/teamUi";

export const CaptainAssignView: React.FC = () => {
  const { roomState, currentRole, myPlayerId } = useRoomStore();

  const isHost = currentRole === "HOST";
  const isHostSelect =
    roomState?.config.captainSelectionMethod === "HOST_SELECT";
  const numCaptains = roomState?.config.numCaptains || 2;

  // Local state initialized from roomState (or server sync)
  const [selectedCaptainIds, setSelectedCaptainIds] = useState<string[]>(
    roomState?.selectedCaptainIds ||
      roomState?.captains.map((c) => c.playerId) ||
      [],
  );
  const [firstPickIndex, setFirstPickIndex] = useState<number>(
    roomState?.config.firstPickCaptainIndex || 0,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync when roomState updates from server (so other viewers see Host's selection live)
  useEffect(() => {
    if (roomState?.selectedCaptainIds) {
      setSelectedCaptainIds(roomState.selectedCaptainIds);
    } else if (roomState?.captains && roomState.captains.length > 0) {
      setSelectedCaptainIds(roomState.captains.map((c) => c.playerId));
    }
  }, [roomState?.selectedCaptainIds, roomState?.captains]);

  const captainsKey = selectedCaptainIds.join("|");
  const previousCaptainsKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const previousKey = previousCaptainsKeyRef.current;
    previousCaptainsKeyRef.current = captainsKey;
    if (previousKey === null || previousKey === captainsKey) return;
    playSfx("lobby.surePick");
  }, [captainsKey]);

  if (!roomState) return null;

  const topPlayers = roomState.allPlayers.filter((p) =>
    roomState.spinResultPlayerIds.includes(p.id),
  );
  const teamViews = buildTeamViews(roomState.config, roomState.teams);

  // Toggle captain selection with realtime broadcast
  const handleToggleCaptain = (playerId: string) => {
    if (!isHost || !isHostSelect) return;

    let updated: string[];
    if (selectedCaptainIds.includes(playerId)) {
      updated = selectedCaptainIds.filter((id) => id !== playerId);
    } else {
      if (selectedCaptainIds.length >= numCaptains) {
        // Thay slot cuối khi đã chọn đủ số đội trưởng
        updated = [...selectedCaptainIds.slice(0, numCaptains - 1), playerId];
      } else {
        updated = [...selectedCaptainIds, playerId];
      }
    }

    setSelectedCaptainIds(updated);
    // Broadcast immediately so all viewers see in realtime
    socket.emit("SELECT_CAPTAINS", {
      roomCode: roomState.code,
      captainPlayerIds: updated,
    });
  };

  // Xoay vòng đội trưởng qua các đội (khớp logic server)
  const handleSwapCaptains = () => {
    if (!isHost) return;
    playSfx("ui.click");

    if (selectedCaptainIds.length >= 2) {
      const rotated = [...selectedCaptainIds.slice(1), selectedCaptainIds[0]];
      setSelectedCaptainIds(rotated);
      socket.emit("SELECT_CAPTAINS", {
        roomCode: roomState.code,
        captainPlayerIds: rotated,
      });
    }

    if (roomState.captains.length >= 2) {
      socket.emit("SWAP_CAPTAIN_TEAMS", { roomCode: roomState.code });
    }
  };

  const handleConfirmAndStart = () => {
    if (!isHost || isSubmitting) return;

    setIsSubmitting(true);
    if (isHostSelect) {
      if (selectedCaptainIds.length !== numCaptains) {
        notify.warning(`Vui lòng chọn đúng ${numCaptains} Đội trưởng!`);
        setIsSubmitting(false);
        return;
      }

      // Assign captains first, then start draft
      socket.emit(
        "ASSIGN_CAPTAINS",
        {
          roomCode: roomState.code,
          captainPlayerIds: selectedCaptainIds,
        },
        (res) => {
          if (res?.success) {
            socket.emit(
              "START_DRAFT",
              {
                roomCode: roomState.code,
                firstPickCaptainIndex: firstPickIndex,
              },
              (startRes) => {
                setIsSubmitting(false);
                if (startRes?.success) playSfx("ui.success");
                else if (startRes?.error) notify.error(startRes.error);
              },
            );
          } else {
            notify.error(res?.error || "Có lỗi xảy ra khi gán Đội trưởng");
            setIsSubmitting(false);
          }
        },
      );
    } else {
      // Random mode: Captains already assigned by server, just start draft
      socket.emit(
        "START_DRAFT",
        { roomCode: roomState.code, firstPickCaptainIndex: firstPickIndex },
        (res) => {
          setIsSubmitting(false);
          if (res?.success) playSfx("ui.success");
          else if (res?.error) notify.error(res.error);
        },
      );
    }
  };

  if (roomState?.minigame) {
    return <MinigameView />;
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 space-y-8">
      {/* Header */}
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-bold uppercase tracking-wider">
          <Crown className="w-4 h-4" />
          <span>GIAI ĐOẠN XÁC LẬP ĐỘI TRƯỞNG</span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
          {isHostSelect
            ? isHost
              ? `Vui lòng chọn ${numCaptains} Đội trưởng từ danh sách Top người chơi`
              : `Host đang tiến hành chỉ định ${numCaptains} Đội trưởng...`
            : roomState.config.captainSelectionMethod === "RANDOM_SAME_TIER"
              ? `Hệ thống đã chọn ngẫu nhiên ${numCaptains} Đội trưởng cùng Tier`
              : `Hệ thống đã chọn ngẫu nhiên ${numCaptains} Đội trưởng`}
        </h2>
        <p className="text-sm text-slate-400 max-w-lg mx-auto">
          Các Đội trưởng sẽ đại diện cho {numCaptains} phe để thực hiện vòng chọn
          thành viên theo thể thức Snake Draft.
        </p>
      </div>

      {/* Grid of Top Players */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        {topPlayers.map((player) => {
          const isSelected = selectedCaptainIds.includes(player.id);
          const captainIndex = selectedCaptainIds.indexOf(player.id) + 1;
          const captainTeam = teamViews[captainIndex - 1];
          const isAlreadyCaptain = player.isCaptain;

          return (
            <div
              key={player.id}
              onClick={() => isHostSelect && handleToggleCaptain(player.id)}
              className={`p-5 rounded-2xl border transition-all cursor-pointer relative overflow-hidden animate-card-in ${
                isSelected || isAlreadyCaptain
                  ? "bg-gradient-to-b from-amber-500/20 to-slate-900 border-amber-500 shadow-xl shadow-amber-500/10 ring-2 ring-amber-500/40 scale-102"
                  : "glass-card bg-slate-900 border-slate-800 hover:border-slate-700"
              } ${!isHost && "cursor-default"} ${
                player.id === myPlayerId
                  ? "bg-purple-950/60 outline outline-2 outline-emerald-300 outline-offset-2 shadow-emerald-400/20"
                  : ""
              }`}
              style={{ animationDelay: `${Math.min(topPlayers.indexOf(player), 10) * 30}ms` }}
            >
              {/* Badge Captain */}
              {(isSelected || isAlreadyCaptain) && (
                <div
                  className={`absolute top-3 right-3 px-2 py-0.5 rounded-md text-[11px] font-black uppercase flex items-center gap-1 shadow animate-crown-drop ${captainTeam?.palette.solid || "bg-amber-500 text-white"}`}
                >
                  <Crown className="w-3 h-3 fill-white" />
                  <span>{`Đội ${captainIndex} (${captainTeam?.name || "Chưa rõ"})`}</span>
                </div>
              )}

              <PlayerAvatar
                displayName={player.displayName}
                avatarUrl={player.avatarUrl}
                cosmetics={player.cosmetics}
                className="mx-auto mb-3 h-14 w-14 rounded-2xl border border-slate-700 text-lg"
              />

              <div className="text-center">
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <h4 className="max-w-full font-bold text-white text-base">
                    <PlayerName displayName={player.displayName} cosmetics={player.cosmetics} />
                  </h4>
                  <PlayerTierBadge
                    tier={roomState.tierByPlayerId?.[player.id]}
                    compact
                    className="bg-amber-500/20 text-amber-400 border-amber-500/30"
                  />
                  <RoomPlayerInfoButton player={player} />
                </div>
                <p className="text-xs text-brand-400 font-mono mt-0.5">
                  Điểm: {player.score}
                </p>
              </div>

              {isHost && isHostSelect ? (
                <div className="mt-4 pt-3 border-t border-slate-800/80 text-center">
                  <span
                    className={`text-xs font-semibold ${isSelected ? "text-amber-400" : "text-slate-500"}`}
                  >
                    {isSelected
                      ? "✓ Đã chọn làm Captain"
                      : "+ Bấm để chọn làm Captain"}
                  </span>
                </div>
              ) : isSelected ? (
                <div className="mt-4 pt-3 border-t border-slate-800/80 text-center">
                  <span className="text-xs font-bold text-amber-400">
                    👑 Đội trưởng {captainIndex}
                  </span>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Team Assignment & Swap Widget */}
      {(selectedCaptainIds.length === numCaptains ||
        roomState.captains.length >= 2) && (
        <div className="glass-panel bg-slate-900 border border-slate-800 p-5 rounded-2xl max-w-2xl mx-auto w-full space-y-4 animate-card-in">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h4 className="font-bold text-white text-sm flex items-center gap-2">
                <Shield className="w-4 h-4 text-brand-400" />
                <span>Phân Bổ Đội Trưởng Vào {numCaptains} Đội</span>
              </h4>
              <p className="text-xs text-slate-400">
                Xem và xoay vòng đội trưởng giữa các đội trước khi bắt đầu
              </p>
            </div>
            {isHost && (
              <button
                type="button"
                onClick={handleSwapCaptains}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow"
                title="Xoay vòng đội trưởng giữa các đội"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-amber-400" />
                <span>Xoay vòng đội</span>
              </button>
            )}
          </div>

          {/* Captain preview theo từng đội */}
          <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${numCaptains === 3 ? "lg:grid-cols-3" : numCaptains >= 4 ? "lg:grid-cols-4" : ""}`}>
            {teamViews.map((view, index) => {
              const captainPlayer = roomState.allPlayers.find(
                (p) => p.id === selectedCaptainIds[index],
              );
              const { palette } = view;
              return (
                <div key={view.id} className={`p-3.5 ${palette.panel} rounded-xl flex items-center justify-between`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-lg ${palette.bg} ${palette.text} border ${palette.border} flex items-center justify-center font-bold text-sm`}>
                      {index + 1}
                    </div>
                    <div>
                      <span className={`text-[10px] font-bold ${palette.textStrong} uppercase tracking-wider block`}>
                        {view.name}
                      </span>
                      {captainPlayer ? (
                        <PlayerName
                          displayName={captainPlayer.displayName}
                          cosmetics={captainPlayer.cosmetics}
                          className="max-w-[140px] text-sm font-bold text-white"
                          wrapperClassName="block"
                        />
                      ) : (
                        <span className="block max-w-[140px] truncate text-sm font-bold text-white">
                          Chưa chọn
                        </span>
                      )}
                    </div>
                  </div>
                  {captainPlayer && (
                    <div className="flex items-center gap-2">
                      <PlayerAvatar
                        displayName={captainPlayer.displayName}
                        avatarUrl={captainPlayer.avatarUrl}
                        cosmetics={captainPlayer.cosmetics}
                        className={`h-8 w-8 rounded-full border ${palette.borderStrong}`}
                      />
                      <span className={`font-mono text-xs font-bold ${palette.text}`}>
                        {captainPlayer.score} điểm
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* First Pick Selection */}
      {isHost &&
        (selectedCaptainIds.length === numCaptains || !isHostSelect) && (
          <div className="glass-panel bg-slate-900/90 border border-slate-800 p-5 rounded-2xl max-w-lg mx-auto w-full space-y-3 text-center">
            <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-center gap-2">
              <span>🎯 Đội trưởng nào được quyền Pick trước lượt đầu?</span>
            </div>
            <div className={`grid grid-cols-2 gap-3 ${numCaptains === 3 ? "sm:grid-cols-3" : numCaptains >= 4 ? "sm:grid-cols-4" : ""}`}>
              {teamViews.map((view, index) => (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => {
                    setFirstPickIndex(index);
                    playSfx("ui.click");
                  }}
                  className={`p-3 rounded-xl border text-center transition-all ${
                    firstPickIndex === index
                      ? `${view.palette.bg} ${view.palette.borderStrong} text-white shadow-lg ${view.palette.shadow} ring-2 ring-white/20`
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  <div className={`text-xs font-bold ${view.palette.textStrong}`}>
                    {view.name}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">Pick trước</p>
                </button>
              ))}
            </div>
          </div>
        )}

      {/* Action Footer */}
      <div className="flex flex-col items-center justify-center gap-4 pt-4">
        {isHost ? (
          <button
            onClick={handleConfirmAndStart}
            disabled={
              isSubmitting ||
              (isHostSelect && selectedCaptainIds.length !== numCaptains)
            }
            className={`py-3.5 px-8 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold rounded-xl shadow-xl shadow-amber-500/20 transition-all flex items-center gap-2 text-base ${
              !isSubmitting && (!isHostSelect || selectedCaptainIds.length === numCaptains)
                ? "animate-start-pulse"
                : ""
            }`}
          >
            <Play className="w-5 h-5 fill-slate-950" />
            <span>
              {isHostSelect
                ? `Xác nhận & Bắt đầu Ban/Pick (${selectedCaptainIds.length}/${numCaptains})`
                : roomState.config.minigameEnabled
                  ? "Bắt đầu Minigame"
                  : "Bắt đầu Vòng Ban/Pick"}
            </span>
          </button>
        ) : (
          <div className="text-sm text-slate-400 flex items-center gap-2 glass-card bg-slate-900 border border-slate-800 px-4 py-2.5 rounded-xl">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
            <span>Đang chờ Host bắt đầu vòng đấu Ban/Pick...</span>
          </div>
        )}
      </div>
    </div>
  );
};
