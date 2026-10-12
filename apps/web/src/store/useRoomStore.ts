import { create } from 'zustand';
import { RoomState } from '@banpick/shared';

const safeGet = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const safeSet = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};

const safeRemove = (key: string): void => {
  try {
    localStorage.removeItem(key);
  } catch {}
};

interface RoomStoreState {
  roomState: RoomState | null;
  currentRole: 'HOST' | 'CAPTAIN' | 'PLAYER';
  myPlayerId: string | null;
  myDisplayName: string;
  myScore: string;
  myAvatarUrl: string;
  isConnected: boolean;
  isSpinning: boolean;

  setRoomState: (state: RoomState | null) => void;
  setCurrentRole: (role: 'HOST' | 'CAPTAIN' | 'PLAYER') => void;
  setMyPlayerId: (id: string | null) => void;
  setMyDisplayName: (name: string) => void;
  setMyScore: (score: string) => void;
  setMyAvatarUrl: (avatarUrl: string) => void;
  setIsConnected: (connected: boolean) => void;
  setIsSpinning: (spinning: boolean) => void;
  leaveRoom: () => void;
}

export const useRoomStore = create<RoomStoreState>((set) => ({
  roomState: null,
  currentRole: 'PLAYER',
  myPlayerId: safeGet('banpick_player_id'),
  myDisplayName: safeGet('banpick_player_name') || '',
  myScore: safeGet('banpick_player_score') || '15.0',
  myAvatarUrl: safeGet('banpick_player_avatar') || '',
  isConnected: false,
  isSpinning: false,

  setRoomState: (roomState) => set({ roomState }),
  setCurrentRole: (currentRole) => set({ currentRole }),
  setMyPlayerId: (myPlayerId) => {
    if (myPlayerId) safeSet('banpick_player_id', myPlayerId);
    set({ myPlayerId });
  },
  setMyDisplayName: (myDisplayName) => {
    safeSet('banpick_player_name', myDisplayName);
    set({ myDisplayName });
  },
  setMyScore: (myScore) => {
    safeSet('banpick_player_score', myScore);
    set({ myScore });
  },
  setMyAvatarUrl: (myAvatarUrl) => {
    if (myAvatarUrl) safeSet('banpick_player_avatar', myAvatarUrl);
    else safeRemove('banpick_player_avatar');
    set({ myAvatarUrl });
  },
  setIsConnected: (isConnected) => set({ isConnected }),
  setIsSpinning: (isSpinning) => set({ isSpinning }),
  leaveRoom: () => {
    safeRemove('banpick_player_id');
    set({ roomState: null, currentRole: 'PLAYER', myPlayerId: null });
  },
}));
