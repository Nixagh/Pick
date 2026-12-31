import type { PlayerTier } from './tiers';
import type { PlayerCosmetics } from './cosmetics';
import type { BetFormatRules, BetOutcomeOverride, BetRulesByFormat } from './betSettlement';
import type { PaymentFormatRules, PaymentRulesByFormat } from './paymentRules';

export type RoomStatus =
  | 'WAITING'
  | 'SPINNING'
  | 'CAPTAIN_PICK'
  | 'MINIGAME'
  | 'DRAFTING'
  | 'FINISHED';

export type CaptainSelectionMethod = 'HOST_SELECT' | 'RANDOM' | 'RANDOM_SAME_TIER';
export type CaptainTierPickMode = 'RANDOM' | 'TIER_1' | 'TIER_2';

/** CAPTAIN_DRAFT: đội trưởng chọn người; AUTO_TIER: server chia đều theo Tier ngay sau khi quay số. */
export type TeamAssignmentMode = 'CAPTAIN_DRAFT' | 'AUTO_TIER';

export type TeamFormat = 'SOLO' | 'DUO' | 'SQUAD' | 'RANDOM';
export type ResolvedTeamFormat = Exclude<TeamFormat, 'RANDOM'>;

/** Ba thể thức cố định đều đúng 8 người, chỉ khác sĩ số mỗi đội. */
export const TEAM_FORMAT_SPECS: Record<
  ResolvedTeamFormat,
  { numCaptains: number; maxPlayers: number; label: string; teamSize: number }
> = {
  SOLO: { numCaptains: 8, maxPlayers: 8, teamSize: 1, label: 'Đơn · 8 đội × 1' },
  DUO: { numCaptains: 4, maxPlayers: 8, teamSize: 2, label: 'Đôi · 4 đội × 2' },
  SQUAD: { numCaptains: 2, maxPlayers: 8, teamSize: 4, label: 'Đội · 2 đội × 4' },
};

export const TEAM_FORMAT_OPTIONS: Array<{ value: TeamFormat; label: string; hint: string }> = [
  { value: 'SOLO', label: 'Đơn', hint: '8 đội × 1 người — mỗi người một đội' },
  { value: 'DUO', label: 'Đôi', hint: '4 đội × 2 người' },
  { value: 'SQUAD', label: 'Đội', hint: '2 đội × 4 người' },
  { value: 'RANDOM', label: 'Ngẫu nhiên', hint: 'Sau khi quay đủ 8 người, hệ thống tự chọn 1 trong 3 cách chia' },
];

/** UNIFORM: quay đồng đều; RECENT_WINDOW: giảm trọng số theo số lần vào Top gần nhất. */
export type PlayerSelectionMode = 'UNIFORM' | 'RECENT_WINDOW';

/** ALLOW: đủ N/N vẫn được quay; REST: bắt buộc nghỉ một lượt khi k = N. */
export type FullWindowParticipationPolicy = 'ALLOW' | 'REST';
/** HOST_REROLL: host quay 3 đợt; CAPTAIN_PICK: đội trưởng tự chọn Tộc/Hệ từng đợt. */
export type ClanPickMode = 'HOST_REROLL' | 'CAPTAIN_PICK';

/** Lý do chắc chắn nghỉ ở lượt quay kế; LOSS_STREAK ưu tiên hiển thị cao hơn. */
export type RestReason = 'FULL_WINDOW' | 'LOSS_STREAK';

export interface PlayerSelectionProfile {
  playerId: string;
  recentCount: number;
  windowSize: number;
  /** Trọng số gốc theo cửa sổ N trận gần nhất, chưa nhân bonus cân bằng. */
  baseWeight: number;
  /** Trọng số cuối server dùng để bốc Top = baseWeight × balanceMultiplier. */
  weight: number;
  eligible: boolean;
  restRequired: boolean;
  /** Số series thua liên tiếp gần nhất, tính theo cửa sổ chuỗi thua của admin. */
  lossStreak: number;
  /** Lý do nghỉ; thua liên tục được ưu tiên hiển thị cao hơn. */
  restReason?: RestReason;
  ambiguousIdentity: boolean;
  /** Được ưu tiên cứng vào Top vì chưa vào Top trận nào trong cửa sổ (0/N). */
  guaranteed: boolean;
  /** Cửa sổ W trận dùng cho bonus bù người chơi ít. */
  balanceWindowSize: number;
  /** Số trận trong W sau ngày tạo tài khoản; null nếu không đủ dữ liệu để tính. */
  balanceObservedRooms: number | null;
  /** Số lần vào Top trong balanceObservedRooms; null nếu không đủ dữ liệu. */
  balanceCount: number | null;
  /** Tỷ lệ vào Top trung bình của nhóm đủ điều kiện; null nếu không tính được. */
  balanceMeanRate: number | null;
  /** Số lần vào Top kỳ vọng = balanceMeanRate × balanceObservedRooms. */
  balanceExpectedCount: number | null;
  /** Hệ số bù, trong [1, 2]. */
  balanceMultiplier: number;
}

