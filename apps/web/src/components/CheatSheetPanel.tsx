import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  FilterX,
  Flame,
  Loader2,
  Search,
  Table2,
  Crown,
} from 'lucide-react';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerName } from './PlayerName';
import { AccountStatsModal } from './AccountStatsModal';
import { RoomCodeLink } from './RoomCodeLink';
import { TierBadge } from './PlayerTierBadge';
import type { PlayerCosmetics } from '@banpick/shared';
import { useAuthStore } from '../store/useAuthStore';
import { useCachedQuery } from '../hooks/useCachedQuery';
import { CACHE_TTL, queryKeys } from '../lib/queryKeys';
import { useSeasons } from '../lib/seasonApi';
import {
  AVERAGE_COLUMN_WIDTH,
  GAME_COLUMN_WIDTH,
  PLAYER_COLUMN_WIDTH,
  SUM_COLUMN_WIDTH,
  TIER_COLUMN_WIDTH,
  computeTiers,
  scoreTone,
} from '../lib/leaderboardUi';

interface CheatSheetPlayer {
  playerKey: string;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  avgPoints: number;
  windowMatches: number;
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  manualMatches: number;
  provisional: boolean;
  lastMatchAt: number;
}

interface CheatSheetRound {
  roundNumber: number;
  placements: Record<string, number>;
}

interface CheatSheetMatch {
  matchKey: string;
  roomCode: string;
  finishedAt: number;
  rounds: CheatSheetRound[];
}

interface CheatSheetResponse {
  window: number | null;
  windowAll: boolean;
  players: CheatSheetPlayer[];
  matches: CheatSheetMatch[];
}

interface CheatSheetPanelProps {
  refreshKey?: number;
}

