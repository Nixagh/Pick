import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';

interface AvatarLightboxProps {
  displayName: string;
  avatarUrl: string;
  /** Khung ngoại trang đang trang bị, phóng theo cùng tỉ lệ với avatar. */
  frameUrl?: string;
  onClose: () => void;
}

/**
 * Phóng to ảnh đại diện khi bấm vào avatar. Render qua portal + z cao hơn mọi modal
 * hiện có (badges z-75, gacha z-120, chat nổi z-150) để mở được cả từ trong modal.
 */
export const AvatarLightbox: React.FC<AvatarLightboxProps> = ({
  displayName,
  avatarUrl,
  frameUrl,
  onClose,
}) => {
  const containerRef = useModalA11y<HTMLDivElement>(onClose);

  return createPortal(
    <div
      className="fixed inset-0 z-[160] flex animate-fade-in items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Ảnh đại diện của ${displayName}`}
        className="relative flex flex-col items-center gap-3"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="relative flex items-center justify-center">
          <img
            src={avatarUrl}
            alt={`Ảnh đại diện của ${displayName}`}
            className="h-[min(64vw,360px)] w-[min(64vw,360px)] rounded-full object-cover ring-1 ring-slate-700 shadow-2xl"
          />
          {frameUrl && (
            <img
              src={frameUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-[140%] w-[140%] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain"
            />
          )}
        </div>
        <p className="max-w-[80vw] truncate text-center text-sm font-bold text-white">
          {displayName}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-bold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
          Đóng
        </button>
      </div>
    </div>,
    document.body
  );
};
