import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  RoundStatsDictResponse,
  RoundStatsRound,
  RoundStatsToggles,
} from '../../lib/roundStatsApi';
import {
  dpsOf,
  formatDamage,
  formatDuration,
  formatInt,
  roundResultClass,
  roundResultLabel,
} from '../../lib/roundStatsApi';
import { DpsCumulativeChart } from './DpsCumulativeChart';
import { championOf, championName, UnitImage } from './BoardGrid';

interface Props {
  rounds: RoundStatsRound[];
  selectedRound: number;
  onSelect: (round: number) => void;
  toggles: RoundStatsToggles;
  dict: RoundStatsDictResponse | null;
  /** gameId → tên người chơi, để hiện tên đối thủ thay vì id thô. */
  playerNames?: Record<string, string>;
}

interface HoverState {
  row: RoundStatsRound;
  left: number;
  top: number;
  above: boolean;
}

const StatRow: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <li className="flex items-baseline justify-between gap-2">
    <span className="text-slate-500">{label}</span>
    <span className="font-mono font-bold text-slate-200">{value}</span>
  </li>
);

const RoundHoverCard: React.FC<{
  state: HoverState;
  dict: RoundStatsDictResponse | null;
  toggles: RoundStatsToggles;
  playerNames?: Record<string, string>;
}> = ({ state, dict, toggles, playerNames }) => {
  const { row } = state;
  const goldIn = row.moneySource.reduce((sum, entry) => sum + entry.value, 0);
  const goldOut = row.moneyPay.reduce((sum, entry) => sum + entry.value, 0);
  const hpDelta = row.hp[1] - row.hp[0];
  const picks = row.equipPicked.filter((entry) => entry.roundId === row.round);
  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-[140] w-80 rounded-xl border border-slate-700 bg-slate-950/95 p-3 shadow-2xl shadow-black/60 backdrop-blur-sm"
      style={{
        left: state.left,
        top: state.top,
        transform: state.above ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-xs font-black text-white">Round {row.round}</p>
        <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${roundResultClass(row.result)}`}>
          {roundResultLabel(row.result)}
        </span>
      </div>
      <p className="mt-0.5 truncate text-[10px] font-semibold text-rose-300/90">
        Đấu với:{' '}
        {(row.opponentGameId && (playerNames?.[row.opponentGameId] || row.opponentGameId)) || '—'}
      </p>
      <ul className="mt-1.5 space-y-0.5 border-t border-slate-800 pt-1.5 text-[10px]">
        <StatRow
          label="HP"
          value={
            <>
              {row.hp[0]} → {row.hp[1]}
              {hpDelta !== 0 && (
                <span className={hpDelta < 0 ? 'text-rose-300' : 'text-emerald-300'}>
                  {' '}
                  ({hpDelta > 0 ? '+' : ''}
                  {hpDelta})
                </span>
              )}
            </>
          }
        />
        <StatRow
          label="Hạng · Cấp"
          value={`${row.rank[0]}→${row.rank[1]} · ${row.level[0]}→${row.level[1]}`}
        />
        {toggles.dmg && (
          <StatRow
            label="Gây / Hứng"
            value={
              <>
                <span className="text-amber-200">{formatDamage(row.dealt)}</span>
                {' / '}
                <span className="text-rose-200">{formatDamage(row.taken)}</span>
                {' · DPS '}
                {dpsOf(row.dealt, row.durationMs).toFixed(1)}
              </>
            }
          />
        )}
        {toggles.econ && (
          <>
            <StatRow
              label="Vàng"
              value={
                <>
                  <span className="text-amber-300">{formatInt(row.gold[2])}</span>
                  <span className="text-slate-500"> (vào +{formatInt(goldIn)} · ra -{formatInt(goldOut)})</span>
                </>
              }
            />
            <StatRow
              label="Mua · Bán · Nâng"
              value={
                <>
                  {row.bought.reduce((s, u) => s + u.qty, 0)} ·{' '}
                  {row.sold.reduce((s, u) => s + u.qty, 0)} ·{' '}
                  {row.upgraded.reduce((s, u) => s + u.qty, 0)}
                  <span className="text-slate-500"> · roll {row.shop.refreshCount}</span>
                </>
              }
            />
          </>
        )}
        {toggles.time && <StatRow label="Thời lượng" value={formatDuration(row.durationMs)} />}
      </ul>
      {toggles.board && row.board.length > 0 && (
        <div className="mt-2 border-t border-slate-800 pt-2">
          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-slate-500">
            Đội hình ({row.board.length} quân)
          </p>
          <div className="flex flex-wrap gap-1">
            {row.board.slice(0, 10).map((unit, index) => {
              const champ = championOf(unit.chessId, dict);
              return (
                <span
                  key={`${unit.unitId}-${index}`}
                  title={`${championName(unit.chessId, dict)}${unit.star > 0 ? ` ${'★'.repeat(unit.star)}` : ''}`}
                  className="flex h-7 w-7 items-center justify-center overflow-hidden rounded border border-slate-800 bg-slate-900"
                >
                  <UnitImage
                    name={champ?.card}
                    fallbackName={champ?.icon}
                    fallbackText={champ?.name || String(unit.chessId)}
                    quality={champ?.quality}
                    className="h-full w-full p-0.5"
                  />
                </span>
              );
            })}
            {row.board.length > 10 && (
              <span className="self-center text-[9px] font-bold text-slate-500">
                +{row.board.length - 10}
              </span>
            )}
          </div>
        </div>
      )}
      {toggles.equip && picks.length > 0 && (
        <div className="mt-2 border-t border-slate-800 pt-2">
          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-slate-500">
            Trang bị chọn round này
          </p>
          <div className="flex flex-wrap gap-1">
            {picks.map((entry, index) => {
              const equip = dict?.equipment[String(entry.equipId)];
              return (
                <span
                  key={`${entry.equipId}-${index}`}
                  className="inline-flex items-center gap-1 rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200"
                >
                  <UnitImage
                    name={equip?.icon}
                    fallbackText={equip?.name || String(entry.equipId)}
                    quality={equip?.quality}
                    className="h-4 w-4"
                  />
                  {equip?.name || `Trang bị #${entry.equipId}`}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
};

/**
 * Bảng timeline mọi round của một người; bấm một dòng để đổi round đang mở,
 * hover mở bảng dữ liệu của đúng round đó (không làm dịch layout).
 */
export const PlayerRoundTimeline: React.FC<Props> = ({
  rounds,
  selectedRound,
  onSelect,
  toggles,
  dict,
  playerNames,
}) => {
  const [hover, setHover] = useState<HoverState | null>(null);
  if (rounds.length === 0) {
    return <p className="text-xs text-slate-500">Người chơi không có dữ liệu round.</p>;
  }
  const showHover = (row: RoundStatsRound, element: HTMLElement): void => {
    const rect = element.getBoundingClientRect();
    const left = Math.min(Math.max(168, rect.left + Math.min(rect.width / 2, 320)), window.innerWidth - 168);
    const above = rect.top > 340;
    setHover({
      row,
      left,
      top: above ? rect.top - 6 : rect.bottom + 6,
      above,
    });
  };
  const highlightRound = hover?.row.round ?? selectedRound;
  return (
    <div className="space-y-3">
      {toggles.dmg && (
        <DpsCumulativeChart rounds={rounds} highlightRound={highlightRound} onRoundSelect={onSelect} />
      )}
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full text-left text-[11px]">
          <thead className="sticky top-0 bg-slate-900/95 text-[10px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-2.5 py-2 font-bold">Round</th>
              <th className="px-2.5 py-2 font-bold">KQ</th>
              <th className="px-2.5 py-2 font-bold">Đối thủ</th>
              <th className="px-2.5 py-2 text-right font-bold">HP</th>
              <th className="px-2.5 py-2 text-right font-bold">Hạng</th>
              <th className="px-2.5 py-2 text-right font-bold">Cấp</th>
              {toggles.econ && <th className="px-2.5 py-2 text-right font-bold">Vàng</th>}
              {toggles.dmg && (
                <>
                  <th className="px-2.5 py-2 text-right font-bold">Gây</th>
                  <th className="px-2.5 py-2 text-right font-bold">Hứng</th>
                  <th className="px-2.5 py-2 text-right font-bold">DPS</th>
                </>
              )}
              {toggles.board && <th className="px-2.5 py-2 text-right font-bold">Quân</th>}
              {toggles.time && <th className="px-2.5 py-2 text-right font-bold">Thời lượng</th>}
            </tr>
          </thead>
          <tbody>
            {rounds.map((row) => {
              const active = row.round === selectedRound;
              const opponentName = row.opponentGameId
                ? playerNames?.[row.opponentGameId] || row.opponentGameId
                : null;
              return (
                <tr
                  key={row.round}
                  onClick={() => onSelect(row.round)}
                  onMouseEnter={(event) => showHover(row, event.currentTarget)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={(event) => showHover(row, event.currentTarget)}
                  onBlur={() => setHover(null)}
                  tabIndex={0}
                  className={`cursor-pointer border-t border-slate-800/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50 ${
                    active ? 'bg-sky-500/10' : 'hover:bg-slate-900/60'
                  }`}
                >
                  <td className={`px-2.5 py-1.5 font-mono font-black ${active ? 'text-sky-300' : 'text-white'}`}>
                    {row.round}
                  </td>
                  <td className="px-2.5 py-1.5">
                    <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${roundResultClass(row.result)}`}>
                      {roundResultLabel(row.result)}
                    </span>
                  </td>
                  <td className="max-w-[130px] truncate px-2.5 py-1.5 text-slate-300">
                    {opponentName ? (
                      <span title={row.opponentGameId || undefined}>{opponentName}</span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-slate-300">{row.hp[1]}</td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-slate-300">{row.rank[1]}</td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-slate-300">{row.level[1]}</td>
                  {toggles.econ && (
                    <td className="px-2.5 py-1.5 text-right font-mono text-amber-300">{formatInt(row.gold[2])}</td>
                  )}
                  {toggles.dmg && (
                    <>
                      <td className="px-2.5 py-1.5 text-right font-mono text-amber-200">{formatDamage(row.dealt)}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-rose-200">{formatDamage(row.taken)}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-slate-300">
                        {dpsOf(row.dealt, row.durationMs).toFixed(1)}
                      </td>
                    </>
                  )}
                  {toggles.board && (
                    <td className="px-2.5 py-1.5 text-right font-mono text-slate-300">{row.board.length}</td>
                  )}
                  {toggles.time && (
                    <td className="px-2.5 py-1.5 text-right font-mono text-slate-300">{formatDuration(row.durationMs)}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] text-slate-500">
        Hover một dòng để xem nhanh dữ liệu round đó; bấm để mở chi tiết bên trái.
      </p>
      {hover && (
        <RoundHoverCard
          state={hover}
          dict={dict}
          toggles={toggles}
          playerNames={playerNames}
        />
      )}
    </div>
  );
};
