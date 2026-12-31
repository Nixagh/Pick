/**
 * Kiểu dữ liệu Round statistics (thống kê chi tiết từng round của một ván AutoChess theo pvpId).
 * Server chuẩn hoá payload gốc của game thành các kiểu bên dưới rồi trả cho web.
 */
export const ROUND_STATS_DMG_SCALE = 1_000_000;
export const ROUND_STATS_EQUIP_SLOTS = 6;
export const ROUND_STATS_PVP_ID_REGEX = /^[A-Za-z0-9_-]{8,64}$/;

export type RoundStatsResult = 'W' | 'D' | 'L';

/** Nhãn key kinh tế upstream (chỉ suy ra từ dữ liệu mẫu, chưa có tài liệu chính thức). */
export const ROUND_STATS_MONEY_SOURCE_LABELS: Record<number, string> = {
  1: 'Thưởng thắng round',
  4: 'Lãi/thưởng tích luỹ',
  5: 'Thu nhập cố định mỗi round',
};
export const ROUND_STATS_MONEY_PAY_LABELS: Record<number, string> = {
  1: 'Làm mới shop',
  2: 'Mua EXP',
};

/** Độ hiếm từ catalog là chuỗi ("Common"…), không phải số 1–5. */
export const ROUND_STATS_QUALITY_ORDER: Record<string, number> = {
  Common: 1,
  Uncommon: 2,
  Rare: 3,
  Epic: 4,
  Legendary: 5,
};

export const roundStatsQualityIndex = (quality: unknown): number => {
  if (typeof quality === 'number' && Number.isFinite(quality)) {
    return Math.min(5, Math.max(1, Math.round(quality) || 1));
  }
  return ROUND_STATS_QUALITY_ORDER[String(quality || '')] || 1;
};

/** raw unit id = chessId*1000 + star*100 + token (token là biến thể, thường 0). */
export interface DecodedRoundStatsUnit {
  unitId: number;
  chessId: number;
  star: number;
  token: number;
}

export const decodeRoundStatsUnitId = (raw: number): DecodedRoundStatsUnit => {
  const unitId = Number(raw) || 0;
  return {
    unitId,
    chessId: Math.floor(unitId / 1000),
    star: Math.floor((unitId % 1000) / 100),
    token: unitId % 100,
  };
};

export const isValidPvpId = (value: string): boolean => ROUND_STATS_PVP_ID_REGEX.test(value);

export interface RoundStatsBoardUnit extends DecodedRoundStatsUnit {
  x: number;
  y: number;
  equipIds: number[];
}

export interface RoundStatsDamageRow extends DecodedRoundStatsUnit {
  dealt: number;
  suffered: number;
  physical: number;
  magic: number;
  /** true = server không gửi MagicalDamage, số phép được suy ra từ Tổng − Vật lý. */
  magicDerived: boolean;
}

export interface RoundStatsUnitCount extends DecodedRoundStatsUnit {
  qty: number;
}

export interface RoundStatsCounter {
  key: number;
  value: number;
}

export interface RoundStatsSynergy {
  kind: 'race' | 'career';
  id: number;
  key: string;
  curLevel: number;
  maxLevel: number;
}

export interface RoundStatsPickEquip {
  roundId: number;
  equipId: number;
}

export interface RoundStatsShop {
  refreshCount: number;
  offered: number[];
}

export interface RoundStatsRound {
  round: number;
  result: RoundStatsResult;
  opponentGameId: string | null;
  durationMs: number;
  hp: [number, number];
  rank: [number, number];
  level: [number, number];
  exp: [number, number];
  gold: [number, number, number];
  moneySource: RoundStatsCounter[];
  moneyPay: RoundStatsCounter[];
  board: RoundStatsBoardUnit[];
  opponentBoard: RoundStatsBoardUnit[];
  boardAtRoundStart: RoundStatsBoardUnit[];
  boardAtBattleStart: RoundStatsBoardUnit[];
  damage: RoundStatsDamageRow[];
  dealt: number;
  taken: number;
  shop: RoundStatsShop;
  bought: RoundStatsUnitCount[];
  sold: RoundStatsUnitCount[];
  upgraded: RoundStatsUnitCount[];
  equipOffered: number[];
  equipPicked: RoundStatsPickEquip[];
  synergies: RoundStatsSynergy[];
  survivors: RoundStatsUnitCount[];
  opponentSurvivors: RoundStatsUnitCount[];
  battleChess: RoundStatsUnitCount[];
  opponentBattleChess: RoundStatsUnitCount[];
  winCon: number;
  loseCon: number;
  isLastRound: boolean;
}

