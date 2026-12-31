import {
  decodeRoundStatsUnitId,
  ROUND_STATS_DMG_SCALE,
  ROUND_STATS_EQUIP_SLOTS,
  type RoundStatsBoardUnit,
  type RoundStatsCounter,
  type RoundStatsDamageRow,
  type RoundStatsMatchMeta,
  type RoundStatsNormalized,
  type RoundStatsPlayerWithRounds,
  type RoundStatsResult,
  type RoundStatsRound,
  type RoundStatsSynergy,
  type RoundStatsUnitCount,
} from '@banpick/shared';

const round1 = (value: number): number => Math.round(value * 10) / 10;
const dmg = (raw: unknown): number =>
  round1((Number(raw) || 0) / ROUND_STATS_DMG_SCALE);

const baseKey = (raw: unknown): string | null => {
  if (!raw) return null;
  const name = String(raw).split('/').pop()?.split('?')[0];
  return name || null;
};

/** ProfessionEffectList.Type: 341NN -> race:2NN; còn lại -> career:1NN. */
export const decodeRoundStatsSynergyType = (raw: unknown): { kind: 'race' | 'career'; id: number } | null => {
  const text = String(raw ?? '');
  if (!/^\d+$/.test(text)) return null;
  const tail = Number(text) % 100;
  return text.startsWith('341')
    ? { kind: 'race', id: 200 + tail }
    : { kind: 'career', id: 100 + tail };
};

/** WinType WINTYPE_WIN/DRAW; thiếu thì so HP trước/sau. */
const resultOf = (row: any): RoundStatsResult => {
  if (row?.WinType === 'WINTYPE_WIN') return 'W';
  if (row?.WinType === 'WINTYPE_DRAW') return 'D';
  if (row?.WinType) return 'W';
  const oldHp = Number(row?.OldHp) || 0;
  const hp = row?.Hp === undefined ? 0 : Number(row?.Hp) || 0;
  return oldHp > hp ? 'L' : 'D';
};

/** SelfContest/TargetContest: proto3 bỏ field 0 nên thiếu X/Y nghĩa là 0. */
const toBoard = (list: unknown): RoundStatsBoardUnit[] => {
  if (!Array.isArray(list)) return [];
  return list.map((entry: any) => {
    const unit = decodeRoundStatsUnitId(entry?.ChessId);
    const equipIds = Array.isArray(entry?.Equip)
      ? entry.Equip.map(Number).filter((id: number) => Number.isFinite(id) && id > 0)
      : [];
    return {
      ...unit,
      x: Number(entry?.X) || 0,
      y: Number(entry?.Y) || 0,
      equipIds,
    };
  });
};

const toUnitCounts = (list: unknown): RoundStatsUnitCount[] => {
  if (!Array.isArray(list)) return [];
  return list.map((entry: any) => {
    const unit = decodeRoundStatsUnitId(entry?.key);
    return { ...unit, qty: Number(entry?.value) || 0 };
  });
};

const toCounters = (list: unknown): RoundStatsCounter[] => {
  if (!Array.isArray(list)) return [];
  return list
    .map((entry: any) => ({ key: Number(entry?.key) || 0, value: Number(entry?.value) || 0 }))
    .filter((entry) => Number.isFinite(entry.key) && Number.isFinite(entry.value));
};

const toDamage = (list: unknown): RoundStatsDamageRow[] => {
  if (!Array.isArray(list)) return [];
  return list.map((entry: any) => {
    const unit = decodeRoundStatsUnitId(entry?.ChessId);
    const dealt = dmg(entry?.TotalDamage);
    const physical = dmg(entry?.PhysicalDamage);
    const hasMagic = entry?.MagicalDamage !== undefined;
    return {
      ...unit,
      dealt,
      suffered: dmg(entry?.TotalSuffer),
      physical,
      magic: hasMagic ? dmg(entry.MagicalDamage) : round1(dealt - physical),
      magicDerived: !hasMagic,
    };
  });
};

const toSynergies = (list: unknown): RoundStatsSynergy[] => {
  if (!Array.isArray(list)) return [];
  const out: RoundStatsSynergy[] = [];
  for (const entry of list as any[]) {
    const decoded = decodeRoundStatsSynergyType(entry?.Type);
    if (!decoded) continue;
    out.push({
      kind: decoded.kind,
      id: decoded.id,
      key: `${decoded.kind}:${decoded.id}`,
      curLevel: Number(entry?.CurLevel) || 0,
      maxLevel: Number(entry?.MaxLevel) || 0,
    });
  }
  return out;
};

