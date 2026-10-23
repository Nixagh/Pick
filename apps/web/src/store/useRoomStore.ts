import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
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

// Generate or get existing user ID
const getOrCreateUserId = (): string => {
  let userId = safeGet('banpick_user_id');
  if (!userId) {
    userId = uuidv4();
    safeSet('banpick_user_id', userId);
  }
  return userId;
};

interface RoomStoreState {
  roomState: RoomState | null;
  currentRole: 'HOST' | 'CAPTAIN' | 'PLAYER';
  myPlayerId: string | null; // ID này chỉ dùng trong socket session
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
  setFullProfile: (profile: Partial<RoomStoreState>) => void;
}

export const useRoomStore = create<RoomStoreState>((set, get) => ({
  roomState: null,
  currentRole: 'PLAYER',
  myPlayerId: null, // Socket session ID, reset mỗi khi vào room mới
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
    // Only reset room state, keep user profile (displayName, score, avatar)
    // User info will be re-fetched from DB on next page load
    
    // Clear URL params
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.pushState({}, '', url.toString());
    
    set({ roomState: null, currentRole: 'PLAYER', myPlayerId: null });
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

// Export helper to get current user ID (fixed per browser)
export const getCurrentUserId = (): string => getOrCreateUserId();