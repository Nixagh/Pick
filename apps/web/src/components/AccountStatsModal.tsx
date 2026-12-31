import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, AlertTriangle, Trophy, Swords, Award, Users, ChevronLeft, ChevronRight } from 'lucide-react';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerName } from './PlayerName';
import { RoomCodeLink } from './RoomCodeLink';
import { BadgeCollection } from './BadgeCollection';
import { ProfilePlacementStats } from './ProfilePlacementStats';
import { ProfileFormHistoryModal } from './ProfileFormHistoryModal';
import {
  fetchAccountStats,
  fetchRivalBoard,
  type AccountStatsView,
  type RivalBoardPage,
} from '../lib/authApi';
import { useModalA11y } from '../hooks/useModalA11y';

interface AccountStatsModalProps {
  userId: string;
  onClose: () => void;
  /** 'current' (mặc định), 'all' hoặc key mùa — thống kê và các bảng con đi cùng mùa này. */
  season?: string;
}

const resultLabel: Record<string, string> = {
  WIN: 'Thắng',
  LOSS: 'Thua',
  DRAW: 'Hòa',
};

const resultClass: Record<string, string> = {
  WIN: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  LOSS: 'text-rose-300 bg-rose-500/10 border-rose-500/30',
  DRAW: 'text-amber-300 bg-amber-500/10 border-amber-500/30',
};