export interface PlayerSelectionPreview {
  mode: PlayerSelectionMode;
  windowSize: number;
  policy: FullWindowParticipationPolicy;
  balanceWindowSize?: number;
  /** Bật chắc chắn nghỉ vì thua liên tục khi tính preview. */
  lossStreakRestEnabled?: boolean;
  /** Số chuỗi thua kích hoạt nghỉ; chỉ có nghĩa khi bật. */
  lossStreakCount?: number;
  profiles: PlayerSelectionProfile[];
  unavailable?: boolean;
}

export type PlayerStatus =
  | 'IN_WAITING'
  | 'IN_SPIN_RESULT'
  | 'CAPTAIN'
  | 'PICKED'
  | 'BENCH';

export interface Player {
  id: string;
  userId?: string;
  displayName: string;
  score: number;
  cosmetics?: PlayerCosmetics;
  /** GameId của tài khoản, dùng để map thứ hạng khi đồng bộ từ game server. */
  gameId?: string;
  avatarUrl?: string;
  isManual: boolean;
  status: PlayerStatus;
  isCaptain?: boolean;
  teamId?: string; // e.g. "team_1", "team_2"
  teamColor?: string; // 'blue', 'red', or custom color
  pickedAt?: Date | number;
  socketId?: string;
  isSurePick?: boolean; // true: Người này chắc chắn được chọn vào Top
}

export interface Clan {
  id: string;
  name: string;
  image: string;      // URL hoặc path
  description?: string;
}

export interface ClanRollResult {
  rollNumber: number;  // 1, 2, hoặc 3...
  clanIds?: string[];  // 3 tộc/hệ của đợt này áp dụng cho cả 2 đội
  team1ClanId?: string;
  team2ClanId?: string;
  teamClanIds?: string[]; // đủ cho N đội
  rolledAt: number;
}

export interface RoomConfig {
  maxPlayers: number;
  numCaptains: number;
  /**
   * Thể thức chia đội mới (luôn đúng 8 người): SOLO = 8 đội × 1, DUO = 4 đội × 2,
   * SQUAD = 2 đội × 4, RANDOM = server chọn 1 trong 3 cách chia sau khi quay.
   * Không có field (phòng cũ) ⇒ giữ hành vi numCaptains/maxPlayers như trước.
   */
  teamFormat?: TeamFormat;
  /** Cách chia thực tế khi teamFormat = RANDOM đã được chốt sau khi quay. */
  resolvedTeamFormat?: ResolvedTeamFormat;
  captainSelectionMethod: CaptainSelectionMethod;
  captainTierPickMode?: CaptainTierPickMode;
  teamAssignmentMode?: TeamAssignmentMode;
  draftPattern: number[];
  turnTimeout: number; // In seconds, 0 = no timeout
  firstPickCaptainIndex: number; // 0: Captain 1 pick trước, 1: Captain 2 pick trước
  team1Name: string;
  team2Name: string;
  /** Tên đầy đủ theo thứ tự đội; rỗng thì fallback team1Name/team2Name. */
  teamNames?: string[];
  teamColors: string[]; // [teamA color, teamB color, ...] đủ cho numCaptains đội

  // New Spin Method V2 config
  spinMode?: SpinMode; // Default: 'TRADITIONAL'
  spinTheme?: SpinTheme; // Default: 'GLOOMY'
  eventProbabilities?: Partial<Record<PickEventType, number>>;

