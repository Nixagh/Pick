import React, { useEffect, useRef, useState } from 'react';
import { History as HistoryIcon, Clock, ArrowRight, Loader2, Sparkles, Scale, RefreshCw, Trophy, Lock, TrendingUp, AlertTriangle } from 'lucide-react';
import { RoomDetailModal } from '../components/RoomDetailModal';
import { Pagination } from '../components/Pagination';
import { notify } from '../store/useToastStore';

export const HistoryView: React.FC = () => {
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRoom, setSelectedRoom] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const pageSize = 8;
  const historyRequestRef = useRef(0);
  const detailRequestRef = useRef(0);

  const fetchHistory = async (page = currentPage) => {
    const requestId = ++historyRequestRef.current;
    setLoading(true);
    setError(null);
    try {
      const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
      const res = await fetch(`${serverUrl}/api/rooms/history?page=${page}&limit=${pageSize}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Không thể tải lịch sử trận đấu');
      }
      const data = await res.json();
      if (requestId !== historyRequestRef.current) return;

      const total = data.total ?? (data.rooms?.length || 0);
      const totalPages = Math.max(1, data.totalPages ?? Math.ceil(total / pageSize));
      setHistory(data.rooms || []);
      setTotalItems(total);

      // Trang hiện tại có thể vượt quá tổng số trang nếu dữ liệu vừa bị xóa
      if (page > totalPages) {
        setCurrentPage(totalPages);
      }
    } catch (err) {
      if (requestId !== historyRequestRef.current) return;
      setError(err instanceof Error ? err.message : 'Không thể tải lịch sử trận đấu');
    } finally {
      if (requestId === historyRequestRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory(currentPage);
  }, [currentPage]);

  const handleRoomClick = async (roomId: string) => {
    const requestId = ++detailRequestRef.current;
    setDetailLoading(true);
    try {
      const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
      const res = await fetch(`${serverUrl}/api/rooms/history/${roomId}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Không thể tải chi tiết trận đấu');
      }
      const data = await res.json();
      if (requestId !== detailRequestRef.current) return;
      if (!data.room) throw new Error('Không tìm thấy dữ liệu trận đấu');
      setSelectedRoom(data.room);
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
            Xem lại kết quả chia đội, thành viên tham gia và lựa chọn Tộc/Hệ (Sắp xếp mới nhất)
          </p>
        </div>

        <button
          onClick={() => fetchHistory(currentPage)}
          disabled={loading}
          className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors flex items-center gap-2 text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Làm mới</span>
        </button>
      </div>

      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center text-slate-400 space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-brand-400" />
          <span className="text-sm">Đang tải lịch sử trận đấu...</span>
        </div>
      ) : error ? (
        <div className="py-16 text-center border-2 border-dashed border-rose-500/30 bg-rose-500/5 rounded-2xl p-8 space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full bg-rose-500/10 text-rose-400 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-white">Không thể tải lịch sử trận đấu</h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">{error}</p>
          <button
            onClick={() => fetchHistory(currentPage)}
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
          <h3 className="text-base font-bold text-white">Chưa có trận đấu nào được lưu</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Khi các phòng hoàn tất giai đoạn Ban/Pick, lịch sử trận đấu sẽ tự động lưu lại tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {history.map((room) => {
              const dateStr = room.finishedAt ? new Date(room.finishedAt).toLocaleString('vi-VN') : '';
              // Ưu tiên kết quả admin đặt; nếu chưa có thì lấy kết quả chốt series xếp hạng
              const effectiveWinner = room.winningTeamId
                || (room.ranking?.finalized ? room.ranking.winner || 'DRAW' : null);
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
                    <span className="text-[11px] text-slate-500 flex items-center gap-1 font-mono">
                      <Clock className="w-3 h-3" /> {dateStr}
                    </span>
                  </div>

                  {/* Team Matchup */}
                  <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-center justify-between text-sm">
                    <div className="flex items-center gap-1.5 min-w-0 max-w-[45%]">
                      <span className="font-bold text-blue-400 truncate">{room.team1Name}</span>
                      {effectiveWinner === 'team_1' && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 text-[10px] font-black border border-blue-500/30 flex items-center gap-0.5">
                          <Trophy className="w-2.5 h-2.5" /> THẮNG
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-slate-500 font-black px-2">
                      {effectiveWinner === 'DRAW' ? (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/30">
                          HÒA
                        </span>
                      ) : (
                        'VS'
                      )}
                    </span>
                    <div className="flex items-center justify-end gap-1.5 min-w-0 max-w-[45%] text-right">
                      {effectiveWinner === 'team_2' && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-black border border-rose-500/30 flex items-center gap-0.5">
                          <Trophy className="w-2.5 h-2.5" /> THẮNG
                        </span>
                      )}
                      <span className="font-bold text-rose-400 truncate">{room.team2Name}</span>
                    </div>
                  </div>

                  {/* Stats row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="flex items-center gap-1 font-mono">
                        <Scale className="w-3.5 h-3.5 text-slate-400" />
                        <span>Diff: <strong className="text-white">{room.scoreDiff}</strong></span>
                      </span>
                      {room.ranking?.finalized && room.ranking.team1Points != null && room.ranking.team2Points != null && (
                        <span className="flex items-center gap-1 text-indigo-300">
                          <Trophy className="w-3.5 h-3.5" />
                          <span>
                            Tổng điểm hạng:{' '}
                            <strong className="text-white">{room.ranking.team1Points}</strong>
                            {' – '}
                            <strong className="text-white">{room.ranking.team2Points}</strong>
                          </span>
                        </span>
                      )}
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
                    <span className="text-brand-400 group-hover:translate-x-1 transition-transform flex items-center gap-1 font-semibold text-[11px]">
                      Xem chi tiết <ArrowRight className="w-3.5 h-3.5" />
                    </span>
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
