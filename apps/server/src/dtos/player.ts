// Types for player-related DTOs

export interface PlayerBasic {
  id: string;
  userId?: string;
  displayName: string;
  score: number;
  avatarUrl?: string;
  isManual: boolean;
  status: 'IN_WAITING' | 'IN_SPIN_RESULT' | 'CAPTAIN' | 'PICKED' | 'BENCH';
  isCaptain?: boolean;
  teamId?: string;
  teamColor?: string;
  pickedAt?: number; // timestamp
}

export interface CaptainInfo {
  playerId: string;
  displayName: string;
  teamIndex: number;
  score: number;
  avatarUrl?: string;
  teamId?: string;
}