  /** Snapshot lựa chọn Top: mode host, còn N/policy/dãy trọng số do admin cấu hình khi tạo phòng. */
  playerSelectionMode?: PlayerSelectionMode;
  playerSelectionWindowSize?: number;
  playerSelectionFullWindowPolicy?: FullWindowParticipationPolicy;
  /** Dãy % trọng số theo số lần vào Top trong cửa sổ, phần tử thứ i ứng với k = i + 1. */
  playerSelectionWeights?: number[];
  /** Bật thì người 0/N trận được ưu tiên cứng vào Top, ngang hàng sure-pick. */
  playerSelectionZeroGuarantee?: boolean;
  /** Bật thì người thua liên tiếp N series gần nhất chắc chắn nghỉ lượt quay kế. */
  playerSelectionLossStreakRest?: boolean;
  /** N chuỗi thua liên tiếp kích hoạt chắc chắn nghỉ. */
  playerSelectionLossStreakCount?: number;
  /** % xuất hiện từng thể thức khi teamFormat = RANDOM; snapshot theo phòng lúc tạo. */
  randomFormatWeights?: Record<ResolvedTeamFormat, number>;
  /**
   * Bật (mặc định) thì khi teamFormat = RANDOM quay ra "Đội" sẽ về luồng đội trưởng pick như
   * chọn thẳng thể thức đó; tắt thì chia tự động theo bậc. Đơn/Đôi luôn chia theo bậc.
   */
  randomSquadCaptainDraft?: boolean;
  /** Luật kèo snapshot theo thể thức, nạp từ cấu hình admin khi tạo/cập nhật phòng. */
  betRules?: BetRulesByFormat;
  /** Mẫu chia tiền theo thể thức: % từng hạng và cách trừ phần bet thua. */
  paymentRules?: PaymentRulesByFormat;

  /** Minigame trước Ban/Pick; loại game/đối tượng/thời lượng do definition quy định. */
  minigameEnabled?: boolean;
  /** FIRST_PICK: một minigame đầu draft; EACH_PICK: mỗi lượt chọn chơi một minigame. */
  minigameMode?: 'FIRST_PICK' | 'EACH_PICK';
  /** HOST_REROLL: host quay 3 đợt như hiện tại; CAPTAIN_PICK: đội trưởng chọn Tộc/Hệ. */
  clanPickMode?: ClanPickMode;
  /** Cho phép chọn lại clan đã chọn ở đợt trước (vẫn không trùng trong cùng một đợt). */
  clanPickAllowDuplicates?: boolean;
}

export interface CaptainInfo {
  playerId: string;
  displayName: string;
  teamIndex: number;
  score: number;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
}

export interface Team {
  id: string;
  teamIndex: number;
  name: string;
  captainId: string;
  players: Player[];
  totalScore: number;
}

export interface DraftHistoryEntry {
  captainId: string;
  pickedPlayerId: string;
  pickedPlayerName: string;
  teamIndex: number;
  timestamp: number;
  isAutoPick?: boolean;
}

export interface DraftState {
  currentStepIndex: number;
  currentCaptainIndex: number; // 0 for Captain 1, 1 for Captain 2
  currentTurnCaptainId: string;
  picksRemainingInStep: number;
  turnDeadlineMs: number;
  firstPickCaptainIndex: number;
  history: DraftHistoryEntry[];
  /** PATTERN: snake draft hiện tại; MINIGAME_PICK: mỗi lượt minigame quyết định đội chọn. */
  mode?: 'PATTERN' | 'MINIGAME_PICK';
  /** Số người mục tiêu mỗi đội khi dùng MINIGAME_PICK. */
  targetSizes?: number[];
}

export type BalanceTier = 'FAIR' | 'BALANCED' | 'SKILL_GAP';
export type PickEventType =
  | 'ufo'
  | 'lightning'
  | 'sunbeam'
  | 'police'
  | 'tornado'
  | 'skibidi'
  | 'hunter';
export type SpinTheme = 'DAY' | 'NIGHT' | 'GLOOMY';
export type SpinMode = 'TRADITIONAL' | 'NEW_V2';

export interface PickEvent {
  type: PickEventType;
  prob: number;
  durationMs: number;
}

export interface Feint {
  targetId: string;
  timestamp: number;
  isPlotTwist: boolean;
  winnerIndex: number;
}

export interface SpinResult {
  winnerIds: string[];
  event: PickEventType;
  feints: Feint[];
  theme: SpinTheme;
  /** Seed thoại để mọi client cùng chọn một câu (không random phía trình duyệt). */
  dialogueSeed?: number;
}

