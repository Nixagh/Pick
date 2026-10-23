import React, { useEffect, useState } from "react";
import { useRoomStore } from "../store/useRoomStore";
import { notify } from "../store/useToastStore";
import { confirmAction } from "../store/useConfirmStore";
import { socket } from "../socket";
import confetti from "canvas-confetti";
import {
  Trophy,
  Copy,
  Check,
  RotateCcw,
  Swords,
  Scale,
  Crown,
  History,
  Clock,
  Bot,
  Sparkles,
  Lock,
  LockOpen,
} from "lucide-react";
import { PlayerAvatar } from "./PlayerAvatar";
import { PlayerTierBadge } from "./PlayerTierBadge";
import { ClanRerollView } from "./ClanRerollView";
import { RankingPanel } from "./RankingPanel";
import { BetPanel } from "./BetPanel";
import defaultClans from "../assets/clans.json";

export const SummaryView: React.FC = () => {
  const { roomState, currentRole, myPlayerId } = useRoomStore();
  const [copied, setCopied] = useState(false);

  const summary = roomState?.matchSummary;
  const isHost = currentRole === "HOST";

  useEffect(() => {
    // Fire celebratory confetti!
    confetti({
      particleCount: 100,
      spread: 70,
      origin: { y: 0.6 },
    });
  }, []);

  if (!roomState || !summary) return null;

  const team1 = summary.teams.find((t) => t.teamIndex === 1);
  const team2 = summary.teams.find((t) => t.teamIndex === 2);

  const getTierBadge = () => {
    switch (summary.balanceTier) {
      case "FAIR":
        return {
          label: "KÈO CỰC CÂN BẰNG (FAIR MATCH)",
          color: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
        };
      case "BALANCED":
        return {
          label: "TƯƠNG ĐỐI CÂN BẰNG",
          color: "bg-amber-500/20 text-amber-400 border-amber-500/30",
        };
      case "SKILL_GAP":
        return {
          label: "CÓ CHÊNH LỆCH TRÌNH ĐỘ",
          color: "bg-rose-500/20 text-rose-400 border-rose-500/30",
        };
    }
  };

  const tier = getTierBadge();

  const handleCopyResult = () => {
    const text = `🏆 KẾT QUẢ CHIA ĐỘI AUTOCHESS (Phòng ${roomState.code})
--------------------------------------------------
🔵 ${team1?.name || "Đội 1"} (Tổng điểm: ${team1?.totalScore}):
${team1?.players.map((p) => `  - ${p.displayName} (${p.score} điểm)${p.isCaptain ? " [Captain]" : ""}`).join("\n")}

🔴 ${team2?.name || "Đội 2"} (Tổng điểm: ${team2?.totalScore}):
${team2?.players.map((p) => `  - ${p.displayName} (${p.score} điểm)${p.isCaptain ? " [Captain]" : ""}`).join("\n")}

⚖️ Chênh lệch điểm: ${summary.scoreDiff} (${tier.label})
--------------------------------------------------`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleResetRoom = async () => {
    const confirmed = await confirmAction({
      title: 'Đặt lại phòng',
      message: 'Đặt lại phòng để quay và pick lại từ đầu?',
      confirmLabel: 'Đặt lại',
      tone: 'danger',
    });
    if (!confirmed) return;
    socket.emit("RESET_ROOM", { roomCode: roomState.code });
  };

  const handleLockBets = async () => {
    const confirmed = await confirmAction({
      title: 'Chốt kèo',
      message: 'Chốt kèo? Sau khi chốt, mọi người sẽ không thể đặt hoặc đổi kèo nữa.',
      confirmLabel: 'Chốt kèo',
      tone: 'warning',
    });
    if (!confirmed) return;
    socket.emit("LOCK_BETS", { roomCode: roomState.code }, (res) => {
      if (!res.success) notify.error(res.error || "Không thể chốt kèo");
    });
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      {/* Top Banner */}
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold uppercase tracking-wider">
          <Trophy className="w-4 h-4 text-emerald-400" />
          <span>VÒNG BAN / PICK ĐÃ HOÀN TẤT</span>
        </div>
        <h2 className="text-3xl sm:text-4xl font-black text-white">
          Kết Quả Chia Đội Trận Đấu
        </h2>
        <div className="flex items-center justify-center gap-3 pt-2">
          <span
            className={`text-xs px-3.5 py-1 rounded-full font-bold border ${tier.color}`}
          >
            {tier.label}
          </span>
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono bg-slate-900 px-3 py-1 rounded-full border border-slate-800">
            <Scale className="w-3.5 h-3.5 text-slate-300" />
            <span>
              Chênh lệch:{" "}
              <strong className="text-white">{summary.scoreDiff}</strong> MMR
            </span>
          </div>
        </div>
      </div>

      {/* Score Diff Hero Block */}
      <div className="flex flex-col items-center justify-center py-4 gap-2">
        <div
          className={`flex flex-col items-center gap-1 px-8 py-4 rounded-2xl border-2 shadow-2xl ${
            summary.balanceTier === "FAIR"
              ? "bg-emerald-950/60 border-emerald-500/50 shadow-emerald-500/10"
              : summary.balanceTier === "BALANCED"
                ? "bg-amber-950/60 border-amber-500/50 shadow-amber-500/10"
                : "bg-rose-950/60 border-rose-500/50 shadow-rose-500/10"
          }`}
        >
          <span
            className={`text-xs font-bold uppercase tracking-widest ${
              summary.balanceTier === "FAIR"
                ? "text-emerald-400"
                : summary.balanceTier === "BALANCED"
                  ? "text-amber-400"
                  : "text-rose-400"
            }`}
          >
            Chênh lệch điểm
          </span>
          <span
            className={`text-6xl font-black tabular-nums leading-none ${
              summary.balanceTier === "FAIR"
                ? "text-emerald-300"
                : summary.balanceTier === "BALANCED"
                  ? "text-amber-300"
                  : "text-rose-300"
            }`}
          >
            {summary.scoreDiff}
          </span>
          <span
            className={`text-sm font-bold mt-1 px-3 py-0.5 rounded-full border ${tier.color}`}
          >
            {tier.label}
          </span>
        </div>
      </div>

      {/* Matchup Teams Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative">
        {/* VS Divider Badge */}
        <div className="hidden md:flex absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-12 h-12 rounded-full bg-slate-950 border border-slate-700 items-center justify-center font-black text-white shadow-xl">
          <Swords className="w-5 h-5 text-amber-400" />
        </div>

        {/* Team 1 Card */}
        <div className="bg-slate-900 border-2 border-blue-500/40 rounded-2xl p-6 shadow-2xl relative overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/40 flex items-center justify-center font-black text-xl">
                A
              </div>
              <div>
                <h3 className="font-extrabold text-white text-lg">
                  {team1?.name}
                </h3>
                <span className="text-xs text-blue-400 font-semibold">
                  Phe Xanh
                </span>
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-400 block">Tổng điểm</span>
              <span className="font-mono text-2xl font-black text-blue-400">
                {team1?.totalScore}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            {team1?.players.map((p, idx) => (
              <div
                key={p.id}
                className={`p-3 bg-slate-950/80 border border-slate-800 rounded-xl flex items-center justify-between ${
                  p.id === myPlayerId
                    ? "outline outline-2 outline-emerald-300 outline-offset-2 shadow-lg shadow-emerald-400/20"
                    : ""
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono text-slate-500 w-4">
                    {idx + 1}.
                  </span>
                  <PlayerAvatar
                    displayName={p.displayName}
                    avatarUrl={p.avatarUrl}
                    className="h-9 w-9 border border-slate-700"
                  />
                  <span className="font-semibold text-white text-sm">
                    <div className="flex items-center gap-2">
                      {p.displayName}
                      <PlayerTierBadge
                        score={p.score}
                        displayName={p.displayName}
                        allPlayers={roomState.allPlayers.map(pl => ({ score: pl.score, displayName: pl.displayName }))}
                        className="bg-slate-700/30 text-slate-400 border-slate-600"
                      />
                    </div>
                  </span>
                  {p.isCaptain && (
                    <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded font-bold flex items-center gap-1">
                      <Crown className="w-3 h-3" /> Captain
                    </span>
                  )}
                </div>
                <span className="font-mono text-xs font-bold text-slate-300">
                  {p.score} điểm
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Team 2 Card */}
        <div className="bg-slate-900 border-2 border-rose-500/40 rounded-2xl p-6 shadow-2xl relative overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-rose-600/20 text-rose-400 border border-rose-500/40 flex items-center justify-center font-black text-xl">
                B
              </div>
              <div>
                <h3 className="font-extrabold text-white text-lg">
                  {team2?.name}
                </h3>
                <span className="text-xs text-rose-400 font-semibold">
                  Phe Đỏ
                </span>
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-400 block">Tổng điểm</span>
              <span className="font-mono text-2xl font-black text-rose-400">
                {team2?.totalScore}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            {team2?.players.map((p, idx) => (
              <div
                key={p.id}
                className={`p-3 bg-slate-950/80 border border-slate-800 rounded-xl flex items-center justify-between ${
                  p.id === myPlayerId
                    ? "outline outline-2 outline-emerald-300 outline-offset-2 shadow-lg shadow-emerald-400/20"
                    : ""
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono text-slate-500 w-4">
                    {idx + 1}.
                  </span>
                  <PlayerAvatar
                    displayName={p.displayName}
                    avatarUrl={p.avatarUrl}
                    className="h-9 w-9 border border-slate-700"
                  />
                  <span className="font-semibold text-white text-sm">
                    <div className="flex items-center gap-2">
                      {p.displayName}
                      <PlayerTierBadge
                        score={p.score}
                        displayName={p.displayName}
                        allPlayers={roomState.allPlayers.map(pl => ({ score: pl.score, displayName: pl.displayName }))}
                        className="bg-slate-700/30 text-slate-400 border-slate-600"
                      />
                    </div>
                  </span>
                  {p.isCaptain && (
                    <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded font-bold flex items-center gap-1">
                      <Crown className="w-3 h-3" /> Captain
                    </span>
                  )}
                </div>
                <span className="font-mono text-xs font-bold text-slate-300">
                  {p.score} điểm
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bet on Teams Section */}
      <BetPanel />

      {/* Bet Lock Control */}
      <div className="bg-slate-900 border border-amber-500/20 rounded-2xl p-4 shadow-xl flex flex-col sm:flex-row sm:items-center gap-3">
        <div
          className={`p-2.5 rounded-xl border shrink-0 ${
            roomState.betsLocked
              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
              : "bg-amber-500/10 text-amber-400 border-amber-500/20"
          }`}
        >
          {roomState.betsLocked ? (
            <Lock className="w-5 h-5" />
          ) : (
            <LockOpen className="w-5 h-5" />
          )}
        </div>
        <div className="min-w-0">
          <p className="font-bold text-white text-sm">
            {roomState.betsLocked ? "Kèo đã chốt" : "Chốt kèo"}
          </p>
          <p className="text-xs text-slate-400">
            {roomState.betsLocked
              ? `Host đã chốt kèo${
                  roomState.betsLockedAt
                    ? ` lúc ${new Date(roomState.betsLockedAt).toLocaleTimeString("vi-VN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}`
                    : ""
                }. Không thể đặt hoặc đổi kèo nữa.`
              : "Sau khi Host chốt, tất cả người chơi sẽ không thể đặt hoặc đổi kèo."}
          </p>
        </div>
        {!roomState.betsLocked && isHost && (
          <button
            onClick={handleLockBets}
            className="sm:ml-auto shrink-0 py-2.5 px-5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl transition-all flex items-center justify-center gap-2 text-sm shadow-lg shadow-amber-500/20"
          >
            <Lock className="w-4 h-4" />
            <span>Chốt kèo</span>
          </button>
        )}
        {!roomState.betsLocked && !isHost && (
          <span className="sm:ml-auto text-xs text-slate-500 font-semibold shrink-0">
            Đang chờ Host chốt kèo...
          </span>
        )}
      </div>

      {/* Draft Timeline / Audit Log */}
      {summary.draftHistory && summary.draftHistory.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-800 pb-3">
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-white text-base">
                Lịch Sử Vòng Ban / Pick (Draft Timeline)
              </h3>
              <p className="text-xs text-slate-400">
                Chi tiết thứ tự chọn người chơi của từng Captain
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[320px] overflow-y-auto pr-1">
            {summary.draftHistory.map((entry, idx) => {
              const isTeam1 = entry.teamIndex === 1;
              const captain = roomState.captains.find(
                (c) => c.playerId === entry.captainId,
              );
              const pickedPlayer = roomState.allPlayers.find(
                (player) => player.id === entry.pickedPlayerId,
              );
              const teamName = isTeam1
                ? team1?.name || "Đội 1"
                : team2?.name || "Đội 2";

              return (
                <div
                  key={idx}
                  className={`m-1 p-3 rounded-xl border flex items-center justify-between transition-all ${
                    isTeam1
                      ? "bg-blue-950/20 border-blue-500/20 hover:border-blue-500/40"
                      : "bg-rose-950/20 border-rose-500/20 hover:border-rose-500/40"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                        isTeam1
                          ? "bg-blue-500/20 text-blue-300 border border-blue-500/30"
                          : "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                      }`}
                    >
                      {idx + 1}
                    </div>
                    <PlayerAvatar
                      displayName={
                        pickedPlayer?.displayName || entry.pickedPlayerName
                      }
                      avatarUrl={pickedPlayer?.avatarUrl}
                      className="h-8 w-8 border border-slate-700"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-white text-xs truncate">
                          {entry.pickedPlayerName}
                        </span>
                        {entry.isAutoPick && (
                          <span
                            title="Auto-pick do hết giờ"
                            className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded border border-amber-500/30 flex items-center gap-0.5"
                          >
                            <Bot className="w-2.5 h-2.5" /> Auto
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 block truncate">
                        bởi {captain?.displayName || teamName}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                      isTeam1
                        ? "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                        : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                    }`}
                  >
                    {isTeam1 ? "Team 1" : "Team 2"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Clan Reroll & Results Section */}
      <ClanRerollView />

      {/* Ranking Section: mỗi đợt quay là một trận */}
      <RankingPanel />

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
        <button
          onClick={handleCopyResult}
          className="py-3 px-6 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl border border-slate-700 transition-all flex items-center gap-2 text-sm shadow-lg"
        >
          {copied ? (
            <Check className="w-4 h-4 text-emerald-400" />
          ) : (
            <Copy className="w-4 h-4" />
          )}
          <span>
            {copied
              ? "Đã sao chép vào bộ nhớ tạm!"
              : "Sao chép kết quả đội hình"}
          </span>
        </button>

        {/*{isHost && (
          <button
            onClick={handleResetRoom}
            className="py-3 px-6 bg-gradient-to-r from-brand-500 to-emerald-400 hover:from-brand-600 hover:to-emerald-500 text-slate-950 font-black rounded-xl transition-all flex items-center gap-2 text-sm shadow-xl shadow-brand-500/20"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Đặt lại phòng & Bốc thăm lại</span>
          </button>
        )}*/}
      </div>
    </div>
  );
};
