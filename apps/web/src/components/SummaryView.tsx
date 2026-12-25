import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRoomStore } from "../store/useRoomStore";
import { notify } from "../store/useToastStore";
import { confirmAction } from "../store/useConfirmStore";
import { copyText } from "../lib/browser";
import { socket } from "../socket";
import confetti from "canvas-confetti";
import {
  Trophy,
  Copy,
  Check,
  Swords,
  Scale,
  Crown,
  History,
  Bot,
  Lock,
  LockOpen,
  Sparkles,
} from "lucide-react";
import { PlayerAvatar } from "./PlayerAvatar";
import { PlayerName } from "./PlayerName";
import { PlayerTierBadge } from "./PlayerTierBadge";
import { RoomPlayerInfoButton } from "./room/RoomPlayerInfoButton";
import { ClanRerollView } from "./ClanRerollView";
import { ClanPickView } from "./ClanPickView";
import { RankingPanel } from "./RankingPanel";
import { BetPanel } from "./BetPanel";
import { RecapModal } from "./RecapModal";
import { playSfx } from "../lib/sfx";
import { buildTeamViews } from "../lib/teamUi";

const SUMMARY_SECTIONS = [
  { id: "summary-teams", label: "Chia đội" },
  { id: "summary-bets", label: "Kèo" },
  { id: "summary-timeline", label: "Lịch sử pick" },
  { id: "summary-clan", label: "Tộc/Hệ" },
  { id: "summary-ranking", label: "Xếp hạng" },
] as const;

/**
 * Màn Summary cao hơn 2 màn hình nên có thanh điều hướng dính đỉnh:
 * mọi block vẫn render đầy đủ, nav chỉ đưa người xem tới đúng chỗ.
 */
const SummaryNav: React.FC<{ sectionIds: string[] }> = ({ sectionIds }) => {
  const [activeId, setActiveId] = useState(sectionIds[0] ?? "");
  const key = sectionIds.join(",");

  useEffect(() => {
    const targets = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => !!el);
    if (targets.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const top = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) => a.boundingClientRect.top - b.boundingClientRect.top
          )[0];
        if (top) setActiveId(top.target.id);
      },
      { rootMargin: "-96px 0px -55% 0px", threshold: 0 }
    );
    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
    // sectionIds là mảng mới sau mỗi render; chỉ cần re-bind khi danh mục block đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const goTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveId(id);
  };

  const visible = SUMMARY_SECTIONS.filter((section) =>
    sectionIds.includes(section.id)
  );

  const chipClass = (vertical: boolean, isActive: boolean) =>
    `${vertical ? "block w-full text-left" : "shrink-0"} rounded-full border px-3 py-1.5 ` +
    `text-[11px] font-bold transition ${
      isActive
        ? "border-brand-500 bg-brand-500/15 text-brand-200"
        : "border-slate-800 bg-slate-900 text-slate-400 hover:text-white"
    }`;

  return (
    <>
      {/*
        Rail dọc: portal ra body như bong bóng chat, nên luôn nổi theo viewport ở mọi
        mức cuộn (sticky/absolute trong cây DOM sẽ bị organizer hoặc ancestor có transform
        giữ lại, dẫn tới "cuộn tới mức mới thấy, cuộn quá thì mất").
        Chỉ bật từ xl để lọt vào khoảng trống 128px hai bên khung max-w-5xl.
      */}
      {createPortal(
        <nav
          aria-label="Điều hướng Summary"
          className="fixed left-3 top-1/2 z-[70] hidden w-28 -translate-y-1/2 flex-col gap-2 glass-chrome rounded-2xl border border-slate-800 bg-slate-900/85 p-2 shadow-xl backdrop-blur xl:flex"
        >
          {visible.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => goTo(section.id)}
              aria-current={activeId === section.id ? "true" : undefined}
              title={section.label}
              className={chipClass(true, activeId === section.id)}
            >
              {section.label}
            </button>
          ))}
        </nav>,
        document.body
      )}

      {/* Bản ngang dính đỉnh cho màn hình hẹp, nơi không còn chỗ cho rail */}
      <nav
        aria-label="Điều hướng Summary"
        className="sticky top-0 z-40 -mx-4 glass-chrome border-b border-slate-800 bg-slate-950/90 px-4 py-2 backdrop-blur xl:hidden"
      >
        <div className="flex gap-2 overflow-x-auto">
          {visible.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => goTo(section.id)}
              aria-current={activeId === section.id ? "true" : undefined}
              className={chipClass(false, activeId === section.id)}
            >
              {section.label}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
};

