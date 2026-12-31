import React, { useState } from 'react';
import type {
  RoundStatsDictResponse,
  RoundStatsRoundPlayerView,
  RoundStatsRoundResponse,
  RoundStatsToggles,
} from '../../lib/roundStatsApi';
import {
  dpsOf,
  formatDamage,
  formatDuration,
  formatInt,
  roundResultClass,
  roundResultLabel,
  roundStatsHeadUrl,
} from '../../lib/roundStatsApi';
import { BoardGrid } from './BoardGrid';
import { SynergyChips } from './SynergyChips';

interface Props {
  roundNumber: number;
  maxRound: number;
  view: RoundStatsRoundResponse | null;
  dict: RoundStatsDictResponse | null;
  toggles: RoundStatsToggles;
  loading: boolean;
  onRoundChange: (round: number) => void;
}

const PlayerHead: React.FC<{ name: string; headKey: string | null }> = ({ name, headKey }) => {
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
        className="h-8 w-8 shrink-0 rounded-full border border-slate-700 bg-slate-800 object-cover"
      />
    );
  }
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-[11px] font-black text-slate-300">
      {(name || '?').trim().slice(0, 1).toUpperCase()}
    </span>
  );
};

/** Mode so sánh 8 người trong 1 round: chọn round → 8 card bàn đội hình → bảng so sánh. */
export const RoundCompareGrid: React.FC<Props> = ({
  roundNumber,
  maxRound,
  view,
  dict,
  toggles,
  loading,
  onRoundChange,
}) => {
  const players: RoundStatsRoundPlayerView[] = view?.players || [];
  const nameOf = (gameId?: string | null): string | null =>
    gameId ? players.find((player) => player.gameId === gameId)?.name || null : null;
  const canPrev = roundNumber > 1;
  const canNext = roundNumber < maxRound;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5">
        <button
          type="button"
          disabled={!canPrev}
          onClick={() => onRoundChange(roundNumber - 1)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:border-brand-500 disabled:opacity-40 cursor-pointer"
          aria-label="Round trước"
        >
          ◀
        </button>
        <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
          Round
          <select
            value={roundNumber}
            onChange={(event) => onRoundChange(Number(event.target.value))}
            aria-label="Chọn round so sánh"
            className="rounded-lg border border-slate-700 bg-slate-950/70 px-2 py-1.5 font-mono text-xs font-bold text-white focus:border-brand-500 focus:outline-none"
          >
            {Array.from({ length: maxRound }, (_, index) => index + 1).map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          / {maxRound}
        </label>
        <button
          type="button"
          disabled={!canNext}
          onClick={() => onRoundChange(roundNumber + 1)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:border-brand-500 disabled:opacity-40 cursor-pointer"
          aria-label="Round sau"
        >
          ▶
        </button>
        <span className="text-[11px] text-slate-500">
          Cả 8 người chơi cùng round {roundNumber}
        </span>
        {loading && <span className="text-[11px] text-sky-300">Đang tải round…</span>}
      </div>

      {players.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/50 px-4 py-10 text-center text-xs text-slate-500">
          {loading ? 'Đang tải dữ liệu round...' : 'Không có dữ liệu round này.'}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {players.map((player) => {
              const row = player.row;
              const eliminated = !row;
              return (
                <div
                  key={player.gameId}
                  className={`rounded-xl border p-2.5 ${
                    eliminated
                      ? 'border-dashed border-slate-800 bg-slate-950/40'
                      : 'border-slate-800 bg-slate-950/70'
                  }`}
                >
                  <div className="mb-2 flex items-center gap-2">
                    <PlayerHead name={player.name} headKey={player.headKey} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-black text-white">{player.name}</p>
                      <p className="text-[10px] text-slate-500">
                        Hạng #{player.rank} · <span className="font-mono">{player.gameId}</span>
                      </p>
                      {row?.opponentGameId && (
                        <p className="truncate text-[10px] font-semibold text-rose-300/90">
                          Đấu với: {nameOf(row.opponentGameId) || row.opponentGameId}
                        </p>
                      )}
                    </div>
                    {row && (
                      <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${roundResultClass(row.result)}`}>
                        {roundResultLabel(row.result)}
                      </span>
                    )}
                  </div>
                  {eliminated ? (
                    <div className="rounded-lg border border-dashed border-slate-800 px-2 py-5 text-center text-[10px] font-semibold text-slate-500">
                      Đã bị loại — round cuối: {player.lastRound}
                    </div>
                  ) : (
                    <>
                      {toggles.board && (
                        <BoardGrid units={row.board} dict={dict} compact />
                      )}
                      <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-slate-400">
                        <span>HP {row.hp[1]}</span>
                        <span>Cấp {row.level[1]}</span>
                        {toggles.econ && <span className="text-amber-300">{formatInt(row.gold[2])} vàng</span>}
                        {toggles.dmg && <span className="text-rose-300">Hứng {formatDamage(row.taken)}</span>}
                      </div>
                      {toggles.syn && (
                        <div className="mt-2">
                          <SynergyChips synergies={row.synergies} dict={dict} compact />
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-slate-900/90 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-2.5 py-2 font-bold">Người chơi</th>
                  <th className="px-2.5 py-2 font-bold">KQ</th>
                  <th className="px-2.5 py-2 font-bold">Đối thủ</th>
                  <th className="px-2.5 py-2 text-right font-bold">HP</th>
                  <th className="px-2.5 py-2 text-right font-bold">Hạng</th>
                  <th className="px-2.5 py-2 text-right font-bold">Cấp</th>
                  {toggles.dmg && (
                    <>
                      <th className="px-2.5 py-2 text-right font-bold">Gây</th>
                      <th className="px-2.5 py-2 text-right font-bold">Hứng</th>
                      <th className="px-2.5 py-2 text-right font-bold">DPS</th>
                    </>
                  )}
                  {toggles.econ && (
                    <>
                      <th className="px-2.5 py-2 text-right font-bold">Vàng cuối</th>
                      <th className="px-2.5 py-2 text-right font-bold">Vào/Ra</th>
                    </>
                  )}
                  {toggles.board && <th className="px-2.5 py-2 text-right font-bold">Quân</th>}
                  {toggles.time && <th className="px-2.5 py-2 text-right font-bold">Thời lượng</th>}
                </tr>
              </thead>
              <tbody>
                {players.map((player) => {
                  const row = player.row;
                  if (!row) {
                    return (
                      <tr key={player.gameId} className="border-t border-slate-800/70 text-slate-500">
                        <td className="px-2.5 py-2 font-bold">{player.name}</td>
                        <td colSpan={12} className="px-2.5 py-2 italic">
                          Đã bị loại — round cuối: {player.lastRound}
                        </td>
                      </tr>
                    );
                  }
                  const goldIn = row.moneySource.reduce((sum, entry) => sum + entry.value, 0);
                  const goldOut = row.moneyPay.reduce((sum, entry) => sum + entry.value, 0);
                  return (
                    <tr key={player.gameId} className="border-t border-slate-800/70">
                      <td className="px-2.5 py-2 font-bold text-white">{player.name}</td>
                      <td className="px-2.5 py-2">
                        <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${roundResultClass(row.result)}`}>
                          {roundResultLabel(row.result)}
                        </span>
                      </td>
                      <td className="px-2.5 py-2 text-slate-300">
                        {row.opponentGameId ? (
                          <>
                            <span className="font-semibold text-slate-200">
                              {nameOf(row.opponentGameId) || '—'}
                            </span>
                            <span className="block font-mono text-[9px] text-slate-500">
                              {row.opponentGameId}
                            </span>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono text-slate-300">{row.hp[1]}</td>
                      <td className="px-2.5 py-2 text-right font-mono text-slate-300">{row.rank[1]}</td>
                      <td className="px-2.5 py-2 text-right font-mono text-slate-300">{row.level[1]}</td>
                      {toggles.dmg && (
                        <>
                          <td className="px-2.5 py-2 text-right font-mono text-amber-200">{formatDamage(row.dealt)}</td>
                          <td className="px-2.5 py-2 text-right font-mono text-rose-200">{formatDamage(row.taken)}</td>
                          <td className="px-2.5 py-2 text-right font-mono text-slate-300">
                            {dpsOf(row.dealt, row.durationMs).toFixed(1)}
                          </td>
                        </>
                      )}
                      {toggles.econ && (
                        <>
                          <td className="px-2.5 py-2 text-right font-mono text-amber-300">{formatInt(row.gold[2])}</td>
                          <td className="px-2.5 py-2 text-right font-mono text-slate-300">
                            {formatInt(goldIn)}/{formatInt(goldOut)}
                          </td>
                        </>
                      )}
                      {toggles.board && (
                        <td className="px-2.5 py-2 text-right font-mono text-slate-300">{row.board.length}</td>
                      )}
                      {toggles.time && (
                        <td className="px-2.5 py-2 text-right font-mono text-slate-300">{formatDuration(row.durationMs)}</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-slate-500">
            Hover quân trên bàn để xem tên, sao, giá, độ hiếm, tộc/hệ và trang bị. Sát thương theo thang
            nội bộ ÷ {formatInt(1_000_000)}.
          </p>
        </>
      )}
    </div>
  );
};
