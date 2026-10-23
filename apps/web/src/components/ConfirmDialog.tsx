import React, { useEffect, useRef } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { ConfirmTone, useConfirmStore } from '../store/useConfirmStore';
import { useModalA11y } from '../hooks/useModalA11y';

const toneStyles: Record<
  ConfirmTone,
  { iconBox: string; icon: React.ReactNode; confirmButton: string }
> = {
  danger: {
    iconBox: 'border-rose-500/30 bg-rose-500/10 text-rose-400',
    icon: <AlertTriangle className="h-5 w-5" />,
    confirmButton: 'bg-rose-500 text-white hover:bg-rose-400',
  },
  warning: {
    iconBox: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
    icon: <AlertTriangle className="h-5 w-5" />,
    confirmButton: 'bg-amber-500 text-slate-950 hover:bg-amber-400',
  },
  default: {
    iconBox: 'border-brand-500/30 bg-brand-500/10 text-brand-400',
    icon: <HelpCircle className="h-5 w-5" />,
    confirmButton: 'bg-brand-500 text-slate-950 hover:bg-brand-400',
  },
};

const defaultTitles: Record<ConfirmTone, string> = {
  danger: 'Xác nhận xóa',
  warning: 'Xác nhận thay đổi',
  default: 'Xác nhận',
};

export const ConfirmDialog: React.FC = () => {
  const request = useConfirmStore((state) => state.request);
  const close = useConfirmStore((state) => state.close);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const tone = request?.tone ?? 'default';
  const containerRef = useModalA11y<HTMLDivElement>(() => close(false), {
    active: !!request,
    initialFocusRef: tone === 'danger' ? cancelRef : confirmRef,
  });

  useEffect(() => {
    if (!request) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter') return;
      if ((event.target as HTMLElement | null)?.tagName === 'BUTTON') return;
      event.preventDefault();
      close(true);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [request, close]);

  if (!request) return null;

  const styles = toneStyles[tone];

  return (
    <div
      className="fixed inset-0 z-[10000] flex animate-fade-in items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) close(false);
      }}
      role="presentation"
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        className="w-full max-w-md animate-confirm-in rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${styles.iconBox}`}
          >
            {styles.icon}
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="confirm-dialog-title" className="text-base font-bold text-white">
              {request.title ?? defaultTitles[tone]}
            </h2>
            <p
              id="confirm-dialog-message"
              className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-300"
            >
              {request.message}
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => close(false)}
            className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700"
          >
            {request.cancelLabel ?? 'Hủy'}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={() => close(true)}
            className={`rounded-xl px-4 py-2.5 text-xs font-bold transition-colors ${styles.confirmButton}`}
          >
            {request.confirmLabel ?? 'Xác nhận'}
          </button>
        </div>
      </div>
    </div>
  );
};
