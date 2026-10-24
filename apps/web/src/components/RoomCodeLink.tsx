import React from 'react';
import { ExternalLink } from 'lucide-react';

/**
 * Điều tới màn Lịch sử và mở sẵn chi tiết trận — App đang chuyển tab bằng pushState
 * nên phải phát popstate để tab cũ kịp dựng lại màn hình.
 */
export const openRoomDetail = (code: string): void => {
  window.history.pushState({}, '', `/history?room=${encodeURIComponent(code)}`);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

interface RoomCodeLinkProps {
  code?: string | null;
  className?: string;
}

export const RoomCodeLink: React.FC<RoomCodeLinkProps> = ({ code, className = '' }) => {
  if (!code) {
    return <span className="text-slate-600">—</span>;
  }

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        openRoomDetail(code);
      }}
      title={`Xem chi tiết trận ${code}`}
      className={`group inline-flex items-center gap-1 font-mono font-bold uppercase tracking-wider text-brand-300 underline decoration-brand-500/40 decoration-dotted underline-offset-2 transition-colors hover:text-brand-100 hover:decoration-brand-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50 ${className}`}
    >
      {code}
      <ExternalLink className="h-2.5 w-2.5 opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  );
};
