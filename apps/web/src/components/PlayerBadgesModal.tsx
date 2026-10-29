import React from 'react';
import { createPortal } from 'react-dom';
import { Award, X } from 'lucide-react';
import type { BadgeView } from '@banpick/shared';
import { BadgeCollection } from './BadgeCollection';
import { useModalA11y } from '../hooks/useModalA11y';

interface PlayerBadgesModalProps {
  displayName: string;
  badges: BadgeView[];
  onClose: () => void;
}

export const PlayerBadgesModal: React.FC<PlayerBadgesModalProps> = ({
  displayName,
  badges,
  onClose,
}) => {
  const containerRef = useModalA11y<HTMLDivElement>(onClose);

  return createPortal(
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Huy hiệu của ${displayName}`}
        className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-5 py-4 backdrop-blur">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-lg font-bold text-white">
              <Award className="h-5 w-5 text-amber-400" />
              Huy hiệu của {displayName}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {badges.length} huy hiệu đã đạt
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5">
          <BadgeCollection
            badges={badges}
            emptyText="Người chơi này chưa có huy hiệu nào."
          />
        </div>
      </div>
    </div>,
    document.body
  );
};