const toRound = (row: any): RoundStatsRound => {
  const damage = toDamage(row?.ChessDamageList);
  const dealt = round1(damage.reduce((sum, entry) => sum + entry.dealt, 0));
  const taken = round1(damage.reduce((sum, entry) => sum + entry.suffered, 0));
  return {
    round: Number(row?.Round) || 0,
    result: resultOf(row),
    opponentGameId: row?.TargetPlayerId ? String(row.TargetPlayerId) : null,
    durationMs: Number(row?.Time) || 0,
    hp: [Number(row?.OldHp) || 0, row?.Hp === undefined ? 0 : Number(row.Hp) || 0],
    rank: [Number(row?.OldRank) || 0, Number(row?.Rank) || 0],
    level: [Number(row?.RoundStartLvl) || 0, Number(row?.BattleStartLvl) || 0],
    exp: [Number(row?.RoundStartExp) || 0, Number(row?.BattleStartExp) || 0],
    gold: [
      Number(row?.RoundStartMoney) || 0,
      Number(row?.BattleStartMoney) || 0,
      Number(row?.BattleEndMoney) || 0,
    ],
    moneySource: toCounters(row?.MoneySourceList),
    moneyPay: toCounters(row?.MoneyPayList),
    board: toBoard(row?.SelfContest),
    opponentBoard: toBoard(row?.TargetContest),
    boardAtRoundStart: toBoard(row?.RoundStartContest),
    boardAtBattleStart: toBoard(row?.BattleStartContest),
    damage,
    dealt,
    taken,
    shop: {
      refreshCount: Number(row?.ChessShopFreshCount) || 0,
      offered: Array.isArray(row?.ChessShopFreshList)
        ? row.ChessShopFreshList.map(Number).filter((id: number) => Number.isFinite(id))
        : [],
    },
    bought: toUnitCounts(row?.BuyChessList),
    sold: toUnitCounts(row?.SellChessList),
    upgraded: toUnitCounts(row?.UpgradeStarChessList),
    equipOffered: Array.isArray(row?.RoundEquipSelections)
      ? row.RoundEquipSelections.map(Number).filter((id: number) => Number.isFinite(id))
      : [],
    equipPicked: Array.isArray(row?.SelectEquips)
      ? row.SelectEquips.map((entry: any) => ({
          roundId: Number(entry?.RoundId) || 0,
          equipId: Number(entry?.EquipId) || 0,
        }))
      : [],
    synergies: toSynergies(row?.ProfessionEffectList),
    survivors: toUnitCounts(row?.SelfLeftChess),
    opponentSurvivors: toUnitCounts(row?.EnemyLeftChess),
    battleChess: toUnitCounts(row?.SelfBattleChess),
    opponentBattleChess: toUnitCounts(row?.EnemyBattleChess),
    winCon: Number(row?.WinCon) || 0,
    loseCon: Number(row?.LoseCon) || 0,
    isLastRound: !!row?.IsLastRound,
  };
};

const buildAgg = (rounds: RoundStatsRound[]): RoundStatsPlayerWithRounds['agg'] => {
  const units = new Set<number>();
  for (const row of rounds) {
    for (const unit of row.board.concat(row.opponentBoard)) units.add(unit.chessId);
    for (const rowDmg of row.damage) units.add(rowDmg.chessId);
    for (const list of [row.bought, row.sold, row.upgraded, row.shop.offered.map((id) => ({ chessId: decodeRoundStatsUnitId(id).chessId }))]) {
      for (const unit of list as { chessId: number }[]) units.add(unit.chessId);
    }
  }
  units.delete(0);
  return {
    rounds: rounds.length,
    maxRound: rounds.length ? rounds[rounds.length - 1].round : 0,
    W: rounds.filter((row) => row.result === 'W').length,
    D: rounds.filter((row) => row.result === 'D').length,
    L: rounds.filter((row) => row.result === 'L').length,
    dealt: round1(rounds.reduce((sum, row) => sum + row.dealt, 0)),
    taken: round1(rounds.reduce((sum, row) => sum + row.taken, 0)),
    buys: rounds.reduce((sum, row) => sum + row.bought.reduce((acc, unit) => acc + unit.qty, 0), 0),
    sells: rounds.reduce((sum, row) => sum + row.sold.reduce((acc, unit) => acc + unit.qty, 0), 0),
    ups: rounds.reduce((sum, row) => sum + row.upgraded.reduce((acc, unit) => acc + unit.qty, 0), 0),
    rolls: rounds.reduce((sum, row) => sum + row.shop.refreshCount, 0),
    goldIn: rounds.reduce((sum, row) => sum + row.moneySource.reduce((acc, entry) => acc + entry.value, 0), 0),
    goldOut: rounds.reduce((sum, row) => sum + row.moneyPay.reduce((acc, entry) => acc + entry.value, 0), 0),
    pickEquips: [...new Set(rounds.flatMap((row) => row.equipPicked.map((entry) => entry.equipId)))].filter(
      (id) => id > 0,
    ),
    maxWinCon: rounds.reduce((max, row) => Math.max(max, row.winCon), 0),
    maxLoseCon: rounds.reduce((max, row) => Math.max(max, row.loseCon), 0),
    units: [...units].sort((a, b) => a - b),
  };
};

