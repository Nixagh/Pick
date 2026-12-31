import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Player, RankedTeamResult } from '@banpick/shared';
import confetti from 'canvas-confetti';
import { useRoomStore } from '../store/useRoomStore';
import { socket } from '../socket';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerName } from './PlayerName';
import { confirmAction } from '../store/useConfirmStore';
import { notify } from '../store/useToastStore';
import { applyRankingByGameId, syncRankFromGame } from '../lib/rankSyncApi';
import { playSfx } from '../lib/sfx';
import { buildTeamViews, getTeamPalette } from '../lib/teamUi';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Crown,
  GripVertical,
  Loader2,
  Lock,
  LockOpen,
  RefreshCw,
  Save,
  Trophy,
  UserCog,
} from 'lucide-react';

const ROUNDS = [1, 2, 3];

const teamBadgeClass = (color?: string): string => {
  const palette = getTeamPalette(color);
  return `${palette.bgSoft} ${palette.text} border ${palette.border}`;
};

export const RankingPanel: React.FC = () => {
  const { roomState, currentRole, myPlayerId } = useRoomStore();
  const isHost = currentRole === 'HOST';
  const tempHostPlayerId = roomState?.tempHostPlayerId;
  const isTempHost = !!tempHostPlayerId && tempHostPlayerId === myPlayerId;
  // Vào phòng lúc đã FINISHED thì chỉ là khán giả: id không nằm trong allPlayers nên server sẽ
  // trả "Người chơi không ở trong phòng" nếu cho bấm nhận quyền.
  const isSpectator = !!myPlayerId && !roomState?.allPlayers.some((player) => player.id === myPlayerId);
  const summary = roomState?.matchSummary;
  const ranking = summary?.ranking;
  const matches = ranking?.matches || [];

  const revealedRounds = useMemo(() => {
    const rounds = new Set((summary?.clanResults || []).map((result) => result.rollNumber));
    return Array.from(rounds).sort((a, b) => a - b);
  }, [summary?.clanResults]);

  const participants = useMemo(() => {
    const byId = new Map<string, Player>();
    (summary?.teams || []).forEach((team) => {
      team.players.forEach((player) => {
        if (!byId.has(player.id)) byId.set(player.id, player);
      });
    });
    return Array.from(byId.values());
  }, [summary?.teams]);

  const teams = summary?.teams || [];

  const [selectedRound, setSelectedRound] = useState<number>(revealedRounds[0] || 1);
  const [order, setOrder] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [tempHosting, setTempHosting] = useState(false);
  // pvpId trả từ đồng bộ rank theo từng đợt; gửi kèm lúc lưu/khóa để mở Round statistics từ lịch sử.
  const [roundPvpIds, setRoundPvpIds] = useState<Record<number, string>>({});

  const currentMatch = matches.find((match) => match.roundNumber === selectedRound);
  const isLocked = currentMatch?.status === 'LOCKED';

  const playerById = useMemo(
    () => new Map(participants.map((player) => [player.id, player])),
    [participants]
  );
  const teamById = useMemo(() => new Map(teams.map((team) => [team.id, team])), [teams]);
  // Người đầu tiên trong thứ tự hiện tại đã liên kết Game ID; người chơi khác trong trận
  // vẫn được lấy thứ hạng qua chi tiết trận mà Game ID này trả về.
  const syncSource = useMemo(() => {
    for (const playerId of order) {
      const player = playerById.get(playerId);
      if (player?.gameId) return player;
    }
    return null;
  }, [order, playerById]);
  const participantKey = useMemo(() => participants.map((player) => player.id).join('|'), [participants]);
  const matchSignature = currentMatch
    ? `${currentMatch.updatedAt}:${currentMatch.status}`
    : 'none';

  useEffect(() => {
    if (revealedRounds.length === 0) return;
    if (!revealedRounds.includes(selectedRound)) {
      setSelectedRound(revealedRounds[revealedRounds.length - 1]);
    }
  }, [revealedRounds, selectedRound]);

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
    setDirty(false);
    setError(null);
  }, [selectedRound, matchSignature, participantKey]);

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

    const teamTotals = results.map((team) => team.totalPoints);
    const minPoints = Math.min(...teamTotals);
    const maxPoints = Math.max(...teamTotals);
    const allEqual = teamTotals.every((total) => total === teamTotals[0]);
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
  const seriesFinalized = !!ranking?.finalizedAt && !!ranking.playerResults && !!ranking.teamResults;

  const seriesFinalizedRef = useRef<boolean | null>(null);
  useEffect(() => {
    const wasFinalized = seriesFinalizedRef.current;
    seriesFinalizedRef.current = seriesFinalized;
    if (wasFinalized !== false || !seriesFinalized) return;
    playSfx('series.win');
    confetti({ particleCount: 160, spread: 90, origin: { y: 0.65 } });
  }, [seriesFinalized]);

  if (!roomState || !summary || participants.length === 0) return null;

  const teamViews = buildTeamViews(roomState.config, summary.teams);
  const teamColorById = new Map(teamViews.map((view) => [view.id, view.color]));
  const teamColor = (teamId?: string) => (teamId ? teamColorById.get(teamId) : undefined);

  const canEdit = isHost && !isLocked;
  const busy = saving || syncing || tempHosting;

  /** Host thật mất kết nối thì người trong phòng tự nhận quyền để chốt tiếp 3 đợt. */
  const handleClaimTempHost = async () => {
    if (!roomState || busy) return;
    const confirmed = await confirmAction({
      title: 'Nhận quyền host tạm thời',
      message:
        'Bạn sẽ thao tác thay Host (xếp hạng, khóa trận) tới khi Host thật lấy lại quyền hoặc sau 60 phút. Cả phòng sẽ thấy bạn đang giữ quyền.',
      confirmLabel: 'Nhận quyền',
      tone: 'warning',
    });
    if (!confirmed) return;
    setTempHosting(true);
    setError(null);
    socket.emit('CLAIM_TEMP_HOST', { roomCode: roomState.code }, (res) => {
      setTempHosting(false);
      if (!res?.success) {
        playSfx('ui.error');
        setError(res?.error || 'Không nhận được quyền host tạm thời');
        return;
      }
      playSfx('ui.success');
      notify.success('Bạn là host tạm thời');
    });
  };

  const handleReleaseTempHost = () => {
    if (!roomState || busy) return;
    setTempHosting(true);
    setError(null);
    socket.emit('REVOKE_TEMP_HOST', { roomCode: roomState.code }, (res) => {
      setTempHosting(false);
      if (!res?.success) {
        playSfx('ui.error');
        setError(res?.error || 'Không nhả được quyền host tạm thời');
        return;
      }
      playSfx('ui.click');
      notify.info('Đã nhả quyền host tạm thời');
    });
  };

  const movePlayer = (fromIndex: number, toIndex: number) => {
    if (!canEdit || syncing) return;
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= order.length) return;
    setOrder((previous) => {
      const next = [...previous];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
    setDirty(true);
    playSfx('ui.click');
  };

  const handleDrop = (toIndex: number) => {
    if (draggedIndex === null) return;
    movePlayer(draggedIndex, toIndex);
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleSave = () => {
    if (!canEdit || busy) return;
    setSaving(true);
    setError(null);
    socket.emit(
      'SAVE_RANKING',
      {
        roomCode: roomState.code,
        roundNumber: selectedRound,
        playerIds: order,
        pvpId: roundPvpIds[selectedRound],
      },
      (res) => {
        setSaving(false);
        if (!res?.success) {
          playSfx('ui.error');
          setError(res?.error || 'Không thể lưu bảng xếp hạng');
          return;
        }
        setDirty(false);
        playSfx('ranking.save');
      }
    );
  };

  const handleLock = async () => {
    if (!canEdit || busy) return;
    const confirmed = await confirmAction({
      title: 'Khóa kết quả',
      message: `Khóa kết quả trận ${selectedRound}? Sau khi khóa, chỉ có thể mở lại để sửa.`,
      confirmLabel: 'Khóa',
      tone: 'warning',
    });
    if (!confirmed) return;
    setSaving(true);
    setError(null);
    socket.emit(
      'LOCK_RANKING',
      {
        roomCode: roomState.code,
        roundNumber: selectedRound,
        playerIds: order,
        pvpId: roundPvpIds[selectedRound],
      },
      (res) => {
        setSaving(false);
        if (!res?.success) {
          playSfx('ui.error');
          setError(res?.error || 'Không thể khóa trận');
          return;
        }
        setDirty(false);
        playSfx('ranking.lock');
      }
    );
  };

  const handleUnlock = async () => {
    if (!isHost || busy) return;
    const confirmed = await confirmAction({
      title: 'Mở khóa kết quả',
      message: `Mở khóa trận ${selectedRound} để chỉnh lại thứ hạng?`,
      confirmLabel: 'Mở khóa',
      tone: 'warning',
    });
    if (!confirmed) return;
    setSaving(true);
    setError(null);
    socket.emit(
      'UNLOCK_RANKING',
      { roomCode: roomState.code, roundNumber: selectedRound },
      (res) => {
        setSaving(false);
        if (!res?.success) {
          playSfx('ui.error');
          setError(res?.error || 'Không thể mở khóa trận');
          return;
        }
        playSfx('ui.success');
      }
    );
  };

  const handleSync = async () => {
    if (!canEdit || busy) return;
    if (!syncSource?.gameId) {
      setError('Chưa có người chơi nào liên kết Game ID để đồng bộ');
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
    playSfx('ranking.sync');
    try {
      const data = await syncRankFromGame(syncSource.gameId, 7);
      const result = applyRankingByGameId(data.ranking, participants, order);

      if (result.matchedCount === 0) {
        playSfx('ui.error');
        setError(
          `Không khớp được người chơi nào theo Game ID. Kiểm tra Game ID của: ${participants
            .map((player) => player.displayName)
            .join(', ')}`
        );
        return;
      }

      setOrder(result.order);
      setDirty(true);
      const syncedPvpId = data.match?.pvpId;
      if (syncedPvpId && result.matchedCount > 0) {
        setRoundPvpIds((prev) => ({ ...prev, [selectedRound]: syncedPvpId }));
      }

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
      playSfx('ui.error');
      setError(err.message || 'Không đồng bộ được thứ hạng từ game');
    } finally {
      setSyncing(false);
    }
  };

  const winningTeam = ranking?.winningTeamId ? teamById.get(ranking.winningTeamId) : null;

  return (
    <section className="bg-slate-900 border border-indigo-500/20 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-xs font-bold mb-2">
            <Trophy className="w-3.5 h-3.5" />
            <span>XẾP HẠNG NGƯỜI CHƠI · MỖI ĐỢT QUAY LÀ 1 TRẬN</span>
          </div>
          <h2 className="text-2xl font-black text-white">Xếp Hạng 1 → {participants.length}</h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
            Host kéo thả để xếp hạng toàn bộ người chơi sau mỗi đợt quay Tộc/Hệ. Điểm hạng càng thấp càng tốt;
            đội có tổng điểm cao hơn thua. Đủ 3 trận khóa, hệ thống tự chốt thắng/thua.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-bold text-slate-300">
            Đã khóa {lockedCount}/3 trận
          </span>
          {seriesFinalized && (
            <span className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs font-bold text-emerald-300 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" /> Đã chốt series
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Nút ẩn đặt ngoài nhánh "đã mở đợt" vì muốn mở đợt Tộc/Hệ cũng cần quyền host. */}
      {!isHost && !isSpectator && (
        <button
          type="button"
          onClick={handleClaimTempHost}
          disabled={busy}
          title="Nhận quyền thao tác thay Host"
          className="flex items-center gap-1.5 text-[10px] text-slate-400 opacity-25 transition-opacity hover:text-amber-300 hover:opacity-100 focus:text-amber-300 focus:opacity-100 disabled:opacity-10"
        >
          <UserCog className="w-3 h-3 shrink-0" />
          <span>Host tạm thời</span>
        </button>
      )}

      {isTempHost && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2">
          <span className="flex items-center gap-1.5 text-[10px] font-bold text-amber-300">
            <UserCog className="w-3 h-3 shrink-0" />
            Bạn đang là host tạm thời
          </span>
          <button
            type="button"
            onClick={handleReleaseTempHost}
            disabled={busy}
            className="text-[10px] font-bold text-amber-200 underline underline-offset-2 hover:text-white disabled:opacity-40"
          >
            Nhả quyền
          </button>
        </div>
      )}

      {revealedRounds.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-800 rounded-xl">
          Hãy công bố ít nhất một đợt Tộc/Hệ ở trên để bắt đầu xếp hạng.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {ROUNDS.map((round) => {
              const revealed = revealedRounds.includes(round);
              const match = matches.find((item) => item.roundNumber === round);
              const statusLabel = !revealed
                ? 'Chưa mở'
                : match?.status === 'LOCKED'
                  ? 'Đã khóa'
                  : match
                    ? 'Nháp'
                    : 'Chưa xếp';
              const active = selectedRound === round;

              return (
                <button
                  key={round}
                  type="button"
                  disabled={!revealed || syncing}
                  onClick={() => {
                    playSfx('ui.click');
                    setSelectedRound(round);
                  }}
                  className={`p-3 rounded-xl border text-left transition-all disabled:cursor-not-allowed ${
                    active
                      ? 'bg-indigo-500/15 border-indigo-500/40 text-white'
                      : revealed
                        ? 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                        : 'bg-slate-950/30 border-slate-800/60 text-slate-600 cursor-not-allowed'
                  }`}
                >
                  <span className="block text-xs font-black">Đợt {round}</span>
                  <span className="block text-[10px] mt-1 font-semibold">{statusLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-5">
            <div className="space-y-2">
              {order.map((playerId, index) => {
                const player = playerById.get(playerId);
                if (!player) return null;
                const team = player.teamId ? teamById.get(player.teamId) : undefined;
                const draggable = canEdit && !syncing;

                return (
                  <div
                    key={playerId}
                    draggable={draggable}
                    onDragStart={() => {
                      playSfx('ui.click');
                      setDraggedIndex(index);
                    }}
                    onDragEnd={() => {
                      setDraggedIndex(null);
                      setDragOverIndex(null);
                    }}
                    onDragOver={(event) => {
                      if (!draggable) return;
                      event.preventDefault();
                      if (dragOverIndex !== index) setDragOverIndex(index);
                    }}
                    onDrop={() => handleDrop(index)}
                    className={`p-3 rounded-xl border flex items-center gap-3 transition-all ${
                      draggedIndex === index
                        ? 'opacity-50 border-indigo-500/60 bg-indigo-500/10'
                        : 'bg-slate-950/70 border-slate-800'
                    } ${
                      draggedIndex !== null && dragOverIndex === index && draggedIndex !== index
                        ? 'animate-row-lift border-indigo-400/50'
                        : ''
                    } ${draggable ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg shrink-0 flex items-center justify-center text-sm font-black border ${
                        index === 0
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/30 animate-chip-bounce'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      {index + 1}
                    </span>

                    {draggable && (
                      <GripVertical className="w-4 h-4 text-slate-600 shrink-0" />
                    )}

                    <PlayerAvatar
                      displayName={player.displayName}
                      avatarUrl={player.avatarUrl}
                      className="h-9 w-9 border border-slate-700"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold text-white text-sm truncate">
                          {player.displayName}
                        </span>
                        {player.isCaptain && (
                          <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        )}
                        {player.id === tempHostPlayerId && (
                          <UserCog
                            className="w-3.5 h-3.5 text-amber-300 shrink-0"
                            aria-label="Host tạm thời"
                          />
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {team?.name || 'Không có đội'} · {player.score} điểm
                        {player.gameId ? ` · ${player.gameId}` : ''}
                      </span>
                    </div>

                    {team && (
                      <span
                        className={`hidden sm:inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${teamBadgeClass(
                          teamColor(player.teamId)
                        )}`}
                      >
                        {team.name}
                      </span>
                    )}

                    {draggable && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => movePlayer(index, index - 1)}
                          disabled={index === 0}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 transition-colors"
                          title="Đưa lên"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => movePlayer(index, index + 1)}
                          disabled={index === order.length - 1}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 transition-colors"
                          title="Đưa xuống"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <aside className="space-y-4">
              {seriesFinalized ? (
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div>
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                      Điểm hạng theo đội
                    </h4>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Tổng điểm thấp hơn thắng · {dirty ? 'đang tạm tính' : 'theo dữ liệu đã lưu'}
                    </p>
                  </div>
                  {displayedTeamResults.map((teamResult) => {
                    const team = teamById.get(teamResult.teamId);
                    return (
                      <div
                        key={teamResult.teamId}
                        className={`p-3 rounded-lg border flex items-center justify-between gap-2 ${teamBadgeClass(
                          teamColor(teamResult.teamId)
                        )}`}
                      >
                        <div className="min-w-0">
                          <span className="block text-xs font-bold truncate">
                            #{teamResult.rank} {team?.name || teamResult.teamName}
                          </span>
                          <span className="block text-[10px] opacity-80">
                            {teamResult.result === 'WIN'
                              ? 'Thắng trận này'
                              : teamResult.result === 'LOSS'
                                ? 'Thua trận này'
                                : 'Hòa'}
                          </span>
                        </div>
                        <span className="text-lg font-black tabular-nums">{teamResult.totalPoints}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-slate-800 px-3 py-2 text-[10px] text-slate-500">
                  Điểm hạng theo đội từng đợt hiện sau khi khóa đủ 3 trận.
                </p>
              )}

              {isHost && (
                <div className="space-y-2">
                  {!isLocked ? (
                    <>
                      <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 space-y-2">
                        <button
                          type="button"
                          onClick={handleSync}
                          disabled={!syncSource || busy}
                          title={
                            syncSource?.gameId
                              ? `Dùng Game ID ${syncSource.gameId} của ${syncSource.displayName}`
                              : 'Chưa có người chơi nào liên kết Game ID'
                          }
                          className="w-full py-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 disabled:opacity-40 disabled:cursor-not-allowed text-sky-200 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          {syncing ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <RefreshCw className="w-4 h-4" />
                          )}
                          <span>{syncing ? 'Đang đồng bộ...' : 'Đồng bộ từ game'}</span>
                        </button>
                        <p className="text-[10px] text-slate-400 leading-relaxed">
                          {syncSource?.gameId
                            ? `Dùng Game ID của ${syncSource.displayName} (${syncSource.gameId}), chỉ áp cho đợt ${selectedRound}.`
                            : 'Chưa có người chơi nào liên kết Game ID. Cập nhật trong tab Tài khoản.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleSave}
                        disabled={!dirty || busy}
                        className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors"
                      >
                        <Save className="w-4 h-4" />
                        <span>{saving ? 'Đang lưu...' : 'Lưu nháp'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleLock}
                        disabled={busy}
                        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all"
                      >
                        <Lock className="w-4 h-4" />
                        <span>Khóa trận {selectedRound}</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleUnlock}
                      disabled={busy}
                      className="w-full py-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 disabled:opacity-50 text-amber-300 font-bold text-xs flex items-center justify-center gap-2 transition-colors"
                    >
                      <LockOpen className="w-4 h-4" />
                      <span>Mở khóa trận {selectedRound}</span>
                    </button>
                  )}
                  <p className="text-[10px] text-slate-500 leading-relaxed">
                    Kéo thả hoặc dùng mũi tên để đổi hạng. Sau khi đủ 3 trận khóa, kết quả series và W/L
                    được chốt tự động.
                  </p>
                </div>
              )}

              {!isHost && (
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  Chỉ Host mới có quyền xếp hạng và khóa trận. Kết quả sẽ cập nhật realtime cho mọi người.
                </p>
              )}
            </aside>
          </div>
        </>
      )}

      {seriesFinalized && ranking?.teamResults && ranking.playerResults && (
        <div className="border border-emerald-500/30 bg-emerald-950/20 rounded-2xl p-5 space-y-5 animate-card-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-500/20 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <Trophy className="w-5 h-5 animate-trophy-float" />
              </div>
              <div>
                <h3 className="text-base font-black text-white">Kết Quả Series 3 Trận</h3>
                <p className="text-xs text-slate-400">
                  Tổng điểm hạng thấp hơn thắng · đã cập nhật số trận thắng/thua từng người
                </p>
              </div>
            </div>
            <span className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs font-bold text-emerald-300 animate-pop-in">
              {winningTeam ? `${winningTeam.name} thắng series` : 'Series hòa'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[...ranking.teamResults]
              .sort((a, b) => a.rank - b.rank)
              .map((teamResult, index) => (
                <div
                  key={teamResult.teamId}
                  style={{ animationDelay: `${index * 80}ms` }}
                  className={`p-4 rounded-xl border animate-card-in ${teamBadgeClass(teamColor(teamResult.teamId))}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-sm">
                      #{teamResult.rank} {teamResult.teamName}
                    </span>
                    <span className="text-2xl font-black tabular-nums">{teamResult.totalPoints}</span>
                  </div>
                  <p className="text-[10px] opacity-80 mt-1">
                    {teamResult.wins} thắng · {teamResult.losses} thua · {teamResult.draws} hòa
                  </p>
                </div>
              ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="py-2 pr-3 font-bold">#</th>
                  <th className="py-2 pr-3 font-bold">Người chơi</th>
                  <th className="py-2 pr-3 font-bold">Đội</th>
                  <th className="py-2 pr-3 font-bold text-right">Điểm hạng</th>
                  <th className="py-2 pr-3 font-bold text-right">W-L-D</th>
                  <th className="py-2 font-bold text-right">Trận</th>
                </tr>
              </thead>
              <tbody>
                {ranking.playerResults.map((playerResult, index) => {
                  const team = playerResult.teamId ? teamById.get(playerResult.teamId) : undefined;
                  return (
                    <tr key={playerResult.playerId} className="border-b border-slate-800/60 last:border-0">
                      <td className="py-2 pr-3 text-slate-500 font-mono">{index + 1}</td>
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-2">
                          <PlayerAvatar
                            displayName={playerResult.displayName}
                            avatarUrl={playerResult.avatarUrl}
                            className="h-7 w-7 border border-slate-700"
                          />
                          <PlayerName displayName={playerResult.displayName} cosmetics={playerResult.cosmetics} className="font-semibold text-white" />
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-slate-300">{team?.name || '—'}</td>
                      <td className="py-2 pr-3 text-right font-black text-white tabular-nums">
                        {playerResult.totalPoints}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono text-slate-300">
                        {playerResult.wins}-{playerResult.losses}-{playerResult.draws}
                      </td>
                      <td className="py-2 text-right text-slate-400">{playerResult.matchesPlayed}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
