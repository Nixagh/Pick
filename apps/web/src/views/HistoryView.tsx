import React, { useEffect, useRef, useState } from 'react';
import { History as HistoryIcon, Clock, ArrowRight, Loader2, Sparkles, Scale, RefreshCw, Trophy, Lock, TrendingUp, AlertTriangle } from 'lucide-react';
import { RoomDetailModal } from '../components/RoomDetailModal';
import { Pagination } from '../components/Pagination';
import { notify } from '../store/useToastStore';
import { getTeamPalette } from '../lib/teamUi';
import { queryCache, resolveEffectiveMatchResult } from '@banpick/shared';
import { useCachedQuery } from '../hooks/useCachedQuery';
import { CACHE_TTL, queryKeys } from '../lib/queryKeys';
import { useSeasons } from '../lib/seasonApi';

export const HistoryView: React.FC = () => {
  const [selectedRoom, setSelectedRoom] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [season, setSeason] = useState('current');
  const { seasons, activeKey } = useSeasons();
  const pageSize = 8;
  const detailRequestRef = useRef(0);

  const historyQuery = useCachedQuery<{
    rooms: any[];
    total: number;
    totalPages: number;
    season: { key: string; name: string } | null;
    seasonAll: boolean;
  }>({
    key: queryKeys.history(currentPage, season),
    ttlMs: CACHE_TTL.history,
    revalidateOnFocus: true,
    focusMinAgeMs: 60_000,
    fetcher: async () => {
      const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
      const res = await fetch(
        `${serverUrl}/api/rooms/history?page=${currentPage}&limit=${pageSize}&season=${encodeURIComponent(season)}`,
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Không thể tải lịch sử trận đấu');
      }
      const data = await res.json();
      const total = data.total ?? (data.rooms?.length || 0);
      return {
        rooms: Array.isArray(data.rooms) ? data.rooms : [],
        total,
        totalPages: Math.max(1, data.totalPages ?? Math.ceil(total / pageSize)),
        season: data.season || null,
        seasonAll: data.seasonAll === true,
      };
    },
  });

  const history = historyQuery.data?.rooms ?? [];
  const totalItems = historyQuery.data?.total ?? 0;
  const totalPages = historyQuery.data?.totalPages ?? 1;
  const seasonInfo = historyQuery.data?.season || null;
  const seasonAll = historyQuery.data?.seasonAll === true;
  const loading = historyQuery.loading;
  const error = historyQuery.error;

  useEffect(() => {
    setCurrentPage(1);
  }, [season]);

  useEffect(() => {
    if (historyQuery.data && currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, historyQuery.data, totalPages]);

  const handleRoomClick = async (roomId: string) => {
    const requestId = ++detailRequestRef.current;
    const key = queryKeys.historyDetail(roomId);
    const cached = queryCache.get<any>(key);
    if (cached) setSelectedRoom(cached.data);

    if (cached && queryCache.isFresh(key, CACHE_TTL.historyDetail)) {
      setDetailLoading(false);
      return;
    }
    setDetailLoading(!cached);

    try {
      const entry = await queryCache.fetch(key, async () => {
        const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
        const res = await fetch(`${serverUrl}/api/rooms/history/${roomId}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Không thể tải chi tiết trận đấu');
        }
        const data = await res.json();
        if (!data.room) throw new Error('Không tìm thấy dữ liệu trận đấu');
        return data.room;
      });
      if (requestId !== detailRequestRef.current) return;
      setSelectedRoom(entry.data);
    } catch (err) {
      if (requestId !== detailRequestRef.current) return;
      notify.error(err instanceof Error ? err.message : 'Không thể tải chi tiết trận đấu');
    } finally {
      if (requestId === detailRequestRef.current) setDetailLoading(false);
    }
  };

  // /history?room=CODE mở thẳng chi tiết một trận (link từ bảng xếp hạng, cheat sheet, tài khoản)
  useEffect(() => {
    const openFromUrl = () => {
      const code = new URLSearchParams(window.location.search).get('room');
      if (code) void handleRoomClick(code.trim().toUpperCase());
    };
    openFromUrl();
    window.addEventListener('popstate', openFromUrl);
    return () => window.removeEventListener('popstate', openFromUrl);
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-500/10 border border-brand-500/20 text-brand-400 text-xs font-bold mb-2">
            <HistoryIcon className="w-3.5 h-3.5" />
            <span>LỊCH SỬ TRẬN ĐẤU BAN/PICK</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-white">Các Trận Đã Hoàn Tất</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            {seasonAll ? 'Toàn thời gian · ' : seasonInfo ? `${seasonInfo.name} · ` : ''}
            Xem lại kết quả chia đội, thành viên tham gia và lựa chọn Tộc/Hệ (Sắp xếp mới nhất)
          </p>
        </div>

        <div className="flex shrink-0 items-end gap-2">
          <label className="flex flex-col gap-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Mùa
            <select
              value={season}
              onChange={(event) => setSeason(event.target.value)}
              aria-label="Chọn mùa xem lịch sử trận"
              className="min-w-[150px] rounded-xl border border-slate-700 bg-slate-950/70 px-2.5 py-2 text-[11px] font-bold normal-case tracking-normal text-slate-200 focus:border-brand-500 focus:outline-none"
            >
              <option value="current">
                Mùa hiện tại{activeKey ? ` · ${activeKey}` : ''}
              </option>
              {seasons
                .filter((item) => item.endedAt !== undefined || item.key !== activeKey)
                .map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.name}
                  </option>
                ))}
              <option value="all">Toàn thời gian</option>
            </select>
          </label>
          <button
            onClick={() => void historyQuery.refresh(true)}
            disabled={loading || historyQuery.refreshing}
            aria-label="Làm mới lịch sử trận đấu"
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors flex items-center gap-2 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw
              className={`w-4 h-4 ${
                loading || historyQuery.refreshing ? 'animate-spin' : ''
              }`}
            />
            <span className="hidden sm:inline">Làm mới</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center text-slate-400 space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-brand-400" />
          <span className="text-sm">Đang tải lịch sử trận đấu...</span>
        </div>
      ) : error && history.length === 0 ? (
        <div className="py-16 text-center border-2 border-dashed border-rose-500/30 bg-rose-500/5 rounded-2xl p-8 space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full bg-rose-500/10 text-rose-400 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-white">Không thể tải lịch sử trận đấu</h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">{error}</p>
          <button
            onClick={() => void historyQuery.refresh(true)}
            className="mt-2 inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Thử lại
          </button>
        </div>
      ) : history.length === 0 ? (
        <div className="py-16 text-center border-2 border-dashed border-slate-800 rounded-2xl p-8 space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full bg-slate-800/80 text-slate-500 flex items-center justify-center">
            <HistoryIcon className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-white">
            {seasonAll ? 'Chưa có trận đấu nào được lưu' : 'Chưa có trận đấu nào trong mùa này'}
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {seasonAll
              ? 'Khi các phòng hoàn tất giai đoạn Ban/Pick, lịch sử trận đấu sẽ tự động lưu lại tại đây.'
              : 'Chọn "Toàn thời gian" để xem các trận của những mùa khác.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {history.map((room) => {
              const dateStr = room.finishedAt ? new Date(room.finishedAt).toLocaleString('vi-VN') : '';
              // Ranking đã chốt là nguồn chuẩn; legacy chỉ fallback khi chưa có ranking.
              const effectiveResult = resolveEffectiveMatchResult({
                ranking: room.ranking,
                winningTeamId: room.winningTeamId,
              });
              const effectiveWinner =
                effectiveResult.state === 'WINNER'
                  ? effectiveResult.teamId
                  : effectiveResult.state === 'DRAW'
                    ? 'DRAW'
                    : null;
              const entryTeams = [...(room.teams || [])]
                .sort((a: any, b: any) => (a.teamIndex || 0) - (b.teamIndex || 0))
                .map((team: any, index: number) => ({
                  id: team.id || `team_${index + 1}`,
                  name: team.name || `Đội ${index + 1}`,
                  palette: getTeamPalette(team.color),
                }));
              const rankingPoints: any[] = room.ranking?.teamPoints
                || (room.ranking?.team1Points != null && room.ranking?.team2Points != null
                  ? [
                      { teamId: 'team_1', teamName: entryTeams[0]?.name || 'Đội 1', totalPoints: room.ranking.team1Points },
                      { teamId: 'team_2', teamName: entryTeams[1]?.name || 'Đội 2', totalPoints: room.ranking.team2Points },
                    ]
                  : []);
              const hasKnownWinner = effectiveWinner
                && effectiveWinner !== 'DRAW'
                && entryTeams.some((team) => team.id === effectiveWinner);
              const teamGridColumns = entryTeams.length === 2
                ? 'grid-cols-2'
                : entryTeams.length === 3
                  ? 'grid-cols-3'
                  : entryTeams.length === 4
                    ? 'grid-cols-2'
                    : entryTeams.length >= 8
                      ? 'grid-cols-2 sm:grid-cols-4'
                      : null;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => handleRoomClick(room.id)}
                  className="group w-full text-left cursor-pointer p-5 rounded-2xl bg-slate-900/90 border border-slate-800 hover:border-brand-500/50 hover:bg-slate-850 hover:shadow-xl hover:shadow-brand-500/10 focus-visible:outline-none focus-visible:border-brand-500/60 focus-visible:ring-2 focus-visible:ring-brand-500/30 transition-all space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-base text-amber-400">
                        Phòng {room.code}
                      </span>
                      <span className="text-[11px] text-slate-400">Host: {room.hostDisplayName}</span>
                    </div>
                    <span className="text-[11px] text-slate-500 flex items-center gap-2 font-mono">
                      {room.posterThumbUrl && (
                        <img
                          src={room.posterThumbUrl}
                          alt={`Poster phòng ${room.code}`}
                          className="h-7 w-12 rounded-md border border-slate-700 object-cover"
                        />
                      )}
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {dateStr}
                      </span>
                    </span>
                  </div>

                  {/* Team Matchup */}
                  <div
                    className={`p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 text-sm ${
                      teamGridColumns
                        ? `grid ${teamGridColumns} items-stretch gap-2`
                        : 'flex flex-wrap items-center gap-2'
                    }`}
                  >
                    {entryTeams.map((team) => {
                      const isLosing = !!hasKnownWinner && effectiveWinner !== team.id;
                      const isWinner = effectiveWinner === team.id;
                      const chipClass = isLosing
                        ? 'border-slate-700/90 bg-slate-800/60 text-slate-400'
                        : team.palette.chip;
                      return (
                        <span
                          key={team.id}
                          className={`inline-flex min-w-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-bold ${chipClass} ${
                            teamGridColumns ? 'w-full justify-center' : ''
                          } ${isWinner ? 'ring-1 ring-white/25' : ''}`}
                        >
                          <span className={`h-2 w-2 shrink-0 rounded-full ${isLosing ? 'bg-slate-500' : team.palette.solid}`} />
                          <span className={`min-w-0 truncate ${teamGridColumns ? 'flex-1 text-center' : 'max-w-[140px]'}`}>{team.name}</span>
                          {effectiveWinner && (
                            <span
                              className={`flex shrink-0 items-center gap-0.5 text-[10px] font-black ${
                                effectiveWinner === 'DRAW'
                                  ? 'text-amber-300'
                                  : isWinner
                                    ? 'text-emerald-300'
                                    : isLosing
                                      ? 'text-slate-500'
                                      : 'text-slate-400'
                              }`}
                            >
                              {effectiveWinner === 'DRAW' ? (
                                'HÒA'
                              ) : isWinner ? (
                                <><Trophy className="h-2.5 w-2.5" /> THẮNG</>
                              ) : (
                                'THUA'
                              )}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>

                  {/* Stats row */}
                  <div className="space-y-2 pt-1 text-xs text-slate-400">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className="flex items-center gap-1 font-mono">
                        <Scale className="w-3.5 h-3.5 text-slate-400" />
                        <span>Diff: <strong className="text-white">{room.scoreDiff}</strong></span>
                      </span>
                      {!room.ranking?.finalized && room.ranking?.lockedMatches > 0 && (
                        <span className="flex items-center gap-1 text-indigo-300/80">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Đã khóa {room.ranking.lockedMatches}/3 trận hạng</span>
                        </span>
                      )}
                      {room.clanResults?.length > 0 && (
                        <span className="flex items-center gap-1 text-purple-400">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Có Clan</span>
                        </span>
                      )}
                      {(room.betCount > 0 || room.betsLocked) && (
                        <span className={`flex items-center gap-1 ${room.betsLocked ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {room.betsLocked ? <Lock className="w-3.5 h-3.5" /> : <TrendingUp className="w-3.5 h-3.5" />}
                          <span>
                            {room.betCount} kèo{room.betsLocked ? ' · đã chốt' : ''}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-end justify-between gap-2">
                      {room.ranking?.finalized && rankingPoints.length > 0 ? (
                        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-indigo-500/15 bg-indigo-500/5 px-2.5 py-2">
                          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-indigo-300">
                            <Trophy className="h-3.5 w-3.5" />
                            Tổng điểm hạng
                          </span>
                          {rankingPoints.map((team) => {
                            const palette = entryTeams.find((entry) => entry.id === team.teamId)?.palette;
                            return (
                              <span
                                key={team.teamId}
                                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] ${palette?.chip || 'border-slate-700 bg-slate-800 text-slate-200'}`}
                              >
                                <span className="max-w-[100px] truncate">{team.teamName}</span>
                                <strong className="font-mono tabular-nums text-white">{team.totalPoints}</strong>
                              </span>
                            );
                          })}
                        </div>
                      ) : <span />}
                      <span className="ml-auto text-brand-400 group-hover:translate-x-1 transition-transform flex items-center gap-1 font-semibold text-[11px]">
                        Xem chi tiết <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Pagination */}
          <Pagination
            currentPage={currentPage}
            totalItems={totalItems}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
          />
        </div>
      )}

      {detailLoading && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="flex items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900 px-5 py-4 text-sm font-semibold text-slate-200 shadow-2xl">
            <Loader2 className="h-5 w-5 animate-spin text-brand-400" />
            Đang tải chi tiết trận đấu...
          </div>
        </div>
      )}

      {selectedRoom && (
        <RoomDetailModal room={selectedRoom} onClose={() => setSelectedRoom(null)} />
      )}
    </div>
  );
};
