import React, { useMemo, useRef, useState } from 'react';
import { toBlob, toPng } from 'html-to-image';
import type { Clan } from '@banpick/shared';
import { useRoomStore } from '../store/useRoomStore';
import { socket } from '../socket';
import { notify } from '../store/useToastStore';
import { useClans } from '../hooks/useClans';
import { buildTeamViews } from '../lib/teamUi';
import { copyImage } from '../lib/browser';
import { Check, Copy, Lock, Play, Sparkles } from 'lucide-react';

const EXPORT_BG = '#020617';

export const ClanPickView: React.FC = () => {
  const { roomState, currentRole, myPlayerId } = useRoomStore();
  const { clans } = useClans();
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [copyingRound, setCopyingRound] = useState<number | null>(null);
  const teamViews = useMemo(
    () => (roomState ? buildTeamViews(roomState.config, roomState.matchSummary?.teams || []) : []),
    [roomState]
  );
  const clanById = useMemo(
    () => new Map<string, Clan>((clans as Clan[]).map((clan) => [clan.id, clan])),
    [clans]
  );

  if (!roomState) return null;
  const state = roomState.clanDraft;
  const isHost = currentRole === 'HOST';
  const betsLocked = roomState.betsLocked === true;
  const currentRound = state?.rounds[state.currentRound];
  const currentTeam = teamViews[state?.currentTurnTeamIndex ?? 0];
  const myCaptain = roomState.captains.find((captain) => captain.playerId === myPlayerId);
  const canPick =
    !!state &&
    state.status === 'PICKING' &&
    !!myCaptain &&
    myCaptain.teamIndex - 1 === state.currentTurnTeamIndex;
  const firstTeam = teamViews[state?.firstTeamIndex ?? 0];
  const firstTeamMmr = roomState.matchSummary?.teams?.find(
    (team) => team.teamIndex - 1 === (state?.firstTeamIndex ?? 0)
  )?.totalScore;
  const allowDuplicates = roomState.config.clanPickAllowDuplicates === true;

  const roll = () => {
    if (!isHost) return;
    socket.emit('ROLL_CLAN_ROUND', { roomCode: roomState.code }, (res) => {
      if (res?.error) notify.error(res.error);
    });
  };

  const pick = (clanId: string) => {
    if (!canPick) return;
    socket.emit('PICK_CLAN', { roomCode: roomState.code, clanId }, (res) => {
      if (res?.error) notify.error(res.error);
    });
  };

  /** Copy tấm thẻ đợt này thành ảnh; PROD chạy HTTP nên không có ClipboardItem -> tải PNG. */
  const copyRound = async (index: number) => {
    const node = cardRefs.current[index];
    if (!node || copyingRound !== null) return;
    setCopyingRound(index);
    try {
      const options = { cacheBust: true, pixelRatio: 2, backgroundColor: EXPORT_BG, skipFonts: true };
      const blob = await toBlob(node, options);
      if (!(blob instanceof Blob)) throw new Error('Không tạo được ảnh');
      if (await copyImage(blob)) {
        notify.success(`Đã copy ảnh Đợt ${index + 1}`);
        return;
      }
      const dataUrl = await toPng(node, options);
      if (typeof dataUrl !== 'string') throw new Error('Không tạo được ảnh');
      const anchor = document.createElement('a');
      anchor.href = dataUrl;
      anchor.download = `toc-he-dot-${index + 1}-${roomState.code}.png`;
      anchor.click();
      notify.success(`Trình duyệt không cho copy ảnh, đã tải Đợt ${index + 1}`);
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Không copy được ảnh đợt này');
    } finally {
      setCopyingRound(null);
    }
  };

  return (
    <div className="rounded-2xl border border-indigo-500/25 bg-slate-900 p-5 sm:p-6 shadow-2xl space-y-5">
      <div className="flex flex-col gap-3 border-b border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-[11px] font-bold text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" />
            CHỌN TỘC/HỆ · 3 ĐỢT
          </div>
          <h2 className="text-xl font-black text-white">Đội trưởng chọn Tộc/Hệ</h2>
          <p className="mt-1 text-xs text-slate-400">
            Mỗi đội trưởng chọn từ toàn bộ danh sách Tộc/Hệ; mỗi đợt mỗi đội chọn 1 clan. Quy tắc:{' '}
            {allowDuplicates
              ? 'được chọn lại clan ở đợt sau, nhưng không trùng trong cùng đợt.'
              : 'không trùng clan đã chọn ở các đợt trước.'}
          </p>
        </div>
        {isHost && (!state || state.status === 'ROLLING') && (
          <button
            type="button"
            onClick={roll}
            disabled={!betsLocked || (state?.rounds.length ?? 0) >= 3}
            title={betsLocked ? 'Bắt đầu chọn Tộc/Hệ' : 'Cần chốt kèo trước khi mở Tộc/Hệ'}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-black text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {betsLocked ? <Play className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            Bắt đầu chọn Tộc/Hệ
          </button>
        )}
      </div>

      {!betsLocked && (
        <p className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
          Cần chốt kèo trước khi mở Tộc/Hệ.
        </p>
      )}

      {!state && (
        <p className="rounded-xl border border-dashed border-slate-700 p-5 text-center text-xs text-slate-500">
          Host chưa bắt đầu chọn Tộc/Hệ.
        </p>
      )}

      {state && state.status !== 'DONE' && currentRound && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-300">
              Đợt {currentRound.round}/3
            </span>
            <span className="text-xs text-slate-400">
              {state.status === 'PICKING'
                ? `Lượt của ${currentTeam?.name || `Đội ${state.currentTurnTeamIndex + 1}`}`
                : 'Chờ bắt đầu lượt chọn'}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {currentRound.clanIds.map((clanId) => {
              const clan = clanById.get(clanId);
              const picked = currentRound.picks.find((entry) => entry.clanId === clanId);
              return (
                <button
                  key={clanId}
                  type="button"
                  onClick={() => pick(clanId)}
                  disabled={!canPick || !!picked}
                  className={`rounded-lg border p-2 text-left transition ${
                    picked
                      ? 'border-emerald-500/30 bg-emerald-500/10 opacity-70'
                      : canPick
                        ? 'border-indigo-500/40 bg-slate-950 hover:border-indigo-400 hover:bg-indigo-500/10'
                        : 'border-slate-800 bg-slate-950/50'
                  } disabled:cursor-not-allowed`}
                >
                  <span className="flex items-center gap-2">
                    {clan?.image ? (
                      <img
                        src={clan.image}
                        alt=""
                        className="h-7 w-7 shrink-0 rounded-lg border border-slate-700 object-cover"
                      />
                    ) : (
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-slate-700 bg-slate-900 text-[10px] font-black text-slate-400">
                        {(clan?.name || clanId).slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <span className="block text-sm font-bold text-white">
                      {clan?.name || clanId}
                    </span>
                  </span>
                  {clan?.description && (
                    <span className="mt-0.5 line-clamp-1 block text-[10px] text-slate-400">{clan.description}</span>
                  )}
                  {picked && (
                    <span className="mt-2 block text-[10px] font-bold text-emerald-300">
                      Đã chọn bởi {teamViews[picked.teamIndex]?.name || `Đội ${picked.teamIndex + 1}`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {state && (
        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-3">
          {[0, 1, 2].map((index) => {
            const round = state.rounds[index];
            const pickedIds = round
              ? [...new Set(round.picks.map((pick) => pick.clanId))]
              : [];
            const completed =
              round && round.picks.length >= roomState.captains.length;
            const active = state.status !== 'DONE' && state.currentRound === index && !!round;
            return (
              <div
                key={index}
                ref={(node) => {
                  cardRefs.current[index] = node;
                }}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition-all ${
                  completed
                    ? 'border-purple-500/30 bg-slate-950/70 shadow-lg shadow-purple-500/5'
                    : active
                      ? 'border-indigo-500/40 bg-slate-950/70'
                      : 'border-slate-800/60 bg-slate-950/30 opacity-60'
                }`}
              >
                <div>
                  <div className="mb-3 flex items-center justify-between border-b border-slate-800/80 pb-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-md text-xs font-black ${
                          completed || active
                            ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                            : 'bg-slate-800 text-slate-500'
                        }`}
                      >
                        {index + 1}
                      </span>
                      <h3 className="text-xs font-bold text-white sm:text-sm">Đợt {index + 1}</h3>
                    </div>
                    {completed ? (
                      <span className="flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                        <Check className="h-2.5 w-2.5" /> Đã công bố
                      </span>
                    ) : active ? (
                      <span className="rounded-full border border-indigo-500/20 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                        Đang chọn
                      </span>
                    ) : (
                      <span className="rounded-full border border-slate-800 bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                        Chưa tới
                      </span>
                    )}
                  </div>

                  {pickedIds.length > 0 ? (
                    <div className="flex flex-col gap-2.5">
                      {pickedIds.map((clanId) => {
                        const clan = clanById.get(clanId);
                        return (
                          <div
                            key={clanId}
                            className="flex flex-col items-center justify-center space-y-1 rounded-xl border border-purple-500/20 bg-slate-900/90 p-3 text-center shadow-sm transition-all hover:border-purple-500/40"
                          >
                            {clan?.image ? (
                              <img
                                src={clan.image}
                                alt={clan?.name || clanId}
                                className="mx-auto h-10 w-10 object-contain"
                              />
                            ) : (
                              <span className="grid h-10 w-10 place-items-center rounded-full border border-slate-700 bg-slate-950 text-[10px] font-black text-slate-400">
                                {(clan?.name || clanId).slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <h4 className="text-xs font-extrabold text-white">
                              {clan?.name || clanId}
                            </h4>
                            {clan?.description && (
                              <p className="line-clamp-2 text-[10px] leading-snug text-slate-400">
                                {clan.description}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-xs text-slate-600">
                      <Lock className="h-5 w-5 opacity-40" />
                      <span>{active ? 'Đang chờ các đội chọn' : 'Đợt này chưa diễn ra'}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3">
                  <span className="text-[10px] font-medium text-purple-400/80">
                    Các đội đã chọn trong đợt
                  </span>
                  {completed && (
                    <button
                      type="button"
                      onClick={() => void copyRound(index)}
                      disabled={copyingRound !== null}
                      title="Copy ảnh đợt này"
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-300 transition hover:border-purple-500/40 hover:text-white disabled:opacity-60"
                    >
                      <Copy className="h-3 w-3" />
                      {copyingRound === index ? 'Đang tạo ảnh...' : 'Copy ảnh'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {state && state.status !== 'DONE' && firstTeam && (
        <p className="text-[11px] text-slate-500">
          {firstTeam.name} được chọn trước vì tổng MMR cao hơn (yếu hơn)
          {typeof firstTeamMmr === 'number' ? ` (${firstTeamMmr})` : ''}.
        </p>
      )}
    </div>
  );
};