export interface RoundStatsPlayerAgg {
  rounds: number;
  maxRound: number;
  W: number;
  D: number;
  L: number;
  dealt: number;
  taken: number;
  buys: number;
  sells: number;
  ups: number;
  rolls: number;
  goldIn: number;
  goldOut: number;
  pickEquips: number[];
  maxWinCon: number;
  maxLoseCon: number;
  /** Danh sách chessId (đã bỏ star/token) xuất hiện trong trận của người này. */
  units: number[];
}

export interface RoundStatsPlayerMeta {
  gameId: string;
  name: string;
  /** basename của ảnh đại diện upstream (vd headicon_20009.png); ảnh thiếu thì web fallback. */
  headKey: string | null;
  rank: number;
  hp: number;
  level: number;
  cup: number;
  totalValue: number;
  money: number;
  mode: number;
  relation: string | null;
  surviveTime: number;
  winRound: number;
  failRound: number;
  drawRound: number;
  death: boolean;
  /** Quân cuối trận (raw unit id). */
  finalBoard: number[];
}

export interface RoundStatsPlayer extends RoundStatsPlayerMeta {
  agg: RoundStatsPlayerAgg;
}

export interface RoundStatsPlayerWithRounds extends RoundStatsPlayer {
  rounds: RoundStatsRound[];
}

/**
 * Liên kết tới phòng đã đồng bộ pvpId, lưu kèm bản chuẩn hoá để trang chi tiết chuyển
 * nhanh giữa các đợt của cùng một trận mà không phải quay lại danh sách.
 */
export interface RoundStatsRoomLink {
  roomCode: string;
  finishedAt: number | null;
  teamNames: string[];
  /** Mọi đợt có pvpId trong cùng phòng, xếp tăng dần theo round. */
  rounds: Array<{ round: number; pvpId: string }>;
}

export interface RoundStatsMatchMeta {
  pvpId: string;
  server: string;
  mode: number;
  /** Unix giây lúc trận diễn ra (lấy từ campInfo). */
  matchTime: number;
  matchTimeIso: string | null;
  maxRound: number;
  equipSlots: number;
  dmgScale: number;
  fetchedAt: number;
  catalogVersion: string | null;
  link?: RoundStatsRoomLink | null;
  /** Mốc đã tra phòng cho pvpId này; null = chưa tra, link rỗng sẽ được tra lại sau 6h. */
  linkCheckedAt?: number | null;
}

/** Bản lưu trong DB (đã chuẩn hoá). */
export interface RoundStatsNormalized {
  match: RoundStatsMatchMeta;
  players: RoundStatsPlayerWithRounds[];
}

/** GET /api/round-stats/:pvpId — không kèm round detail. */
export interface RoundStatsSummaryResponse {
  match: RoundStatsMatchMeta;
  players: RoundStatsPlayer[];
  cached?: boolean;
}

export interface RoundStatsRoundPlayerView {
  gameId: string;
  name: string;
  rank: number;
  headKey: string | null;
  /** Round cuối người chơi còn tham gia (dùng khi đã bị loại ở round đang xem). */
  lastRound: number;
  row: RoundStatsRound | null;
}

/** GET /api/round-stats/:pvpId/rounds/:n — round n của tất cả người chơi. */
export interface RoundStatsRoundResponse {
  pvpId: string;
  round: number;
  players: RoundStatsRoundPlayerView[];
}

/** GET /api/round-stats/:pvpId/players/:gameId */
export interface RoundStatsTimelineResponse {
  pvpId: string;
  player: RoundStatsPlayer;
  rounds: RoundStatsRound[];
}

export interface RoundStatsCatalogChampion {
  name: string;
  cost: number;
  quality: string;
  races: number[];
  careers: number[];
  /** basename ảnh trong asset storage của app (null nếu thiếu). */
  icon: string | null;
  card: string | null;
}

export interface RoundStatsCatalogEquipment {
  name: string;
  quality: string;
  attribute: string | null;
  icon: string | null;
}

export interface RoundStatsCatalogSynergy {
  kind: 'race' | 'career';
  id: number;
  name: string;
  icon: string | null;
}

export interface RoundStatsCatalogRelic {
  name: string;
  type: string | null;
  attribute: string | null;
  icon: string | null;
}

/** GET /api/round-stats/:pvpId/dict — chỉ các id xuất hiện trong trận. */
export interface RoundStatsDictResponse {
  pvpId: string;
  catalogVersion: string;
  champions: Record<string, RoundStatsCatalogChampion>;
  equipment: Record<string, RoundStatsCatalogEquipment>;
  synergy: Record<string, RoundStatsCatalogSynergy>;
  relics: Record<string, RoundStatsCatalogRelic>;
  unknownChampions: number[];
  unknownEquipment: number[];
}