export interface RankedMatchEntry {
  playerId: string;
  userId?: string; // tài khoản đã đăng nhập, dùng làm khóa danh tính ổn định
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  teamId?: string;
  placement: number; // 1 = tốt nhất
}

export interface RankedTeamResult {
  teamId: string;
  teamName: string;
  totalPoints: number;
  rank: number;
  result: 'WIN' | 'LOSS' | 'DRAW';
}

export interface RankedMatch {
  roundNumber: number; // 1..3, tương ứng ClanRollResult.rollNumber
  status: 'DRAFT' | 'LOCKED';
  entries: RankedMatchEntry[];
  teamResults: RankedTeamResult[];
  winningTeamId?: string | null;
  /** pvpId của ván game thật cho đợt này (lấy từ đồng bộ rank); dùng mở Round statistics. */
  pvpId?: string;
  enteredBy?: string;
  updatedAt: number;
  lockedAt?: number;
}

export interface SeriesPlayerResult {
  playerId: string;
  userId?: string;
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  teamId?: string;
  totalPoints: number; // tổng điểm hạng qua các trận, càng thấp càng tốt
  wins: number;
  losses: number;
  draws: number;
  matchesPlayed: number;
}

export interface SeriesTeamResult {
  teamId: string;
  teamName: string;
  totalPoints: number;
  wins: number;
  losses: number;
  draws: number;
  rank: number;
}

export interface SeriesRanking {
  matches: RankedMatch[];
  finalizedAt?: number;
  playerResults?: SeriesPlayerResult[];
  teamResults?: SeriesTeamResult[];
  winningTeamId?: string | null;
  /** Luật kèo đóng băng lúc trận chốt; phòng cũ không có field này dùng luật mặc định trước đây. */
  betRules?: BetFormatRules;
  /** Mẫu chia tiền đóng băng cùng lúc với luật kèo, để bản tính lịch sử không đổi theo admin. */
  paymentRules?: PaymentFormatRules;
  /** Kèo admin tuyên bố lại sau khi trận chốt; vắng mặt nghĩa là kết luận vẫn theo luật. */
  betOverride?: BetOutcomeOverride | null;
}

export interface MatchSummary {
  teams: Team[];
  teamScores: { teamIndex: number; name: string; score: number }[];
  scoreDiff: number;
  balanceTier: BalanceTier;
  finishedAt: number;
  draftHistory?: DraftHistoryEntry[];
  durationMs?: number;
  clanResults?: ClanRollResult[];
  /** Tóm tắt các phiên minigame đã chơi trong trận, ghi khi phiên kết thúc. */
  minigames?: MiniGameRecord[];
  winningTeamId?: string | null;
  ranking?: SeriesRanking;
}

export type MiniGameId = 'REACTION' | 'MATH' | 'TYPING' | 'TUG' | 'STOP_BAR';
export type MiniGameContext = 'FIRST_PICK' | 'PICK';
export type MiniGameSelection = 'RANDOM' | MiniGameId;

export interface MiniGameSubmission {
  playerId: string;
  teamIndex: number;
  elapsedMs: number;
  score: number;
  submittedAt: number;
  /** Server tự điền khi hết giờ đối với trò không có nút gửi (TUG/STOP_BAR). */
  autoCompleted?: boolean;
}

export interface MiniGameProgressEntry {
  playerId: string;
  teamIndex: number;
  /** Ý nghĩa theo trò: TYPING 0..1, TUG số lần bấm, STOP_BAR 0..100, MATH số ô đã điền. */
  value: number;
  status: 'PLAYING' | 'DONE';
  updatedAt: number;
}

/** Phiên minigame trước Ban/Pick; client tự render từ seed/startAt, server chỉ nhận submit/progress. */
export interface MiniGameState {
  id: string;
  game: MiniGameId;
  participants: 'CAPTAINS';
  context: MiniGameContext;
  seed: number;
  startAtMs: number;
  durationMs: number;
  status: 'RUNNING' | 'FINISHED';
  greenDelayMs?: number;
  submissions: MiniGameSubmission[];
  /** Tiến độ gần nhất của từng đội trưởng, giữ trong RAM để reconnect/spectator đọc. */
  progress?: MiniGameProgressEntry[];
  winnerTeamIndex?: number;
  finishedAt?: number;
}

