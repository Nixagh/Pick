import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRoomStore } from "../store/useRoomStore";
import { socket } from "../socket";
import { PlayerAvatar } from "./PlayerAvatar";
import { PlayerName } from "./PlayerName";
import { BetDetailList } from "./BetDetailList";
import { TrendingUp, Ban, Lock, ChevronDown, Trophy } from "lucide-react";
import { notify } from "../store/useToastStore";
import { playSfx } from "../lib/sfx";
import { buildTeamViews } from "../lib/teamUi";
import {
  betOutcomeOf,
  betRulesForFormat,
  describeBetRules,
  getPlayersAwaitingBet,
  isPlayerEligibleToBet,
  resolveSeriesFormat,
  settlementFromSeries,
} from "@banpick/shared";

export const BetPanel: React.FC = () => {
  const { roomState, myPlayerId } = useRoomStore();
  const [showDetails, setShowDetails] = useState(false);
  const [pendingTeam, setPendingTeam] = useState<string | null>(null);

  const isLocked = roomState?.betsLocked === true;

  useEffect(() => {
    if (isLocked) setShowDetails(true);
  }, [isLocked]);

  const wasLockedRef = useRef(isLocked);
  useEffect(() => {
    if (isLocked && !wasLockedRef.current) playSfx("bet.locked");
    wasLockedRef.current = isLocked;
  }, [isLocked]);

  const teamViews = useMemo(
    () => buildTeamViews(roomState?.config, roomState?.teams),
    [roomState?.config, roomState?.teams]
  );

  if (!roomState) return null;

  const bets = roomState.bets || [];
  const myBet = bets.find((b) => b.playerId === myPlayerId);

  const handleBet = (teamId: string) => {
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

  // Khán giả vào phòng FINISHED chỉ có player tạm, không nằm trong allPlayers.
  const playerRecord = roomState.allPlayers?.find((p) => p.id === myPlayerId);
  const isSpectator = !!myPlayerId && !playerRecord;
  const eligibleToBet = !!myPlayerId && isPlayerEligibleToBet(roomState, myPlayerId);
  const betRules = betRulesForFormat(
    roomState.config?.betRules,
    resolveSeriesFormat(roomState.config)
  );
  // Phòng chưa có snapshot luật (trận cũ) coi như kèo đang mở, khớp với settlement dùng luật cũ.
  const betEnabled = betRules?.betEnabled !== false;
  const canBet = eligibleToBet && !isLocked && betEnabled;
  const myBetTeamName = teamViews.find((t) => t.id === myBet?.teamId)?.name;
  const awaitingBettors = getPlayersAwaitingBet(roomState);
  // Một nguồn settlement duy nhất cho cả UI lẫn server: luật snapshot của trận, thiếu thì luật cũ.
  const settlement = settlementFromSeries({
    ranking: roomState.matchSummary?.ranking,
    teams: teamViews.map((team) => ({
      id: team.id,
      name: team.name,
      totalScore: Number(team.team?.totalScore) || 0,
    })),
    config: roomState.config,
  });
  const settlementTeamById = new Map(
    settlement.teams.map((line) => [line.teamId, line] as const)
  );

  return (
    <div className="bg-slate-900 border border-amber-500/20 rounded-2xl p-5 shadow-xl space-y-4">
      <div className="flex items-center gap-2.5 border-b border-slate-800 pb-3">
        <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
          <TrendingUp className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-bold text-white text-base">Đặt Kèo Đội</h3>
          <p className="text-xs text-slate-400">
            {betEnabled
              ? describeBetRules(settlement)
              : "Kèo đang bị tắt cho thể thức này"}
          </p>
          {betEnabled && settlement.rulesSource === 'LEGACY' && (
            <p className="text-[10px] text-amber-300/80">Trận này dùng luật kèo cũ (chưa có snapshot cấu hình)</p>
          )}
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

      <div className={`grid grid-cols-2 ${isLocked ? "gap-2" : "gap-3"}`}>
        {teamViews.map((team, index) => {
          const teamBets = bets.filter((b) => b.teamId === team.id);
          const isMyPick = myBet?.teamId === team.id;
          const { palette } = team;
          const line = settlement.state === 'READY' ? settlementTeamById.get(team.id) : null;
          const outcome = betOutcomeOf(settlement, team.id);
          const isBetLoss = outcome === 'LOSS';
          const isBetWin = outcome === 'WIN';
          const isBetDraw = outcome === 'DRAW';
          const detail = line
            ? `Điểm gốc ${line.finalPoints}${line.handicap > 0 ? ` + chấp ${line.handicap}` : ''} = ${line.betPoints} điểm kèo`
            : undefined;
          return (
            <button
              key={team.id}
              type="button"
              title={detail}
              onClick={() => canBet && handleBet(team.id)}
              disabled={!canBet || pendingTeam !== null}
              className={`group relative rounded-xl border-2 text-left transition-all ${
                isLocked ? "p-2.5" : "p-4"
              } ${
                isBetLoss ? 'opacity-45 grayscale ' : ''
              }${
                isMyPick
                  ? `${palette.bg} ${palette.borderStrong} shadow-lg ${palette.shadow}`
                  : canBet
                  ? `bg-slate-950 ${palette.border} ${palette.hoverBorder} ${palette.hoverBg} cursor-pointer`
                  : "bg-slate-950 border-slate-800 cursor-not-allowed opacity-50"
              } ${isBetWin ? 'ring-1 ring-emerald-400/50' : ''}`}
            >
              {isMyPick && (
                <span className={`absolute -top-2 -right-2 text-xs ${palette.solid} px-2 py-0.5 rounded-full font-bold shadow animate-pop-in`}>
                  Bạn đặt!
                </span>
              )}
              <div className={`flex items-center gap-2 ${isLocked ? "" : "mb-2"}`}>
                <div className={`shrink-0 rounded-lg ${palette.bg} ${palette.textStrong} border ${palette.border} flex items-center justify-center font-black ${
                  isLocked ? "w-6 h-6 text-xs" : "w-7 h-7 text-sm"
                }`}>
                  {String.fromCharCode(65 + index)}
                </div>
                <span className="font-bold text-white text-sm truncate">{team.name}</span>
                <span className="ml-auto flex shrink-0 items-center gap-1.5">
                  {isLocked && (
                    <span className="font-mono text-[11px] text-slate-400">{teamBets.length} người</span>
                  )}
                  {line && (
                    <span className={`font-mono text-[11px] font-bold ${
                      isBetWin ? 'text-emerald-300' : isBetLoss ? 'text-slate-400' : palette.textStrong
                    }`}>
                      {line.betPoints}đ
                      {isBetWin && <Trophy className="ml-1 inline h-3 w-3" />}
                    </span>
                  )}
                </span>
              </div>
              {/* Tổng quan ai đang cược đội nào: vẫn giữ cả khi kèo đã chốt (thu nhỏ),
                  người dùng tự bấm "Xem chi tiết" để mở bảng đầy đủ. */}
              <div className={`flex items-center gap-1 flex-wrap ${isLocked ? "mt-1.5" : "mt-2 min-h-[24px]"}`}>
                {teamBets.slice(0, isLocked ? 4 : 5).map((b) => (
                  <PlayerAvatar
                    key={b.playerId}
                    displayName={b.displayName}
                    avatarUrl={b.avatarUrl}
                    cosmetics={b.cosmetics}
                    zoomable={false}
                    className={`${isLocked ? "h-5 w-5" : "h-6 w-6"} border ${
                      b.playerId === myPlayerId ? palette.borderStrong : "border-slate-700"
                    }`}
                  />
                ))}
                {teamBets.length > (isLocked ? 4 : 5) && (
                  <span className="text-[10px] text-slate-400 font-bold">
                    +{teamBets.length - (isLocked ? 4 : 5)}
                  </span>
                )}
              </div>
              {!isLocked && (
              <div className={`mt-2 flex items-center justify-between gap-2 text-xs font-bold ${palette.textStrong} font-mono`}>
                <span>{teamBets.length} người cược</span>
                {line && (
                  <span className={isBetWin ? 'text-emerald-300' : isBetLoss ? 'text-slate-400' : 'text-amber-300'}>
                    {isBetDraw ? 'Hòa kèo' : isBetWin ? 'Kèo thắng' : 'Kèo thua'}
                  </span>
                )}
              </div>
              )}
            </button>
          );
        })}
      </div>

      {!isLocked && awaitingBettors.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
          <span className="text-[11px] font-semibold text-slate-400">
            Chưa đặt kèo ({awaitingBettors.length})
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {awaitingBettors.slice(0, 12).map((player) => (
              <span
                key={player.id}
                tabIndex={0}
                title={player.displayName}
                className="group relative inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
              >
                <PlayerAvatar
                  displayName={player.displayName}
                  avatarUrl={player.avatarUrl}
                  cosmetics={player.cosmetics}
                  className="h-7 w-7 rounded-full border border-slate-700"
                />
                <span
                  role="tooltip"
                  className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] font-semibold text-white shadow-lg group-hover:block group-focus-within:block"
                >
                  <PlayerName displayName={player.displayName} cosmetics={player.cosmetics} />
                </span>
              </span>
            ))}
            {awaitingBettors.length > 12 && (
              <span className="text-[10px] font-bold text-slate-500">
                +{awaitingBettors.length - 12}
              </span>
            )}
          </div>
        </div>
      )}

      {showDetails && bets.length > 0 && (
        <BetDetailList
          bets={bets}
          teams={teamViews}
          highlightPlayerId={myPlayerId}
          settlement={settlement}
        />
      )}

      {isLocked && (
        <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 p-2 rounded-xl text-center">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>Host đã chốt kèo — không thể đặt hoặc đổi kèo nữa.</span>
        </div>
      )}
      {!isLocked && !eligibleToBet && (
        <div className="flex items-center justify-center gap-1.5 text-xs text-amber-400/90 bg-amber-500/10 border border-amber-500/20 p-2 rounded-xl text-center">
          <Ban className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>
            {!myPlayerId
              ? "Bạn chưa được xác định là người chơi trong phòng nên không thể đặt kèo."
              : isSpectator
                ? "Bạn đang xem với tư cách khán giả nên không thể đặt kèo."
                : "Bạn là đội trưởng, thành viên đội hoặc đang trong bể chọn nên không thể đặt kèo."}
          </span>
        </div>
      )}
      {myBet && (
        <p className="text-[11px] text-center text-amber-300">
          Bạn đã đặt kèo cho <span className="font-bold">{myBetTeamName || "một đội"}</span>.{" "}
          {isLocked ? "Kèo đã chốt." : "Click đội khác để đổi kèo."}
        </p>
      )}
    </div>
  );
};
