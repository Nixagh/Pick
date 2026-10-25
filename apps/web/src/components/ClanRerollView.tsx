import React, { useMemo, useState, useEffect } from 'react';
import { useRoomStore } from '../store/useRoomStore';
import { socket } from '../socket';
import { Clan, ClanRollResult } from '@banpick/shared';
import { Dices, Check, Sparkles, Eye, RotateCcw, Lock } from 'lucide-react';
import { useClans } from '../hooks/useClans';
import { notify } from '../store/useToastStore';
import { confirmAction } from '../store/useConfirmStore';

export const ClanRerollView: React.FC = () => {
  const { roomState, currentRole } = useRoomStore();
  const isHost = currentRole === 'HOST';
  const { clans: serverClans, loading: clansLoading, error: clansError, reload: reloadClans } = useClans();

  const clanPool: Clan[] = useMemo(() => serverClans as Clan[], [serverClans]);

  const [preRolledRounds, setPreRolledRounds] = useState<{ round: number; clans: Clan[] }[]>([]);
  const [revealedRound, setRevealedRound] = useState<number>(0);
  const [isSaving, setIsSaving] = useState(false);

  // Fisher-Yates để phân phối đều hơn sort(() => 0.5 - Math.random())
  const shuffleClans = (pool: Clan[]): Clan[] => {
    const result = [...pool];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
    }
    return result;
  };

  // Helper to generate 3 rounds
  const generateThreeRounds = (pool: Clan[]): { round: number; clans: Clan[] }[] => {
    if (!pool || pool.length === 0) return [];
    return [1, 2, 3].map((round) => ({
      round,
      clans: shuffleClans(pool).slice(0, 3),
    }));
  };

  // Sync state whenever clanPool or roomState.matchSummary.clanResults changes
  useEffect(() => {
    const existing = roomState?.matchSummary?.clanResults ?? [];
    setRevealedRound(existing.length > 0 ? Math.min(3, existing.length) : 0);
    if (clanPool.length === 0) return;

    const loadedRounds = existing.map((res) => {
      const ids = res.clanIds || ([res.team1ClanId, res.team2ClanId].filter(Boolean) as string[]);
      return {
        round: res.rollNumber,
        clans: ids
          .map((id) => clanPool.find((clan) => clan.id === id))
          .filter(Boolean) as Clan[],
      };
    });

    setPreRolledRounds((prev) => {
      // Giữ nguyên các vòng chưa mở đã quay sẵn; chỉ sinh vòng còn thiếu
      const fresh = generateThreeRounds(clanPool);
      const merged: { round: number; clans: Clan[] }[] = [];
      for (let round = 1; round <= 3; round += 1) {
        const loaded = loadedRounds.find((item) => item.round === round && item.clans.length > 0);
        const draft = prev.find((item) => item.round === round && item.clans.length === 3);
        merged.push(loaded || draft || fresh.find((item) => item.round === round)!);
      }
      const unchanged =
        prev.length === merged.length &&
        merged.every(
          (item, index) =>
            item.round === prev[index].round &&
            item.clans.map((clan) => clan.id).join(',') ===
              prev[index].clans.map((clan) => clan.id).join(',')
        );
      return unchanged ? prev : merged;
    });
  }, [clanPool, roomState?.matchSummary?.clanResults]);

  const handleRevealNextRound = () => {
    if (!isHost || isSaving || preRolledRounds.length === 0) return;
    if (roomState?.betsLocked !== true) {
      notify.warning('Chốt kèo trước khi mở Tộc/Hệ!');
      return;
    }
    const nextRound = Math.min(3, revealedRound + 1);
    saveCustomRoundsToServer(preRolledRounds, nextRound);
  };

  const handleRerollAll = async () => {
    if (!isHost || isSaving) return;
    if (roomState?.betsLocked !== true) {
      notify.warning('Chốt kèo trước khi quay Tộc/Hệ!');
      return;
    }
    if (revealedRound > 0 || (roomState?.matchSummary?.clanResults?.length || 0) > 0) {
      notify.warning('Tộc/Hệ đã được mở, không thể quay lại!');
      return;
    }
    const confirmed = await confirmAction({
      title: 'Quay lại Tộc/Hệ',
      message: 'Bạn có muốn quay lại ngẫu nhiên 3 đợt Tộc/Hệ mới?',
      confirmLabel: 'Quay lại',
      tone: 'warning',
    });
    if (!confirmed) return;
    const newRounds = generateThreeRounds(clanPool);
    setPreRolledRounds(newRounds);
  };

  const saveCustomRoundsToServer = (rounds: { round: number; clans: Clan[] }[], revealedCount: number) => {
    if (!roomState) return;

    setIsSaving(true);
    const results: ClanRollResult[] = rounds.slice(0, revealedCount).map((r) => ({
      rollNumber: r.round,
      clanIds: r.clans.map((c) => c.id),
      team1ClanId: r.clans[0]?.id || '',
      team2ClanId: r.clans[1]?.id || '',
      rolledAt: Date.now(),
    }));

    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      setIsSaving(false);
      notify.error('Máy chủ không phản hồi. Vui lòng thử mở lại đợt.');
    }, 10_000);

    socket.emit(
      'FINISH_CLAN_REROLL',
      {
        roomCode: roomState.code,
        result: results,
      },
      (res) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        setIsSaving(false);
        if (res?.success) {
          setRevealedRound(revealedCount);
        } else {
          notify.error(res?.error || 'Không thể lưu Tộc/Hệ. Vui lòng thử lại.');
        }
      }
    );
  };

  if (!roomState) return null;
  const betsLocked = roomState.betsLocked === true;
  if (clansLoading && clanPool.length === 0) {
    return (
      <div className="py-8 text-center text-xs text-slate-400 animate-pulse">
        Đang tải danh sách Tộc/Hệ...
      </div>
    );
  }
  if (clansError && clanPool.length === 0) {
    return (
      <div className="py-8 text-center space-y-3 border border-rose-500/30 bg-rose-500/5 rounded-2xl p-6">
        <p className="text-xs text-rose-300">{clansError}</p>
        <button
          type="button"
          onClick={() => void reloadClans()}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Thử tải lại
        </button>
      </div>
    );
  }

  const existingResults = roomState.matchSummary?.clanResults || [];
  const currentRevealed = isHost ? revealedRound : existingResults.length;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-400 text-xs font-bold mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>REROLL CLAN / TỘC HỆ CHO CÁC ĐỘI</span>
          </div>
          <h2 className="text-2xl font-black text-white">Quay & Công Bố Tộc Hệ (3 Đợt)</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Hệ thống quay sẵn 3 đợt, mỗi đợt gồm 3 Tộc/Hệ áp dụng chung cho tất cả các đội. Host thực hiện thao tác mở từng đợt.
          </p>
        </div>

        {isHost && (
          <div className="flex items-center gap-2.5">
            {currentRevealed < 3 ? (
              <button
                onClick={handleRevealNextRound}
                disabled={isSaving || preRolledRounds.length === 0 || !betsLocked}
                title={betsLocked ? 'Mở đợt tiếp theo' : 'Cần chốt kèo trước khi mở Tộc/Hệ'}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs transition-all flex items-center gap-2 shadow-lg shadow-purple-600/30 active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Eye className="w-4 h-4" />
                <span>
                  {currentRevealed === 0 ? 'Mở Đợt 1' : `Mở tiếp Đợt ${currentRevealed + 1}`}
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
                <Check className="w-4 h-4" />
                <span>Đã công bố đủ 3 đợt</span>
              </div>
            )}

            {currentRevealed === 0 && (
              <button
                onClick={handleRerollAll}
                disabled={isSaving || !betsLocked}
                title="Quay lại ngẫu nhiên 3 đợt mới (Chỉ khi chưa mở đợt nào và đã chốt kèo)"
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {!betsLocked && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isHost
              ? 'Chốt kèo ở mục Đặt Kèo Đội trước, sau đó mới được quay và công bố Tộc/Hệ.'
              : 'Đang chờ Host chốt kèo trước khi công bố Tộc/Hệ.'}
          </span>
        </div>
      )}

      {/* Rounds Display: 3 rounds in one horizontal row, clans arranged vertically */}
      {currentRevealed === 0 ? (
        <div className="py-12 border-2 border-dashed border-slate-800 rounded-2xl flex flex-col items-center justify-center text-center p-6 space-y-3">
          <div className="p-3.5 rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/20">
            <Dices className="w-8 h-8" />
          </div>
          <p className="text-base font-bold text-white">3 Đợt Tộc/Hệ Đã Được Chuẩn Bị Sẵn</p>
          <p className="text-xs text-slate-400 max-w-md">
            {isHost
              ? 'Bấm nút "Mở Đợt 1" phía trên để lần lượt công bố 3 Tộc/Hệ cho tất cả các đội.'
              : 'Chủ phòng đang chuẩn bị công bố Tộc/Hệ cho trận đấu. Vui lòng chờ...'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          {[1, 2, 3].map((roundNum) => {
            const isRevealed = roundNum <= currentRevealed;
            const roundData = preRolledRounds.find((r) => r.round === roundNum);
            const clans = roundData ? roundData.clans : [];

            return (
              <div
                key={roundNum}
                className={`p-4 rounded-2xl border flex flex-col justify-between transition-all ${
                  isRevealed
                    ? 'bg-slate-950/70 border-purple-500/30 shadow-lg shadow-purple-500/5'
                    : 'bg-slate-950/30 border-slate-800/60 opacity-50'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-3 mb-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-6 h-6 rounded-md text-xs font-black flex items-center justify-center ${
                          isRevealed
                            ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                            : 'bg-slate-800 text-slate-500'
                        }`}
                      >
                        {roundNum}
                      </span>
                      <h3 className="font-bold text-white text-xs sm:text-sm">
                        Đợt {roundNum}
                      </h3>
                    </div>

                    <div>
                      {isRevealed ? (
                        <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                          <Check className="w-2.5 h-2.5" /> Đã công bố
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-500 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-full">
                          Chưa mở
                        </span>
                      )}
                    </div>
                  </div>

                  {isRevealed ? (
                    <div className="flex flex-col gap-2.5">
                      {clans.map((clan) => (
                        <div
                          key={clan.id}
                          className="p-3 rounded-xl bg-slate-900/90 border border-purple-500/20 hover:border-purple-500/40 text-center transition-all flex flex-col items-center justify-center space-y-1 shadow-sm"
                        >
                          {clan.image && (
                            <img
                              src={clan.image}
                              alt={clan.name}
                              className="w-10 h-10 object-contain mx-auto"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          )}
                          <h4 className="font-extrabold text-xs text-white">{clan.name}</h4>
                          {clan.description && (
                            <p className="text-[10px] text-slate-400 leading-snug line-clamp-2">
                              {clan.description}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-16 text-center text-xs text-slate-600 flex flex-col items-center justify-center gap-2">
                      <Eye className="w-5 h-5 opacity-40" />
                      <span>Đợt này đang được ẩn</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 text-center">
                  <span className="text-[10px] text-purple-400/80 font-medium">Áp dụng chung mọi đội</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
