import React from 'react';
import type {
  RoundStatsBoardUnit,
  RoundStatsDictResponse,
  RoundStatsPlayer,
  RoundStatsRound,
  RoundStatsToggles,
  RoundStatsUnitCount,
} from '../../lib/roundStatsApi';
import {
  decodeRoundStatsUnitId,
  dpsOf,
  formatDamage,
  formatDuration,
  formatInt,
  moneyPayLabel,
  moneySourceLabel,
  qualityTone,
  roundResultClass,
  roundResultLabel,
} from '../../lib/roundStatsApi';
import { BoardGrid, championOf, championName, UnitImage } from './BoardGrid';
import { SynergyChips } from './SynergyChips';

interface Props {
  row: RoundStatsRound;
  player: RoundStatsPlayer;
  opponent: RoundStatsPlayer | null;
  opponentRow: RoundStatsRound | null;
  /** Dữ liệu round kế tiếp (nếu có) — dùng để suy ra quân nào được gắn trang bị chọn round này. */
  nextRow?: RoundStatsRound | null;
  dict: RoundStatsDictResponse | null;
  toggles: RoundStatsToggles;
}

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-slate-400">{children}</p>
);

/** Chip quân có ảnh + tên + số lượng, dùng cho nhóm mua/bán/nâng sao. */
const UnitActivityChip: React.FC<{
  unit: RoundStatsUnitCount;
  dict: RoundStatsDictResponse | null;
  className: string;
  showStars?: boolean;
}> = ({ unit, dict, className, showStars = false }) => {
  const champ = championOf(unit.chessId, dict);
  return (
    <span
      title={champ?.name || `Quân #${unit.chessId}`}
      className={`inline-flex min-w-0 items-center gap-1 rounded border px-1 py-0.5 text-[10px] ${className}`}
    >
      <UnitImage
        name={champ?.card}
        fallbackName={champ?.icon}
        fallbackText={champ?.name || String(unit.chessId)}
        quality={champ?.quality}
        className="h-4 w-4 shrink-0"
      />
      <span className="truncate">{champ?.name || `#${unit.chessId}`}</span>
      {showStars && unit.star > 0 && (
        <span className="shrink-0 text-[8px] text-amber-300">{'★'.repeat(unit.star)}</span>
      )}
      {unit.qty > 1 && <span className="shrink-0 font-mono text-slate-400">×{unit.qty}</span>}
    </span>
  );
};

const ActivityGroup: React.FC<{
  label: string;
  units: RoundStatsUnitCount[];
  dict: RoundStatsDictResponse | null;
  className: string;
  emptyText: string;
  showStars?: boolean;
}> = ({ label, units, dict, className, emptyText, showStars }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5">
    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
      {label} <span className="font-mono text-slate-500">({units.reduce((s, u) => s + u.qty, 0)})</span>
    </p>
    {units.length === 0 ? (
      <p className="text-[10px] text-slate-600">{emptyText}</p>
    ) : (
      <div className="flex flex-wrap gap-1">
        {units.map((unit, index) => (
          <UnitActivityChip
            key={`${unit.unitId}-${index}`}
            unit={unit}
            dict={dict}
            className={className}
            showStars={showStars}
          />
        ))}
      </div>
    )}
  </div>
);

