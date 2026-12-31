import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, ChevronUp, Loader2, RefreshCw, Search } from 'lucide-react';
import { createPortal } from 'react-dom';
import { notify } from '../store/useToastStore';
import { PlayerRoundDetail } from '../components/rounds/PlayerRoundDetail';
import { PlayerRoundTimeline } from '../components/rounds/PlayerRoundTimeline';
import { RoundCompareGrid } from '../components/rounds/RoundCompareGrid';
import {
  canForceRefresh,
  DEFAULT_ROUND_STATS_TOGGLES,
  fetchRoundStatsDict,
  fetchRoundStatsRound,
  fetchRoundStatsSummary,
  fetchRoundStatsTimeline,
  formatDamage,
  formatInt,
  isValidPvpId,
  refreshRoundStats,
  ROUND_STATS_TOGGLE_ITEMS,
  roundStatsHeadUrl,
  type RoundStatsDictResponse,
  type RoundStatsRoundResponse,
  type RoundStatsSummaryResponse,
  type RoundStatsTimelineResponse,
  type RoundStatsToggles,
} from '../lib/roundStatsApi';

const RECENT_KEY = 'round_stats_recent_pvp';
const RECENT_LIMIT = 6;

const readRecent = (): string[] => {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((item) => typeof item === 'string').slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
};

const rememberPvp = (pvpId: string): string[] => {
  const next = [pvpId, ...readRecent().filter((item) => item !== pvpId)].slice(0, RECENT_LIMIT);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
};

const readPvpFromPath = (): string => {
  const match = window.location.pathname.match(/\/rounds\/([^/]+)/i);
  return match ? decodeURIComponent(match[1]) : '';
};

