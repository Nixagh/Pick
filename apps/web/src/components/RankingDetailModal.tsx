import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { SeriesRanking } from '@banpick/shared';
import { Trophy, X } from 'lucide-react';
import { RankingHistorySection } from './RankingHistorySection';

interface RankingDetailModalProps {
  roomCode?: string;
  ranking?: SeriesRanking | null;
  onClose: () => void;
}

export const RankingDetailModal: React.FC<RankingDetailModalProps> = ({ roomCode, ranking, onClose }) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in"
      onClick={(event) => {
        event.stopPropagation();
        onClose();
      }}
    >
      <div
        className="relative w-full max-w-4xl max-h-[88vh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <Trophy className="w-5 h-5 shrink-0 text-indigo-300" />
            <h3 className="font-black text-white truncate">
              Chi tiết xếp hạng
              {roomCode && <span className="ml-2 font-mono text-amber-400">· {roomCode}</span>}
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng chi tiết xếp hạng"
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <RankingHistorySection ranking={ranking} />
      </div>
    </div>,
    document.body
  );
};
