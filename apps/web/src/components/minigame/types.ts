import type { MiniGameState } from '@banpick/shared';

export interface MiniGameSubmitPayload {
  score: number;
  answer?: string;
  value?: number;
}

export interface MiniGameControlProps {
  game: MiniGameState;
  canPlay: boolean;
  submitted: boolean;
  serverNow: number;
  onProgress: (value: number) => void;
  onSubmit: (payload: MiniGameSubmitPayload) => void;
}

export type MiniGameLaneStatus = 'IDLE' | 'PLAYING' | 'DONE';
