import {
  CaptainInfo,
  MatchSummary,
  Player,
  PlayerSelectionPreview,
  RoomConfig,
  RoomState,
  ChatMessage,
  MiniGameProgressEntry,
} from './types';

export interface ClientToServerEvents {
  JOIN_ROOM: (
    payload: {
      roomCode: string;
      displayName: string;
      score?: number;
      userId?: string;
      avatarUrl?: string;
      sessionToken?: string;
    },
    callback?: (res: { success: boolean; error?: string; state?: RoomState; playerId?: string; playerToken?: string }) => void
  ) => void;

  UPDATE_PLAYER_PROFILE: (
    payload: {
      roomCode: string;
      playerId: string;
      avatarUrl?: string;
      surePick?: boolean;
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  /** Đồng bộ lại ngoại trang đang trang bị của chính người chơi vào phòng hiện tại. */
  SYNC_ROOM_COSMETICS: (
    payload: { roomCode: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  UPDATE_CONFIG: (
    payload: {
      roomCode: string;
      config: Partial<RoomConfig>;
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  /** Host đặt/xóa poster nền phòng (chỉ khi WAITING). Ảnh gửi kèm dạng data URL. */
  UPDATE_ROOM_POSTER: (
    payload: {
      roomCode: string;
      posterUrl: string;
      posterThumbUrl?: string;
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  /** Host áp preset cấu hình phòng (chỉ khi WAITING); server sanitize whitelist. */
  APPLY_ROOM_PRESET: (
    payload: { roomCode: string; presetId: string },
    callback?: (res: { success: boolean; error?: string; name?: string }) => void
  ) => void;

  REMOVE_PLAYER: (
    payload: {
      roomCode: string;
      playerId: string;
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  START_SPIN: (
    payload: { roomCode: string; participantIds?: string[] },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  SELECT_CAPTAINS: (
    payload: {
      roomCode: string;
      captainPlayerIds: string[];
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  ASSIGN_CAPTAINS: (
    payload: {
      roomCode: string;
      captainPlayerIds: string[];
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  SWAP_CAPTAIN_TEAMS: (
    payload: { roomCode: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  START_DRAFT: (
    payload: { roomCode: string; firstPickCaptainIndex?: number },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  MAKE_PICK: (
    payload: {
      roomCode: string;
      selectedPlayerId: string;
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  MINIGAME_SUBMIT: (
    payload: {
      roomCode: string;
      sessionId: string;
      elapsedMs: number;
      score: number;
      /** TYPING: cụm từ đã gõ để server kiểm tra. */
      answer?: string;
      /** STOP_BAR: giá trị lúc thả để hiển thị làn. */
      value?: number;
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  MINIGAME_PROGRESS: (
    payload: {
      roomCode: string;
      sessionId: string;
      value: number;
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  CONTINUE_MINIGAME: (
    payload: { roomCode: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  /**
   * Thể thức "chỉ đầu draft": đội thắng minigame tự chọn pick trước hay nhường pick trước
   * cho đối thủ. Chỉ đội trưởng đội thắng được gọi, trước khi host bắt đầu Ban/Pick.
   */
  CHOOSE_PICK_ORDER: (
    payload: { roomCode: string; winnerPicksFirst: boolean },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  ROLL_CLAN_ROUND: (
    payload: { roomCode: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  PICK_CLAN: (
    payload: { roomCode: string; clanId: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  RESET_ROOM: (
    payload: { roomCode: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  LEAVE_ROOM: (
    payload: { roomCode: string },
    callback?: (res: { success: boolean }) => void
  ) => void;

  FINISH_CLAN_REROLL: (
    payload: { roomCode: string; result: import('./types').ClanRollResult | import('./types').ClanRollResult[] },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  // Feature: xếp hạng người chơi sau mỗi đợt quay tộc/hệ (1 đợt = 1 trận)
  SAVE_RANKING: (
    payload: { roomCode: string; roundNumber: number; playerIds: string[]; pvpId?: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  LOCK_RANKING: (
    payload: { roomCode: string; roundNumber: number; playerIds: string[]; pvpId?: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  UNLOCK_RANKING: (
    payload: { roomCode: string; roundNumber: number },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  // Host tạm thời: người chơi tự nhận để thao tác thay host thật khi host mất kết nối
  CLAIM_TEMP_HOST: (
    payload: { roomCode: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  REVOKE_TEMP_HOST: (
    payload: { roomCode: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  // Feature: sync lobby participant / surePick selection to all clients
  UPDATE_LOBBY_SELECTION: (
    payload: {
      roomCode: string;
      participantIds: string[]; // current host selection (empty = all)
    },
    callback?: (res: { success: boolean }) => void
  ) => void;

  // Feature: preview cân bằng lượt chơi cho các ứng viên đang được chọn
  GET_PLAYER_SELECTION_PREVIEW: (
    payload: { roomCode: string },
    callback?: (res: { success: boolean; preview?: PlayerSelectionPreview; error?: string }) => void
  ) => void;

  // Feature: in-room draft chat
  SEND_CHAT: (
    payload: {
      roomCode: string;
      text: string;
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  // Feature: place bet on a team
  PLACE_BET: (
    payload: {
      roomCode: string;
      teamId: string;
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  // Feature: host locks all team bets on the summary screen
  LOCK_BETS: (
    payload: {
      roomCode: string;
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  // New Spin V2 Socket Events
  START_SPIN_V2: (
    payload: {
      roomCode: string;
      participantIds?: string[];
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  COMPLETE_SPIN_V2_ANIMATION: (
    payload: {
      roomCode: string;
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;
}

export type DataScope =
  | 'leaderboard'
  | 'history'
  | 'account'
  | 'admin'
  | 'cosmetics'
  | 'cosmeticCatalog'
  | 'profile';

export interface ServerToClientEvents {
  ROOM_STATE_UPDATE: (payload: { state: RoomState; role?: 'HOST' | 'CAPTAIN' | 'PLAYER'; playerId?: string }) => void;
  /** Poster phòng vừa đổi; client tải lại qua GET /api/rooms/:code/poster. */
  ROOM_POSTER_UPDATED: (payload: { code: string; posterVersion: number }) => void;
  SPIN_STARTED: (payload: { durationMs: number }) => void;
  SPIN_RESULT: (payload: { topPlayers: Player[]; nextStep: 'HOST_ASSIGN' | 'RANDOM_CAPTAINS' }) => void;
  CAPTAINS_ASSIGNED: (payload: { captains: CaptainInfo[]; draftReady: boolean }) => void;
  TURN_STARTED: (payload: { captainId: string; teamIndex: number; picksLeft: number; deadlineMs: number }) => void;
  PICK_SUCCESS: (payload: {
    captainId: string;
    pickedPlayer: Player;
    isAutoPick?: boolean;
  }) => void;
  PLAYER_PICKED: (payload: { pickedPlayerId: string; teamIndex: number; teamColor: string }) => void;
  TEAM_COLORS_SET: (payload: { team1Color: string; team2Color: string }) => void;
  DRAFT_COMPLETE: (payload: { summary: MatchSummary }) => void;
  ERROR_NOTIFICATION: (payload: { message: string; code?: string }) => void;
  ROOM_REMOVED: (payload: { message?: string }) => void;
  ROOM_RESET: (payload: { code: string }) => void;
  // New: push a single chat message to all clients
  CHAT_MESSAGE: (payload: ChatMessage) => void;
  // Dữ liệu danh sách/bảng xếp hạng vừa thay đổi; client xóa cache tương ứng.
  DATA_CHANGED: (payload: { scopes: DataScope[] }) => void;
  // Tiến độ trực tiếp của các đội trưởng trong minigame (volatile, ~5 Hz).
  MINIGAME_PROGRESS: (payload: {
    sessionId: string;
    entries: MiniGameProgressEntry[];
  }) => void;
}
