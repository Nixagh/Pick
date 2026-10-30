import React, { useEffect, useState } from 'react';
import { Eye, Plus, RefreshCw, Sparkles, Trash2, Trophy } from 'lucide-react';
import { Pagination } from '../../components/Pagination';
import { RoomDetailModal } from '../../components/RoomDetailModal';
import { AdminRankingEditorModal } from '../../components/AdminRankingEditorModal';
import { AdminOfflineMatchWizard } from '../../components/AdminOfflineMatchWizard';
import { notify } from '../../store/useToastStore';
import { confirmAction } from '../../store/useConfirmStore';
import { adminFetch } from '../../lib/adminApi';
import { buildTeamViews, getTeamPalette } from '../../lib/teamUi';
import { queryCache, resolveEffectiveMatchResult } from '@banpick/shared';
import {
  CACHE_TTL,
  invalidateAdminHistoryQueries,
  queryKeys,
} from '../../lib/queryKeys';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
const PAGE_SIZE = 10;

interface RankingTeamPoints {
  teamId: string;
  teamName: string;
  totalPoints: number;
}

interface RankingSummary {
  finalized: boolean;
  winner: string | null;
  lockedMatches: number;
  teamPoints: RankingTeamPoints[];
}

/** Tóm tắt ranking để render read-only; kết quả lấy từ ranking hoặc legacy fallback. */
const roomIdOf = (room: any): string => room.id ?? room._id ?? room.code;

const toRankingSummary = (ranking: any): RankingSummary => {
  const teamResults: any[] = Array.isArray(ranking?.teamResults) ? ranking.teamResults : [];
  const teamPoints: RankingTeamPoints[] = Array.isArray(ranking?.teamPoints)
    ? ranking.teamPoints
    : teamResults.map((team) => ({
        teamId: team.teamId,
        teamName: team.teamName,
        totalPoints: team.totalPoints,
      }));
  return {
    finalized: !!ranking?.finalizedAt,
    winner: ranking?.winningTeamId || null,
    lockedMatches: Array.isArray(ranking?.matches)
      ? ranking.matches.filter((match: any) => match.status === 'LOCKED').length
      : 0,
    teamPoints,
  };
};

const matchesRoom = (room: any, roomId: string): boolean =>
  room?.id === roomId || room?._id === roomId || room?.code === roomId;

