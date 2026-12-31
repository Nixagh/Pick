import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BET_OVERRIDE_NOTE_LIMIT,
  BetOutcome,
  RankedTeamResult,
  SeriesRanking,
  describeBetRules,
  settlementFromSeries,
} from '@banpick/shared';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  Loader2,
  Lock,
  RefreshCw,
  Stamp,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import { PlayerAvatar } from './PlayerAvatar';
import { adminFetch } from '../lib/adminApi';
import { applyRankingByGameId, syncRankFromGame } from '../lib/rankSyncApi';
import { notify } from '../store/useToastStore';
import { confirmAction } from '../store/useConfirmStore';
import { useModalA11y } from '../hooks/useModalA11y';
import { buildTeamViews, getTeamPalette } from '../lib/teamUi';

const ROUNDS = [1, 2, 3];

/** Bản rỗng dùng chung để `teams`/`ranking` giữ nguyên tham chiếu giữa các lần render. */
const EMPTY_TEAMS: any[] = [];
const EMPTY_RANKING: SeriesRanking = { matches: [] };

const BET_OUTCOME_TEXT: Record<BetOutcome, string> = {
  WIN: 'thắng kèo',
  LOSS: 'thua kèo',
  DRAW: 'hòa kèo',
};

const teamBadgeClass = (color?: string): string => {
  const palette = getTeamPalette(color);
  return `${palette.bgSoft} ${palette.text} border ${palette.border}`;
};

interface AdminRankingEditorModalProps {
  room: any;
  onClose: () => void;
  onSaved: (roomId: string, ranking: SeriesRanking) => void;
}