/** Trang bị + tên quân đang mang nó, suy từ đội hình round này rồi tới round kế. */
const EquipPickRow: React.FC<{
  equipId: number;
  roundId: number | null;
  currentRound: number;
  carriers: Array<{ label: string; units: RoundStatsBoardUnit[] }>;
  dict: RoundStatsDictResponse | null;
}> = ({ equipId, roundId, currentRound, carriers, dict }) => {
  const equip = dict?.equipment[String(equipId)];
  const tone = qualityTone(equip?.quality);
  let carrier: { unit: RoundStatsBoardUnit; label: string } | null = null;
  for (const group of carriers) {
    const found = group.units.find((unit) => unit.equipIds.includes(equipId));
    if (found) {
      carrier = { unit: found, label: group.label };
      break;
    }
  }
  const champ = carrier ? championOf(carrier.unit.chessId, dict) : null;
  return (
    <li
      className={`flex flex-wrap items-center gap-1.5 rounded border px-1.5 py-1 text-[10px] ${tone.border} ${tone.bg}`}
    >
      <UnitImage
        name={equip?.icon}
        fallbackText={equip?.name || String(equipId)}
        quality={equip?.quality}
        className="h-5 w-5 shrink-0"
      />
      <span className="font-semibold text-slate-100">{equip?.name || `Trang bị #${equipId}`}</span>
      {roundId !== null && roundId !== currentRound && (
        <span className="text-[9px] text-slate-500">(chọn round {roundId})</span>
      )}
      <span className="text-slate-500">→</span>
      {carrier ? (
        <span className="inline-flex min-w-0 items-center gap-1 text-slate-200">
          <UnitImage
            name={champ?.card}
            fallbackName={champ?.icon}
            fallbackText={champ?.name || String(carrier.unit.chessId)}
            quality={champ?.quality}
            className="h-4 w-4 shrink-0"
          />
          <span className="truncate font-semibold">
            {champ?.name || `Quân #${carrier.unit.chessId}`}
            {carrier.unit.star > 0 && <span className="ml-0.5 text-[8px] text-amber-300">{'★'.repeat(carrier.unit.star)}</span>}
          </span>
          <span className="text-[9px] text-slate-500">({carrier.label})</span>
        </span>
      ) : (
        <span className="text-[10px] text-slate-500">chưa thấy trên đội hình round này/round sau</span>
      )}
    </li>
  );
};