export interface NormalizeRoundStatsInput {
  pvpId: string;
  server: string;
  /** `data` của /combat/campInfo (mảng hoặc object). */
  campEntries: any[];
  /** JSON PlayerRound từ CDN. */
  roundDoc: any;
  fetchedAt?: number;
  catalogVersion?: string | null;
}

/**
 * Chuẩn hoá cặp payload campInfo + CDN round thành schema đọc được cho web.
 * Hàm thuần, không gọi mạng/DB để test trực tiếp trên fixture thật.
 */
export const normalizeRoundStats = (
  input: NormalizeRoundStatsInput,
): { normalized: RoundStatsNormalized; rawSize: number } => {
  const camp = (input.campEntries || []).filter((entry: any) => entry && entry.pvpId);
  const campById = new Map<string, any>(camp.map((entry: any) => [String(entry.id), entry]));
  const first = camp[0] || {};
  const matchTime = Number(first.time) || 0;
  const rawEntries: any[] = Array.isArray(input.roundDoc?.PlayerRound) ? input.roundDoc.PlayerRound : [];

  const players: RoundStatsPlayerWithRounds[] = rawEntries.map((pr: any) => {
    const gameId = String(pr?.key ?? '');
    const info = campById.get(gameId) || {};
    const rawList: any[] = Array.isArray(pr?.value?.List)
      ? pr.value.List.filter((row: any) => row && row.Round !== undefined)
      : [];
    const rounds = rawList.map(toRound).sort((a, b) => a.round - b.round);
    return {
      gameId,
      name: String(info.usrName || gameId),
      headKey: baseKey(info.headPic),
      rank: Number(info.rank) || 0,
      hp: Number(info.hp) || 0,
      level: Number(info.chessPlayerLvl) || 0,
      cup: Number(info.cup) || 0,
      totalValue: Number(info.totalValue) || 0,
      money: Number(info.money) || 0,
      mode: Number(info.mode) || 0,
      relation: typeof info.relation === 'string' ? info.relation : null,
      surviveTime: Number(info.surviveTime) || 0,
      winRound: Number(info.winRound) || 0,
      failRound: Number(info.failRound) || 0,
      drawRound: Number(info.drawRound) || 0,
      death: info.death === true || String(info.death) === 'true',
      finalBoard: Array.isArray(info.chessList) ? info.chessList.map(Number) : [],
      agg: buildAgg(rounds),
      rounds,
    };
  }).sort((a, b) => (a.rank || 99) - (b.rank || 99) || a.gameId.localeCompare(b.gameId));

  const maxRound = players.reduce((max, player) => Math.max(max, player.agg.maxRound), 0);
  const match: RoundStatsMatchMeta = {
    pvpId: input.pvpId,
    server: input.server,
    mode: Number(first.mode) || 0,
    matchTime,
    matchTimeIso: matchTime > 0 ? new Date(matchTime * 1000).toISOString() : null,
    maxRound,
    equipSlots: ROUND_STATS_EQUIP_SLOTS,
    dmgScale: ROUND_STATS_DMG_SCALE,
    fetchedAt: input.fetchedAt ?? Date.now(),
    catalogVersion: input.catalogVersion ?? null,
  };

  const normalized: RoundStatsNormalized = { match, players };
  const rawSize = Buffer.byteLength(JSON.stringify({ campEntries: camp, roundDoc: input.roundDoc }), 'utf8');
  return { normalized, rawSize };
};

/** Gom tập id xuất hiện trong trận để dựng `dict` (chỉ join các id thật dùng). */
export const collectRoundStatsIds = (players: RoundStatsPlayerWithRounds[]): {
  chessIds: Set<number>;
  equipIds: Set<number>;
  synergyKeys: Set<string>;
  headKeys: Set<string>;
} => {
  const chessIds = new Set<number>();
  const equipIds = new Set<number>();
  const synergyKeys = new Set<string>();
  const headKeys = new Set<string>();
  for (const player of players) {
    if (player.headKey) headKeys.add(player.headKey);
    for (const id of player.agg.units) chessIds.add(id);
    for (const rel of String(player.relation || '').split('&').filter(Boolean)) {
      const rawId = Number(rel.split('=')[0]);
      if (!Number.isFinite(rawId)) continue;
      synergyKeys.add(rawId >= 200 ? `race:${rawId}` : `career:${rawId}`);
    }
    for (const row of player.rounds) {
      for (const unit of row.board.concat(row.opponentBoard)) {
        if (unit.chessId) chessIds.add(unit.chessId);
        for (const equipId of unit.equipIds) equipIds.add(equipId);
      }
      for (const dmgRow of row.damage) if (dmgRow.chessId) chessIds.add(dmgRow.chessId);
      for (const entry of row.equipPicked) if (entry.equipId) equipIds.add(entry.equipId);
      for (const equipId of row.equipOffered) if (equipId) equipIds.add(equipId);
      for (const synergy of row.synergies) synergyKeys.add(synergy.key);
    }
  }
  return { chessIds, equipIds, synergyKeys, headKeys };
};