export const AdminRankingEditorModal: React.FC<AdminRankingEditorModalProps> = ({
  room,
  onClose,
  onSaved,
}) => {
  const summary = room?.matchSummary;
  const roomId = room?._id || room?.code;
  const teams: any[] = useMemo(
    () => (Array.isArray(summary?.teams) ? summary.teams : EMPTY_TEAMS),
    [summary?.teams]
  );

  const participants = useMemo(() => {
    const byId = new Map<string, any>();
    teams.forEach((team) => {
      (team?.players || []).forEach((player: any) => {
        if (!player?.id || byId.has(player.id)) return;
        byId.set(player.id, { ...player, teamId: player.teamId || team.id });
      });
    });
    return Array.from(byId.values());
  }, [teams]);

  const [localRanking, setLocalRanking] = useState<SeriesRanking | null>(null);
  const ranking: SeriesRanking = useMemo(
    () => localRanking || summary?.ranking || EMPTY_RANKING,
    [localRanking, summary?.ranking]
  );
  const matches = ranking.matches || [];

  const [selectedRound, setSelectedRound] = useState<number>(() => {
    const existing: any[] = summary?.ranking?.matches || [];
    const next = ROUNDS.find(
      (round) => !existing.some((match) => match.roundNumber === round && match.status === 'LOCKED')
    );
    return next || 1;
  });
  const [order, setOrder] = useState<string[]>(() => participants.map((player) => player.id));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [manualGameId, setManualGameId] = useState('');
  const [pvpIdInput, setPvpIdInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [betPicked, setBetPicked] = useState<string[]>([]);
  const [betNote, setBetNote] = useState('');
  const [savingBet, setSavingBet] = useState<'save' | 'clear' | null>(null);
  const [betError, setBetError] = useState<string | null>(null);
  const containerRef = useModalA11y<HTMLDivElement>(onClose);

  const currentMatch = matches.find((match) => match.roundNumber === selectedRound);
  const playerById = useMemo(
    () => new Map(participants.map((player) => [player.id, player])),
    [participants]
  );
  const teamById = useMemo(() => new Map(teams.map((team) => [team.id, team])), [teams]);
  const teamViews = useMemo(() => buildTeamViews(room?.config, teams), [room?.config, teams]);
  const teamColorById = useMemo(
    () => new Map(teamViews.map((view) => [view.id, view.color])),
    [teamViews]
  );

  /**
   * Kèo tính lại từ dữ liệu trận đang mở; override của admin nằm trong `ranking.betOverride`
   * nên `settlementFromSeries` tự áp, không cần suy thủ công.
   */
  const betSettlement = useMemo(() => {
    const results = ranking.teamResults || [];
    if (!ranking.finalizedAt || results.length === 0) return null;
    return settlementFromSeries({
      ranking,
      teams: teams.map((team) => ({
        id: team.id,
        name: team.name,
        totalScore: Number(team.totalScore) || 0,
      })),
      config: room?.config,
    });
  }, [ranking, room?.config, teams]);

  const betCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const bet of (room?.bets || []) as any[]) {
      const teamId = String(bet?.teamId ?? '');
      if (teamId) counts.set(teamId, (counts.get(teamId) || 0) + 1);
    }
    return counts;
  }, [room?.bets]);

  const currentBetWinners = betSettlement?.override?.winningTeamIds ?? betSettlement?.winningTeamIds ?? [];
  const sameBetSet = (left: string[], right: string[]): boolean =>
    left.length === right.length &&
    [...left].sort().join('|') === [...right].sort().join('|');
  const betDirty = !sameBetSet(betPicked, currentBetWinners);

  // Nạp lại tick mỗi lần kết luận kèo đổi (lưu xếp hạng, đổi trận, bỏ sửa) để form không lệch dữ liệu.
  const betSignature = betSettlement
    ? `${betSettlement.teams.map((line) => `${line.teamId}:${line.betOutcome}`).join('|')}:${
        betSettlement.override?.updatedAt ?? 0
      }`
    : 'none';
  useEffect(() => {
    setBetPicked(currentBetWinners);
    setBetNote(betSettlement?.override?.note ?? '');
    setBetError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [betSignature]);

  // Trận mới có snapshot Game ID: mặc định dùng người đầu tiên trong thứ tự.
  // Trận cũ chưa có snapshot: Admin nhập Game ID tay (không lưu DB).
  const autoSyncSource = useMemo(() => {
    for (const playerId of order) {
      const player = playerById.get(playerId);
      if (player?.gameId) return player;
    }
    return null;
  }, [order, playerById]);
  const syncGameId = manualGameId.trim().toUpperCase() || autoSyncSource?.gameId || '';
  const busy = saving || syncing || savingBet !== null;

  const participantKey = participants.map((player) => player.id).join('|');
  const matchSignature = currentMatch ? `${currentMatch.updatedAt}:${currentMatch.status}` : 'none';

  useEffect(() => {
    if (currentMatch) {
      setOrder(
        [...currentMatch.entries]
          .sort((a, b) => a.placement - b.placement)
          .map((entry) => entry.playerId)
      );
    } else {
      setOrder(participants.map((player) => player.id));
    }
    setPvpIdInput(typeof (currentMatch as any)?.pvpId === 'string' ? (currentMatch as any).pvpId : '');
    setDirty(false);
    setError(null);
  }, [selectedRound, matchSignature, participantKey]);

  const savedPvpId = typeof (currentMatch as any)?.pvpId === 'string' ? (currentMatch as any).pvpId : '';
  const pvpDirty = pvpIdInput.trim() !== savedPvpId;

  const previewTeamResults = useMemo<RankedTeamResult[]>(() => {
    const teamPointTotals = new Map<string, number>();
    order.forEach((playerId, index) => {
      const player = playerById.get(playerId);
      if (!player?.teamId) return;
      teamPointTotals.set(player.teamId, (teamPointTotals.get(player.teamId) || 0) + index + 1);
    });

    const results: RankedTeamResult[] = teams.map((team) => ({
      teamId: team.id,
      teamName: team.name,
      totalPoints: teamPointTotals.get(team.id) || 0,
      rank: 0,
      result: 'DRAW',
    }));
    if (results.length === 0) return results;

    const sorted = [...results].sort((a, b) => a.totalPoints - b.totalPoints);
    let previousPoints: number | null = null;
    let currentRank = 0;
    sorted.forEach((team, index) => {
      if (previousPoints === null || team.totalPoints !== previousPoints) {
        currentRank = index + 1;
        previousPoints = team.totalPoints;
      }
      team.rank = currentRank;
    });

    const totals = results.map((team) => team.totalPoints);
    const minPoints = Math.min(...totals);
    const maxPoints = Math.max(...totals);
    const allEqual = totals.every((total) => total === totals[0]);
    results.forEach((team) => {
      if (allEqual) team.result = 'DRAW';
      else if (team.totalPoints === minPoints) team.result = 'WIN';
      else if (team.totalPoints === maxPoints) team.result = 'LOSS';
      else team.result = 'DRAW';
    });

    return results;
  }, [order, playerById, teams]);

  const displayedTeamResults =
    !currentMatch || dirty ? previewTeamResults : currentMatch.teamResults;
  const lockedCount = matches.filter((match) => match.status === 'LOCKED').length;

  const movePlayer = (fromIndex: number, toIndex: number) => {
    if (busy || toIndex < 0 || toIndex >= order.length || fromIndex === toIndex) return;
    setOrder((previous) => {
      const next = [...previous];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
    setDirty(true);
  };

  const handleDrop = (toIndex: number) => {
    if (draggedIndex === null) return;
    movePlayer(draggedIndex, toIndex);
    setDraggedIndex(null);
  };

  const handleSave = async () => {
    if (busy || order.length === 0) return;
    if (currentMatch?.status === 'LOCKED') {
      const confirmed = await confirmAction({
        title: 'Ghi đè kết quả đã khóa',
        message: `Ghi đè kết quả xếp hạng đã khóa của đợt ${selectedRound}?`,
        confirmLabel: 'Ghi đè',
        tone: 'warning',
      });
      if (!confirmed) return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await adminFetch(
        `${import.meta.env.VITE_BACKEND_URL || ''}/api/admin/history/${encodeURIComponent(
          roomId
        )}/ranking/${selectedRound}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerIds: order, pvpId: pvpIdInput.trim() }),
        }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || 'Không thể lưu kết quả xếp hạng');
      }
      const data = await res.json();
      const nextRanking: SeriesRanking = data.ranking || ranking;
      setLocalRanking(nextRanking);
      onSaved(roomId, nextRanking);
      notify.success(`Đã lưu xếp hạng đợt ${selectedRound}`);
    } catch (err: any) {
      setError(err.message || 'Không thể lưu kết quả xếp hạng');
    } finally {
      setSaving(false);
    }
  };

  const handleSync = async () => {
    if (busy) return;
    if (!syncGameId) {
      setError('Cần nhập Game ID để đồng bộ');
      return;
    }

    if (dirty) {
      const confirmed = await confirmAction({
        title: 'Đồng bộ từ game',
        message:
          'Thứ hạng đang chỉnh tay chưa lưu sẽ bị thay thế bằng kết quả trận mới nhất từ game. Tiếp tục?',
        confirmLabel: 'Đồng bộ',
        tone: 'warning',
      });
      if (!confirmed) return;
    }

    setSyncing(true);
    setError(null);
    try {
      const data = await syncRankFromGame(syncGameId, 7);
      // Trận cũ chưa có snapshot Game ID: khớp thêm theo tên hiển thị.
      const result = applyRankingByGameId(data.ranking, participants, order, {
        fallbackByName: true,
      });

      if (result.matchedCount === 0) {
        setError(
          `Không khớp được người chơi nào theo Game ID/tên. Kiểm tra lại Game ID hoặc tên hiển thị của trận.`
        );
        return;
      }

      setOrder(result.order);
      setDirty(true);
      const syncedPvpId = data.match?.pvpId;
      if (syncedPvpId && result.matchedCount > 0) setPvpIdInput(syncedPvpId);

      if (result.unmatched.length > 0) {
        notify.warning(
          `Đã đồng bộ ${result.matchedCount}/${participants.length} người chơi. Chưa khớp: ${result.unmatched
            .map((player) => player.displayName)
            .join(', ')}`
        );
      } else {
        notify.success(`Đã đồng bộ ${result.matchedCount}/${participants.length} người chơi`);
      }
    } catch (err: any) {
      setError(err.message || 'Không đồng bộ được thứ hạng từ game');
    } finally {
      setSyncing(false);
    }
  };

  /** Gửi danh sách đội thắng kèo; `null` là xóa override để kết luận quay về theo luật. */
  const submitBetOverride = async (winningTeamIds: string[] | null) => {
    setSavingBet(winningTeamIds ? 'save' : 'clear');
    setBetError(null);
    try {
      const res = await adminFetch(
        `${import.meta.env.VITE_BACKEND_URL || ''}/api/admin/history/${encodeURIComponent(
          roomId
        )}/bet-override`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            winningTeamIds ? { winningTeamIds, note: betNote.trim() } : { winningTeamIds: null }
          ),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Không lưu được kèo đã sửa');
      const nextRanking: SeriesRanking = data.ranking || ranking;
      setLocalRanking(nextRanking);
      onSaved(roomId, nextRanking);
      const granted = data.rewards?.granted ?? 0;
      const revoked = data.rewards?.revoked ?? 0;
      notify.success(
        winningTeamIds
          ? `Đã lưu kèo · token cấp ${granted}, thu ${revoked}`
          : `Đã bỏ sửa kèo · token cấp ${granted}, thu ${revoked}`
      );
    } catch (err: any) {
      setBetError(err.message || 'Không lưu được kèo đã sửa');
    } finally {
      setSavingBet(null);
    }
  };

  if (!room) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Xếp hạng trận đã lưu · phòng ${room.code}`}
        className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-5 py-4 backdrop-blur sm:px-6">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 font-black text-white">
              <Trophy className="w-5 h-5 shrink-0 text-amber-400" />
              Xếp hạng trận đã lưu
              <span className="font-mono text-amber-400">· {room.code}</span>
            </h3>
            <p className="mt-1 text-[11px] text-slate-400">
              Admin lưu sẽ khóa đợt ngay và cập nhật bảng xếp hạng 5 trận gần nhất. Điểm hạng giữ nguyên theo từng
              trận đã chơi.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng chỉnh xếp hạng"
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 p-5 sm:p-6">
        {participants.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-500">
            Trận đấu này không có dữ liệu đội hình để xếp hạng.
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="grid flex-1 grid-cols-3 gap-2">
                {ROUNDS.map((round) => {
                  const match = matches.find((item) => item.roundNumber === round);
                  const active = selectedRound === round;
                  return (
                    <button
                      key={round}
                      type="button"
                      disabled={syncing}
                      onClick={() => setSelectedRound(round)}
                      className={`p-2.5 rounded-xl border text-left transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
                        active
                          ? 'bg-indigo-500/15 border-indigo-500/40 text-white'
                          : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span className="block text-xs font-black">Đợt {round}</span>
                      <span className="block text-[10px] mt-0.5 font-semibold">
                        {match?.status === 'LOCKED' ? 'Đã khóa' : match ? 'Nháp' : 'Chưa xếp'}
                      </span>
                    </button>
                  );
                })}
              </div>
              <span className="shrink-0 rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-[10px] font-bold text-slate-300">
                {lockedCount}/3
              </span>
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_190px] gap-4">
              <div className="space-y-1.5">
                {order.map((playerId, index) => {
                  const player = playerById.get(playerId);
                  if (!player) return null;
                  return (
                    <div
                      key={playerId}
                      draggable={!busy}
                      onDragStart={() => setDraggedIndex(index)}
                      onDragEnd={() => setDraggedIndex(null)}
                      onDragOver={(event) => {
                        if (!busy) event.preventDefault();
                      }}
                      onDrop={() => handleDrop(index)}
                      className={`p-2 rounded-xl border flex items-center gap-2 transition-all ${
                        draggedIndex === index
                          ? 'opacity-50 border-indigo-500/60 bg-indigo-500/10'
                          : 'bg-slate-950/70 border-slate-800'
                      } ${busy ? '' : 'cursor-grab active:cursor-grabbing'}`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg shrink-0 flex items-center justify-center text-xs font-black border ${
                          index === 0
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {index + 1}
                      </span>
                      <GripVertical className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                      <PlayerAvatar
                        displayName={player.displayName}
                        avatarUrl={player.avatarUrl}
                        className="h-8 w-8 border border-slate-700"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold text-white">
                          {player.displayName}
                        </span>
                        <span className="block text-[10px] text-slate-500">
                          {teamById.get(player.teamId)?.name || 'Không có đội'} · {player.score} điểm
                          {player.gameId ? ` · ${player.gameId}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => movePlayer(index, index - 1)}
                          disabled={busy || index === 0}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 transition-colors cursor-pointer"
                          title="Đưa lên"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => movePlayer(index, index + 1)}
                          disabled={busy || index === order.length - 1}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 transition-colors cursor-pointer"
                          title="Đưa xuống"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <aside className="space-y-3">
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div>
                    <h4 className="text-[11px] font-bold text-white uppercase tracking-wider">
                      Điểm hạng theo đội
                    </h4>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Tổng điểm thấp hơn thắng · {dirty || !currentMatch ? 'đang tạm tính' : 'đã lưu'}
                    </p>
                  </div>
                  {displayedTeamResults.map((teamResult) => (
                    <div
                      key={teamResult.teamId}
                      className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${teamBadgeClass(
                        teamColorById.get(teamResult.teamId)
                      )}`}
                    >
                      <div className="min-w-0">
                        <span className="block text-[11px] font-bold truncate">
                          #{teamResult.rank} {teamById.get(teamResult.teamId)?.name || teamResult.teamName}
                        </span>
                        <span className="block text-[10px] opacity-80">
                          {teamResult.result === 'WIN'
                            ? 'Thắng đợt này'
                            : teamResult.result === 'LOSS'
                              ? 'Thua đợt này'
                              : 'Hòa'}
                        </span>
                      </div>
                      <span className="text-base font-black tabular-nums">{teamResult.totalPoints}</span>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 space-y-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-sky-200/80">
                    Game ID để đồng bộ (không lưu)
                  </label>
                  <input
                    value={manualGameId}
                    onChange={(event) => setManualGameId(event.target.value.toUpperCase())}
                    placeholder={autoSyncSource?.gameId || 'GXVKZH'}
                    maxLength={16}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs uppercase text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSync}
                    disabled={!syncGameId || busy}
                    className="w-full py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 disabled:opacity-40 disabled:cursor-not-allowed text-sky-200 font-bold text-[11px] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {syncing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>{syncing ? 'Đang đồng bộ...' : 'Đồng bộ từ game'}</span>
                  </button>
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    {autoSyncSource?.gameId
                      ? `Mặc định dùng Game ID của ${autoSyncSource.displayName} (${autoSyncSource.gameId}).`
                      : 'Trận cũ chưa có Game ID: nhập tay để đồng bộ; người chơi được khớp thêm theo tên.'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    pvpId ván game của đợt {selectedRound} (không bắt buộc)
                  </label>
                  <input
                    value={pvpIdInput}
                    onChange={(event) => setPvpIdInput(event.target.value.trim())}
                    placeholder="Tự điền khi đồng bộ từ game; để trống để xoá"
                    maxLength={64}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white placeholder-slate-600 focus:border-indigo-500 focus:outline-none"
                  />
                  <p className="text-[10px] leading-relaxed text-slate-500">
                    Dùng để mở Round statistics cho đợt này từ chi tiết trận. Lưu với ô trống sẽ xoá pvpId.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={busy || (!!currentMatch && !dirty && !pvpDirty)}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                  <span>{saving ? 'Đang lưu...' : `Lưu & khóa đợt ${selectedRound}`}</span>
                </button>
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  Kéo thả hoặc dùng mũi tên để đổi hạng. Lưu lại đợt đã khóa sẽ ghi đè kết quả cũ.
                </p>
              </aside>
            </div>

            {betSettlement && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
                    <Stamp className="w-3.5 h-3.5 text-amber-400" />
                    Kèo theo trận
                  </h4>
                  <span
                    className={`text-[10px] font-semibold ${
                      betSettlement.overridden ? 'text-amber-300' : 'text-slate-500'
                    }`}
                  >
                    {betSettlement.overridden
                      ? `admin đã sửa · ${new Date(betSettlement.override?.updatedAt || Date.now()).toLocaleString(
                          'vi-VN'
                        )} · ${betSettlement.override?.updatedBy || 'ADMIN'}`
                      : 'đang theo luật kèo'}
                  </span>
                </div>
                <p className="text-[10px] leading-relaxed text-slate-400">
                  Tick đội thắng kèo. Kèo chỉ quyết định người bet nộp hay nhận, còn % chia tiền của
                  thành viên đội theo hạng trận. {describeBetRules(betSettlement)}
                </p>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {betSettlement.teams.map((line) => {
                    const active = betPicked.includes(line.teamId);
                    const palette = getTeamPalette(teamColorById.get(line.teamId));
                    return (
                      <button
                        key={line.teamId}
                        type="button"
                        disabled={busy}
                        aria-pressed={active}
                        onClick={() =>
                          setBetPicked((previous) =>
                            previous.includes(line.teamId)
                              ? previous.filter((teamId) => teamId !== line.teamId)
                              : [...previous, line.teamId]
                          )
                        }
                        className={`rounded-lg border p-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          active
                            ? `${palette.bgSoft} ${palette.border} ${palette.text}`
                            : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <span className="block truncate text-[11px] font-bold">
                          {active && <Check className="mr-1 inline h-3 w-3" />}
                          {teamById.get(line.teamId)?.name || line.teamName}
                        </span>
                        <span className="block text-[10px] opacity-80">
                          hạng {line.seriesRank} · {betCounts.get(line.teamId) || 0} kèo ·{' '}
                          {BET_OUTCOME_TEXT[line.betOutcome]}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {betDirty && betPicked.length === 0 && (
                  <p className="text-[10px] font-semibold text-amber-300">
                    Không đội nào được tick ⇒ sau khi lưu sẽ không có đội thắng kèo, mọi người bet đều thua.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={betNote}
                    onChange={(event) => setBetNote(event.target.value)}
                    maxLength={BET_OVERRIDE_NOTE_LIMIT}
                    placeholder="Ghi chú lý do sửa kèo (không bắt buộc)"
                    className="min-w-[180px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy || !betDirty}
                    onClick={() => void submitBetOverride(betPicked)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-200 border border-amber-500/30 hover:bg-amber-500/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {savingBet === 'save' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Stamp className="h-3.5 w-3.5" />}
                    Lưu kèo
                  </button>
                  {betSettlement.overridden && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void submitBetOverride(null)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      {savingBet === 'clear' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Undo2 className="h-3.5 w-3.5" />
                      )}
                      Bỏ sửa
                    </button>
                  )}
                </div>

                {betSettlement.override?.note && (
                  <p className="text-[10px] text-slate-500">Ghi chú đã lưu: {betSettlement.override.note}</p>
                )}
                {betError && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-[11px] text-rose-300">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{betError}</span>
                  </div>
                )}
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  Lưu kèo sẽ tính lại huy hiệu hoạt động và cộng/thu token thắng kèo của người bet theo
                  danh sách vừa chọn.
                </p>
              </div>
            )}
          </>
        )}
        </div>
      </div>
    </div>,
    document.body
  );
};
