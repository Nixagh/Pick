import React, { useEffect, useState } from 'react';
import { useRoomStore } from '../store/useRoomStore';
import { socket } from '../socket';
import { Clock, Shield, Award, UserCheck, ArrowRight, Zap, Check, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';

export const DraftArenaView: React.FC = () => {
  const { roomState, myPlayerId } = useRoomStore();
  const [timeLeft, setTimeLeft] = useState<number>(30);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<'DEFAULT' | 'SCORE_DESC' | 'SCORE_ASC'>('SCORE_DESC');

  const draftState = roomState?.draftState;

  // Realtime Countdown Timer
  useEffect(() => {
    if (!draftState?.turnDeadlineMs) return;

    const updateTimer = () => {
      const remaining = Math.max(0, Math.ceil((draftState.turnDeadlineMs - Date.now()) / 1000));
      setTimeLeft(remaining);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 500);
    return () => clearInterval(interval);
  }, [draftState?.turnDeadlineMs]);

  if (!roomState || !draftState) return null;

  const currentCaptain = roomState.captains[draftState.currentCaptainIndex];
  const isMyTurn = currentCaptain?.playerId === myPlayerId;
  const team1 = roomState.teams['team_1'];
  const team2 = roomState.teams['team_2'];
  const pattern = roomState.config.draftPattern;

  const baseAvailablePlayers = roomState.allPlayers.filter((p) =>
    roomState.availablePlayerIds.includes(p.id)
  );

  const availablePlayers = [...baseAvailablePlayers].sort((a, b) => {
    if (sortMode === 'SCORE_DESC') return b.score - a.score;
    if (sortMode === 'SCORE_ASC') return a.score - b.score;
    return 0;
  });

  const handlePickPlayer = (playerId: string) => {
    if (!isMyTurn || pickingId) return;

    setPickingId(playerId);
    socket.emit(
      'MAKE_PICK',
      {
        roomCode: roomState.code,
        selectedPlayerId: playerId,
      },
      (res) => {
        setPickingId(null);
        if (res?.error) {
          alert(res.error);
        }
      }
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {/* 1. Header Bar: Roadmap & Countdown Timer */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-xl">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          {/* Active Turn Announcement */}
          <div className="flex items-center gap-3">
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold text-white shadow-lg ${
                draftState.currentCaptainIndex === 0
                  ? 'bg-blue-600 shadow-blue-500/20'
                  : 'bg-rose-600 shadow-rose-500/20'
              }`}
            >
              {draftState.currentCaptainIndex === 0 ? 'T1' : 'T2'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wider font-semibold text-slate-400">
                  Lượt chọn hiện tại
                </span>
                <span
                  className={`text-xs px-2 py-0.5 rounded font-bold ${
                    draftState.currentCaptainIndex === 0
                      ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                      : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                  }`}
                >
                  Còn {draftState.picksRemainingInStep} lượt
                </span>
              </div>
              <h3 className="text-lg font-extrabold text-white">
                {currentCaptain ? currentCaptain.displayName : 'Đang xử lý...'}
                {isMyTurn && (
                  <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded bg-amber-500 text-slate-950">
                    LƯỢT CỦA BẠN!
                  </span>
                )}
              </h3>
            </div>
          </div>

          {/* Snake Pattern Progression Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto py-1 px-3 bg-slate-950/60 rounded-xl border border-slate-800">
            {pattern.map((count, idx) => {
              const captainIdx = ((draftState.firstPickCaptainIndex || 0) + idx) % 2;
              const isCurrentStep = idx === draftState.currentStepIndex;
              const isPastStep = idx < draftState.currentStepIndex;
              const teamLabel =
                captainIdx === 0
                  ? roomState.config.team1Name || 'Đội 1'
                  : roomState.config.team2Name || 'Đội 2';

              return (
                <div key={idx} className="flex items-center gap-1.5">
                  <div
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                      isCurrentStep
                        ? captainIdx === 0
                          ? 'bg-blue-500 text-white ring-2 ring-blue-400/50 scale-105'
                          : 'bg-rose-500 text-white ring-2 ring-rose-400/50 scale-105'
                        : isPastStep
                        ? 'bg-slate-800 text-slate-500 line-through'
                        : 'bg-slate-900 text-slate-400 border border-slate-800'
                    }`}
                  >
                    {teamLabel} ({count})
                  </div>
                  {idx < pattern.length - 1 && (
                    <ArrowRight className="w-3 h-3 text-slate-600" />
                  )}
                </div>
              );
            })}
          </div>

          {/* Turn Countdown Timer */}
          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 px-4 py-2 rounded-xl">
            <Clock
              className={`w-5 h-5 ${
                draftState.turnDeadlineMs && draftState.turnDeadlineMs > 0 && timeLeft <= 5
                  ? 'text-rose-500 animate-bounce'
                  : 'text-amber-400'
              }`}
            />
            <div className="text-right">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Thời gian</span>
              <span
                className={`font-mono text-lg font-black ${
                  draftState.turnDeadlineMs && draftState.turnDeadlineMs > 0 && timeLeft <= 5
                    ? 'text-rose-500 animate-pulse'
                    : 'text-white'
                }`}
              >
                {draftState.turnDeadlineMs && draftState.turnDeadlineMs > 0 ? `${timeLeft}s` : '∞ Vô tận'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Main Arena Grid (Team A - Available Pool - Team B) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Team 1 Panel (Left - 3 cols) */}
        <div className="lg:col-span-3 bg-slate-900 border border-blue-500/30 rounded-2xl p-4 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-black">
                  A
                </div>
                <div>
                  <h4 className="font-bold text-white text-sm">{team1?.name || 'Đội 1'}</h4>
                  <p className="text-xs text-blue-400">Team Xanh</p>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block">Tổng điểm</span>
                <span className="font-mono font-bold text-blue-400 text-sm">{team1?.totalScore || 0}</span>
              </div>
            </div>

            {/* Team 1 Player list */}
            <div className="space-y-2">
              {team1?.players.map((p, idx) => (
                <div
                  key={p.id}
                  className="p-2.5 bg-slate-950/70 border border-slate-800/80 rounded-xl flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-slate-500">{idx + 1}.</span>
                    <span className="text-sm font-semibold text-white truncate max-w-[110px]">
                      {p.displayName}
                    </span>
                    {p.isCaptain && (
                      <span className="text-[10px] bg-blue-500/20 text-blue-300 px-1.5 py-0.5 rounded font-bold">
                        CPT
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-xs text-slate-400">{p.score}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800/80 text-xs text-slate-500 text-center">
            {team1?.players.length} thành viên
          </div>
        </div>

        {/* Center Available Player Pool (6 cols) */}
        <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col">
          <div className="flex flex-wrap items-center justify-between border-b border-slate-800 pb-3 mb-4 gap-2">
            <div>
              <h3 className="font-extrabold text-white text-base flex items-center gap-2">
                <span>Bể Người Chơi Còn Lại (Player Pool)</span>
                <span className="px-2 py-0.5 rounded-full text-xs bg-slate-800 text-brand-400 font-mono">
                  {availablePlayers.length}
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                {isMyTurn ? '👉 Hãy click vào nút PICK người chơi bạn muốn chọn!' : 'Đang chờ Captain chọn...'}
              </p>
            </div>

            {/* Quick Sort Buttons */}
            <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-[11px]">
              <button
                type="button"
                onClick={() => setSortMode('SCORE_DESC')}
                title="Điểm cao nhất trước"
                className={`px-2 py-1 rounded font-semibold flex items-center gap-1 transition-all ${
                  sortMode === 'SCORE_DESC'
                    ? 'bg-brand-500/20 text-brand-300 border border-brand-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ArrowDown className="w-3 h-3" /> Cao nhất
              </button>
              <button
                type="button"
                onClick={() => setSortMode('SCORE_ASC')}
                title="Điểm thấp nhất trước"
                className={`px-2 py-1 rounded font-semibold flex items-center gap-1 transition-all ${
                  sortMode === 'SCORE_ASC'
                    ? 'bg-brand-500/20 text-brand-300 border border-brand-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ArrowUp className="w-3 h-3" /> Thấp nhất
              </button>
              <button
                type="button"
                onClick={() => setSortMode('DEFAULT')}
                title="Mặc định theo thứ tự vào phòng"
                className={`px-2 py-1 rounded font-semibold transition-all ${
                  sortMode === 'DEFAULT'
                    ? 'bg-brand-500/20 text-brand-300 border border-brand-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Gốc
              </button>
            </div>
          </div>

          {/* Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[500px] overflow-y-auto pr-1">
            {availablePlayers.map((player) => (
              <div
                key={player.id}
                className={`p-4 bg-slate-950 border rounded-xl flex flex-col justify-between transition-all ${
                  isMyTurn
                    ? 'border-brand-500/40 hover:border-brand-400 hover:shadow-lg hover:shadow-brand-500/10'
                    : 'border-slate-800 opacity-90'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-white text-sm">
                      {player.displayName.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <h5 className="font-bold text-white text-sm truncate max-w-[120px]">
                        {player.displayName}
                      </h5>
                      <span className="text-xs text-brand-400 font-mono">Điểm: {player.score}</span>
                    </div>
                  </div>
                </div>

                {/* Pick Button */}
                <button
                  type="button"
                  onClick={() => handlePickPlayer(player.id)}
                  disabled={!isMyTurn || pickingId === player.id}
                  className={`w-full py-2 px-3 rounded-lg text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 ${
                    isMyTurn
                      ? 'bg-brand-500 hover:bg-brand-400 text-slate-950 shadow-md shadow-brand-500/20 cursor-pointer'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{isMyTurn ? 'CHỌN NGAY (PICK)' : 'KHÓA'}</span>
                </button>
              </div>
            ))}
          </div>

          {availablePlayers.length === 0 && (
            <div className="py-12 text-center text-slate-500 text-sm">
              Tất cả người chơi đã được chọn hoàn tất!
            </div>
          )}
        </div>

        {/* Team 2 Panel (Right - 3 cols) */}
        <div className="lg:col-span-3 bg-slate-900 border border-rose-500/30 rounded-2xl p-4 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center font-black">
                  B
                </div>
                <div>
                  <h4 className="font-bold text-white text-sm">{team2?.name || 'Đội 2'}</h4>
                  <p className="text-xs text-rose-400">Team Đỏ</p>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block">Tổng điểm</span>
                <span className="font-mono font-bold text-rose-400 text-sm">{team2?.totalScore || 0}</span>
              </div>
            </div>

            {/* Team 2 Player list */}
            <div className="space-y-2">
              {team2?.players.map((p, idx) => (
                <div
                  key={p.id}
                  className="p-2.5 bg-slate-950/70 border border-slate-800/80 rounded-xl flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-slate-500">{idx + 1}.</span>
                    <span className="text-sm font-semibold text-white truncate max-w-[110px]">
                      {p.displayName}
                    </span>
                    {p.isCaptain && (
                      <span className="text-[10px] bg-rose-500/20 text-rose-300 px-1.5 py-0.5 rounded font-bold">
                        CPT
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-xs text-slate-400">{p.score}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800/80 text-xs text-slate-500 text-center">
            {team2?.players.length} thành viên
          </div>
        </div>
      </div>
    </div>
  );
};
