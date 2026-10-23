import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { ToastType, useToastStore } from '../store/useToastStore';

const toastStyles: Record<ToastType, { container: string; icon: React.ReactNode }> = {
  success: {
    container: 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100',
    icon: <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />,
  },
  error: {
    container: 'border-rose-500/40 bg-rose-950/90 text-rose-100',
    icon: <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />,
  },
  warning: {
    container: 'border-amber-500/40 bg-amber-950/90 text-amber-100',
    icon: <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />,
  },
  info: {
    container: 'border-sky-500/40 bg-sky-950/90 text-sky-100',
    icon: <Info className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />,
  },
};

export const ToastViewport: React.FC = () => {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);

  return (
    <div
      className="fixed top-4 right-4 z-[9999] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const style = toastStyles[toast.type];
        return (
          <div
            key={toast.id}
            role={toast.type === 'error' ? 'alert' : 'status'}
            className={`animate-toast-in pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-2xl backdrop-blur-md ${style.container}`}
          >
            {style.icon}
            <p className="min-w-0 flex-1 text-sm font-medium leading-relaxed break-words whitespace-pre-line">
              {toast.message}
            </p>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="shrink-0 rounded-lg p-1 text-white/60 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Đóng thông báo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