export const AdminHistoryTab: React.FC<{ onTotalChange?: (total: number) => void }> = ({
  onTotalChange,
}) => {
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [totalHistory, setTotalHistory] = useState(0);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [selectedRoom, setSelectedRoom] = useState<any | null>(null);
  const [rankingEditorRoom, setRankingEditorRoom] = useState<any | null>(null);
  const [loadingRankingRoomId, setLoadingRankingRoomId] = useState<string | null>(null);
  const [deletingRoomId, setDeletingRoomId] = useState<string | null>(null);
  const [showOfflineWizard, setShowOfflineWizard] = useState(false);

  const fetchHistory = async (targetPage = page, force = false) => {
    const key = queryKeys.adminHistory(targetPage);
    const cached = queryCache.get<{ rooms: any[]; total: number }>(key);
    if (cached) {
      setHistoryList(cached.data.rooms);
      setTotalHistory(cached.data.total);
      onTotalChange?.(cached.data.total);
      setLoading(false);
      if (!force && queryCache.isFresh(key, CACHE_TTL.adminList)) return;
    } else {
      setLoading(true);
    }
    try {
      const entry = await queryCache.fetch(key, async () => {
        const res = await fetch(
          `${serverUrl}/api/rooms/history?page=${targetPage}&limit=${PAGE_SIZE}`,
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Không thể tải lịch sử trận đấu');
        }
        const data = await res.json();
        const rooms = Array.isArray(data.rooms) ? data.rooms : [];
        return { rooms, total: data.total ?? rooms.length };
      });
      setHistoryList(entry.data.rooms);
      setTotalHistory(entry.data.total);
      onTotalChange?.(entry.data.total);
    } catch (err) {
      console.error('Failed to fetch history:', err);
      notify.error(err instanceof Error ? err.message : 'Không thể tải lịch sử trận đấu');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const handleDelete = async (roomId: string) => {
    const confirmed = await confirmAction({
      title: 'Xóa trận đấu',
      message: 'Bạn có chắc chắn muốn xóa trận đấu này khỏi lịch sử?',
      confirmLabel: 'Xóa',
      tone: 'danger',
    });
    if (!confirmed) return;

    setDeletingRoomId(roomId);
    try {
      const res = await adminFetch(`${serverUrl}/api/rooms/history/${roomId}`, { method: 'DELETE' });

      if (res.ok) {
        invalidateAdminHistoryQueries();
        if (historyList.length === 1 && page > 1) {
          setPage((current) => current - 1);
        } else {
          setHistoryList((prev) => prev.filter((r) => !matchesRoom(r, roomId)));
          setTotalHistory((prev) => Math.max(0, prev - 1));
        }
      } else {
        const data = await res.json();
        notify.error(data.error || 'Lỗi khi xóa trận đấu');
      }
    } catch (err: any) {
      notify.error('Lỗi khi xóa: ' + err.message);
    } finally {
      setDeletingRoomId(null);
    }
  };

  const loadRoom = async (roomId: string, failureMessage: string) => {
    const res = await fetch(`${serverUrl}/api/rooms/history/${roomId}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data?.error || failureMessage);
    }
    return res.json();
  };

  const handleViewDetail = async (roomId: string) => {
    try {
      const data = await loadRoom(roomId, 'Không thể tải chi tiết trận đấu');
      if (!data.room) throw new Error('Không tìm thấy dữ liệu trận đấu');
      setSelectedRoom(data.room);
    } catch (err) {
      console.error('Failed to view detail:', err);
      notify.error(err instanceof Error ? err.message : 'Không thể tải chi tiết trận đấu');
    }
  };

  const handleEditRanking = async (roomId: string) => {
    setLoadingRankingRoomId(roomId);
    try {
      const data = await loadRoom(roomId, 'Không thể tải trận đấu');
      setRankingEditorRoom(data.room);
    } catch (err: any) {
      notify.error(err.message || 'Không thể mở chỉnh xếp hạng');
    } finally {
      setLoadingRankingRoomId(null);
    }
  };

  const handleRankingSaved = (roomId: string, ranking: any) => {
    invalidateAdminHistoryQueries();
    const rankingSummary = toRankingSummary(ranking);
    setHistoryList((previous: any[]) =>
      previous.map((room) =>
        matchesRoom(room, roomId) ? { ...room, ranking: rankingSummary } : room
      )
    );
    setSelectedRoom((previous: any) =>
      previous && matchesRoom(previous, roomId)
        ? { ...previous, matchSummary: { ...previous.matchSummary, ranking } }
        : previous
    );
    setRankingEditorRoom((previous: any) =>
      previous && matchesRoom(previous, roomId)
        ? { ...previous, matchSummary: { ...previous.matchSummary, ranking } }
        : previous
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-white">Quản lý các trận đấu đã lưu</h3>
          <p className="text-xs text-slate-400">
            Xem lại chi tiết hoặc xóa các phòng đấu (Sắp xếp mới nhất)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowOfflineWizard(true)}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-emerald-400 hover:from-amber-600 hover:to-emerald-500 text-xs text-slate-950 font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nhập trận offline</span>
          </button>
          <button
            onClick={() => fetchHistory(page, true)}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Tải lại</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-slate-400 text-xs">Đang tải lịch sử trận đấu...</div>
      ) : historyList.length === 0 ? (
        <div className="py-12 text-center text-slate-500 text-xs">Chưa có trận đấu nào được lưu</div>
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 border-b border-slate-800 text-slate-400 font-semibold uppercase">
                <tr>
                  <th className="py-3 px-4">Mã phòng</th>
                  <th className="py-3 px-4">Chủ phòng</th>
                  <th className="py-3 px-4">Kèo đấu</th>
                  <th className="py-3 px-4">Kết quả series</th>
                  <th className="py-3 px-4">Diff MMR</th>
                  <th className="py-3 px-4">Tộc / Hệ</th>
                  <th className="py-3 px-4">Xếp hạng</th>
                  <th className="py-3 px-4">Thời gian kết thúc (Mới nhất)</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {historyList.map((room) => {
                  const roomId = roomIdOf(room);
                  const isDeleting = deletingRoomId === roomId;
                  const teamViews = buildTeamViews(undefined, room.teams);
                  const effectiveResult = resolveEffectiveMatchResult({
                    ranking: room.ranking,
                    winningTeamId: room.winningTeamId,
                  });
                  const winnerTeamId =
                    effectiveResult.state === 'WINNER' ? effectiveResult.teamId : null;
                  const winnerTeam = winnerTeamId
                    ? teamViews.find((team) => team.id === winnerTeamId)
                    : null;
                  const winnerPalette = winnerTeam
                    ? getTeamPalette(winnerTeam.color)
                    : null;
                  return (
                    <tr key={roomId} className="hover:bg-slate-950/40">
                      <td className="py-3 px-4 font-mono font-bold text-amber-400 text-sm">{room.code}</td>
                      <td className="py-3 px-4 text-white font-medium">{room.hostDisplayName}</td>
                      <td className="py-3 px-4">
                        <div className="flex max-w-[220px] flex-wrap items-center gap-1">
                          {teamViews.map((team, index) => (
                            <React.Fragment key={team.id}>
                              {index > 0 && <span className="text-slate-600 font-bold text-[10px]">vs</span>}
                              <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-semibold ${team.palette.chip}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${team.palette.solid}`} />
                                {team.name}
                              </span>
                            </React.Fragment>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {effectiveResult.state === 'WINNER' && winnerTeam ? (
                          <span
                            title={
                              effectiveResult.source === 'legacy'
                                ? 'Kết quả cũ — trận chưa có xếp hạng chốt'
                                : 'Kết quả tự tính từ xếp hạng'
                            }
                            className={`inline-flex max-w-[160px] items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold ${
                              winnerPalette?.chip || 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                            }`}
                          >
                            <Trophy className="h-3 w-3 shrink-0" />
                            <span className="truncate">{winnerTeam.name}</span>
                            {effectiveResult.source === 'legacy' && (
                              <span className="text-[9px] font-normal opacity-75">(cũ)</span>
                            )}
                          </span>
                        ) : effectiveResult.state === 'DRAW' ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-950/80 px-2 py-1 text-[11px] font-bold text-amber-300">
                            Hòa
                            {effectiveResult.source === 'legacy' && (
                              <span className="text-[9px] font-normal opacity-75">(cũ)</span>
                            )}
                          </span>
                        ) : effectiveResult.state === 'PENDING' ? (
                          <span className="text-[11px] font-semibold text-indigo-300">Chưa chốt</span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-200">{room.scoreDiff}</td>
                      <td className="py-3 px-4">
                        {room.clanResults?.length > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-purple-400 bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 rounded-full font-semibold">
                            <Sparkles className="w-3 h-3" />
                            <span>{room.clanResults.length} lần roll</span>
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {room.ranking ? (
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-semibold border ${
                              room.ranking.finalized
                                ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20'
                                : 'text-indigo-300 bg-indigo-500/10 border-indigo-500/20'
                            }`}
                          >
                            <Trophy className="w-3 h-3" />
                            {room.ranking.lockedMatches}/3
                            {room.ranking.finalized ? ' · chốt' : ''}
                          </span>
                        ) : (
                          <span className="text-slate-500">Chưa có</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-400 font-mono">
                        {room.finishedAt ? new Date(room.finishedAt).toLocaleString('vi-VN') : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => handleViewDetail(roomId)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
                            title="Xem chi tiết"
                          >
                            <Eye className="w-3.5 h-3.5 text-sky-400" />
                          </button>
                          <button
                            onClick={() => handleEditRanking(roomId)}
                            disabled={loadingRankingRoomId === roomId}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-500/20 text-slate-400 hover:text-amber-300 transition-colors cursor-pointer disabled:opacity-50"
                            title="Thêm/sửa xếp hạng"
                          >
                            {loadingRankingRoomId === roomId ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trophy className="w-3.5 h-3.5 text-amber-400" />
                            )}
                          </button>
                          <button
                            onClick={() => handleDelete(roomId)}
                            disabled={isDeleting}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50"
                            title="Xóa trận đấu"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={page}
            totalItems={totalHistory}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
        </div>
      )}

      {selectedRoom && (
        <RoomDetailModal
          room={selectedRoom}
          onClose={() => setSelectedRoom(null)}
          onEditRanking={() => {
            setRankingEditorRoom(selectedRoom);
            setSelectedRoom(null);
          }}
        />
      )}

      {rankingEditorRoom && (
        <AdminRankingEditorModal
          room={rankingEditorRoom}
          onClose={() => setRankingEditorRoom(null)}
          onSaved={handleRankingSaved}
        />
      )}

      {showOfflineWizard && (
        <AdminOfflineMatchWizard
          onClose={() => setShowOfflineWizard(false)}
          onCreated={() => {
            invalidateAdminHistoryQueries();
            if (page === 1) {
              void fetchHistory(1);
            } else {
              setPage(1);
            }
          }}
        />
      )}
    </div>
  );
};
