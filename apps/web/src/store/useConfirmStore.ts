import { create } from 'zustand';
import { playSfx } from '../lib/sfx';

export type ConfirmTone = 'danger' | 'warning' | 'default';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
}

interface ConfirmRequest extends ConfirmOptions {
  id: number;
  resolve: (confirmed: boolean) => void;
}

interface ConfirmState {
  request: ConfirmRequest | null;
  open: (options: ConfirmOptions) => Promise<boolean>;
  close: (confirmed: boolean) => void;
}

let requestCounter = 0;

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  request: null,
  open: (options) => {
    get().request?.resolve(false);
    playSfx('ui.warning');
    return new Promise<boolean>((resolve) => {
      set({ request: { ...options, id: ++requestCounter, resolve } });
    });
  },
  close: (confirmed) => {
    const request = get().request;
    if (!request) return;
    set({ request: null });
    request.resolve(confirmed);
  },
}));

export const confirmAction = (options: ConfirmOptions | string): Promise<boolean> =>
  useConfirmStore.getState().open(typeof options === 'string' ? { message: options } : options);
