import React, { useState } from 'react';
import { X, Trophy, Clock, Lock, TrendingUp, ChevronRight } from 'lucide-react';
import { PlayerAvatar } from './PlayerAvatar';
import { BetDetailList } from './BetDetailList';
import { RankingDetailModal } from './RankingDetailModal';
import { useClans } from '../hooks/useClans';
import { useModalA11y } from '../hooks/useModalA11y';


interface RoomDetailModalProps {
  room: any;
  onClose: () => void;
  onEditRanking?: () => void;
}

export const RoomDetailModal: React.FC<RoomDetailModalProps> = ({ room, onClose, onEditRanking }) => {
  const { clans: defaultClans } = useClans();
  const [showRankingDetail, setShowRankingDetail] = useState(false);
  const containerRef = useModalA11y<HTMLDivElement>(onClose);
  if (!room) return null;

  const summary = room.matchSummary;
  const teams = room.teams ? (Array.isArray(room.teams) ? room.teams : Object.values(room.teams)) : [];
  const team1 = teams.find((t: any) => t.teamIndex === 1);
  const team2 = teams.find((t: any) => t.teamIndex === 2);
  const clanResults = summary?.clanResults || [];
  const bets: any[] = room.bets || [];
  const ranking = summary?.ranking;
  // Kết quả series (sau 3 trận xếp hạng) hiển thị ở lịch sử khi admin chưa đặt kết quả
  const effectiveWinner = summary?.winningTeamId
    || (ranking?.finalizedAt ? ranking.winningTeamId || 'DRAW' : null);

  const rankingMatches: any[] = ranking?.matches || [];
  const rankingLockedCount = rankingMatches.filter((match) => match.status === 'LOCKED').length;
  const rankingTeamResults: any[] = ranking?.teamResults || [];
  const rankingFinalized = !!ranking?.finalizedAt && rankingTeamResults.length > 0;
  const rankingPoints = (teamId: string) =>
    rankingTeamResults.find((teamResult) => teamResult.teamId === teamId)?.totalPoints ?? 0;
  const rankingWinnerId = rankingFinalized ? ranking.winningTeamId || 'DRAW' : null;
  const rankingWinnerName = rankingWinnerId && rankingWinnerId !== 'DRAW'
    ? rankingTeamResults.find((teamResult) => teamResult.teamId === rankingWinnerId)?.teamName
      || (rankingWinnerId === 'team_1' ? team1?.name : team2?.name)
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
              onClick={onClose}
              aria-label="Đóng chi tiết phòng"
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Team Matchup Overview */}
        <div className="p-6 sm:p-8 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Team 1 */}
          <div className={`p-4 rounded-xl border space-y-3 transition-all ${
            effectiveWinner === 'team_1'
              ? 'bg-blue-950/50 border-blue-400 ring-2 ring-blue-500/30'
              : 'bg-blue-950/20 border-blue-500/20'
          }`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-blue-400 text-base">{team1?.name || 'Team 1'}</h3>
                {effectiveWinner === 'team_1' && (
                  <span className="px-2 py-0.5 rounded-full bg-blue-500 text-slate-950 text-[10px] font-black flex items-center gap-1 shadow-md">
                    <Trophy className="w-3 h-3" /> ĐỘI THẮNG
                  </span>
                )}
              </div>
              <span className="text-xs font-mono font-bold text-blue-300 bg-blue-950 px-2 py-0.5 rounded-md border border-blue-500/30">
                Tổng: {team1?.totalScore ?? 0} MMR
              </span>
            </div>
            <div className="space-y-1.5">
              {(team1?.players || []).map((p: any) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-900/60 border border-slate-800/80 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <PlayerAvatar displayName={p.displayName} avatarUrl={p.avatarUrl} className="w-6 h-6 rounded-md" />
                    <span className="text-white font-medium">{p.displayName}</span>
                    {p.isCaptain && (
                      <span className="text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/20 px-1 rounded">
                        Captain
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-slate-400 font-bold">{p.score} MMR</span>
                </div>
              ))}
            </div>
          </div>

          {/* Team 2 */}
          <div className={`p-4 rounded-xl border space-y-3 transition-all ${
            effectiveWinner === 'team_2'
              ? 'bg-rose-950/50 border-rose-400 ring-2 ring-rose-500/30'
              : 'bg-rose-950/20 border-rose-500/20'
          }`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-rose-400 text-base">{team2?.name || 'Team 2'}</h3>
                {effectiveWinner === 'team_2' && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-500 text-slate-950 text-[10px] font-black flex items-center gap-1 shadow-md">
                    <Trophy className="w-3 h-3" /> ĐỘI THẮNG
                  </span>
                )}
              </div>
              <span className="text-xs font-mono font-bold text-rose-300 bg-rose-950 px-2 py-0.5 rounded-md border border-rose-500/30">
                Tổng: {team2?.totalScore ?? 0} MMR
              </span>
            </div>
            <div className="space-y-1.5">
              {(team2?.players || []).map((p: any) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-900/60 border border-slate-800/80 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <PlayerAvatar displayName={p.displayName} avatarUrl={p.avatarUrl} className="w-6 h-6 rounded-md" />
                    <span className="text-white font-medium">{p.displayName}</span>
                    {p.isCaptain && (
                      <span className="text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/20 px-1 rounded">
                        Captain
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-slate-400 font-bold">{p.score} MMR</span>
                </div>
              ))}
            </div>
          </div>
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
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className="font-black text-blue-300">{team1?.name || 'Team 1'}</span>
                    <span className="font-mono font-black text-white tabular-nums">{rankingPoints('team_1')}</span>
                    <span className="text-slate-500">–</span>
                    <span className="font-mono font-black text-white tabular-nums">{rankingPoints('team_2')}</span>
                    <span className="font-black text-rose-300">{team2?.name || 'Team 2'}</span>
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
          </div>
        )}

        {/* Clan Results if any */}
        {clanResults.length > 0 && (
          <div className="space-y-3 p-4 rounded-xl bg-slate-950/60 border border-slate-800">
            <h4 className="text-xs font-bold uppercase tracking-wider text-purple-400">Tộc / Hệ đã chọn ({clanResults.length} đợt)</h4>
            <div className="space-y-3">
              {clanResults.map((cr: any, i: number) => {
                const clanIds: string[] = cr.clanIds || [cr.team1ClanId, cr.team2ClanId].filter(Boolean);
                const matchedClans = clanIds
                  .map((id) => defaultClans.find((c) => c.id === id))
                  .filter(Boolean);

                return (
                  <div key={i} className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
                    <span className="text-[11px] font-bold text-purple-400">Đợt {cr.rollNumber || i + 1} (Áp dụng cho cả 2 đội):</span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {matchedClans.map((clan: any, cIdx: number) => (
                        <div key={cIdx} className="p-2 rounded bg-slate-950/80 border border-slate-800 flex items-center gap-2">
                          <img src={clan?.image} alt={clan?.name} className="w-8 h-8 object-contain flex-shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{clan?.name || clanIds[cIdx]}</p>
                            <p className="text-[10px] text-slate-400 truncate">{clan?.description}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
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
            <BetDetailList
              bets={bets}
              team1Name={team1?.name || 'Đội 1'}
              team2Name={team2?.name || 'Đội 2'}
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
                <span className="text-slate-300 truncate">{p.displayName}</span>
                <span className="ml-auto font-mono text-[10px] text-slate-500">{p.score}</span>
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
        onClose={() => setShowRankingDetail(false)}
      />
    )}
    </>
  );
};
