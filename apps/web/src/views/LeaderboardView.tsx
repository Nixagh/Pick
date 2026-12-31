import React, { useEffect, useMemo, useState } from "react";
import {
  Trophy,
  RefreshCw,
  Loader2,
  Swords,
  AlertTriangle,
  ChevronRight,
  ListOrdered,
  Table2,
  Crown,
  Medal,
  Flame,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
} from "lucide-react";
import type { BadgeView, PlayerCosmetics } from "@banpick/shared";
import { CheatSheetPanel } from "../components/CheatSheetPanel";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { PlayerName } from "../components/PlayerName";
import { AccountStatsModal } from "../components/AccountStatsModal";
import { TierBadge } from "../components/PlayerTierBadge";
import { AchievementBadge } from "../components/AchievementBadge";
import { PlayerBadgesModal } from "../components/PlayerBadgesModal";
import { useAuthStore } from "../store/useAuthStore";
import { useCachedQuery } from "../hooks/useCachedQuery";
import { CACHE_TTL, queryKeys } from "../lib/queryKeys";
import { useSeasons } from "../lib/seasonApi";
import {
  AVERAGE_COLUMN_WIDTH,
  BADGE_COLUMN_WIDTH,
  MATCHES_COLUMN_WIDTH,
  PLAYER_COLUMN_WIDTH,
  RANK_COLUMN_WIDTH,
  RECORD_COLUMN_WIDTH,
  TIER_COLUMN_WIDTH,
  computeTiers,
  scoreTone,
} from "../lib/leaderboardUi";

interface LeaderboardEntry {
  rank: number;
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
  /** Series đã chốt toàn hệ thống mà người này không tham gia. */
  skipped: number;
  manualMatches: number;
  provisional: boolean;
  lastMatchAt: number;
  badges?: BadgeView[];
}

type SortKey = "avg" | "wins" | "losses" | "draws" | "skipped" | "matches";

interface SortState {
  key: SortKey;
  order: "asc" | "desc";
}

const DEFAULT_SORT: SortState = { key: "avg", order: "asc" };
const EMPTY_PLAYERS: LeaderboardEntry[] = [];

const defaultOrderFor = (key: SortKey): SortState["order"] =>
  key === "avg" ? "asc" : "desc";

const nextSort = (current: SortState | null, key: SortKey): SortState | null => {
  if (!current || current.key !== key) {
    return { key, order: defaultOrderFor(key) };
  }
  const defaultOrder = defaultOrderFor(key);
  if (current.order === defaultOrder) {
    return { key, order: defaultOrder === "asc" ? "desc" : "asc" };
  }
  return null;
};

const rankBadgeClass = (rank: number): string => {
  if (rank === 1) return "bg-amber-500/15 text-amber-300 border-amber-500/40";
  if (rank === 2) return "bg-slate-400/15 text-slate-200 border-slate-400/40";
  if (rank === 3)
    return "bg-orange-600/15 text-orange-300 border-orange-500/40";
  return "bg-slate-800 text-slate-300 border-slate-700";
};

/** Ba vị trí đầu được đóng khung để nổi bật ngay khi nhìn vào bảng. */
const rankRowClass = (rank: number): string => {
  if (rank === 1)
    return "bg-gradient-to-r from-amber-500/15 via-amber-500/5 to-transparent shadow-[inset_3px_0_0_0_rgba(251,191,36,0.8)]";
  if (rank === 2)
    return "bg-gradient-to-r from-slate-400/15 via-slate-400/5 to-transparent shadow-[inset_3px_0_0_0_rgba(148,163,184,0.8)]";
  if (rank === 3)
    return "bg-gradient-to-r from-orange-600/15 via-orange-600/5 to-transparent shadow-[inset_3px_0_0_0_rgba(234,88,12,0.8)]";
  return "";
};

const RankIcon = ({ rank }: { rank: number }) => {
  if (rank === 1) return <Crown className="h-3.5 w-3.5" />;
  if (rank === 2 || rank === 3) return <Medal className="h-3.5 w-3.5" />;
  return <>{rank}</>;
};

