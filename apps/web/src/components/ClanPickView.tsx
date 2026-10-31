import React, { useMemo } from 'react';
import type { Clan } from '@banpick/shared';
import { useRoomStore } from '../store/useRoomStore';
import { socket } from '../socket';
import { notify } from '../store/useToastStore';
import { useClans } from '../hooks/useClans';
import { buildTeamViews } from '../lib/teamUi';
import { Dices, Lock, Sparkles } from 'lucide-react';

export const ClanPickView: React.FC = () => {
  const { roomState, currentRole, myPlayerId } = useRoomStore();
  const { clans } = useClans();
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
            Mỗi đợt host quay 3 clan; mỗi đội chọn 1 clan. Không dùng lại clan đã xuất hiện hoặc đã chọn.
          </p>
        </div>
        {isHost && (!state || state.status === 'ROLLING') && (
          <button
            type="button"
            onClick={roll}
            disabled={!betsLocked || (state?.rounds.length ?? 0) >= 3}
            title={betsLocked ? 'Quay pool Tộc/Hệ' : 'Cần chốt kèo trước khi mở Tộc/Hệ'}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-black text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {betsLocked ? <Dices className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            {(state?.rounds.length ?? 0) === 0 ? 'Quay đợt 1' : `Quay đợt ${(state?.rounds.length ?? 0) + 1}`}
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
          Host chưa quay đợt Tộc/Hệ đầu tiên.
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
                : `Chờ host quay đợt ${currentRound.round + 1}`}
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
                  className={`rounded-xl border p-3 text-left transition ${
                    picked
                      ? 'border-emerald-500/30 bg-emerald-500/10 opacity-70'
                      : canPick
                        ? 'border-indigo-500/40 bg-slate-950 hover:border-indigo-400 hover:bg-indigo-500/10'
                        : 'border-slate-800 bg-slate-950/50'
                  } disabled:cursor-not-allowed`}
                >
                  <span className="block text-sm font-bold text-white">
                    {clan?.name || clanId}
                  </span>
                  {clan?.description && (
                    <span className="mt-1 block text-[11px] text-slate-400">{clan.description}</span>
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
          {currentRound.picks.length > 0 && (
            <div className="flex flex-wrap gap-2 text-[11px] text-slate-400">
              {currentRound.picks.map((entry) => (
                <span
                  key={`${entry.teamIndex}-${entry.clanId}`}
                  className="rounded-full border border-slate-700 bg-slate-950 px-2 py-1"
                >
                  {teamViews[entry.teamIndex]?.name || `Đội ${entry.teamIndex + 1}`}:{' '}
                  <strong className="text-slate-200">{clanById.get(entry.clanId)?.name || entry.clanId}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {state && state.status === 'DONE' && (
        <div className="space-y-3">
          {state.rounds.map((round) => (
            <div key={round.round} className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
              <p className="mb-2 text-xs font-bold text-slate-300">Đợt {round.round}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {teamViews.map((team, index) => {
                  const pick = round.picks.find((entry) => entry.teamIndex === index);
                  return (
                    <div key={team.id} className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs">
                      <span className="text-slate-400">{team.name}: </span>
                      <strong className="text-white">
                        {pick ? clanById.get(pick.clanId)?.name || pick.clanId : 'Chưa chọn'}
                      </strong>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {state && state.status !== 'DONE' && firstTeam && (
        <p className="text-[11px] text-slate-500">
          {firstTeam.name} được chọn trước vì tổng MMR thấp hơn
          {typeof firstTeamMmr === 'number' ? ` (${firstTeamMmr})` : ''}.
        </p>
      )}
    </div>
  );
};