const normalizeName = (name?: string | null): string =>
  (name || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

const formatMatchDate = (timestamp: number): string => {
  if (!timestamp) return 'Không rõ ngày';
  return new Date(timestamp).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

const formatMatchTime = (timestamp: number): string => {
  if (!timestamp) return '--:--';
  return new Date(timestamp).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
};

const placementClass = (placement: number): string => {
  if (placement === 1) return 'font-black text-amber-300 score-gold';
  if (placement === 2) return 'font-bold text-slate-100';
  if (placement === 3) return 'font-bold text-orange-300';
  return 'font-semibold text-slate-400';
};

const sumClass = (sum: number): string => {
  const tone = scoreTone(sum);
  if (tone === 'ELITE') return 'font-black text-amber-300 score-gold';
  if (tone === 'STRONG') return 'font-black text-emerald-300';
  return 'font-black text-white';
};

export const CheatSheetPanel: React.FC<CheatSheetPanelProps> = ({ refreshKey = 0 }) => {
  const { user } = useAuthStore();
  const [limit, setLimit] = useState(5);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [season, setSeason] = useState('current');
  const { seasons, activeKey } = useSeasons();
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastRefreshKeyRef = useRef(refreshKey);

  const cheatSheetQuery = useCachedQuery<CheatSheetResponse>({
    key: queryKeys.cheatSheet(limit, fromDate, toDate, season),
    ttlMs: CACHE_TTL.cheatSheet,
    revalidateOnFocus: true,
    focusMinAgeMs: 60_000,
    fetcher: async () => {
      // Không gửi window: server tự áp cửa sổ tính điểm/tier admin đã cấu hình.
      const params = new URLSearchParams({ limit: String(limit), season });
      if (fromDate) {
        params.set('from', String(new Date(`${fromDate}T00:00:00`).getTime()));
      }
      if (toDate) {
        params.set('to', String(new Date(`${toDate}T23:59:59.999`).getTime()));
      }

      const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
      const res = await fetch(
        `${serverUrl}/api/leaderboard/cheatsheet?${params.toString()}`,
      );
      if (!res.ok) throw new Error('Không thể tải cheat sheet');
      const payload = await res.json();
      const windowAll = payload.windowAll === true || payload.window === null;
      return {
        window: windowAll ? null : Number(payload.window) || 5,
        windowAll,
        players: Array.isArray(payload.players) ? payload.players : [],
        matches: Array.isArray(payload.matches) ? payload.matches : [],
      };
    },
  });

  const data = cheatSheetQuery.data;
  const loading = cheatSheetQuery.loading;
  const error = cheatSheetQuery.error;
  const refreshCheatSheet = cheatSheetQuery.refresh;

  useEffect(() => {
    if (refreshKey === lastRefreshKeyRef.current) return;
    lastRefreshKeyRef.current = refreshKey;
    void refreshCheatSheet(true);
  }, [refreshKey, refreshCheatSheet]);

  useEffect(() => {
    if (loading) return;
    const element = scrollRef.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, [loading, data]);

  const filteredPlayers = useMemo(() => {
    const players = data?.players || [];
    const keyword = normalizeName(search);
    if (!keyword) return players;
    return players.filter((player) => normalizeName(player.displayName).includes(keyword));
  }, [data, search]);

  const windowAll = data?.windowAll === true || data?.window === null;
  const windowSize = data?.window ?? null;
  const matches = data?.matches || [];
  /** Cột giãn hấp thụ phần dư, nên bảng luôn chiếm hết thẻ như tab bên kia. */
  const sheetMinWidth =
    PLAYER_COLUMN_WIDTH +
    TIER_COLUMN_WIDTH +
    AVERAGE_COLUMN_WIDTH +
    matches.length * (GAME_COLUMN_WIDTH * 3 + SUM_COLUMN_WIDTH);
  const tiers = useMemo(
    () =>
      computeTiers(
        filteredPlayers.map((player) => ({
          key: player.userId,
          displayName: player.displayName,
          score: player.avgPoints,
        }))
      ),
    [filteredPlayers]
  );
  const hasDateFilter = Boolean(fromDate || toDate);
  const hasManualData = (data?.players || []).some((player) => player.manualMatches > 0);

  const isMe = (player: CheatSheetPlayer): boolean => !!user?.id && player.userId === user.id;

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-end gap-2.5">
          <label className="relative min-w-[190px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <span className="sr-only">Tìm người chơi</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm người chơi..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950/70 py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-brand-500 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Mùa
            <select
              value={season}
              onChange={(event) => setSeason(event.target.value)}
              aria-label="Chọn mùa xem cheat sheet"
              className="rounded-xl border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-xs text-slate-200 focus:border-brand-500 focus:outline-none"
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

          <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Từ ngày
            <span className="relative">
              <CalendarDays className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
              <input
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950/70 py-1.5 pl-7 pr-2 text-xs text-slate-200 [color-scheme:dark] focus:border-brand-500 focus:outline-none"
              />
            </span>
          </label>

          <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Đến ngày
            <span className="relative">
              <CalendarDays className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
              <input
                type="date"
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950/70 py-1.5 pl-7 pr-2 text-xs text-slate-200 [color-scheme:dark] focus:border-brand-500 focus:outline-none"
              />
            </span>
          </label>

          <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Số trận hiển thị
            <select
              value={limit}
              onChange={(event) => setLimit(Number(event.target.value))}
              className="rounded-xl border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-xs text-slate-200 focus:border-brand-500 focus:outline-none"
            >
              {[5, 10, 20, 50].map((value) => (
                <option key={value} value={value}>
                  {value} trận
                </option>
              ))}
            </select>
          </label>

          {(hasDateFilter || search) && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
                setSearch('');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-2 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-700 hover:text-white"
            >
              <FilterX className="h-3.5 w-3.5" />
              Xóa lọc
            </button>
          )}
        </div>

        <p className="text-[11px] leading-relaxed text-slate-500">
          Lưới xếp từ cũ đến mới; mới nhất nằm sát cột Điểm TB. Bộ lọc ngày và số trận chỉ đổi các cột hiển thị,
          <span className="text-slate-400"> không làm thay đổi điểm trung bình</span>.
        </p>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 py-20 text-slate-400">
          <Loader2 className="h-8 w-8 animate-spin text-brand-400" />
          <span className="text-sm">Đang tải cheat sheet...</span>
        </div>
      ) : error && !data ? (
        <div className="space-y-3 rounded-2xl border border-rose-500/30 bg-rose-500/5 p-8 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-rose-400" />
          <p className="text-sm text-rose-300">{error}</p>
          <p className="text-xs text-slate-500">Thử đổi bộ lọc hoặc tải lại trang.</p>
        </div>
      ) : (data?.players.length || 0) === 0 ? (
        <div className="space-y-3 rounded-2xl border-2 border-dashed border-slate-800 p-8 text-center">
          <Table2 className="mx-auto h-7 w-7 text-slate-600" />
          <h3 className="text-base font-bold text-white">Chưa có tài khoản để so sánh</h3>
          <p className="mx-auto max-w-sm text-xs text-slate-500">
            Cheat sheet hiển thị toàn bộ tài khoản đã đăng ký, kể cả người chưa tham gia trận nào.
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
            <span>
              {filteredPlayers.length} tài khoản · {data?.matches.length || 0} trận
              {hasDateFilter ? ' trong khoảng đã lọc' : ` gần nhất`}
            </span>
            <span>Ô mờ là người chơi không tham gia trận đó</span>
          </div>

          {data?.matches.length === 0 && (
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
              Không có trận nào trong khoảng ngày đã chọn (trận chỉ được tính khi đủ 3 đợt đã khóa). Điểm TB vẫn giữ
              nguyên theo lịch sử.
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/90">
            <div ref={scrollRef} className="overflow-x-auto">
              <table
                className="w-full table-fixed border-separate border-spacing-0 text-sm"
                style={{ minWidth: sheetMinWidth }}
              >
                {/* Cùng bộ bề rộng cột với tab Điểm Hạng Trung Bình; cột giãn trước "Điểm TB"
                    giữ cho cột điểm luôn áp sát mép phải khi bảng phải cuộn ngang. */}
                <colgroup>
                  <col style={{ width: PLAYER_COLUMN_WIDTH }} />
                  <col style={{ width: TIER_COLUMN_WIDTH }} />
                  {matches.map((match) => (
                    <React.Fragment key={`cols-${match.matchKey}`}>
                      <col style={{ width: GAME_COLUMN_WIDTH }} />
                      <col style={{ width: GAME_COLUMN_WIDTH }} />
                      <col style={{ width: GAME_COLUMN_WIDTH }} />
                      <col style={{ width: SUM_COLUMN_WIDTH }} />
                    </React.Fragment>
                  ))}
                  <col />
                  <col style={{ width: AVERAGE_COLUMN_WIDTH }} />
                </colgroup>
                <thead>
                  <tr>
                    <th
                      rowSpan={2}
                      className="sticky left-0 z-30 border-b border-r border-slate-700 bg-slate-950 px-3 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-slate-400"
                    >
                      Người chơi
                    </th>
                    <th
                      rowSpan={2}
                      style={{ left: PLAYER_COLUMN_WIDTH }}
                      className="sticky z-30 border-b border-r border-slate-700 bg-slate-950 px-2 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-slate-400"
                    >
                      Tier
                    </th>
                    {matches.map((match) => (
                      <th
                        key={`head-${match.matchKey}`}
                        colSpan={4}
                        className="border-b border-l-2 border-slate-700 bg-slate-950 px-2 py-2 text-center"
                      >
                        <div className="text-[11px] font-bold text-slate-200">
                          {formatMatchDate(match.finishedAt)}
                        </div>
                        <div className="flex items-center justify-center gap-1 text-[9px] font-medium text-slate-500">
                          <span>{formatMatchTime(match.finishedAt)}</span>
                          {match.roomCode && (
                            <RoomCodeLink code={match.roomCode} className="text-[9px] font-bold" />
                          )}
                        </div>
                      </th>
                    ))}
                    <th aria-hidden="true" rowSpan={2} className="border-b border-slate-700 p-0" />
                    <th
                      rowSpan={2}
                      className="sticky right-0 z-30 border-b border-l border-emerald-900 bg-emerald-950 px-3 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-emerald-300"
                    >
                      Điểm TB
                      <span className="block text-[9px] font-medium normal-case tracking-normal text-emerald-500">
                        {windowAll || windowSize === null ? 'tất cả' : `${windowSize} trận`}
                      </span>
                    </th>
                  </tr>
                  <tr>
                    {matches.map((match) => (
                      <React.Fragment key={`subhead-${match.matchKey}`}>
                        <th className="border-b border-l-2 border-slate-700 bg-slate-950 px-2 py-1.5 text-center text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Game 1
                        </th>
                        <th className="border-b border-slate-800 bg-slate-950 px-2 py-1.5 text-center text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Game 2
                        </th>
                        <th className="border-b border-slate-800 bg-slate-950 px-2 py-1.5 text-center text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Game 3
                        </th>
                        <th className="border-b border-l border-indigo-900/60 bg-indigo-950/50 px-2 py-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                          Sum
                        </th>
                      </React.Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredPlayers.map((player) => {
                    const me = isMe(player);
                    const tier = tiers.get(player.userId);
                    return (
                      <tr
                        key={player.playerKey}
                        className={`group transition-colors ${me ? 'bg-brand-500/10' : 'hover:bg-slate-800/30'}`}
                      >
                        <th
                          scope="row"
                          className={`sticky left-0 z-20 border-b border-r border-slate-800 px-3 py-2.5 text-left ${
                            me ? 'bg-slate-800' : 'bg-slate-900'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedUserId(player.userId)}
                            className="flex w-full items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50"
                            title="Xem thống kê người chơi"
                          >
                            <PlayerAvatar
                              displayName={player.displayName}
                              avatarUrl={player.avatarUrl}
                              cosmetics={player.cosmetics}
                              className="h-7 w-7 rounded-full border border-slate-700"
                              zoomable={false}
                            />
                            <span className="min-w-0">
                              <span className="flex items-center gap-1.5">
                                <PlayerName
                                  displayName={player.displayName}
                                  cosmetics={player.cosmetics}
                                  className={`font-semibold ${
                                    player.windowMatches > 0 ? 'text-white' : 'text-slate-400'
                                  }`}
                                />
                                {me && (
                                  <span className="shrink-0 rounded border border-emerald-500/30 bg-emerald-500/10 px-1 py-0.5 text-[9px] font-bold text-emerald-300">
                                    Bạn
                                  </span>
                                )}
                              </span>
                              <span className="block text-[10px] text-slate-500">
                                Tổng {player.totalMatches} trận
                              </span>
                            </span>
                          </button>
                        </th>

                        <td
                          style={{ left: PLAYER_COLUMN_WIDTH }}
                          className={`sticky z-20 border-b border-r border-slate-800 px-2 py-2.5 text-center ${
                            me ? 'bg-slate-800' : 'bg-slate-900'
                          }`}
                        >
                          {tier ? (
                            <TierBadge tier={tier} className="whitespace-nowrap" />
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>

                        {matches.map((match) => {
                          const values = [0, 1, 2].map(
                            (roundIndex) => match.rounds[roundIndex]?.placements[player.userId]
                          );
                          const playedValues = values.filter(
                            (value): value is number => typeof value === 'number'
                          );
                          const played = playedValues.length > 0;
                          const sum = playedValues.reduce((total, value) => total + value, 0);

                          return (
                            <React.Fragment key={`${match.matchKey}-${player.playerKey}`}>
                              {values.map((value, index) => (
                                <td
                                  key={`${match.matchKey}-${player.playerKey}-${index}`}
                                  className={`border-b border-slate-800/60 px-2 py-2 text-center font-mono text-xs tabular-nums ${
                                    index === 0 ? 'border-l-2 border-slate-700' : ''
                                  } ${
                                    played
                                      ? value == null
                                        ? 'text-slate-700'
                                        : placementClass(value)
                                      : 'bg-slate-950/40 text-slate-700'
                                  }`}
                                >
                                  {value ?? ''}
                                </td>
                              ))}
                              <td
                                className={`border-b border-l border-indigo-900/40 px-2 py-2 text-center font-mono text-xs tabular-nums ${
                                  played
                                    ? `bg-indigo-500/5 ${sumClass(sum)}`
                                    : 'bg-slate-950/40 text-slate-700'
                                }`}
                              >
                                {played ? (
                                  <span className="inline-flex items-center justify-center gap-0.5">
                                    {sum <= 3 && <Crown className="h-3 w-3" />}
                                    {sum}
                                  </span>
                                ) : (
                                  '–'
                                )}
                              </td>
                            </React.Fragment>
                          );
                        })}

                        <td aria-hidden="true" className="border-b border-slate-800 px-0 py-2.5" />
                        <td className="sticky right-0 z-20 border-b border-l border-emerald-900 bg-emerald-950 px-3 py-2.5 text-center">
                          {player.windowMatches > 0 ? (
                            <span className="inline-flex items-center justify-center gap-1 whitespace-nowrap">
                              {scoreTone(player.avgPoints) === 'ELITE' && (
                                <Flame className="h-3.5 w-3.5 text-amber-400" />
                              )}
                              <span
                                className={`font-mono text-base font-black tabular-nums ${
                                  scoreTone(player.avgPoints) === 'ELITE'
                                    ? 'text-amber-300 score-gold'
                                    : 'text-emerald-300'
                                }`}
                              >
                                {player.avgPoints.toFixed(2)}
                              </span>
                              {player.manualMatches > 0 && (
                                <span
                                  className="ml-0.5 align-super text-[9px] font-bold text-amber-300"
                                  title={`Điểm TB có ${player.manualMatches} trận nhập tay`}
                                >
                                  *
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <p className="px-1 text-[11px] leading-relaxed text-slate-500">
            Điểm mỗi game là thứ hạng trong game đó (1 = tốt nhất); Sum là tổng 3 game của trận. Chỉ tài khoản đã
            đăng ký được hiển thị.
            {hasManualData
              ? ' Dấu * nghĩa là điểm TB có cộng điểm nhập tay của quản trị viên.'
              : ''}
          </p>
        </>
      )}

      {selectedUserId && (
        <AccountStatsModal
          userId={selectedUserId}
          onClose={() => setSelectedUserId(null)}
        />
      )}
    </div>
  );
};