const averageClass = (avgPoints: number, hasMatches: boolean): string => {
  if (!hasMatches) return "text-slate-500";
  const tone = scoreTone(avgPoints);
  if (tone === "ELITE") return "text-amber-300 score-gold";
  if (tone === "STRONG") return "text-emerald-300";
  return "text-white";
};

export const LeaderboardView: React.FC = () => {
  const { user, initialized, fetchMe } = useAuthStore();
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedBadgesPlayer, setSelectedBadgesPlayer] = useState<LeaderboardEntry | null>(null);
  const [activeTab, setActiveTab] = useState<"average" | "cheatsheet">(
    "average",
  );
  const [refreshKey, setRefreshKey] = useState(0);
  const [sort, setSort] = useState<SortState | null>(null);

  useEffect(() => {
    if (!initialized) fetchMe();
  }, [initialized, fetchMe]);

  const activeSort = sort ?? DEFAULT_SORT;
  const [season, setSeason] = useState<string>("current");
  const { seasons, activeKey } = useSeasons();
  const leaderboardQuery = useCachedQuery<{
    players: LeaderboardEntry[];
    window: number | null;
    windowAll: boolean;
    seriesTotal: number;
    season: { key: string; name: string } | null;
    seasonAll: boolean;
  }>({
    key: queryKeys.leaderboard(100, activeSort.key, activeSort.order, season),
    ttlMs: CACHE_TTL.leaderboard,
    revalidateOnFocus: true,
    focusMinAgeMs: 60_000,
    fetcher: async () => {
      const serverUrl = import.meta.env.VITE_BACKEND_URL || "";
      // Không gửi window: server tự áp cửa sổ tính điểm/tier admin đã cấu hình.
      const params = new URLSearchParams({
        limit: "100",
        sort: activeSort.key,
        order: activeSort.order,
        season,
      });
      const res = await fetch(`${serverUrl}/api/leaderboard?${params.toString()}`);
      if (!res.ok) throw new Error("Không thể tải bảng xếp hạng");
      const data = await res.json();
      const windowAll = data.windowAll === true || data.window === null;
      return {
        players: Array.isArray(data.players) ? data.players : [],
        window: windowAll ? null : Number(data.window) || 5,
        windowAll,
        seriesTotal: Number(data.seriesTotal) || 0,
        season: data.season || null,
        seasonAll: data.seasonAll === true,
      };
    },
  });

  const players = leaderboardQuery.data?.players || EMPTY_PLAYERS;
  const windowAll = leaderboardQuery.data?.windowAll === true;
  const windowSize = leaderboardQuery.data?.window ?? null;
  const windowLabel = windowAll || windowSize === null ? "toàn bộ trận" : `${windowSize} trận gần nhất`;
  const seasonInfo = leaderboardQuery.data?.season || null;
  const seasonAll = leaderboardQuery.data?.seasonAll === true;
  const seasonPrefix = seasonAll ? "Toàn thời gian · " : seasonInfo ? `${seasonInfo.name} · ` : "";
  const seriesTotal = leaderboardQuery.data?.seriesTotal || 0;
  const loading = leaderboardQuery.loading;
  const error = leaderboardQuery.error;
  const isAverageTab = activeTab === "average";

  const tiers = useMemo(
    () =>
      computeTiers(
        players.map((player) => ({
          key: player.userId,
          displayName: player.displayName,
          score: player.avgPoints,
        })),
      ),
    [players],
  );

  const SortIcon: React.FC<{ sortKey: SortKey }> = ({ sortKey }) => {
    if (sort?.key !== sortKey) return <ArrowUpDown className="h-3 w-3 opacity-50" />;
    return sort.order === "asc" ? (
      <ArrowUp className="h-3 w-3 text-amber-300" />
    ) : (
      <ArrowDown className="h-3 w-3 text-amber-300" />
    );
  };

  const sortHeader = (sortKey: SortKey, label: string) => (
    <button
      type="button"
      onClick={() => setSort((current) => nextSort(current, sortKey))}
      className={`inline-flex items-center gap-1 font-bold transition-colors hover:text-white ${
        sort?.key === sortKey ? "text-amber-300" : ""
      }`}
      title={`Sắp xếp theo ${label}`}
    >
      {label}
      <SortIcon sortKey={sortKey} />
    </button>
  );

  return (
    <div className="mx-auto max-w-[95%] px-4 py-8 space-y-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div>
          <div
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-bold mb-2 ${
              isAverageTab
                ? "bg-amber-500/10 border-amber-500/20 text-amber-300"
                : "bg-brand-500/10 border-brand-500/20 text-brand-300"
            }`}
          >
            {isAverageTab ? (
              <Trophy className="w-3.5 h-3.5" />
            ) : (
              <Table2 className="w-3.5 h-3.5" />
            )}
            <span>
              {isAverageTab ? "BẢNG XẾP HẠNG CÁ NHÂN" : "SO SÁNH NHANH"}
            </span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-white">
            {isAverageTab ? "Điểm Hạng Trung Bình" : "Cheat Sheet"}
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            {isAverageTab
              ? `${seasonPrefix}Trung bình ${windowLabel} · mỗi trận là 1 phòng (tổng 3 đợt) · điểm thấp hơn xếp trên`
              : `${seasonPrefix}Lưới toàn bộ tài khoản · mỗi nhóm là 1 trận (3 game) · điểm TB luôn tính ${windowLabel}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <label className="flex flex-col gap-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Mùa
            <select
              value={season}
              onChange={(event) => setSeason(event.target.value)}
              aria-label="Chọn mùa xem xếp hạng"
              className="min-w-[160px] rounded-xl border border-slate-700 bg-slate-950/70 px-2.5 py-2 text-[11px] font-bold normal-case tracking-normal text-slate-200 focus:border-brand-500 focus:outline-none"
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
          <a
            href={`/recap/${new Date().getFullYear()}`}
            className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700 self-end"
          >
            Recap năm
          </a>
          <button
            onClick={() => {
              if (isAverageTab) void leaderboardQuery.refresh(true);
              else setRefreshKey((key) => key + 1);
            }}
            disabled={isAverageTab && (loading || leaderboardQuery.refreshing)}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors flex items-center gap-2 text-xs font-semibold cursor-pointer self-end"
          >
          <RefreshCw
            className={`w-4 h-4 ${
              isAverageTab && (loading || leaderboardQuery.refreshing)
                ? "animate-spin"
                : ""
            }`}
          />
          <span className="hidden sm:inline">Làm mới</span>
        </button>
        </div>
      </div>

      <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
        <button
          type="button"
          onClick={() => setActiveTab("average")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
            isAverageTab
              ? "bg-amber-500/15 text-amber-200"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <ListOrdered className="h-3.5 w-3.5" />
          Xếp hạng trung bình
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("cheatsheet")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
            !isAverageTab
              ? "bg-brand-500/15 text-brand-200"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <Table2 className="h-3.5 w-3.5" />
          Cheat Sheet
        </button>
      </div>

      {!isAverageTab && <CheatSheetPanel refreshKey={refreshKey} />}

      {isAverageTab && (
        <>
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center text-slate-400 space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
              <span className="text-sm">Đang tải bảng xếp hạng...</span>
            </div>
          ) : error && players.length === 0 ? (
            <div className="py-16 text-center border border-rose-500/30 bg-rose-500/5 rounded-2xl p-8 space-y-3">
              <AlertTriangle className="w-8 h-8 mx-auto text-rose-400" />
              <p className="text-sm text-rose-300">{error}</p>
              <button
                onClick={() => void leaderboardQuery.refresh(true)}
                className="px-4 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs font-bold hover:bg-rose-500/20 transition-colors"
              >
                Thử lại
              </button>
            </div>
          ) : players.length === 0 ? (
            <div className="py-16 text-center border-2 border-dashed border-slate-800 rounded-2xl p-8 space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full bg-slate-800/80 text-slate-500 flex items-center justify-center">
                <Swords className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-white">
                Chưa có dữ liệu xếp hạng
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Bảng xếp hạng được tính từ các trận đã khóa trong lịch sử. Hoàn
                tất 3 đợt xếp hạng của một phòng để bắt đầu.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/90 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[960px] table-fixed text-left text-sm">
                  <colgroup>
                    <col style={{ width: RANK_COLUMN_WIDTH }} />
                    <col style={{ width: PLAYER_COLUMN_WIDTH }} />
                    <col style={{ width: TIER_COLUMN_WIDTH }} />
                    {/* Cột giãn: khối hạng/tên bám trái, cụm số liệu bám phải như Cheat Sheet. */}
                    <col />
                    <col
                      style={{ width: BADGE_COLUMN_WIDTH }}
                      className="hidden sm:table-column"
                    />
                    <col style={{ width: AVERAGE_COLUMN_WIDTH }} />
                    <col
                      style={{ width: RECORD_COLUMN_WIDTH }}
                      className="hidden sm:table-column"
                    />
                    <col style={{ width: MATCHES_COLUMN_WIDTH }} />
                  </colgroup>
                  <thead>
                    <tr className="text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800 bg-slate-950/60">
                      <th className="py-3 pl-4 pr-2 font-bold">Hạng</th>
                      <th className="py-3 px-2 font-bold">Người chơi</th>
                      <th className="py-3 px-2 font-bold text-center">Tier</th>
                      <th aria-hidden="true" className="py-3 px-2" />
                      <th className="py-3 px-2 font-bold text-center hidden sm:table-cell">
                        Huy hiệu
                      </th>
                      <th className="py-3 px-2 font-bold text-right">
                        {sortHeader("avg", "Điểm TB")}
                      </th>
                      <th className="py-3 px-2 font-bold text-right hidden sm:table-cell">
                        <span
                          className="inline-flex items-center justify-end gap-1 whitespace-nowrap"
                          title={`W thắng · L thua · D hòa · S nghỉ (${seriesTotal} series đã chốt toàn hệ thống, không tính từng ván nhỏ)`}
                        >
                          {sortHeader("wins", "W")}
                          <span className="text-slate-600">-</span>
                          {sortHeader("losses", "L")}
                          <span className="text-slate-600">-</span>
                          {sortHeader("draws", "D")}
                          <span className="text-slate-600">-</span>
                          {sortHeader("skipped", "S")}
                        </span>
                      </th>
                      <th className="py-3 pr-4 pl-2 font-bold text-right">
                        {sortHeader("matches", "Số trận")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {players.map((player) => {
                      const isMe = !!user?.id && player.userId === user.id;
                      const tier = tiers.get(player.userId);
                      const badges = player.badges || [];
                      const visibleBadges = badges.slice(0, 3);
                      const hiddenBadgeCount = badges.length - visibleBadges.length;
                      return (
                        <tr
                          key={player.playerKey}
                          tabIndex={0}
                          onClick={() => setSelectedUserId(player.userId)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setSelectedUserId(player.userId);
                            }
                          }}
                          className={`border-b border-slate-800/60 last:border-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500/40 ${
                            isMe ? "bg-brand-500/10" : "hover:bg-slate-950/40"
                          } ${rankRowClass(player.rank)}`}
                          aria-label={`Xem thống kê ${player.displayName}`}
                        >
                          <td className="py-3 pl-4 pr-2">
                            <span
                              className={`inline-flex h-8 w-8 items-center justify-center gap-0.5 rounded-lg border text-xs font-black tabular-nums ${rankBadgeClass(player.rank)}`}
                            >
                              <RankIcon rank={player.rank} />
                            </span>
                          </td>
                          <td className="py-3 px-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <PlayerAvatar
                                displayName={player.displayName}
                                avatarUrl={player.avatarUrl}
                                cosmetics={player.cosmetics}
                                className="h-8 w-8 border border-slate-700 rounded-full"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <PlayerName
                                    displayName={player.displayName}
                                    cosmetics={player.cosmetics}
                                    className="font-semibold text-white"
                                  />
                                  {isMe && (
                                    <span className="shrink-0 text-[10px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                                      Bạn
                                    </span>
                                  )}
                                  {player.provisional && (
                                    <span className="shrink-0 text-[10px] font-bold text-amber-300/90 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded hidden sm:inline">
                                      Tạm thời
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-500">
                                  Tổng {player.totalMatches} trận
                                  {player.manualMatches > 0
                                    ? ` · ${player.manualMatches} trận nhập tay`
                                    : ""}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-2 text-center">
                            {tier ? (
                              <TierBadge
                                tier={tier}
                                className="whitespace-nowrap"
                              />
                            ) : (
                              <span className="text-slate-600">—</span>
                            )}
                          </td>
                          <td aria-hidden="true" className="py-3 px-2" />
                          <td className="py-3 px-2 hidden sm:table-cell">
                            {badges.length > 0 ? (
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setSelectedBadgesPlayer(player);
                                }}
                                onKeyDown={(event) => event.stopPropagation()}
                                className="flex flex-nowrap items-center gap-1 whitespace-nowrap rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                                aria-label={`Xem toàn bộ ${badges.length} huy hiệu của ${player.displayName}`}
                              >
                                {visibleBadges.map((badge) => (
                                  <AchievementBadge key={badge.code} badge={badge} />
                                ))}
                                {hiddenBadgeCount > 0 && (
                                  <span className="inline-flex items-center rounded-full border border-slate-600 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                                    +{hiddenBadgeCount}
                                  </span>
                                )}
                              </button>
                            ) : (
                              <span className="text-slate-600">—</span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-right">
                            <span className="inline-flex items-center justify-end gap-1">
                              {scoreTone(player.avgPoints) === "ELITE" &&
                                player.windowMatches > 0 && (
                                  <Flame className="h-3.5 w-3.5 text-amber-400" />
                                )}
                              <span
                                className={`font-mono font-black tabular-nums text-base ${averageClass(
                                  player.avgPoints,
                                  player.windowMatches > 0,
                                )}`}
                              >
                                {player.avgPoints.toFixed(2)}
                              </span>
                            </span>
                          </td>
                          <td className="py-3 px-2 text-right hidden sm:table-cell">
                            <span className="font-mono text-xs text-slate-300 whitespace-nowrap">
                              <span className="text-emerald-300">
                                {player.wins}
                              </span>
                              {" - "}
                              <span className="text-rose-300">
                                {player.losses}
                              </span>
                              {" - "}
                              <span className="text-amber-300">
                                {player.draws}
                              </span>
                              {" - "}
                              <span className="text-slate-400">
                                {player.skipped}
                              </span>
                            </span>
                          </td>
                          <td className="py-3 pr-4 pl-2 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <span
                                className={`font-mono text-xs font-bold ${
                                  player.provisional
                                    ? "text-amber-300"
                                    : "text-slate-300"
                                }`}
                              >
                                {player.windowMatches}/{windowAll || windowSize === null ? "tất cả" : windowSize}
                              </span>
                              <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <p className="text-center text-[11px] text-slate-500">
            Chỉ hiển thị tài khoản đã đăng ký. Mỗi phòng hoàn tất 3 đợt được
            tính là 1 trận
            {windowAll || windowSize === null
              ? "; điểm TB và Tier đang tính trên toàn bộ trận."
              : `; người chưa đủ ${windowSize} trận được đánh dấu "tạm thời".`}{" "}
            Huy hiệu được tính trên toàn bộ dữ liệu, không thay đổi theo bộ lọc.
          </p>

          {selectedUserId && (
            <AccountStatsModal
              userId={selectedUserId}
              season={season}
              onClose={() => setSelectedUserId(null)}
            />
          )}

          {selectedBadgesPlayer && (
            <PlayerBadgesModal
              displayName={selectedBadgesPlayer.displayName}
              badges={selectedBadgesPlayer.badges || []}
              onClose={() => setSelectedBadgesPlayer(null)}
            />
          )}
        </>
      )}
    </div>
  );
};
