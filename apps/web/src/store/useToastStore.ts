import { create } from 'zustand';
import { playSfx } from '../lib/sfx';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

const MAX_TOASTS = 4;
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let toastCounter = 0;

const defaultDuration = (type: ToastType): number => (type === 'error' ? 6000 : 4200);

interface ToastState {
  toasts: ToastItem[];
  push: (type: ToastType, message: string, duration?: number) => string;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  push: (type, message, duration) => {
    if (type === 'error') playSfx('ui.error');
    else if (type === 'warning') playSfx('ui.warning');

    const id = `toast-${++toastCounter}`;
    const current = get().toasts;
    const kept = current.slice(-(MAX_TOASTS - 1));
    current.slice(0, Math.max(0, current.length - (MAX_TOASTS - 1))).forEach((toast) => {
      const timer = timers.get(toast.id);
      if (timer) clearTimeout(timer);
      timers.delete(toast.id);
    });

    set({ toasts: [...kept, { id, type, message }] });
    timers.set(
      id,
      setTimeout(() => get().dismiss(id), duration ?? defaultDuration(type))
    );
    return id;
  },
  dismiss: (id) => {
    const timer = timers.get(id);
    if (timer) clearTimeout(timer);
    timers.delete(id);
    set({ toasts: get().toasts.filter((toast) => toast.id !== id) });
  },
}));

export const notify = {
  success: (message: string) => useToastStore.getState().push('success', message),
  error: (message: string) => useToastStore.getState().push('error', message),
  warning: (message: string) => useToastStore.getState().push('warning', message),
  info: (message: string) => useToastStore.getState().push('info', message),
};
