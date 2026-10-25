import { create } from 'zustand';
import {
  AuthUser,
  fetchAuthMe,
  loginRequest,
  logoutRequest,
  registerRequest,
  updateProfileRequest,
} from '../lib/authApi';

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  initialized: boolean;
  fetchMe: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  register: (
    username: string,
    password: string,
    displayName: string,
    gameId?: string
  ) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (input: {
    displayName: string;
    score?: number;
    avatarUrl?: string;
    gameId?: string;
  }) => Promise<AuthUser>;
  setUser: (user: AuthUser | null) => void;
}

let inFlightMe: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  loading: false,
  initialized: false,
  fetchMe: async () => {
    // App và màn hình con có thể cùng gọi lúc mới mở; dùng chung một request.
    if (inFlightMe) return inFlightMe;
    set({ loading: true });
    inFlightMe = (async () => {
      try {
        const user = await fetchAuthMe();
        set({ user, initialized: true });
      } catch {
        set({ user: null, initialized: true });
      } finally {
        set({ loading: false });
        inFlightMe = null;
      }
    })();
    return inFlightMe;
  },
  login: async (username, password) => {
    const user = await loginRequest(username, password);
    set({ user, initialized: true });
  },
  register: async (username, password, displayName, gameId) => {
    const user = await registerRequest(username, password, displayName, gameId);
    set({ user, initialized: true });
  },
  logout: async () => {
    await logoutRequest();
    set({ user: null });
  },
  updateProfile: async (input) => {
    const user = await updateProfileRequest(input);
    set({ user });
    return user;
  },
  setUser: (user) => set({ user }),
}));