const formatDate = (timestamp: number): string => {
  if (!timestamp) return '—';
  return new Date(timestamp).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

export const AccountStatsModal: React.FC<AccountStatsModalProps> = ({
  userId,
  onClose,
  season = 'current',
}) => {
  const [detail, setDetail] = useState<AccountStatsView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'overview' | 'rivals'>('overview');
  const [showForm, setShowForm] = useState(false);
  const [rivals, setRivals] = useState<RivalBoardPage | null>(null);
  const [rivalLoading, setRivalLoading] = useState(false);
  const [rivalError, setRivalError] = useState('');
  const [rivalPage, setRivalPage] = useState(0);
  const [rivalSearch, setRivalSearch] = useState('');
  const [rivalDebounced, setRivalDebounced] = useState('');
  const [rivalOnly, setRivalOnly] = useState<'all' | 'met' | 'unmet'>('all');
  const containerRef = useModalA11y<HTMLDivElement>(onClose);

  const load = async (force = false) => {
    setLoading(true);
    setError('');
    try {
      setDetail(await fetchAccountStats(userId, 5, { force, season }));
    } catch (err: any) {
      setError(err.message || 'Không thể tải thống kê');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setTab('overview');
    setShowForm(false);
    setRivalPage(0);
    setRivalSearch('');
    setRivalDebounced('');
    setRivalOnly('all');
  }, [userId, season]);

  // Gõ tên không đợi từng ký tự gọi lại endpoint; đối đầu có thể vài trăm dòng.
  useEffect(() => {
    const id = window.setTimeout(() => {
      setRivalDebounced(rivalSearch.trim());
      setRivalPage(0);
    }, 250);
    return () => window.clearTimeout(id);
  }, [rivalSearch]);

  useEffect(() => {
    if (tab !== 'rivals') return;
    let alive = true;
    setRivalLoading(true);
    setRivalError('');
    fetchRivalBoard(userId, {
      page: rivalPage,
      pageSize: 20,
      search: rivalDebounced || undefined,
      only: rivalOnly === 'all' ? undefined : rivalOnly,
      season,
    })
      .then((next) => {
        if (alive) setRivals(next);
      })
      .catch((err: any) => {
        if (alive) setRivalError(err.message || 'Không thể tải danh sách đối đầu');
      })
      .finally(() => {
        if (alive) setRivalLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [tab, userId, rivalPage, rivalDebounced, rivalOnly, season]);

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết người chơi"
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-800 bg-slate-900/95 backdrop-blur px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            {detail ? (
              <PlayerAvatar
                displayName={detail.displayName}
                avatarUrl={detail.avatarUrl}
                cosmetics={detail.cosmetics}
                className="h-12 w-12 rounded-full border-2 border-slate-700"
              />
            ) : (
              <div className="h-12 w-12 rounded-full bg-slate-800 animate-pulse" />
            )}
            <div className="min-w-0">
              <h3 className="truncate text-lg font-bold text-white">
                {detail ? (
                  <PlayerName
                    displayName={detail.displayName}
                    cosmetics={detail.cosmetics}
                    className="text-lg font-bold"
                  />
                ) : (
                  'Người chơi'
                )}
              </h3>
              {detail?.username && (
                <p className="text-[11px] text-slate-400">@{detail.username}</p>
              )}
              {detail && (
                <p className="text-[11px] text-slate-500">
                  {detail.seasonAll || !detail.season
                    ? 'Toàn thời gian'
                    : `Mùa: ${detail.season.name}`}
                </p>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {loading ? (
            <div className="py-16 flex flex-col items-center gap-3 text-slate-400">
              <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
              <span className="text-sm">Đang tải thống kê...</span>
            </div>
          ) : error ? (
            <div className="py-12 text-center space-y-3">
              <AlertTriangle className="h-8 w-8 mx-auto text-rose-400" />
              <p className="text-sm text-rose-300">{error}</p>
              <button
                onClick={() => void load(true)}
                className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/20 transition-colors"
              >
                Thử lại
              </button>
            </div>
          ) : detail ? (
            <>
              <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/60 p-1">
                <button
                  type="button"
                  onClick={() => setTab('overview')}
                  className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                    tab === 'overview'
                      ? 'bg-brand-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Tổng quan
                </button>
                <button
                  type="button"
                  onClick={() => setTab('rivals')}
                  className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                    tab === 'rivals'
                      ? 'bg-brand-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Đối đầu
                </button>
              </div>

              {tab === 'overview' ? (
                <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Điểm TB</p>
                  <p className="mt-1 font-mono text-xl font-black text-amber-300">
                    {detail.stats.avgPoints.toFixed(2)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Số trận</p>
                  <p className="mt-1 font-mono text-xl font-black text-white">
                    {detail.stats.windowMatches}
                    <span className="text-xs font-semibold text-slate-500">/5</span>
                  </p>
                </div>
                <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Tổng trận</p>
                  <p className="mt-1 font-mono text-xl font-black text-white">{detail.stats.totalMatches}</p>
                </div>
                <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">
                    W - L - D - S tổng
                  </p>
                  <p
                    className="mt-1 font-mono text-sm font-bold whitespace-nowrap"
                    title="W thắng · L thua · D hòa · S = số series hệ thống đã chốt mà người này không tham gia."
                  >
                    <span className="text-emerald-300">{detail.stats.wins}</span>
                    <span className="text-slate-500"> - </span>
                    <span className="text-rose-300">{detail.stats.losses}</span>
                    <span className="text-slate-500"> - </span>
                    <span className="text-amber-300">{detail.stats.draws}</span>
                    <span className="text-slate-500"> - </span>
                    <span className="text-slate-400">{detail.stats.skipped}</span>
                  </p>
                </div>
              </div>

              {detail.stats.provisional && (
                <p className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-300">
                  Chưa đủ 5 trận gần nhất — điểm trung bình chỉ mang tính tạm thời.
                </p>
              )}

              {detail.profile && (
                <ProfilePlacementStats
                  profile={detail.profile}
                  onOpenForm={() => setShowForm(true)}
                />
              )}

              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Award className="h-4 w-4 text-amber-400" />
                  <h4 className="text-sm font-bold text-white">Huy hiệu</h4>
                  <span className="rounded-full border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                    {detail.badges.length}
                  </span>
                </div>
                <BadgeCollection
                  badges={detail.badges}
                  emptyText="Người chơi này chưa có huy hiệu nào."
                />
              </div>

              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Trophy className="h-4 w-4 text-amber-400" />
                  <h4 className="text-sm font-bold text-white">Trận gần đây</h4>
                </div>
                {detail.stats.recentMatches.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-500">
                    Người chơi này chưa có trận nào.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {detail.stats.recentMatches.map((match) => (
                      <div
                        key={match.matchKey}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Swords className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                          {match.manual ? (
                            <>
                              <span className="rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                                Nhập tay
                              </span>
                              <span className="truncate text-slate-500">Trận cũ</span>
                            </>
                          ) : (
                            <>
                              <RoomCodeLink
                                code={match.roomCode}
                                className="text-xs font-semibold truncate"
                              />
                              <span className="text-slate-500">{match.rounds} đợt</span>
                              <span className="text-slate-600">{formatDate(match.lockedAt)}</span>
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {match.result && (
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${resultClass[match.result]}`}
                            >
                              {resultLabel[match.result]}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-500">Điểm</span>
                          <span className="font-mono font-black text-white">{match.points}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Users className="h-4 w-4 text-brand-400" />
                    <h4 className="text-sm font-bold text-white">Đối đầu</h4>
                    {rivals && (
                      <span className="rounded-full border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                        {rivals.metTotal} đã gặp · {rivals.unmetTotal} chưa gặp
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={rivalSearch}
                      onChange={(event) => setRivalSearch(event.target.value)}
                      placeholder="Tìm theo tên (không cần gõ dấu)..."
                      className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950/60 px-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-600 focus:border-brand-500 focus:outline-none"
                    />
                    <div className="flex items-center gap-0.5 rounded-lg border border-slate-800 bg-slate-950/60 p-0.5">
                      {(['all', 'met', 'unmet'] as const).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setRivalOnly(key)}
                          className={`rounded px-2 py-1 text-[10px] font-bold transition-colors cursor-pointer ${
                            rivalOnly === key
                              ? 'bg-brand-500 text-slate-950'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {key === 'all' ? 'Tất cả' : key === 'met' ? 'Đã gặp' : 'Chưa gặp'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {rivalLoading ? (
                    <div className="flex flex-col items-center gap-2 py-10 text-slate-400">
                      <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
                      <span className="text-[11px]">Đang tải danh sách đối đầu...</span>
                    </div>
                  ) : rivalError ? (
                    <p className="rounded-xl border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-[11px] text-rose-300">
                      {rivalError}
                    </p>
                  ) : !rivals || rivals.items.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-500">
                      Không có ai khớp bộ lọc.
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        {rivals.items.map((rival) => (
                          <div
                            key={rival.opponentId}
                            className="rounded-xl border border-slate-800 bg-slate-950/50 p-3"
                          >
                            <div className="flex items-center gap-2.5">
                              <PlayerAvatar
                                displayName={rival.displayName}
                                avatarUrl={rival.avatarUrl}
                                className="h-8 w-8 rounded-full border border-slate-700"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-bold text-white">
                                  {rival.displayName}
                                </p>
                                <p className="text-[10px] text-slate-500">
                                  {rival.neverMet
                                    ? 'Chưa từng chung một series đã chốt'
                                    : `${rival.matches} lần gặp · ${rival.together} cùng đội · ${rival.against} đối đầu`}
                                </p>
                              </div>
                              <div className="shrink-0 text-right">
                                {rival.neverMet ? (
                                  <span className="rounded border border-slate-700 bg-slate-800/60 px-1.5 py-0.5 text-[10px] font-bold text-slate-400">
                                    Chưa gặp
                                  </span>
                                ) : (
                                  <>
                                    <p className="font-mono text-sm font-black text-white">
                                      TB hạng {rival.avgPlacement}
                                    </p>
                                    <p className="text-[10px] text-slate-500">
                                      Gần nhất {formatDate(rival.lastMetAt)}
                                    </p>
                                  </>
                                )}
                              </div>
                            </div>
                            {!rival.neverMet && rival.against > 0 && (
                              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300">
                                  Thắng {rival.wins}
                                </span>
                                <span className="rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-rose-300">
                                  Thua {rival.losses}
                                  {rival.bothLost > 0 && (
                                    <span className="font-medium text-rose-400/80">
                                      {' '}
                                      (cùng thua {rival.bothLost})
                                    </span>
                                  )}
                                </span>
                                <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-amber-300">
                                  Hòa {rival.draws}
                                </span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      {rivals.total > rivals.pageSize && (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            disabled={rivalPage === 0}
                            onClick={() => setRivalPage((current) => Math.max(0, current - 1))}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-bold text-slate-300 transition-colors hover:border-brand-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" /> Trước
                          </button>
                          <span className="text-[11px] text-slate-500">
                            Trang {rivalPage + 1}/{Math.max(1, Math.ceil(rivals.total / rivals.pageSize))}
                          </span>
                          <button
                            type="button"
                            disabled={(rivalPage + 1) * rivals.pageSize >= rivals.total}
                            onClick={() => setRivalPage((current) => current + 1)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-bold text-slate-300 transition-colors hover:border-brand-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Sau <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>

        {showForm && detail && (
          <ProfileFormHistoryModal
            userId={detail.userId}
            displayName={detail.displayName}
            season={season}
            onClose={() => setShowForm(false)}
          />
        )}
      </div>
    </div>,
    document.body
  );
};
