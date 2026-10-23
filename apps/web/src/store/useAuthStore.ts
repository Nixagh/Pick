import { create } from 'zustand';
import {
  AuthUser,
  fetchAuthMe,
  linkLegacyProfileRequest,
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
  register: (username: string, password: string, displayName: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (input: { displayName: string; score?: number; avatarUrl?: string }) => Promise<AuthUser>;
  linkLegacy: (legacyIds: string[]) => Promise<AuthUser>;
  setUser: (user: AuthUser | null) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  loading: false,
  initialized: false,
  fetchMe: async () => {
    set({ loading: true });
    try {
      const user = await fetchAuthMe();
      set({ user, initialized: true });
    } catch {
      set({ user: null, initialized: true });
    } finally {
      set({ loading: false });
    }
  },
  login: async (username, password) => {
    const user = await loginRequest(username, password);
    set({ user, initialized: true });
  },
  register: async (username, password, displayName) => {
    const user = await registerRequest(username, password, displayName);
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
  linkLegacy: async (legacyIds) => {
    const user = await linkLegacyProfileRequest(legacyIds);
    set({ user });
    return user;
  },
  setUser: (user) => set({ user }),
}));