export const SummaryView: React.FC = () => {
  const { roomState, currentRole, myPlayerId } = useRoomStore();
  const [copied, setCopied] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);

  const summary = roomState?.matchSummary;
  const isHost = currentRole === "HOST";

  useEffect(() => {
    playSfx("celebrate");
    confetti({
      particleCount: 100,
      spread: 70,
      origin: { y: 0.6 },
    });
  }, []);

  if (!roomState || !summary) return null;

  const teamViews = buildTeamViews(roomState.config, summary.teams);

  // Series đã chốt (đủ 3 trận khóa) => thẻ đội/kèo chuyển sang dạng đặc để đỡ phải cuộn.
  const isSealed = !!summary.ranking?.finalizedAt;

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

  const handleCopyResult = async () => {
    const teamBlocks = teamViews
      .map((view) => {
        const team = view.team;
        const playerLines = (team?.players || [])
          .map((p) => `  - ${p.displayName} (${p.score} điểm)${p.isCaptain ? " [Captain]" : ""}`)
          .join("\n");
        return `${view.name} (Tổng điểm: ${team?.totalScore ?? 0}):\n${playerLines}`;
      })
      .join("\n\n");
    const text = `🏆 KẾT QUẢ CHIA ĐỘI AUTOCHESS (Phòng ${roomState.code})
--------------------------------------------------
${teamBlocks}

⚖️ Chênh lệch điểm: ${summary.scoreDiff} (${tier.label})
--------------------------------------------------`;

    if (!(await copyText(text))) {
      notify.error("Trình duyệt chặn copy. Bạn bôi đen nội dung rồi tự sao chép nhé.");
      return;
    }
    playSfx("ui.success");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
      if (res.success) {
        playSfx("ui.success");
      } else {
        notify.error(res.error || "Không thể chốt kèo");
      }
    });
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      {/* Top Banner */}
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold uppercase tracking-wider animate-pop-in">
          <Trophy className="w-4 h-4 text-emerald-400 animate-trophy-float" />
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
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono glass-card bg-slate-900 px-3 py-1 rounded-full border border-slate-800">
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
          className={`relative overflow-hidden flex flex-col items-center gap-1 px-8 py-4 rounded-2xl border-2 shadow-2xl animate-pop-in ${
            summary.balanceTier === "FAIR"
              ? "bg-emerald-950/60 border-emerald-500/50 shadow-emerald-500/10"
              : summary.balanceTier === "BALANCED"
                ? "bg-amber-950/60 border-amber-500/50 shadow-amber-500/10"
                : "bg-rose-950/60 border-rose-500/50 shadow-rose-500/10"
          }`}
        >
          <span className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/10 to-transparent animate-shine-sweep" />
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

      {/* Điều hướng nhanh giữa các block dài của Summary */}
      <SummaryNav
        sectionIds={[
          "summary-teams",
          "summary-bets",
          ...(summary.draftHistory?.length ? ["summary-timeline"] : []),
          "summary-clan",
          "summary-ranking",
        ]}
      />

      {/* Matchup Teams Grid */}
      <div id="summary-teams" className={`scroll-mt-24 grid grid-cols-1 md:grid-cols-2 relative ${isSealed ? "gap-3" : "gap-6"}`}>
        {teamViews.length === 2 && (
          <div className="hidden md:flex absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-12 h-12 rounded-full bg-slate-950 border border-slate-700 items-center justify-center font-black text-white shadow-xl">
            <Swords className="w-5 h-5 text-amber-400" />
          </div>
        )}

        {teamViews.map((view, index) => {
          const team = view.team;
          const { palette } = view;
          return (
            <div
              key={view.id}
              style={{ animationDelay: `${index * 80}ms` }}
              className={`glass-card bg-slate-900 border-2 ${palette.border} rounded-2xl shadow-2xl relative overflow-hidden animate-card-in ${
                isSealed ? "p-3.5" : "p-6"
              }`}
            >
              <div
                className={`flex items-center justify-between border-b border-slate-800 ${
                  isSealed ? "mb-2.5 gap-2 pb-2.5" : "mb-4 pb-4"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`shrink-0 rounded-xl ${palette.bg} ${palette.textStrong} border ${palette.border} flex items-center justify-center font-black ${
                      isSealed ? "h-8 w-8 text-sm" : "h-12 w-12 text-xl"
                    }`}
                  >
                    {String.fromCharCode(65 + index)}
                  </div>
                  <div className="min-w-0">
                    <h3
                      className={`truncate font-extrabold text-white ${
                        isSealed ? "text-sm" : "text-lg"
                      }`}
                    >
                      {view.name}
                    </h3>
                    {!isSealed && (
                      <span className={`text-xs ${palette.textStrong} font-semibold`}>
                        Đội {view.teamIndex}
                      </span>
                    )}
                  </div>
                </div>
                <div
                  className={`shrink-0 ${
                    isSealed ? "flex items-baseline gap-1" : "text-right"
                  }`}
                >
                  {!isSealed && (
                    <span className="text-xs text-slate-400 block">Tổng điểm</span>
                  )}
                  <span
                    className={`font-mono font-black ${palette.textStrong} ${
                      isSealed ? "text-sm" : "text-2xl"
                    }`}
                  >
                    {team?.totalScore ?? 0}
                  </span>
                  {isSealed && (
                    <span className="text-[10px] font-semibold text-slate-500">điểm</span>
                  )}
                </div>
              </div>

              {isSealed ? (
                <div className="flex flex-wrap gap-1.5">
                  {(team?.players || []).map((p) => (
                    <span
                      key={p.id}
                      title={p.isCaptain ? `${p.displayName} (Captain)` : p.displayName}
                      className={`flex items-center gap-1.5 rounded-full glass-card border border-slate-800 bg-slate-950/80 py-1 pl-1 pr-2 ${
                        p.id === myPlayerId
                          ? "outline outline-2 outline-emerald-300 outline-offset-2"
                          : ""
                      }`}
                    >
                      <PlayerAvatar
                        displayName={p.displayName}
                        avatarUrl={p.avatarUrl}
                        cosmetics={p.cosmetics}
                        className="h-6 w-6 rounded-full border border-slate-700"
                      />
                      <PlayerName
                        displayName={p.displayName}
                        cosmetics={p.cosmetics}
                        className="text-xs font-bold text-white"
                      />
                      {p.isCaptain && (
                        <Crown className="h-3 w-3 shrink-0 text-amber-300" aria-label="Captain" />
                      )}
                      <span className="font-mono text-[11px] text-slate-400">{p.score}</span>
                      <RoomPlayerInfoButton player={p} />
                    </span>
                  ))}
                </div>
              ) : (
              <div className="space-y-2.5">
                {(team?.players || []).map((p, idx) => (
                  <div
                    key={p.id}
                    style={{ animationDelay: `${120 + idx * 30}ms` }}
                    className={`p-3 glass-card bg-slate-950/80 border border-slate-800 rounded-xl flex items-center justify-between animate-card-in ${
                      p.id === myPlayerId
                        ? "outline outline-2 outline-emerald-300 outline-offset-2 shadow-lg shadow-emerald-400/20"
                        : ""
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono text-slate-500 w-4">{idx + 1}.</span>
                      <PlayerAvatar
                        displayName={p.displayName}
                        avatarUrl={p.avatarUrl}
                        cosmetics={p.cosmetics}
                        className="h-9 w-9 rounded-full border border-slate-700"
                      />
                      <span className="font-semibold text-white text-sm">
                        <div className="flex items-center gap-2">
                          <PlayerName
                            displayName={p.displayName}
                            cosmetics={p.cosmetics}
                            className="font-semibold text-white"
                          />
                          <PlayerTierBadge
                            tier={roomState.tierByPlayerId?.[p.id]}
                            compact
                            className="bg-slate-700/30 text-slate-400 border-slate-600"
                          />
                          <RoomPlayerInfoButton player={p} />
                        </div>
                      </span>
                      {p.isCaptain && (
                        <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded font-bold flex items-center gap-1">
                          <Crown className="w-3 h-3" /> Captain
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-300">{p.score} điểm</span>
                  </div>
                ))}
              </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bet on Teams Section */}
      <div id="summary-bets" className="scroll-mt-24 space-y-8">
      <BetPanel />

      {/* Bet Lock Control */}
      <div className="glass-card bg-slate-900 border border-amber-500/20 rounded-2xl p-4 shadow-xl flex flex-col sm:flex-row sm:items-center gap-3 animate-card-in">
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
      </div>

      {/* Draft Timeline / Audit Log */}
      {summary.draftHistory && summary.draftHistory.length > 0 && (
        <div id="summary-timeline" className="scroll-mt-24 glass-panel bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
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
              const entryTeam = teamViews[entry.teamIndex - 1];
              const palette = entryTeam?.palette;
              const captain = roomState.captains.find(
                (c) => c.playerId === entry.captainId,
              );
              const pickedPlayer = roomState.allPlayers.find(
                (player) => player.id === entry.pickedPlayerId,
              );
              const teamName = entryTeam?.name || `Đội ${entry.teamIndex}`;

              return (
                <div
                  key={idx}
                  style={{ animationDelay: `${Math.min(idx, 8) * 24}ms` }}
                  className={`m-1 p-3 rounded-xl border flex items-center justify-between transition-all animate-card-in hover:brightness-110 ${
                    palette?.panel || "bg-slate-950/40 border-slate-800"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                        palette
                          ? `${palette.bg} ${palette.text} border ${palette.border}`
                          : "bg-slate-800 text-slate-300 border border-slate-700"
                      }`}
                    >
                      {idx + 1}
                    </div>
                    <PlayerAvatar
                      displayName={
                        pickedPlayer?.displayName || entry.pickedPlayerName
                      }
                      avatarUrl={pickedPlayer?.avatarUrl}
                      cosmetics={pickedPlayer?.cosmetics}
                      className="h-8 w-8 rounded-full border border-slate-700"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <PlayerName
                          displayName={entry.pickedPlayerName}
                          cosmetics={pickedPlayer?.cosmetics}
                          className="text-xs font-bold text-white"
                        />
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
                      palette
                        ? `${palette.bgSoft} ${palette.textStrong} border ${palette.border}`
                        : "bg-slate-800 text-slate-300 border border-slate-700"
                    }`}
                  >
                    {teamName}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Clan Pick (thay ClanRerollView khi bật trong cấu hình phòng) */}
      <div id="summary-clan" className="scroll-mt-24">
        {roomState.config.teamFormat === 'RANDOM' && roomState.config.resolvedTeamFormat && (
          <p className="mb-2 text-center text-[11px] text-slate-400">
            Thể thức Ngẫu nhiên ra{' '}
            {
              { SOLO: 'Đơn', DUO: 'Đôi', SQUAD: 'Đội' }[
                roomState.config.resolvedTeamFormat
              ]
            }{' '}
            ⇒{' '}
            {roomState.config.resolvedTeamFormat === 'SQUAD'
              ? roomState.config.randomSquadCaptainDraft
                ? '2 đội trưởng cùng Tier pick người rồi chọn Tộc/Hệ'
                : 'đội trưởng chọn Tộc/Hệ'
              : 'host quay Tộc/Hệ'}
          </p>
        )}
        {roomState.config.clanPickMode === 'CAPTAIN_PICK' ? <ClanPickView /> : <ClanRerollView />}
      </div>

      {/* Ranking Section: mỗi đợt quay là một trận */}
      <div id="summary-ranking" className="scroll-mt-24">
        <RankingPanel />
      </div>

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
        <button
          onClick={() => setRecapOpen(true)}
          className="py-3 px-6 bg-purple-500/10 hover:bg-purple-500/20 text-purple-200 font-bold rounded-xl border border-purple-500/30 transition-all flex items-center gap-2 text-sm shadow-lg"
        >
          <Sparkles className="w-4 h-4" />
          <span>Tạo ảnh recap</span>
        </button>
      </div>
      {recapOpen && <RecapModal room={roomState} onClose={() => setRecapOpen(false)} />}
    </div>
  );
};
