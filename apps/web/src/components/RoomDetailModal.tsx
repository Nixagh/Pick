import React, { useState } from 'react';
import { X, Trophy, Clock, Lock, TrendingUp, ChevronRight, Sparkles } from 'lucide-react';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerName } from './PlayerName';
import { RoomPlayerInfoButton } from './room/RoomPlayerInfoButton';
import { BetDetailList } from './BetDetailList';
import { RankingDetailModal } from './RankingDetailModal';
import { RecapModal } from './RecapModal';
import { useClans } from '../hooks/useClans';
import { useModalA11y } from '../hooks/useModalA11y';
import { buildTeamViews } from '../lib/teamUi';
import { resolveEffectiveMatchResult, settlementFromSeries, describeBetRules, clanIdsForRound, type ClanRollResult } from '@banpick/shared';


interface RoomDetailModalProps {
  room: any;
  onClose: () => void;
  onEditRanking?: () => void;
}

export const RoomDetailModal: React.FC<RoomDetailModalProps> = ({ room, onClose, onEditRanking }) => {
  const { clans: defaultClans } = useClans();
  const [showRankingDetail, setShowRankingDetail] = useState(false);
  const [showRecap, setShowRecap] = useState(false);
  const containerRef = useModalA11y<HTMLDivElement>(onClose);
  if (!room) return null;

  const summary = room.matchSummary;
  const teams = room.teams ? (Array.isArray(room.teams) ? room.teams : Object.values(room.teams)) : [];
  const teamViews = buildTeamViews(room.config, teams as any, room.config?.numCaptains);
  const manyTeams = teamViews.length >= 8;
  const clanSource: ClanRollResult[] = Array.isArray(summary?.clanResults)
    ? summary.clanResults
    : [];
  const clanRounds = clanSource
    .map((result, index) => ({
      round: Number(result.rollNumber) || index + 1,
      entries: clanIdsForRound(result).map((id) => ({
        id,
        clan: defaultClans.find((c) => c.id === id),
      })),
    }))
    .filter((round) => round.entries.length > 0);
  const bets: any[] = room.bets || [];
  const ranking = summary?.ranking;
  // Ranking đã chốt là nguồn chuẩn; legacy chỉ fallback khi chưa từng có ranking.
  const effectiveResult = resolveEffectiveMatchResult({
    ranking,
    winningTeamId: summary?.winningTeamId,
  });
  const effectiveWinner =
    effectiveResult.state === 'WINNER'
      ? effectiveResult.teamId
      : effectiveResult.state === 'DRAW'
        ? 'DRAW'
        : null;
  // Cùng nguồn settlement với server: ưu tiên luật snapshot trong ranking, rồi config của phòng.
  const betSettlement = settlementFromSeries({
    ranking,
    teams: teams.map((team: any) => ({
      id: team.id,
      name: team.name,
      totalScore: Number(team.totalScore) || 0,
    })),
    config: room.config,
  });

  const rankingMatches: any[] = ranking?.matches || [];
  const rankingLockedCount = rankingMatches.filter((match) => match.status === 'LOCKED').length;
  // pvpId theo từng đợt (nếu trận đã đồng bộ rank hoặc admin nhập): nút mở Round statistics.
  const roundPvpEntries = [1, 2, 3]
    .map((roundNumber) => ({
      round: roundNumber,
      pvpId: rankingMatches.find((match) => match?.roundNumber === roundNumber)?.pvpId,
    }))
    .filter((entry): entry is { round: number; pvpId: string } => typeof entry.pvpId === 'string' && !!entry.pvpId);
  const rankingTeamResults: any[] = ranking?.teamResults || [];
  const rankingFinalized = !!ranking?.finalizedAt && rankingTeamResults.length > 0;
  const rankingPoints = (teamId: string) =>
    rankingTeamResults.find((teamResult) => teamResult.teamId === teamId)?.totalPoints ?? 0;
  const rankingWinnerId = rankingFinalized ? ranking.winningTeamId || 'DRAW' : null;
  const rankingWinnerName = rankingWinnerId && rankingWinnerId !== 'DRAW'
    ? rankingTeamResults.find((teamResult) => teamResult.teamId === rankingWinnerId)?.teamName
      || teamViews.find((team) => team.id === rankingWinnerId)?.name
      || 'Đội thắng'
    : null;

  return (
    <>
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Chi tiết phòng ${room.code}`}
        className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-800 bg-slate-900/95 backdrop-blur px-6 sm:px-8 py-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xl font-black text-amber-400">Phòng {room.code}</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                Host: {room.hostDisplayName}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>
                Hoàn tất:{' '}
                {summary?.finishedAt ? new Date(summary.finishedAt).toLocaleString('vi-VN') : 'Không rõ'}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onEditRanking && (
              <button
                onClick={onEditRanking}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-300 transition-colors hover:bg-amber-500/20"
                title="Thêm/sửa xếp hạng"
              >
                <Trophy className="w-3.5 h-3.5" />
                Xếp hạng
              </button>
            )}
            <button
              onClick={() => setShowRecap(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/30 bg-purple-500/10 px-3 py-1.5 text-xs font-bold text-purple-200 transition-colors hover:bg-purple-500/20"
              title="Tạo ảnh recap trận"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Recap
            </button>
            <button
              onClick={onClose}
              aria-label="Đóng chi tiết phòng"
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {room.posterUrl && (
          <div className="relative h-40 sm:h-52 overflow-hidden bg-slate-950">
            <img
              src={room.posterUrl}
              alt={`Poster phòng ${room.code}`}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-slate-900/10 via-slate-900/40 to-slate-900" />
          </div>
        )}

        {/* Team Matchup Overview */}
        <div className="p-6 sm:p-8 space-y-6">
        <div className={`grid grid-cols-1 gap-3 ${manyTeams ? "sm:grid-cols-2" : "md:grid-cols-2"}`}>
          {teamViews.map((view) => {
            const team = view.team;
            const { palette } = view;
            const isWinner = effectiveWinner === view.id;
            return (
              <div
                key={view.id}
                className={`${manyTeams ? "p-3" : "p-4"} rounded-xl border ${manyTeams ? "space-y-2" : "space-y-3"} transition-all ${isWinner ? `${palette.bg} ${palette.borderStrong} ring-2 ring-white/20` : palette.panel}`}
              >
                <div className={`flex ${manyTeams ? "flex-wrap" : "items-center"} items-center justify-between gap-1.5`}>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h3 className={`font-bold ${palette.textStrong} ${manyTeams ? "text-sm break-words" : "text-base"}`}>{view.name}</h3>
                    {isWinner && (
                      <span className={`px-2 py-0.5 rounded-full ${palette.solid} text-[10px] font-black flex items-center gap-1 shadow-md`}>
                        <Trophy className="w-3 h-3" /> ĐỘI THẮNG
                      </span>
                    )}
                  </div>
                  <span className={`${manyTeams ? "text-[10px]" : "text-xs"} whitespace-nowrap font-mono font-bold ${palette.text} ${palette.bgSoft} px-2 py-0.5 rounded-md border ${palette.border}`}>
                    Tổng: {team?.totalScore ?? 0} MMR
                  </span>
                </div>
                <div className="space-y-1.5">
                  {(team?.players || []).map((p: any) => (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/60 border border-slate-800/80 text-xs`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <PlayerAvatar displayName={p.displayName} avatarUrl={p.avatarUrl} cosmetics={p.cosmetics} className="w-6 h-6 shrink-0 rounded-full" />
                        <PlayerName displayName={p.displayName} cosmetics={p.cosmetics} className={`min-w-0 font-medium text-white ${manyTeams ? "truncate max-w-[110px]" : ""}`} />
                        {p.isCaptain && (
                          <span className="text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/20 px-1 rounded">
                            Captain
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-right font-mono text-slate-400 font-bold tabular-nums">
                          {p.score} MMR
                        </span>
                        <RoomPlayerInfoButton player={p} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Ranking summary — chi tiết mở trong modal riêng để không kéo dài trang */}
        {ranking && rankingMatches.length > 0 && (
          <div className="p-4 rounded-xl bg-slate-950/60 border border-indigo-500/20">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5" /> Kết quả xếp hạng ({rankingLockedCount}/3 trận đã khóa)
                </h4>
                {rankingFinalized ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    {[...teamViews]
                      .sort((a, b) => rankingPoints(a.id) - rankingPoints(b.id))
                      .map((team) => (
                        <span key={team.id} className="inline-flex items-center gap-1">
                          <span className={`font-black ${team.palette.text}`}>{team.name}</span>
                          <span className="font-mono font-black text-white tabular-nums">
                            {rankingPoints(team.id)}
                          </span>
                        </span>
                      ))}
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        rankingWinnerId === 'DRAW'
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                          : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                      }`}
                    >
                      {rankingWinnerId === 'DRAW' ? 'Series hòa' : `${rankingWinnerName} thắng series`}
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Series chưa chốt — khóa đủ 3 trận để cập nhật kết quả thắng/thua.
                  </p>
                )}
              </div>
              <button
                onClick={() => setShowRankingDetail(true)}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-indigo-200 text-xs font-bold hover:bg-indigo-500/20 transition-colors"
              >
                Xem chi tiết xếp hạng
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {roundPvpEntries.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-indigo-500/10 pt-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  Round statistics:
                </span>
                {roundPvpEntries.map(({ round: roundNumber, pvpId }) => (
                  <a
                    key={roundNumber}
                    href={`/rounds/${encodeURIComponent(pvpId)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-bold text-sky-200 transition-colors hover:bg-sky-500/20"
                  >
                    Đợt {roundNumber}
                    <ChevronRight className="h-3 w-3" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Clan Results if any */}
        {clanRounds.length > 0 && (
          <div className="space-y-3 p-4 rounded-xl bg-slate-950/60 border border-slate-800">
            <h4 className="text-xs font-bold uppercase tracking-wider text-purple-400">Tộc / Hệ đã chọn ({clanRounds.length} đợt)</h4>
            <div className="space-y-3">
              {clanRounds.map((round) => (
                <div key={round.round} className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
                  <span className="text-[11px] font-bold text-purple-400">Đợt {round.round} (Áp dụng cho tất cả các đội):</span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {round.entries.map((entry) => (
                      <div key={entry.id} className="p-2 rounded bg-slate-950/80 border border-slate-800 flex items-center gap-2">
                        <img src={entry.clan?.image} alt={entry.clan?.name} className="w-8 h-8 object-contain flex-shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{entry.clan?.name || entry.id}</p>
                          <p className="text-[10px] text-slate-400 truncate">{entry.clan?.description}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Team Bets if any */}
        {(bets.length > 0 || room.betsLocked) && (
          <div className="space-y-3 p-4 rounded-xl bg-slate-950/60 border border-amber-500/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" /> Kèo đội ({bets.length} lượt)
              </h4>
              {room.betsLocked ? (
                <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Đã chốt
                  {room.betsLockedAt
                    ? ` · ${new Date(room.betsLockedAt).toLocaleTimeString('vi-VN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : ''}
                </span>
              ) : (
                <span className="text-[10px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
                  Chưa chốt
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              {describeBetRules(betSettlement)}
              {betSettlement.rulesSource === 'LEGACY' && (
                <span className="ml-1 text-amber-300/80">· trận này dùng luật kèo cũ</span>
              )}
            </p>
            <BetDetailList
              bets={bets}
              teams={teamViews}
              settlement={betSettlement}
            />
          </div>
        )}

        {/* All participants in room */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Tất cả người chơi trong phòng ({room.allPlayers?.length || 0})
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(room.allPlayers || []).map((p: any) => (
              <div
                key={p.id}
                className="p-2 rounded-lg bg-slate-950/40 border border-slate-800/80 flex items-center gap-2 text-xs"
              >
                <PlayerAvatar displayName={p.displayName} avatarUrl={p.avatarUrl} className="w-6 h-6 rounded-md" />
                <span className="min-w-0 flex-1 truncate text-slate-300"><PlayerName displayName={p.displayName} cosmetics={p.cosmetics} className="text-slate-300" /></span>
                <span className="ml-auto flex shrink-0 items-center gap-1">
                  <span className="text-right font-mono text-[10px] tabular-nums text-slate-500">
                    {p.score}
                  </span>
                  <RoomPlayerInfoButton player={p} />
                </span>
              </div>
            ))}
          </div>
        </div>
        </div>
      </div>
    </div>

    {showRankingDetail && (
      <RankingDetailModal
        roomCode={room.code}
        ranking={ranking}
        teamColors={Object.fromEntries(teamViews.map((team) => [team.id, team.color]))}
        onClose={() => setShowRankingDetail(false)}
      />
    )}
    {showRecap && <RecapModal room={room} onClose={() => setShowRecap(false)} />}
    </>
  );
};
