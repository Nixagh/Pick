import React, { useEffect, useRef, useState } from "react";
import { useRoomStore } from "../store/useRoomStore";
import { socket } from "../socket";
import { PlayerAvatar } from "./PlayerAvatar";
import { BetDetailList } from "./BetDetailList";
import { TrendingUp, Ban, Lock, ChevronDown } from "lucide-react";
import { notify } from "../store/useToastStore";
import { playSfx } from "../lib/sfx";

export const BetPanel: React.FC = () => {
  const { roomState, myPlayerId } = useRoomStore();
  const [showDetails, setShowDetails] = useState(false);
  const [pendingTeam, setPendingTeam] = useState<"team_1" | "team_2" | null>(null);

  const isLocked = roomState?.betsLocked === true;

  useEffect(() => {
    if (isLocked) setShowDetails(true);
  }, [isLocked]);

  const wasLockedRef = useRef(isLocked);
  useEffect(() => {
    if (isLocked && !wasLockedRef.current) playSfx("bet.locked");
    wasLockedRef.current = isLocked;
  }, [isLocked]);

  if (!roomState) return null;

  const team1 = roomState.teams?.["team_1"] || roomState.matchSummary?.teams?.find((t) => t.teamIndex === 1);
  const team2 = roomState.teams?.["team_2"] || roomState.matchSummary?.teams?.find((t) => t.teamIndex === 2);
  const bets = roomState.bets || [];

  const team1Name = team1?.name || roomState.config?.team1Name || "Đội 1";
  const team2Name = team2?.name || roomState.config?.team2Name || "Đội 2";

  const team1Bets = bets.filter((b) => b.teamId === "team_1");
  const team2Bets = bets.filter((b) => b.teamId === "team_2");

  const myBet = bets.find((b) => b.playerId === myPlayerId);

  const handleBet = (teamId: "team_1" | "team_2") => {
    if (!roomState || pendingTeam) return;
    setPendingTeam(teamId);
    socket.emit("PLACE_BET", { roomCode: roomState.code, teamId }, (res) => {
      setPendingTeam(null);
      if (res?.success) {
        playSfx("bet.place");
        notify.success("Đã cập nhật kèo của bạn");
      } else {
        notify.error(res?.error || "Không thể đặt kèo");
      }
    });
  };

  // Check if current user is:
  // 1. A captain
  // 2. Already drafted into team 1 or team 2
  // 3. In the available pool waiting to be picked (availablePlayerIds or spinResultPlayerIds)
  const isCaptain = roomState.captains?.some((c) => c.playerId === myPlayerId);
  const playerRecord = roomState.allPlayers?.find((p) => p.id === myPlayerId);
  const isInTeam = playerRecord?.teamId != null;
  const isInPool = myPlayerId ? (
    roomState.availablePlayerIds?.includes(myPlayerId) ||
    (roomState.spinResultPlayerIds?.includes(myPlayerId) && !isInTeam && !isCaptain)
  ) : false;

  const isParticipant = isCaptain || isInTeam || isInPool;
  // Khán giả vào phòng FINISHED chỉ có player tạm, không nằm trong allPlayers
  const isSpectator = !!myPlayerId && !playerRecord;
  const canBet = !isParticipant && !isLocked && !isSpectator;

  return (
    <div className="bg-slate-900 border border-amber-500/20 rounded-2xl p-5 shadow-xl space-y-4">
      <div className="flex items-center gap-2.5 border-b border-slate-800 pb-3">
        <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
          <TrendingUp className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-bold text-white text-base">Đặt Kèo Đội</h3>
          <p className="text-xs text-slate-400">Bạn cược đội nào sẽ thắng?</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {isLocked && (
            <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-2 py-1 rounded-full flex items-center gap-1">
              <Lock className="w-3 h-3" /> Đã chốt
            </span>
          )}
          <span className="text-xs text-slate-500 font-mono">
            {bets.length} lượt đặt kèo
          </span>
          {bets.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowDetails((v) => !v);
                playSfx("ui.click");
              }}
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <span>{showDetails ? "Thu gọn" : "Xem chi tiết"}</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showDetails ? "rotate-180" : ""}`} />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {/* Team 1 Bet */}
        <button
          type="button"
          onClick={() => canBet && handleBet("team_1")}
          disabled={!canBet || pendingTeam !== null}
          className={`relative p-4 rounded-xl border-2 text-left transition-all ${
            myBet?.teamId === "team_1"
              ? "bg-blue-500/20 border-blue-400 shadow-lg shadow-blue-500/20"
              : canBet
              ? "bg-slate-950 border-blue-500/30 hover:border-blue-400 hover:bg-blue-500/10 cursor-pointer"
              : "bg-slate-950 border-slate-800 cursor-not-allowed opacity-50"
          }`}
        >
          {myBet?.teamId === "team_1" && (
            <span className="absolute -top-2 -right-2 text-xs bg-blue-500 text-white px-2 py-0.5 rounded-full font-bold shadow animate-pop-in">
              Bạn đặt!
            </span>
          )}
          <div className="flex items-center gap-2 mb-2">
            <div className="w-7 h-7 rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-black text-sm">
              A
            </div>
            <span className="font-bold text-white text-sm truncate">{team1Name}</span>
          </div>
          <div className="flex items-center gap-1 flex-wrap mt-2 min-h-[24px]">
            {team1Bets.slice(0, 5).map((b) => (
              <PlayerAvatar
                key={b.playerId}
                displayName={b.displayName}
                avatarUrl={b.avatarUrl}
                className={`h-6 w-6 border ${
                  b.playerId === myPlayerId ? "border-blue-400" : "border-slate-700"
                }`}
              />
            ))}
            {team1Bets.length > 5 && (
              <span className="text-[10px] text-slate-400 font-bold">
                +{team1Bets.length - 5}
              </span>
            )}
          </div>
          <div className="mt-2 text-xs font-bold text-blue-400 font-mono">
            {team1Bets.length} người cược
          </div>
        </button>

        {/* Team 2 Bet */}
        <button
          type="button"
          onClick={() => canBet && handleBet("team_2")}
          disabled={!canBet || pendingTeam !== null}
          className={`relative p-4 rounded-xl border-2 text-left transition-all ${
            myBet?.teamId === "team_2"
              ? "bg-rose-500/20 border-rose-400 shadow-lg shadow-rose-500/20"
              : canBet
              ? "bg-slate-950 border-rose-500/30 hover:border-rose-400 hover:bg-rose-500/10 cursor-pointer"
              : "bg-slate-950 border-slate-800 cursor-not-allowed opacity-50"
          }`}
        >
          {myBet?.teamId === "team_2" && (
            <span className="absolute -top-2 -right-2 text-xs bg-rose-500 text-white px-2 py-0.5 rounded-full font-bold shadow animate-pop-in">
              Bạn đặt!
            </span>
          )}
          <div className="flex items-center gap-2 mb-2">
            <div className="w-7 h-7 rounded-lg bg-rose-600/20 text-rose-400 border border-rose-500/30 flex items-center justify-center font-black text-sm">
              B
            </div>
            <span className="font-bold text-white text-sm truncate">{team2Name}</span>
          </div>
          <div className="flex items-center gap-1 flex-wrap mt-2 min-h-[24px]">
            {team2Bets.slice(0, 5).map((b) => (
              <PlayerAvatar
                key={b.playerId}
                displayName={b.displayName}
                avatarUrl={b.avatarUrl}
                className={`h-6 w-6 border ${
                  b.playerId === myPlayerId ? "border-rose-400" : "border-slate-700"
                }`}
              />
            ))}
            {team2Bets.length > 5 && (
              <span className="text-[10px] text-slate-400 font-bold">
                +{team2Bets.length - 5}
              </span>
            )}
          </div>
          <div className="mt-2 text-xs font-bold text-rose-400 font-mono">
            {team2Bets.length} người cược
          </div>
        </button>
      </div>

      {showDetails && bets.length > 0 && (
        <BetDetailList
          bets={bets}
          team1Name={team1Name}
          team2Name={team2Name}
          highlightPlayerId={myPlayerId}
        />
      )}

      {isLocked && (
        <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 p-2 rounded-xl text-center">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>Host đã chốt kèo — không thể đặt hoặc đổi kèo nữa.</span>
        </div>
      )}
      {!isLocked && !canBet && (
        <div className="flex items-center justify-center gap-1.5 text-xs text-amber-400/90 bg-amber-500/10 border border-amber-500/20 p-2 rounded-xl text-center">
          <Ban className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>
            {isSpectator
              ? "Bạn đang xem với tư cách khán giả nên không thể đặt kèo."
              : isInTeam || isCaptain
                ? "Bạn đã là thành viên trong đội thi đấu nên không thể đặt kèo."
                : "Bạn đang trong danh sách thi đấu (bể chọn) nên không thể đặt kèo."}
          </span>
        </div>
      )}
      {myBet && (
        <p className="text-[11px] text-center text-amber-300">
          Bạn đã đặt kèo cho <span className="font-bold">{myBet.teamId === "team_1" ? team1Name : team2Name}</span>.{" "}
          {isLocked ? "Kèo đã chốt." : "Click đội khác để đổi kèo."}
        </p>
      )}
    </div>
  );
};
