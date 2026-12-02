import React, { useEffect, useState } from "react";
import { useRoomStore } from "../store/useRoomStore";
import { notify } from "../store/useToastStore";
import { socket } from "../socket";
import {
  Clock,
  ArrowRight,
  Zap,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import type { PlayerTier } from "@banpick/shared";
import { PlayerAvatar } from "./PlayerAvatar";
import { PlayerName } from "./PlayerName";
import { PlayerTierBadge } from "./PlayerTierBadge";
import { RoomPlayerInfoButton } from "./room/RoomPlayerInfoButton";
import { BetPanel } from "./BetPanel";
import { playSfx } from "../lib/sfx";
import { setUrgentSfx } from "../lib/audioEngine";
import { setMusicDucked } from "../lib/bgm";
import { buildTeamViews, TeamView } from "../lib/teamUi";

// Những giây cuối của lượt chọn: tiếng đếm được ưu tiên phát trên mọi cấu hình âm thanh
const URGENT_SECONDS = 5;

const TeamColumn: React.FC<{
  view: TeamView;
  myPlayerId?: string | null;
  tierByPlayerId?: Record<string, PlayerTier>;
}> = ({ view, myPlayerId, tierByPlayerId }) => {
  const { palette } = view;
  const team = view.team;
  return (
    <div className={`glass-card bg-slate-900 border ${palette.border} rounded-2xl p-4 shadow-xl flex flex-col justify-between`}>
      <div>
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-lg ${palette.bg} ${palette.textStrong} border ${palette.border} flex items-center justify-center font-black`}>
              {String.fromCharCode(64 + view.teamIndex)}
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">{view.name}</h4>
              <p className={`text-xs ${palette.textStrong}`}>Đội {view.teamIndex}</p>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-slate-400 block">Tổng điểm</span>
            <span className={`font-mono font-bold ${palette.textStrong} text-sm`}>
              {team?.totalScore || 0}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          {team?.players.map((p, idx) => {
            const isCaptain = p.isCaptain;
            const bgClass = isCaptain
              ? "bg-amber-500/10 border-amber-500/30"
              : `${palette.bgSoft} ${palette.border}`;
            const borderClass = isCaptain ? "border-amber-500/30" : "border-slate-800/80";

            return (
              <div
                key={p.id}
                className={`p-2.5 ${bgClass} ${borderClass} rounded-xl flex min-w-0 items-center gap-2 transition-all animate-card-in ${
                  p.id === myPlayerId
                    ? "outline outline-2 outline-emerald-300 outline-offset-2 shadow-lg shadow-emerald-400/20"
                    : ""
                }`}
              >
                <span className="shrink-0 font-mono text-xs text-slate-500">{idx + 1}.</span>
                <PlayerAvatar
                  displayName={p.displayName}
                  avatarUrl={p.avatarUrl}
                  cosmetics={p.cosmetics}
                  className="h-8 w-8 shrink-0 rounded-full border border-slate-700"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <PlayerName
                      displayName={p.displayName}
                      cosmetics={p.cosmetics}
                      wrapperClassName="min-w-0 flex-1"
                      className="truncate text-sm font-semibold"
                    />
                    <PlayerTierBadge
                      tier={tierByPlayerId?.[p.id]}
                      compact
                      className={isCaptain ? "bg-amber-500/10 text-amber-300 border-amber-500/20" : "bg-slate-700/30 text-slate-400 border-slate-600"}
                    />
                    <RoomPlayerInfoButton player={p} />
                    {isCaptain && (
                      <span className="shrink-0 rounded border border-amber-500/30 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        CPT
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500">Điểm</span>
                    <span className={`font-mono text-xs font-bold ${isCaptain ? "text-amber-400" : "text-slate-300"}`}>
                      {p.score}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-slate-800/80 text-xs text-slate-500 text-center">
        {team?.players.length || 0} thành viên
      </div>
    </div>
  );
};

export const DraftArenaView: React.FC = () => {
  const { roomState, myPlayerId } = useRoomStore();
  const [timeLeft, setTimeLeft] = useState<number>(30);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<
    "DEFAULT" | "SCORE_DESC" | "SCORE_ASC"
  >("SCORE_DESC");
  const pickTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // Lệch đồng hồ giữa máy client và server; deadline server gửi về là mốc thời gian server
  const serverOffsetRef = React.useRef(0);

  const draftState = roomState?.draftState;

  useEffect(() => {
    if (typeof roomState?.serverTimeMs === "number") {
      serverOffsetRef.current = roomState.serverTimeMs - Date.now();
    }
  }, [roomState?.serverTimeMs]);

  // Realtime Countdown Timer
  useEffect(() => {
    if (!draftState?.turnDeadlineMs) return;

    const updateTimer = () => {
      const remaining = Math.max(
        0,
        Math.ceil(
          (draftState.turnDeadlineMs - (Date.now() + serverOffsetRef.current)) /
            1000,
        ),
      );
      setTimeLeft(remaining);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 500);
    return () => clearInterval(interval);
  }, [draftState?.turnDeadlineMs]);

  const isUrgentWindow =
    !!draftState?.turnDeadlineMs && timeLeft > 0 && timeLeft <= URGENT_SECONDS;

  // Dặn lòng 5 giây cuối: nâng sàn tiếng đếm và hạ nhạc nền rồi khôi phục khi ra khỏi ngưỡng.
  useEffect(() => {
    setUrgentSfx(isUrgentWindow);
    setMusicDucked(isUrgentWindow);
    return () => {
      setUrgentSfx(false);
      setMusicDucked(false);
    };
  }, [isUrgentWindow]);

  const clearPendingPick = () => {
    if (pickTimeoutRef.current) {
      clearTimeout(pickTimeoutRef.current);
      pickTimeoutRef.current = null;
    }
    setPickingId(null);
  };

  // Lượt đổi hoặc state mới về thì bỏ trạng thái chờ để UI không bị khóa
  useEffect(() => {
    clearPendingPick();
  }, [
    draftState?.currentTurnCaptainId,
    draftState?.currentStepIndex,
    draftState?.turnDeadlineMs,
  ]);

  useEffect(() => {
    const handleDisconnect = () => clearPendingPick();
    socket.on("disconnect", handleDisconnect);
    return () => {
      socket.off("disconnect", handleDisconnect);
      if (pickTimeoutRef.current) clearTimeout(pickTimeoutRef.current);
    };
  }, []);

  const turnKey = draftState
    ? `${draftState.currentTurnCaptainId}:${draftState.currentStepIndex}`
    : "";
  const lastTurnKeyRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!turnKey || lastTurnKeyRef.current === turnKey) return;
    lastTurnKeyRef.current = turnKey;
    playSfx("draft.turn");
  }, [turnKey]);

  const timeoutSignaledRef = React.useRef<number | null>(null);
  useEffect(() => {
    if (!draftState?.turnDeadlineMs) return;
    if (timeLeft > 0) {
      if (isUrgentWindow) playSfx("draft.tick");
      return;
    }
    const remainingMs =
      draftState.turnDeadlineMs - (Date.now() + serverOffsetRef.current);
    if (remainingMs > 0) return;
    if (timeoutSignaledRef.current === draftState.turnDeadlineMs) return;
    timeoutSignaledRef.current = draftState.turnDeadlineMs;
    playSfx("draft.timeout");
  }, [timeLeft, isUrgentWindow, draftState?.turnDeadlineMs]);

  if (!roomState || !draftState) return null;

  const currentCaptain = roomState.captains[draftState.currentCaptainIndex];
  const isMyTurn = currentCaptain?.playerId === myPlayerId;
  const teamViews = buildTeamViews(roomState.config, roomState.teams);
  const isTwoTeams = teamViews.length <= 2;
  const pattern = roomState.config.draftPattern;
  const currentTeamView = teamViews[draftState.currentCaptainIndex];

  const baseAvailablePlayers = roomState.allPlayers.filter((p) =>
    roomState.availablePlayerIds.includes(p.id),
  );

  const availablePlayers = [...baseAvailablePlayers].sort((a, b) => {
    if (sortMode === "SCORE_DESC") return b.score - a.score;
    if (sortMode === "SCORE_ASC") return a.score - b.score;
    return 0;
  });

  const handlePickPlayer = (playerId: string) => {
    if (!isMyTurn || pickingId) return;

    setPickingId(playerId);
    pickTimeoutRef.current = setTimeout(() => {
      pickTimeoutRef.current = null;
      setPickingId(null);
      notify.error("Máy chủ không phản hồi. Vui lòng chọn lại.");
    }, 8000);

    socket.emit(
      "MAKE_PICK",
      {
        roomCode: roomState.code,
        selectedPlayerId: playerId,
      },
      (res) => {
        if (pickTimeoutRef.current) {
          clearTimeout(pickTimeoutRef.current);
          pickTimeoutRef.current = null;
        }
        setPickingId(null);
        if (res?.error) {
          notify.error(res.error);
        } else {
          playSfx("draft.pick");
        }
      },
    );
  };

  // Đội của người chơi (đã pick) để tô màu thẻ trong bể chọn
  const getPlayerTeam = (
    playerId: string,
  ): { palette: TeamView["palette"]; isCaptain: boolean } | null => {
    const player = roomState.allPlayers.find((p) => p.id === playerId);
    if (!player) return null;
    if (player.isCaptain) return { palette: teamViews[0].palette, isCaptain: true };
    const team = teamViews.find((view) => view.id === player.teamId);
    return team ? { palette: team.palette, isCaptain: false } : null;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {/* 1. Header Bar: Roadmap & Countdown Timer */}
      <div className="glass-panel bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-xl">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          {/* Active Turn Announcement */}
          <div key={turnKey} className="flex items-center gap-3 animate-turn-in">
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold text-white shadow-lg ${
                currentTeamView
                  ? `${currentTeamView.palette.solid} ${currentTeamView.palette.shadow}`
                  : "bg-slate-700"
              }`}
            >
              {`T${draftState.currentCaptainIndex + 1}`}
            </div>
            {currentCaptain && (
              <PlayerAvatar
                displayName={currentCaptain.displayName}
                avatarUrl={currentCaptain.avatarUrl}
                cosmetics={currentCaptain.cosmetics}
                className={`h-10 w-10 rounded-full border border-slate-700 ${
                  currentCaptain.playerId === myPlayerId
                    ? "outline outline-2 outline-emerald-300 outline-offset-2"
                    : ""
                }`}
              />
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wider font-semibold text-slate-400">
                  Lượt chọn hiện tại
                </span>
                <span
                  className={`text-xs px-2 py-0.5 rounded font-bold ${
                    currentTeamView
                      ? `${currentTeamView.palette.bg} ${currentTeamView.palette.textStrong} border ${currentTeamView.palette.border}`
                      : "bg-slate-800 text-slate-300 border border-slate-700"
                  }`}
                >
                  Còn {draftState.picksRemainingInStep} lượt
                </span>
              </div>
              <h3 className="flex items-center gap-1 text-lg font-extrabold text-white">
                {currentCaptain ? (
                  <PlayerName
                    displayName={currentCaptain.displayName}
                    cosmetics={currentCaptain.cosmetics}
                    className="text-lg font-extrabold"
                  />
                ) : (
                  "Đang xử lý..."
                )}
                {isMyTurn && (
                  <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded bg-amber-500 text-slate-950">
                    LƯỢT CỦA BẠN!
                  </span>
                )}
              </h3>
            </div>
          </div>

          {/* Snake Pattern Progression Bar */}
          {draftState.mode === "MINIGAME_PICK" ? (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-xs text-indigo-200">
              <p className="font-bold">Chế độ: mỗi lượt chơi minigame để giành quyền chọn</p>
              <p className="mt-1 text-[11px] text-indigo-300/80">
                Mục tiêu đội hình:{" "}
                {teamViews
                  .map(
                    (team, index) =>
                      `${team.name} ${draftState.targetSizes?.[index] ?? "?"} người`,
                  )
                  .join(" · ")}
                . Đội đủ người trước, đội còn lại nhận các người chơi còn lại.
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 overflow-x-auto py-1 px-3 glass-card bg-slate-950/60 rounded-xl border border-slate-800">
            {pattern.map((count, idx) => {
              const captainIdx =
                ((draftState.firstPickCaptainIndex || 0) + idx) % teamViews.length;
              const isCurrentStep = idx === draftState.currentStepIndex;
              const isPastStep = idx < draftState.currentStepIndex;
              const stepTeam = teamViews[captainIdx];
              const teamLabel = stepTeam?.name || `Đội ${captainIdx + 1}`;

              return (
                <div key={idx} className="flex items-center gap-1.5">
                  <div
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                      isCurrentStep
                        ? `${stepTeam?.palette.solid || "bg-slate-700"} ring-2 ring-white/30 scale-105`
                        : isPastStep
                          ? "bg-slate-800 text-slate-500 line-through"
                          : "bg-slate-900 text-slate-400 border border-slate-800"
                    }`}
                  >
                    {teamLabel} ({count})
                  </div>
                  {idx < pattern.length - 1 && (
                    <ArrowRight className="w-3 h-3 text-slate-600" />
                  )}
                </div>
              );
            })}
            </div>
          )}

          {/* Turn Countdown Timer */}
          <div className="flex items-center gap-2 glass-card bg-slate-950 border border-slate-800 px-4 py-2 rounded-xl">
            <Clock
              className={`w-5 h-5 ${
                isUrgentWindow
                  ? "text-rose-500 animate-bounce"
                  : "text-amber-400"
              }`}
            />
            <div className="text-right">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                Thời gian
              </span>
              <span
                className={`font-mono text-lg font-black ${
                  isUrgentWindow
                    ? "text-rose-500 animate-timer-urgent"
                    : "text-white"
                }`}
              >
                {draftState.turnDeadlineMs && draftState.turnDeadlineMs > 0
                  ? `${timeLeft}s`
                  : "∞ Vô tận"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Main Arena Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {isTwoTeams && (
          <div className="lg:col-span-3">
            <TeamColumn view={teamViews[0]} myPlayerId={myPlayerId} tierByPlayerId={roomState.tierByPlayerId} />
          </div>
        )}

        {/* Center Available Player Pool */}
        <div className={`${isTwoTeams ? "lg:col-span-6" : "lg:col-span-12"} glass-panel bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col`}>
          <div className="flex flex-wrap items-center justify-between border-b border-slate-800 pb-3 mb-4 gap-2">
            <div>
              <h3 className="font-extrabold text-white text-base flex items-center gap-2">
                <span>Bể Người Chơi Còn Lại (Player Pool)</span>
                <span className="px-2 py-0.5 rounded-full text-xs bg-slate-800 text-brand-400 font-mono">
                  {availablePlayers.length}
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                {isMyTurn
                  ? "👉 Hãy click vào nút PICK người chơi bạn muốn chọn!"
                  : "Đang chờ Captain chọn..."}
              </p>
            </div>

            {/* Quick Sort Buttons */}
            <div className="flex items-center gap-1 glass-card bg-slate-950 p-1 rounded-lg border border-slate-800 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setSortMode("SCORE_DESC");
                  playSfx("ui.click");
                }}
                title="Điểm cao nhất trước"
                className={`px-2 py-1 rounded font-semibold flex items-center gap-1 transition-all ${
                  sortMode === "SCORE_DESC"
                    ? "bg-brand-500/20 text-brand-300 border border-brand-500/30"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <ArrowDown className="w-3 h-3" /> Cao nhất
              </button>
              <button
                type="button"
                onClick={() => {
                  setSortMode("SCORE_ASC");
                  playSfx("ui.click");
                }}
                title="Điểm thấp nhất trước"
                className={`px-2 py-1 rounded font-semibold flex items-center gap-1 transition-all ${
                  sortMode === "SCORE_ASC"
                    ? "bg-brand-500/20 text-brand-300 border border-brand-500/30"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <ArrowUp className="w-3 h-3" /> Thấp nhất
              </button>
              <button
                type="button"
                onClick={() => {
                  setSortMode("DEFAULT");
                  playSfx("ui.click");
                }}
                title="Mặc định theo thứ tự vào phòng"
                className={`px-2 py-1 rounded font-semibold transition-all ${
                  sortMode === "DEFAULT"
                    ? "bg-brand-500/20 text-brand-300 border border-brand-500/30"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Gốc
              </button>
            </div>
          </div>

          {/* Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[500px] overflow-y-auto pr-1">
            {availablePlayers.map((player, index) => {
              const playerTeam = getPlayerTeam(player.id);
              const isPicked = !!playerTeam;
              const isCaptain = playerTeam?.isCaptain === true;
              const isPending = pickingId === player.id;

              return (
                <div
                  key={player.id}
                  className={`m-1 p-4 rounded-xl flex flex-col justify-between transition-all border animate-card-in ${
                    isPicked
                      ? isCaptain
                        ? "bg-amber-500/10 border-amber-500/30"
                        : `${playerTeam?.palette.bgSoft} ${playerTeam?.palette.border}`
                      : isMyTurn
                        ? "glass-card bg-slate-950 border-brand-500/40 hover:border-brand-400 hover:shadow-lg hover:shadow-brand-500/10 hover:animate-pulse"
                        : "glass-card bg-slate-950 border-slate-800 opacity-90"
                  } ${
                    player.id === myPlayerId
                      ? "bg-purple-950/60 outline outline-2 outline-emerald-300 outline-offset-2 shadow-lg shadow-emerald-400/20"
                      : ""
                  }`}
                  style={{ animationDelay: `${Math.min(index, 10) * 24}ms` }}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <PlayerAvatar
                        displayName={player.displayName}
                        avatarUrl={player.avatarUrl}
                        cosmetics={player.cosmetics}
                        className={`h-10 w-10 rounded-full border ${
                          isCaptain
                            ? "border-amber-300"
                            : playerTeam
                              ? playerTeam.palette.borderStrong
                              : "border-slate-700"
                        }`}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <PlayerName
                            displayName={player.displayName}
                            cosmetics={player.cosmetics}
                            className={`max-w-[100px] text-sm font-bold ${
                              isCaptain
                                ? "text-amber-400"
                                : playerTeam
                                  ? playerTeam.palette.textStrong
                                  : "text-white"
                            }`}
                          />
                          <PlayerTierBadge
                            tier={roomState.tierByPlayerId?.[player.id]}
                            compact
                            className="bg-slate-700/30 text-slate-400 border-slate-600"
                          />
                          <RoomPlayerInfoButton player={player} />
                        </div>
                        <span
                          className={`text-xs font-mono ${
                            isCaptain
                              ? "text-amber-400/80"
                              : playerTeam
                                ? playerTeam.palette.text
                                : "text-brand-400"
                          }`}
                        >
                          {isCaptain ? "👑 Captain" : `Điểm: ${player.score}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Pick Button */}
                  <button
                    type="button"
                    onClick={() => handlePickPlayer(player.id)}
                    disabled={!isMyTurn || !!pickingId || isPicked}
                    className={`w-full py-2 px-3 rounded-lg text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 ${
                      isPending
                        ? "bg-amber-500/20 text-amber-300 cursor-wait animate-pick-pending"
                        : isMyTurn && !isPicked
                          ? "bg-brand-500 hover:bg-brand-400 text-slate-950 shadow-md shadow-brand-500/20 cursor-pointer animate-bounce"
                          : "bg-slate-800 text-slate-500 cursor-not-allowed"
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>
                      {isPending
                        ? "ĐANG CHỌN..."
                        : isMyTurn && !isPicked
                          ? "CHỌN NGAY (PICK)"
                          : isPicked
                            ? "ĐÃ CHỌN"
                            : "KHÓA"}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          {availablePlayers.length === 0 && (
            <div className="py-12 text-center text-slate-500 text-sm">
              Tất cả người chơi đã được chọn hoàn tất!
            </div>
          )}
        </div>


        {isTwoTeams && (
          <div className="lg:col-span-3">
            <TeamColumn view={teamViews[1]} myPlayerId={myPlayerId} tierByPlayerId={roomState.tierByPlayerId} />
          </div>
        )}
      </div>

      {!isTwoTeams && (
        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${teamViews.length === 3 ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}>
          {teamViews.map((view) => (
            <TeamColumn key={view.id} view={view} myPlayerId={myPlayerId} tierByPlayerId={roomState.tierByPlayerId} />
          ))}
        </div>
      )}

      {/* Bet on Teams Section */}
      <BetPanel />
    </div>
  );
};