const PlayerHead: React.FC<{ name: string; headKey: string | null; className?: string }> = ({
  name,
  headKey,
  className = 'h-8 w-8',
}) => {
  const [failed, setFailed] = useState(false);
  const url = !failed ? roundStatsHeadUrl(headKey) : null;
  if (url) {
    return (
      <img
        src={url}
        alt=""
        aria-hidden="true"
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${className} shrink-0 rounded-full border border-slate-700 bg-slate-800 object-cover`}
      />
    );
  }
  return (
    <span
      className={`${className} flex shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-[11px] font-black text-slate-300`}
    >
      {(name || '?').trim().slice(0, 1).toUpperCase()}
    </span>
  );
};

const KpiTile: React.FC<{ label: string; value: React.ReactNode; hint?: string }> = ({ label, value, hint }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2">
    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
    <p className="mt-0.5 font-mono text-sm font-black text-white">{value}</p>
    {hint && <p className="text-[10px] text-slate-500">{hint}</p>}
  </div>
);

export const RoundStatsView: React.FC = () => {
  const initial = readPvpFromPath();
  const [input, setInput] = useState(initial);
  const [pvpId, setPvpId] = useState(initial);
  const [reloadToken, setReloadToken] = useState(0);
  const [summary, setSummary] = useState<RoundStatsSummaryResponse | null>(null);
  const [dict, setDict] = useState<RoundStatsDictResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [recent, setRecent] = useState<string[]>(readRecent);
  const [mode, setMode] = useState<'player' | 'compare'>('player');
  const [toggles, setToggles] = useState<RoundStatsToggles>(DEFAULT_ROUND_STATS_TOGGLES);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<RoundStatsTimelineResponse | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [selectedRound, setSelectedRound] = useState(1);
  const [roundView, setRoundView] = useState<RoundStatsRoundResponse | null>(null);
  const [roundLoading, setRoundLoading] = useState(false);
  const panelSentinelRef = useRef<HTMLDivElement | null>(null);
  const [showRoundBar, setShowRoundBar] = useState(false);

  // Thanh round ghim đáy chỉ hiện khi vùng chọn round bên trên đã cuộn khỏi màn hình.
  useEffect(() => {
    const el = panelSentinelRef.current;
    if (!el) return;
    const update = (): void => setShowRoundBar(el.getBoundingClientRect().bottom < 8);
    update();
    window.addEventListener('scroll', update, { passive: true });
    const observer =
      typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(update, { threshold: 0 }) : null;
    observer?.observe(el);
    return () => {
      window.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [pvpId, mode, summary?.match?.pvpId]);

  const jumpRound = (delta: number): void => {
    if (!maxRound) return;
    setSelectedRound((round) => Math.min(maxRound, Math.max(1, round + delta)));
  };

  // Tải summary + dict theo pvpId (đọc DB trước; chưa có thì server tự tải upstream).
  useEffect(() => {
    if (!pvpId) {
      setSummary(null);
      setDict(null);
      setError('');
      setLoading(false);
      return;
    }
    if (!isValidPvpId(pvpId)) {
      setSummary(null);
      setError('pvpId không hợp lệ (8–64 ký tự chữ, số, _ hoặc -).');
      return;
    }
    let alive = true;
    setLoading(true);
    setError('');
    setSummary(null);
    setDict(null);
    setTimeline(null);
    setRoundView(null);
    setSelectedGameId(null);
    setSelectedRound(1);
    (async () => {
      try {
        const data = await fetchRoundStatsSummary(pvpId);
        if (!alive) return;
        setSummary(data);
        setSelectedGameId(data.players[0]?.gameId || null);
        setRecent(rememberPvp(pvpId));
        fetchRoundStatsDict(pvpId)
          .then((value) => {
            if (alive) setDict(value);
          })
          .catch(() => {
            // Dict thiếu thì UI fallback chữ cái đầu + id thô.
          });
      } catch (err: any) {
        if (alive) setError(err?.message || 'Không tải được thống kê trận');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [pvpId, reloadToken]);

  // Timeline đủ round của người đang chọn.
  useEffect(() => {
    if (!pvpId || !selectedGameId) return;
    let alive = true;
    setTimelineLoading(true);
    fetchRoundStatsTimeline(pvpId, selectedGameId)
      .then((value) => {
        if (alive) setTimeline(value);
      })
      .catch(() => {
        if (alive) setTimeline(null);
      })
      .finally(() => {
        if (alive) setTimelineLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [pvpId, selectedGameId, reloadToken]);

  // Dữ liệu round đang chọn của cả 8 người (dùng cho cả 2 mode).
  useEffect(() => {
    if (!pvpId || !summary) return;
    const maxRound = summary.match.maxRound;
    if (!maxRound) return;
    const round = Math.min(Math.max(1, selectedRound), maxRound);
    let alive = true;
    setRoundLoading(true);
    fetchRoundStatsRound(pvpId, round)
      .then((value) => {
        if (alive) setRoundView(value);
      })
      .catch(() => {
        if (alive) setRoundView(null);
      })
      .finally(() => {
        if (alive) setRoundLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [pvpId, selectedRound, summary?.match?.pvpId, summary?.match?.maxRound, reloadToken]);

  const players = summary?.players || [];
  const maxRound = summary?.match.maxRound || 0;
  const selectedPlayer = useMemo(
    () => players.find((player) => player.gameId === selectedGameId) || players[0] || null,
    [players, selectedGameId],
  );
  const activeGameId = selectedPlayer?.gameId || null;

  const selfRoundView = roundView?.players.find((view) => view.gameId === activeGameId) || null;
  const selfRow =
    selfRoundView?.row || timeline?.rounds.find((row) => row.round === selectedRound) || null;
  const opponentGameId = selfRow?.opponentGameId || null;
  const opponentView = opponentGameId
    ? roundView?.players.find((view) => view.gameId === opponentGameId) || null
    : null;
  const opponentPlayer = opponentGameId
    ? players.find((player) => player.gameId === opponentGameId) || null
    : null;
  const playerNames = useMemo(
    () => Object.fromEntries(players.map((player) => [player.gameId, player.name])),
    [players],
  );
  const nextRow = useMemo(
    () => timeline?.rounds.find((item) => item.round === selectedRound + 1) || null,
    [timeline, selectedRound],
  );

  const submitPvp = (value: string): void => {
    const next = value.trim();
    setInput(next);
    window.history.replaceState({}, '', next ? `/rounds/${encodeURIComponent(next)}` : '/rounds');
    if (next === pvpId) setReloadToken((token) => token + 1);
    else setPvpId(next);
  };

  const handleRefresh = async (): Promise<void> => {
    if (!pvpId || refreshing || !isValidPvpId(pvpId)) return;
    setRefreshing(true);
    try {
      await refreshRoundStats(pvpId);
      setReloadToken((token) => token + 1);
      notify.success('Đã tải lại dữ liệu trận từ game');
    } catch (err: any) {
      notify.error(err?.message || 'Không tải lại được dữ liệu trận');
    } finally {
      setRefreshing(false);
    }
  };

  const toggleKey = (key: keyof RoundStatsToggles): void => {
    setToggles((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-sky-500/20 bg-sky-500/10 px-3 py-1 text-xs font-bold text-sky-300">
            <BarChart3 className="h-3.5 w-3.5" /> ROUND STATISTICS
          </p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-black text-white">Thống kê chi tiết trận</h2>
          <p className="mt-1 max-w-2xl text-xs sm:text-sm text-slate-400">
            Nhập <span className="font-mono text-slate-300">pvpId</span> của ván AutoChess để xem đội hình,
            sát thương, kinh tế, trang bị và tộc/hệ từng round của 8 người chơi.
          </p>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submitPvp(input);
          }}
          className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
        >
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Nhập pvpId…"
              aria-label="Nhập pvpId"
              className="w-full rounded-xl border border-slate-700 bg-slate-950/70 py-2 pl-9 pr-3 font-mono text-xs text-white placeholder-slate-600 focus:border-brand-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="rounded-xl bg-brand-500 px-4 py-2 text-xs font-black text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Đang tải…' : 'Xem thống kê'}
          </button>
          {pvpId && isValidPvpId(pvpId) && canForceRefresh() && (
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing || loading}
              title="Ép tải lại dữ liệu trận từ game (cần admin token)"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
            >
              {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Làm mới
            </button>
          )}
        </form>
      </div>

      {recent.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
          <span className="font-semibold uppercase tracking-wider">Gần đây:</span>
          {recent.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => submitPvp(item)}
              className={`rounded-lg border px-2 py-1 font-mono text-[10px] transition-colors cursor-pointer ${
                item === pvpId
                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-200'
                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'
              }`}
            >
              {item.slice(0, 10)}…
            </button>
          ))}
        </div>
      )}

      {!pvpId ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 px-4 py-12 text-center text-xs text-slate-500">
          Nhập pvpId của ván game ở ô phía trên để xem thống kê; hoặc mở từ nút “Round statistics” của
          từng đợt trong chi tiết trận ở mục Lịch sử.
        </div>
      ) : loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-20 text-slate-400">
          <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
          <span className="text-sm">Đang tải dữ liệu trận (lần đầu có thể mất vài giây)…</span>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 px-4 py-10 text-center space-y-3">
          <p className="text-sm text-rose-200">{error}</p>
          <button
            type="button"
            onClick={() => setReloadToken((token) => token + 1)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Thử lại
          </button>
        </div>
      ) : summary ? (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5 text-[11px] text-slate-400">
            <span className="font-mono text-xs font-bold text-white">{summary.match.pvpId}</span>
            <span>
              Thời điểm:{' '}
              {summary.match.matchTimeIso
                ? new Date(summary.match.matchTimeIso).toLocaleString('vi-VN')
                : '—'}
            </span>
            <span>Mode {summary.match.mode}</span>
            <span>{summary.match.maxRound} round</span>
            <span>{summary.players.length} người chơi</span>
            <span>Đơn vị sát thương: thang nội bộ ÷ 1.000.000</span>
            {summary.cached && <span className="text-emerald-300/80">đọc từ bộ nhớ tạm</span>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1">
              {(
                [
                  { value: 'player', label: 'Theo từng người' },
                  { value: 'compare', label: 'So sánh 8 người / round' },
                ] as const
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setMode(item.value)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    mode === item.value
                      ? 'bg-brand-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {ROUND_STATS_TOGGLE_ITEMS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={toggles[item.key]}
                  onClick={() => toggleKey(item.key)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                    toggles[item.key]
                      ? 'border-sky-500/40 bg-sky-500/10 text-sky-200'
                      : 'border-slate-800 bg-slate-950 text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div ref={panelSentinelRef} aria-hidden="true" className="h-px" />
          {maxRound === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 px-4 py-10 text-center text-xs text-slate-500">
              Trận này không có dữ liệu round chi tiết.
            </div>
          ) : mode === 'compare' ? (
            <RoundCompareGrid
              roundNumber={selectedRound}
              maxRound={maxRound}
              view={roundView}
              dict={dict}
              toggles={toggles}
              loading={roundLoading}
              onRoundChange={(round) => setSelectedRound(Math.min(Math.max(1, round), maxRound))}
            />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {players.map((player) => {
                  const active = player.gameId === activeGameId;
                  // Người chơi không còn thi đấu ở round đang xem -> xám và không bấm được.
                  const out = player.agg.maxRound < selectedRound;
                  return (
                    <button
                      key={player.gameId}
                      type="button"
                      disabled={out}
                      title={out ? `Đã bị loại sau round ${player.agg.maxRound}` : undefined}
                      onClick={() => setSelectedGameId(player.gameId)}
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                        out
                          ? 'cursor-not-allowed border-slate-800/70 bg-slate-950/40 opacity-55 grayscale'
                          : active
                            ? 'cursor-pointer border-sky-500/60 bg-sky-500/10'
                            : 'cursor-pointer border-slate-800 bg-slate-900/70 hover:border-slate-700'
                      }`}
                    >
                      <PlayerHead name={player.name} headKey={player.headKey} />
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block truncate text-[11px] font-black ${out ? 'text-slate-500' : 'text-white'}`}
                        >
                          #{player.rank} {player.name}
                        </span>
                        <span className="block text-[10px] text-slate-400">
                          {out ? (
                            <span className="font-semibold text-slate-500">
                              Đã loại · round cuối {player.agg.maxRound}
                            </span>
                          ) : (
                            <>
                              {player.agg.W}W · {player.agg.D}D · {player.agg.L}L ·{' '}
                              <span className="font-mono">{formatDamage(player.agg.dealt)}</span>
                            </>
                          )}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedPlayer && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  <KpiTile label="Số trận" value={selectedPlayer.agg.rounds} />
                  <KpiTile
                    label="W - D - L"
                    value={`${selectedPlayer.agg.W} - ${selectedPlayer.agg.D} - ${selectedPlayer.agg.L}`}
                    hint={`Chuỗi thắng dài nhất ${selectedPlayer.agg.maxWinCon}`}
                  />
                  <KpiTile
                    label="Sát thương gây"
                    value={formatDamage(selectedPlayer.agg.dealt)}
                    hint={`Hứng ${formatDamage(selectedPlayer.agg.taken)}`}
                  />
                  <KpiTile
                    label="Vàng"
                    value={`${formatInt(selectedPlayer.agg.goldIn)} / ${formatInt(selectedPlayer.agg.goldOut)}`}
                    hint="vào / ra cả trận"
                  />
                  <KpiTile
                    label="Làm mới shop"
                    value={formatInt(selectedPlayer.agg.rolls)}
                    hint={`Mua ${selectedPlayer.agg.buys} · bán ${selectedPlayer.agg.sells} · nâng sao ${selectedPlayer.agg.ups}`}
                  />
                  <KpiTile
                    label="Quân đã dùng"
                    value={selectedPlayer.agg.units.length}
                    hint={`${selectedPlayer.agg.pickEquips.length} trang bị đã chọn`}
                  />
                </div>
              )}

              <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-300">
                      Chi tiết round {selectedRound} / {maxRound}
                      {selectedPlayer ? ` · ${selectedPlayer.name}` : ''}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={selectedRound <= 1}
                        onClick={() => setSelectedRound((round) => Math.max(1, round - 1))}
                        className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-bold text-slate-200 hover:border-brand-500 disabled:opacity-40 cursor-pointer"
                      >
                        ◀ Round trước
                      </button>
                      <button
                        type="button"
                        disabled={selectedRound >= maxRound}
                        onClick={() => setSelectedRound((round) => Math.min(maxRound, round + 1))}
                        className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-bold text-slate-200 hover:border-brand-500 disabled:opacity-40 cursor-pointer"
                      >
                        Round sau ▶
                      </button>
                    </div>
                  </div>
                  {roundLoading && !selfRow ? (
                    <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-8 justify-center text-xs text-slate-400">
                      <Loader2 className="h-4 w-4 animate-spin" /> Đang tải round {selectedRound}…
                    </div>
                  ) : selfRow && selectedPlayer ? (
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                      <PlayerRoundDetail
                        row={selfRow}
                        player={selectedPlayer}
                        opponent={opponentPlayer}
                        opponentRow={opponentView?.row || null}
                        nextRow={nextRow}
                        dict={dict}
                        toggles={toggles}
                      />
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/50 px-3 py-8 text-center text-xs text-slate-500">
                      {selectedPlayer
                        ? `${selectedPlayer.name} đã bị loại trước round ${selectedRound} (round cuối: ${selectedPlayer.agg.maxRound}).`
                        : 'Chưa có dữ liệu round.'}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-300">
                    Timeline mọi round
                    {timelineLoading && <Loader2 className="ml-1.5 inline h-3.5 w-3.5 animate-spin text-sky-300" />}
                  </p>
                  {timeline ? (
                    <PlayerRoundTimeline
                      rounds={timeline.rounds}
                      selectedRound={selectedRound}
                      onSelect={setSelectedRound}
                      toggles={toggles}
                      dict={dict}
                      playerNames={playerNames}
                    />
                  ) : (
                    <p className="text-xs text-slate-500">Chưa có timeline người chơi này.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      ) : null}
      {showRoundBar && maxRound > 0 &&
        createPortal(
          <div className="pointer-events-none fixed inset-x-0 bottom-3 z-[70] flex justify-center px-3">
            <div className="pointer-events-auto flex max-w-[calc(100vw-24px)] items-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-950/92 px-2 py-1.5 shadow-2xl shadow-black/50 backdrop-blur-sm">
              <button
                type="button"
                onClick={() => jumpRound(-1)}
                disabled={selectedRound <= 1}
                aria-label="Round trước"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-slate-200 hover:border-brand-500 disabled:opacity-40 cursor-pointer"
              >
                ◀
              </button>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
                Round
                <select
                  value={Math.min(selectedRound, maxRound)}
                  onChange={(event) => setSelectedRound(Number(event.target.value))}
                  aria-label="Nhảy tới round"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] font-bold text-white focus:border-brand-500 focus:outline-none"
                >
                  {Array.from({ length: maxRound }, (_, index) => index + 1).map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
                <span className="font-mono text-slate-500">/ {maxRound}</span>
              </label>
              <button
                type="button"
                onClick={() => jumpRound(1)}
                disabled={selectedRound >= maxRound}
                aria-label="Round sau"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-slate-200 hover:border-brand-500 disabled:opacity-40 cursor-pointer"
              >
                ▶
              </button>
              <span className="mx-0.5 h-4 w-px bg-slate-700" aria-hidden="true" />
              <span className="max-w-[150px] truncate text-[11px] font-bold text-slate-400">
                {mode === 'player' ? selectedPlayer?.name || '—' : 'So sánh 8 người'}
              </span>
              <button
                type="button"
                onClick={() =>
                  panelSentinelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                title="Về đầu vùng chọn round"
                aria-label="Về đầu"
                className="rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:border-brand-500 cursor-pointer"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
