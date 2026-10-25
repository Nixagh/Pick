import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRoomStore } from "../store/useRoomStore";
import { notify } from "../store/useToastStore";
import { socket } from "../socket";
import {
  Clock,
  ArrowRight,
  Zap,
  ArrowUp,
  ArrowDown,
  MessageSquare,
  Send,
  ChevronDown,
} from "lucide-react";
import type { ChatMessage } from "@banpick/shared";
import { PlayerAvatar } from "./PlayerAvatar";
import { PlayerTierBadge } from "./PlayerTierBadge";
import { BetPanel } from "./BetPanel";
import { playSfx } from "../lib/sfx";
import { setUrgentSfx } from "../lib/audioEngine";
import { setMusicDucked } from "../lib/bgm";

// Những giây cuối của lượt chọn: tiếng đếm được ưu tiên phát trên mọi cấu hình âm thanh
const URGENT_SECONDS = 5;

export const DraftArenaView: React.FC = () => {
  const { roomState, myPlayerId } = useRoomStore();
  const [timeLeft, setTimeLeft] = useState<number>(30);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<
    "DEFAULT" | "SCORE_DESC" | "SCORE_ASC"
  >("SCORE_DESC");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => roomState?.chatMessages || []);
  const [chatInput, setChatInput] = useState("");
  const [isChatOpen, setIsChatOpen] = useState(false);
  const chatEndRef = React.useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (roomState?.chatMessages) {
      setChatMessages(roomState.chatMessages);
    }
  }, [roomState?.chatMessages?.length]);

  useEffect(() => {
    const handleChatMessage = (msg: ChatMessage) => {
      setChatMessages((prev) => [...prev, msg]);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    };
    socket.on("CHAT_MESSAGE", handleChatMessage);
    return () => {
      socket.off("CHAT_MESSAGE", handleChatMessage);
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
  const team1 = roomState.teams["team_1"];
  const team2 = roomState.teams["team_2"];
  const pattern = roomState.config.draftPattern;

  const baseAvailablePlayers = roomState.allPlayers.filter((p) =>
    roomState.availablePlayerIds.includes(p.id),
  );

  const availablePlayers = [...baseAvailablePlayers].sort((a, b) => {
    if (sortMode === "SCORE_DESC") return b.score - a.score;
    if (sortMode === "SCORE_ASC") return a.score - b.score;
    return 0;
  });

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !roomState) return;
    socket.emit("SEND_CHAT", { roomCode: roomState.code, text });
    setChatInput("");
    playSfx("ui.click");
  };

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

  // Get team color from player's teamId
  const getPlayerTeamColor = (
    playerId: string,
  ): "blue" | "red" | "gold" | null => {
    const player = roomState.allPlayers.find((p) => p.id === playerId);
    if (!player) return null;

    if (player.isCaptain) return "gold";
    if (player.teamId === "team_1") return "blue";
    if (player.teamId === "team_2") return "red";
    return null;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {/* 1. Header Bar: Roadmap & Countdown Timer */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-xl">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          {/* Active Turn Announcement */}
          <div key={turnKey} className="flex items-center gap-3 animate-turn-in">
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold text-white shadow-lg ${
                draftState.currentCaptainIndex === 0
                  ? "bg-blue-600 shadow-blue-500/20"
                  : "bg-rose-600 shadow-rose-500/20"
              }`}
            >
              {draftState.currentCaptainIndex === 0 ? "T1" : "T2"}
            </div>
            {currentCaptain && (
              <PlayerAvatar
                displayName={currentCaptain.displayName}
                avatarUrl={currentCaptain.avatarUrl}
                className={`h-10 w-10 border border-slate-700 ${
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
                    draftState.currentCaptainIndex === 0
                      ? "bg-blue-500/20 text-blue-400 border border-blue-500/30"
                      : "bg-rose-500/20 text-rose-400 border border-rose-500/30"
                  }`}
                >
                  Còn {draftState.picksRemainingInStep} lượt
                </span>
              </div>
              <h3 className="text-lg font-extrabold text-white">
                {currentCaptain ? currentCaptain.displayName : "Đang xử lý..."}
                {isMyTurn && (
                  <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded bg-amber-500 text-slate-950">
                    LƯỢT CỦA BẠN!
                  </span>
                )}
              </h3>
            </div>
          </div>

          {/* Snake Pattern Progression Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto py-1 px-3 bg-slate-950/60 rounded-xl border border-slate-800">
            {pattern.map((count, idx) => {
              const captainIdx =
                ((draftState.firstPickCaptainIndex || 0) + idx) % 2;
              const isCurrentStep = idx === draftState.currentStepIndex;
              const isPastStep = idx < draftState.currentStepIndex;
              const teamLabel =
                captainIdx === 0
                  ? roomState.config.team1Name || "Đội 1"
                  : roomState.config.team2Name || "Đội 2";

              return (
                <div key={idx} className="flex items-center gap-1.5">
                  <div
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                      isCurrentStep
                        ? captainIdx === 0
                          ? "bg-blue-500 text-white ring-2 ring-blue-400/50 scale-105"
                          : "bg-rose-500 text-white ring-2 ring-rose-400/50 scale-105"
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

          {/* Turn Countdown Timer */}
          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 px-4 py-2 rounded-xl">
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

      {/* 2. Main Arena Grid (Team A - Available Pool - Team B) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Team 1 Panel (Left - 3 cols) */}
        <div className="lg:col-span-3 bg-slate-900 border border-blue-500/30 rounded-2xl p-4 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-black">
                  A
                </div>
                <div>
                  <h4 className="font-bold text-white text-sm">
                    {team1?.name || "Đội 1"}
                  </h4>
                  <p className="text-xs text-blue-400">Team Xanh</p>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block">
                  Tổng điểm
                </span>
                <span className="font-mono font-bold text-blue-400 text-sm">
                  {team1?.totalScore || 0}
                </span>
              </div>
            </div>

            {/* Team 1 Player list */}
            <div className="space-y-2">
              {team1?.players.map((p, idx) => {
                const isCaptain = p.isCaptain;
                const bgClass = isCaptain
                  ? "bg-amber-500/10 border-amber-500/30"
                  : "bg-blue-500/5 border-blue-500/20";
                const borderClass = isCaptain
                  ? "border-amber-500/30"
                  : "border-slate-800/80";

                return (
                  <div
                    key={p.id}
                    className={`p-2.5 ${bgClass} ${borderClass} rounded-xl flex items-center justify-between transition-all animate-card-in ${
                      p.id === myPlayerId
                        ? "outline outline-2 outline-emerald-300 outline-offset-2 shadow-lg shadow-emerald-400/20"
                        : ""
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-slate-500">
                        {idx + 1}.
                      </span>
                      <PlayerAvatar
                        displayName={p.displayName}
                        avatarUrl={p.avatarUrl}
                        className="h-8 w-8 border border-slate-700"
                      />
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-semibold truncate max-w-[90px] ${isCaptain ? "text-amber-300" : "text-white"}`}
                        >
                          {p.displayName}
                        </span>
                        <PlayerTierBadge
                          displayName={p.displayName}
                          allPlayers={roomState.allPlayers}
                          className={isCaptain ? "bg-amber-500/10 text-amber-300 border-amber-500/20" : "bg-slate-700/30 text-slate-400 border-slate-600"}
                        />
                      </div>
                      {isCaptain && (
                        <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded font-bold border border-amber-500/30">
                          CPT
                        </span>
                      )}
                    </div>
                    <span
                      className={`font-mono text-xs ${isCaptain ? "text-amber-400" : "text-slate-400"}`}
                    >
                      {p.score}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800/80 text-xs text-slate-500 text-center">
            {team1?.players.length} thành viên
          </div>
        </div>

        {/* Center Available Player Pool (6 cols) */}
        <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col">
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
            <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-[11px]">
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
              const playerTeamColor = getPlayerTeamColor(player.id);
              const isPicked = !!playerTeamColor;
              const isPending = pickingId === player.id;

              return (
                <div
                  key={player.id}
                  className={`m-1 p-4 rounded-xl flex flex-col justify-between transition-all border animate-card-in ${
                    isPicked
                      ? playerTeamColor === "blue"
                        ? "bg-blue-500/10 border-blue-500/30"
                        : playerTeamColor === "red"
                          ? "bg-red-500/10 border-red-500/30"
                          : "bg-amber-500/10 border-amber-500/30"
                      : isMyTurn
                        ? "bg-slate-950 border-brand-500/40 hover:border-brand-400 hover:shadow-lg hover:shadow-brand-500/10 hover:animate-pulse"
                        : "bg-slate-950 border-slate-800 opacity-90"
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
                        className={`h-10 w-10 border ${
                          playerTeamColor === "blue"
                            ? "border-blue-400"
                            : playerTeamColor === "red"
                              ? "border-rose-400"
                              : playerTeamColor === "gold"
                                ? "border-amber-300"
                                : "border-slate-700"
                        }`}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <h5
                            className={`font-bold text-sm truncate max-w-[100px] ${
                              playerTeamColor === "blue"
                                ? "text-blue-400"
                                : playerTeamColor === "red"
                                  ? "text-rose-400"
                                  : playerTeamColor === "gold"
                                    ? "text-amber-400"
                                    : "text-white"
                            }`}
                          >
                            {player.displayName}
                          </h5>
                          <PlayerTierBadge
                            displayName={player.displayName}
                            allPlayers={roomState.allPlayers}
                            className="bg-slate-700/30 text-slate-400 border-slate-600"
                          />
                        </div>
                        <span
                          className={`text-xs font-mono ${
                            playerTeamColor === "blue"
                              ? "text-blue-400/80"
                              : playerTeamColor === "red"
                                ? "text-rose-400/80"
                                : playerTeamColor === "gold"
                                  ? "text-amber-400/80"
                                  : "text-brand-400"
                          }`}
                        >
                          {playerTeamColor === "gold"
                            ? "👑 Captain"
                            : `Điểm: ${player.score}`}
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

        {/* Team 2 Panel (Right - 3 cols) */}
        <div className="lg:col-span-3 bg-slate-900 border border-rose-500/30 rounded-2xl p-4 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center font-black">
                  B
                </div>
                <div>
                  <h4 className="font-bold text-white text-sm">
                    {team2?.name || "Đội 2"}
                  </h4>
                  <p className="text-xs text-rose-400">Team Đỏ</p>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block">
                  Tổng điểm
                </span>
                <span className="font-mono font-bold text-rose-400 text-sm">
                  {team2?.totalScore || 0}
                </span>
              </div>
            </div>

            {/* Team 2 Player list */}
            <div className="space-y-2">
              {team2?.players.map((p, idx) => {
                const isCaptain = p.isCaptain;
                const bgClass = isCaptain
                  ? "bg-amber-500/10 border-amber-500/30"
                  : "bg-rose-500/5 border-rose-500/20";
                const borderClass = isCaptain
                  ? "border-amber-500/30"
                  : "border-slate-800/80";

                return (
                  <div
                    key={p.id}
                    className={`p-2.5 ${bgClass} ${borderClass} rounded-xl flex items-center justify-between transition-all animate-card-in ${
                      p.id === myPlayerId
                        ? "outline outline-2 outline-emerald-300 outline-offset-2 shadow-lg shadow-emerald-400/20"
                        : ""
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-slate-500">
                        {idx + 1}.
                      </span>
                      <PlayerAvatar
                        displayName={p.displayName}
                        avatarUrl={p.avatarUrl}
                        className="h-8 w-8 border border-slate-700"
                      />
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-semibold truncate max-w-[90px] ${isCaptain ? "text-amber-300" : "text-white"}`}
                        >
                          {p.displayName}
                        </span>
                        <PlayerTierBadge
                          displayName={p.displayName}
                          allPlayers={roomState.allPlayers}
                          className={isCaptain ? "bg-amber-500/10 text-amber-300 border-amber-500/20" : "bg-slate-700/30 text-slate-400 border-slate-600"}
                        />
                      </div>
                      {isCaptain && (
                        <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded font-bold border border-amber-500/30">
                          CPT
                        </span>
                      )}
                    </div>
                    <span
                      className={`font-mono text-xs ${isCaptain ? "text-amber-400" : "text-slate-400"}`}
                    >
                      {p.score}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800/80 text-xs text-slate-500 text-center">
            {team2?.players.length} thành viên
          </div>
        </div>
      </div>

      {/* Bet on Teams Section */}
      <BetPanel />

      {/* Draft In-Room Chat Floating Panel */}
      {/* Portal ra body: <main> có animation transform nên position:fixed bị neo theo main thay vì viewport */}
      {createPortal(
        <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-2">
        {isChatOpen && (
          <div
            className="w-80 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            // 100dvh trừ FAB và margin để panel không tràn khỏi màn hình ở viewport thấp
            style={{ maxHeight: "min(420px, calc(100dvh - 96px))" }}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/95">
              <span className="font-bold text-white text-sm flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-brand-400" /> Chat Phòng Ban/Pick
              </span>
              <button
                type="button"
                onClick={() => setIsChatOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>

            <div
              className="flex-1 overflow-y-auto px-3 py-2 space-y-2"
              style={{
                minHeight: "min(220px, calc(100dvh - 220px))",
                maxHeight: "min(300px, calc(100dvh - 120px))",
              }}
            >
              {chatMessages.length === 0 && (
                <p className="text-xs text-slate-500 text-center py-8">
                  Chưa có tin nhắn nào. Hãy gửi lời chào!
                </p>
              )}
              {chatMessages.map((msg) => {
                const isMe = msg.playerId === myPlayerId;
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2 ${isMe ? "flex-row-reverse" : ""}`}
                  >
                    <PlayerAvatar
                      displayName={msg.displayName}
                      avatarUrl={msg.avatarUrl}
                      className="h-6 w-6 border border-slate-700 shrink-0"
                    />
                    <div
                      className={`max-w-[75%] ${
                        isMe ? "items-end" : "items-start"
                      } flex flex-col`}
                    >
                      {!isMe && (
                        <span className="text-[10px] text-slate-400 mb-0.5 truncate max-w-[120px]">
                          {msg.displayName}
                        </span>
                      )}
                      <div
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium break-words ${
                          isMe
                            ? "bg-brand-500 text-slate-950 font-semibold"
                            : "bg-slate-800 text-slate-200"
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={handleSendChat}
              className="flex items-center gap-2 px-3 py-2 border-t border-slate-800 bg-slate-950"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Nhập tin nhắn..."
                maxLength={200}
                className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                className="p-2 bg-brand-500 hover:bg-brand-400 text-slate-950 rounded-lg disabled:opacity-40 transition-all font-bold"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}

        <button
          type="button"
          onClick={() => setIsChatOpen((o) => !o)}
          className="relative w-12 h-12 bg-brand-500 hover:bg-brand-400 text-slate-950 rounded-full shadow-xl shadow-brand-500/30 flex items-center justify-center transition-all hover:scale-105 cursor-pointer"
          aria-label={isChatOpen ? "Đóng chat" : "Mở chat"}
          aria-expanded={isChatOpen}
        >
          <MessageSquare className="w-5 h-5 fill-slate-950" />
          {chatMessages.length > 0 && !isChatOpen && (
            <span className="absolute -top-1 -right-1 w-5 h-5 bg-rose-500 text-white rounded-full text-[10px] font-bold flex items-center justify-center shadow">
              {chatMessages.length > 9 ? "9+" : chatMessages.length}
            </span>
          )}
        </button>
        </div>,
        document.body,
      )}
    </div>
  );
};