/** Bản ghi gọn của một phiên minigame đã chơi, lưu vào lịch sử trận. */
export interface MiniGameRecord {
  game: MiniGameId;
  context: MiniGameContext;
  winnerTeamIndex: number;
  winnerPlayerId: string;
  winnerUserId?: string;
  finishedAt: number;
  entries: Array<{
    playerId: string;
    userId?: string;
    teamIndex: number;
    score: number;
    elapsedMs: number;
    autoCompleted?: boolean;
  }>;
}

export interface ClanPickRound {
  round: number;
  clanIds: string[];
  picks: { teamIndex: number; clanId: string; at: number }[];
}

/** Chọn Tộc/Hệ ở Summary, thay ClanRerollView khi bật config. */
export interface ClanPickState {
  status: 'ROLLING' | 'PICKING' | 'DONE';
  rounds: ClanPickRound[];
  currentRound: number;
  currentTurnTeamIndex: number;
  firstTeamIndex: number;
  finishedAt?: number;
}

// ── New types for new features ──────────────────────────────────────────────

export interface ChatMessage {
  id: string;
  playerId: string;
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  text: string;
  timestamp: number;
}

export interface BetEntry {
  playerId: string;
  /** Tài khoản của người đặt, để tính thống kê/huy hiệu theo user. */
  userId?: string;
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  teamId: string;
  timestamp: number;
}

export interface RoomState {
  code: string;
  hostId: string;
  hostDisplayName: string;
  /**
   * Host tạm thời: người được cấp quyền host khi host thật mất kết nối và không thao tác tiếp được.
   * Chỉ sống trong RAM và tự hết sau TEMP_HOST_TTL_MS; host thật luôn được giữ nguyên.
   */
  tempHostPlayerId?: string;
  tempHostGrantedAt?: number;
  status: RoomStatus;
  config: RoomConfig;
  allPlayers: Player[];
  spinResultPlayerIds: string[];
  selectedCaptainIds?: string[];
  availablePlayerIds: string[];
  captains: CaptainInfo[];
  teams: Record<string, Team>; // key: "team_1", "team_2"
  draftState: DraftState | null;
  matchSummary: MatchSummary | null;
  serverTimeMs: number;
  // Lobby: ids host đã chọn để vào spin (undefined = tất cả)
  lobbyParticipantIds?: string[];
  // Server tính trên toàn bộ người dùng (cùng nguồn bảng xếp hạng); chọn/bỏ chọn trong phòng không đổi Tier.
  tierByPlayerId?: Record<string, PlayerTier>;
  // Minigame trước Ban/Pick (chỉ khi config.minigameEnabled)
  minigame?: MiniGameState;
  /** Bộ đệm các phiên minigame đã chơi, chép vào matchSummary khi trận kết thúc. */
  minigameHistory?: MiniGameRecord[];
  // Chọn Tộc/Hệ ở Summary (chỉ khi config.clanPickMode = CAPTAIN_PICK)
  clanDraft?: ClanPickState;
  // Draft in-room chat
  chatMessages?: ChatMessage[];
  // Team bets placed during DRAFTING / FINISHED
  bets?: BetEntry[];
  // Host đã chốt kèo: khóa đặt/đổi kèo
  betsLocked?: boolean;
  betsLockedAt?: number;
  
  // New Spin Method V2 - spin state
  spinState?: {
    status: 'INIT' | 'RUNNING' | 'FINISHED';
    startTimeMs: number;
    spinResult?: SpinResult;
  };

  /**
   * Poster phòng: ảnh data URL nằm trên room object nhưng KHÔNG enumerable (bị JSON.stringify
   * bỏ qua) để mỗi ROOM_STATE_UPDATE không mang theo ~300KB ảnh; client tải qua
   * GET /api/rooms/:code/poster và refresh khi posterVersion đổi.
   */
  posterUrl?: string;
  posterThumbUrl?: string;
  posterVersion?: number;
}

/** Preset lưu TOÀN BỘ cấu hình phòng (kể cả cấu hình admin như % sự kiện, cân bằng lượt chơi). */
export type RoomPresetConfig = RoomConfig;

export interface RoomPreset {
  id: string;
  name: string;
  description?: string;
  order: number;
  config: RoomPresetConfig;
}

