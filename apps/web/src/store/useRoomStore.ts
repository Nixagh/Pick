import { create } from 'zustand';
import { RoomState } from '@banpick/shared';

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

const IDENTITY_KEY = 'banpick_room_identities';

export interface RoomIdentity {
  playerId: string;
  token: string;
}

const readIdentities = (): Record<string, RoomIdentity> => {
  try {
    const raw = localStorage.getItem(IDENTITY_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const writeIdentities = (identities: Record<string, RoomIdentity>): void => {
  safeSet(IDENTITY_KEY, JSON.stringify(identities));
};

export const getRoomIdentity = (roomCode: string): RoomIdentity | null => {
  const identity = readIdentities()[roomCode.toUpperCase()];
  return identity && identity.playerId ? identity : null;
};

export const saveRoomIdentity = (roomCode: string, playerId: string, token?: string): void => {
  if (!playerId || !token) return;
  const identities = readIdentities();
  identities[roomCode.toUpperCase()] = { playerId, token };
  writeIdentities(identities);
};

export const copyRoomIdentity = (fromCode: string, toCode: string): void => {
  const identities = readIdentities();
  const identity = identities[fromCode.toUpperCase()];
  if (identity) {
    identities[toCode.toUpperCase()] = identity;
    writeIdentities(identities);
  }
};

interface RoomStoreState {
  roomState: RoomState | null;
  /** Version poster gần nhất (từ state hoặc event ROOM_POSTER_UPDATED) để tải lại ảnh nền. */
  posterVersion: number | null;
  /** Tone độ sáng của poster để panel glass tự tăng alpha khi ảnh sáng. */
  posterTone: 'light' | 'dark' | null;
  currentRole: 'HOST' | 'CAPTAIN' | 'PLAYER';
  myPlayerId: string | null; // ID này chỉ dùng trong socket session
  myDisplayName: string;
  myScore: string;
  myAvatarUrl: string;
  isConnected: boolean;
  isSpinning: boolean;

  setRoomState: (state: RoomState | null) => void;
  setPosterVersion: (version: number | null) => void;
  setPosterTone: (tone: 'light' | 'dark' | null) => void;
  setCurrentRole: (role: 'HOST' | 'CAPTAIN' | 'PLAYER') => void;
  setMyPlayerId: (id: string | null) => void;
  setMyDisplayName: (name: string) => void;
  setMyScore: (score: string) => void;
  setMyAvatarUrl: (avatarUrl: string) => void;
  setIsConnected: (connected: boolean) => void;
  setIsSpinning: (spinning: boolean) => void;
  leaveRoom: () => void;
  setFullProfile: (profile: Partial<RoomStoreState>) => void;
}

export const useRoomStore = create<RoomStoreState>((set) => ({
  roomState: null,
  posterVersion: null,
  posterTone: null,
  currentRole: 'PLAYER',
  myPlayerId: null, // Socket session ID, reset mỗi khi vào room mới
  myDisplayName: '',
  myScore: '15.0',
  myAvatarUrl: '',
  isConnected: false,
  isSpinning: false,

  setRoomState: (roomState) => set({ roomState }),
  setPosterVersion: (posterVersion) => set({ posterVersion }),
  setPosterTone: (posterTone) => set({ posterTone }),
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
    // Only reset room state, keep user profile (displayName, score, avatar)
    // User info will be re-fetched from DB on next page load
    
    // Clear URL params
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.pushState({}, '', url.toString());
    
    set({ roomState: null, posterVersion: null, posterTone: null, currentRole: 'PLAYER', myPlayerId: null });
  },
  setFullProfile: (profile) => {
    if (profile.myDisplayName) safeSet('banpick_player_name', profile.myDisplayName);
    if (profile.myScore) safeSet('banpick_player_score', profile.myScore);
    if (profile.myAvatarUrl) {
      if (profile.myAvatarUrl) safeSet('banpick_player_avatar', profile.myAvatarUrl);
      else safeRemove('banpick_player_avatar');
    }
    set(profile);
  },
}));