/** Panel chi tiết của round đang chọn: khối đội hình luôn đứng đầu, các nhóm khác theo bật/tắt. */
export const PlayerRoundDetail: React.FC<Props> = ({
  row,
  player,
  opponent,
  opponentRow,
  nextRow = null,
  dict,
  toggles,
}) => {
  const hpDelta = row.hp[1] - row.hp[0];
  const rankDelta = row.hp[1] < row.hp[0] ? row.rank[1] - row.rank[0] : null;
  const dps = dpsOf(row.dealt, row.durationMs);
  const carriers = [
    { label: 'lúc đánh', units: row.board },
    { label: 'đầu combat', units: row.boardAtBattleStart },
    { label: 'đầu round', units: row.boardAtRoundStart },
    ...(nextRow
      ? [
          { label: 'round sau', units: nextRow.board },
          { label: 'round sau (đầu)', units: nextRow.boardAtRoundStart },
        ]
      : []),
  ];
  const carriedByUnit = row.board.filter((unit) => unit.equipIds.length > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-mono text-sm font-black text-white">Round {row.round}</p>
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${roundResultClass(row.result)}`}>
            {roundResultLabel(row.result)}
          </span>
          <span className="text-[11px] text-slate-400">
            HP {row.hp[0]} → {row.hp[1]}
            {hpDelta !== 0 && (
              <span className={hpDelta < 0 ? 'text-rose-300' : 'text-emerald-300'}>
                {' '}
                ({hpDelta > 0 ? '+' : ''}
                {hpDelta})
              </span>
            )}
          </span>
          <span className="text-[11px] text-slate-400">
            Hạng {row.rank[0]} → {row.rank[1]}
            {rankDelta !== null && rankDelta !== 0 ? ` (${rankDelta > 0 ? '+' : ''}${rankDelta})` : ''}
          </span>
          <span className="text-[11px] text-slate-400">
            Cấp {row.level[0]} → {row.level[1]}
          </span>
          {toggles.time && (
            <span className="text-[11px] text-slate-400">Thời lượng {formatDuration(row.durationMs)}</span>
          )}
        </div>
        {row.opponentGameId && (
          <span className="text-[11px] font-semibold text-slate-300">
            Đối thủ: {opponent?.name || row.opponentGameId}
            {opponentRow ? (
              <span className={`ml-1.5 rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${roundResultClass(opponentRow.result)}`}>
                {roundResultLabel(opponentRow.result)}
              </span>
            ) : (
              <span className="ml-1.5 text-[10px] text-slate-500">(không có round này)</span>
            )}
          </span>
        )}
      </div>

      {/* Đội hình luôn hiển thị và luôn đứng trên cùng của panel chi tiết */}
      <div>
        <SectionTitle>Đội hình</SectionTitle>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5">
            <p className="mb-1.5 truncate text-[11px] font-bold text-emerald-300">
              {player.name}
            </p>
            <BoardGrid units={row.board} dict={dict} />
            {toggles.syn && (
              <div className="mt-2">
                <SynergyChips synergies={row.synergies} dict={dict} compact />
              </div>
            )}
          </div>
          {row.opponentGameId && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5">
              <p className="mb-1.5 truncate text-[11px] font-bold text-rose-300">
                {opponent?.name || row.opponentGameId}
              </p>
              {opponentRow ? (
                <>
                  <BoardGrid
                    units={opponentRow.board}
                    dict={dict}
                    emptyText="Đối thủ không còn quân"
                  />
                  {toggles.syn && (
                    <div className="mt-2">
                      <SynergyChips synergies={opponentRow.synergies} dict={dict} compact />
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-800 px-2 py-4 text-center text-[10px] text-slate-500">
                  Đối thủ không có dữ liệu round này
                </div>
              )}
            </div>
          )}
        </div>
        <p className="mt-1.5 text-[10px] text-slate-500">
          Lưới luôn đủ 8 cột × 4 dãy theo toạ độ thật, dãy dưới cùng là y = 0 (giống bàn trong game);
          hover từng quân để xem ảnh tướng, sao, giá, độ hiếm, tộc/hệ và 6 slot trang bị.
        </p>
      </div>

      {toggles.dmg && (
        <div>
          <SectionTitle>Sát thương</SectionTitle>
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-slate-900/80 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-2.5 py-1.5 font-bold">Quân</th>
                  <th className="px-2.5 py-1.5 text-right font-bold">Gây ra</th>
                  <th className="px-2.5 py-1.5 text-right font-bold">Hứng</th>
                  <th className="px-2.5 py-1.5 text-right font-bold">Vật lý</th>
                  <th className="px-2.5 py-1.5 text-right font-bold">Phép</th>
                  <th className="px-2.5 py-1.5 text-right font-bold">DPS</th>
                </tr>
              </thead>
              <tbody>
                {row.damage.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-2.5 py-2 text-center text-slate-500">
                      Không có số sát thương round này
                    </td>
                  </tr>
                ) : (
                  [...row.damage]
                    .sort((a, b) => b.dealt - a.dealt)
                    .map((entry, index) => {
                      const champ = dict?.champions[String(entry.chessId)];
                      return (
                        <tr key={`${entry.unitId}-${index}`} className="border-t border-slate-800/70">
                          <td className="px-2.5 py-1.5">
                            <span className="flex items-center gap-1.5">
                              <UnitImage
                                name={champ?.icon || champ?.card}
                                fallbackText={champ?.name || String(entry.chessId)}
                                quality={champ?.quality}
                                className="h-5 w-5 shrink-0"
                              />
                              <span className="truncate font-semibold text-slate-200">
                                {championName(entry.chessId, dict)}
                              </span>
                              {entry.star > 0 && (
                                <span className="shrink-0 text-[9px] text-amber-300">
                                  {'★'.repeat(entry.star)}
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono text-amber-200">
                            {formatDamage(entry.dealt)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono text-rose-200">
                            {formatDamage(entry.suffered)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono text-slate-300">
                            {formatDamage(entry.physical)}
                          </td>
                          <td
                            className="px-2.5 py-1.5 text-right font-mono text-sky-200"
                            title={entry.magicDerived ? 'Suy ra từ Tổng − Vật lý (server không gửi MagicalDamage)' : undefined}
                          >
                            {formatDamage(entry.magic)}
                            {entry.magicDerived && <span className="ml-0.5 text-slate-500">*</span>}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono text-slate-300">
                            {dpsOf(entry.dealt, row.durationMs).toFixed(1)}
                          </td>
                        </tr>
                      );
                    })
                )}
              </tbody>
              <tfoot className="bg-slate-900/60 font-bold">
                <tr>
                  <td className="px-2.5 py-1.5 text-slate-300">Tổng round</td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-amber-300">
                    {formatDamage(row.dealt)}
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-rose-300">
                    {formatDamage(row.taken)}
                  </td>
                  <td colSpan={2} />
                  <td className="px-2.5 py-1.5 text-right font-mono text-slate-200">{dps.toFixed(1)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-1 text-[10px] text-slate-500">
            Sát thương theo thang nội bộ của game (chia 1.000.000), không phải "dam" tuyệt đối. Dấu * =
            số phép suy ra từ Tổng − Vật lý. Dữ liệu không có chỉ số hồi máu.
          </p>
        </div>
      )}

      {toggles.econ && (
        <div>
          <SectionTitle>Kinh tế</SectionTitle>
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5 text-[11px]">
            <p className="text-slate-400">
              Vàng đầu round{' '}
              <span className="font-mono font-bold text-amber-300">{formatInt(row.gold[0])}</span> → lúc
              đánh{' '}
              <span className="font-mono font-bold text-amber-300">{formatInt(row.gold[1])}</span> → cuối
              round <span className="font-mono font-bold text-amber-300">{formatInt(row.gold[2])}</span>
              {' · '}
              làm mới shop <span className="font-mono font-bold text-white">{row.shop.refreshCount}</span> lần
            </p>
            {row.shop.offered.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Shop sau cùng:
                </span>
                {row.shop.offered.map((unitId, index) => {
                  const decoded = decodeRoundStatsUnitId(unitId);
                  const champ = championOf(decoded.chessId, dict);
                  return (
                    <span
                      key={`${unitId}-${index}`}
                      title={`${champ?.name || `Quân #${decoded.chessId}`}${typeof champ?.cost === 'number' ? ` · ${champ.cost} vàng` : ''}`}
                      className="flex h-6 w-6 items-center justify-center overflow-hidden rounded border border-slate-800 bg-slate-900"
                    >
                      <UnitImage
                        name={champ?.card}
                        fallbackName={champ?.icon}
                        fallbackText={champ?.name || String(decoded.chessId)}
                        quality={champ?.quality}
                        className="h-full w-full p-0.5"
                      />
                    </span>
                  );
                })}
              </div>
            )}
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <ActivityGroup
              label="Mua"
              units={row.bought}
              dict={dict}
              className="border-slate-800 bg-slate-900 text-slate-200"
              emptyText="Không mua quân"
            />
            <ActivityGroup
              label="Bán"
              units={row.sold}
              dict={dict}
              className="border-rose-500/20 bg-rose-500/5 text-rose-100"
              emptyText="Không bán quân"
            />
            <ActivityGroup
              label="Nâng sao"
              units={row.upgraded}
              dict={dict}
              className="border-amber-500/20 bg-amber-500/5 text-amber-100"
              emptyText="Không nâng sao"
              showStars
            />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950/50 p-2.5 text-[11px]">
            <div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                Tiền vào
              </p>
              <ul className="space-y-0.5">
                {row.moneySource.map((entry, index) => (
                  <li key={`in-${entry.key}-${index}`} className="flex justify-between gap-2 text-slate-300">
                    <span className="truncate">{moneySourceLabel(entry.key)}</span>
                    <span className="font-mono font-bold text-emerald-300">+{formatInt(entry.value)}</span>
                  </li>
                ))}
                {row.moneySource.length === 0 && <li className="text-slate-600">—</li>}
              </ul>
            </div>
            <div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                Tiền ra
              </p>
              <ul className="space-y-0.5">
                {row.moneyPay.map((entry, index) => (
                  <li key={`out-${entry.key}-${index}`} className="flex justify-between gap-2 text-slate-300">
                    <span className="truncate">{moneyPayLabel(entry.key)}</span>
                    <span className="font-mono font-bold text-rose-300">-{formatInt(entry.value)}</span>
                  </li>
                ))}
                {row.moneyPay.length === 0 && <li className="text-slate-600">—</li>}
              </ul>
            </div>
          </div>
        </div>
      )}

      {toggles.equip && (
        <div>
          <SectionTitle>Trang bị</SectionTitle>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Đã chọn ở round này
              </p>
              {row.equipPicked.length === 0 ? (
                <p className="text-[10px] text-slate-600">Không chọn trang bị</p>
              ) : (
                <ul className="space-y-1">
                  {row.equipPicked.map((entry, index) => (
                    <EquipPickRow
                      key={`${entry.roundId}-${entry.equipId}-${index}`}
                      equipId={entry.equipId}
                      roundId={entry.roundId}
                      currentRound={row.round}
                      carriers={carriers}
                      dict={dict}
                    />
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Đang gắn trên quân ({carriedByUnit.reduce((s, u) => s + u.equipIds.length, 0)} món /{' '}
                {carriedByUnit.length} quân)
              </p>
              {carriedByUnit.length === 0 ? (
                <p className="text-[10px] text-slate-600">Chưa quân nào mang trang bị round này</p>
              ) : (
                <ul className="space-y-1">
                  {carriedByUnit.map((unit, index) => {
                    const champ = championOf(unit.chessId, dict);
                    return (
                      <li
                        key={`${unit.unitId}-${index}`}
                        className="flex flex-wrap items-center gap-1.5 rounded border border-slate-800 bg-slate-900/70 px-1.5 py-1 text-[10px]"
                      >
                        <UnitImage
                          name={champ?.card}
                          fallbackName={champ?.icon}
                          fallbackText={champ?.name || String(unit.chessId)}
                          quality={champ?.quality}
                          className="h-5 w-5 shrink-0"
                        />
                        <span className="min-w-0 truncate font-semibold text-slate-100">
                          {champ?.name || `Quân #${unit.chessId}`}
                          {unit.star > 0 && <span className="ml-0.5 text-[8px] text-amber-300">{'★'.repeat(unit.star)}</span>}
                        </span>
                        <span className="flex flex-wrap items-center gap-1">
                          {unit.equipIds.map((equipId, slot) => {
                            const equip = dict?.equipment[String(equipId)];
                            const tone = qualityTone(equip?.quality);
                            return (
                              <span
                                key={`${equipId}-${slot}`}
                                title={equip?.name || `Trang bị #${equipId}`}
                                className={`flex h-5 w-5 items-center justify-center overflow-hidden rounded border ${tone.border} ${tone.bg}`}
                              >
                                <UnitImage
                                  name={equip?.icon}
                                  fallbackText={equip?.name || String(equipId)}
                                  quality={equip?.quality}
                                  className="h-full w-full"
                                />
                              </span>
                            );
                          })}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5 sm:col-span-2">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Được đề xuất
              </p>
              {row.equipOffered.length === 0 ? (
                <p className="text-[10px] text-slate-600">Không có đề xuất</p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {row.equipOffered.map((equipId, index) => {
                    const equip = dict?.equipment[String(equipId)];
                    const tone = qualityTone(equip?.quality);
                    return (
                      <span
                        key={`${equipId}-${index}`}
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] text-slate-200 ${tone.border} ${tone.bg}`}
                      >
                        <UnitImage
                          name={equip?.icon}
                          fallbackText={equip?.name || String(equipId)}
                          quality={equip?.quality}
                          className="h-4 w-4 shrink-0"
                        />
                        {equip?.name || `Trang bị #${equipId}`}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {toggles.syn && (
        <div>
          <SectionTitle>Tộc &amp; Hệ</SectionTitle>
          <SynergyChips synergies={row.synergies} dict={dict} emptyText="Round này chưa kích hoạt tộc/hệ" />
        </div>
      )}
    </div>
  );
};
