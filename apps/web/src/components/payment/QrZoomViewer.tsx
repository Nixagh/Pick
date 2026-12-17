import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize, Minimize, X } from 'lucide-react';

const MIN_SCALE = 1;
const MAX_SCALE = 10;

const BTN_CLASS =
  'flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:text-white cursor-pointer';

interface Props {
  src: string;
  alt: string;
  onClose: () => void;
}

/**
 * Xem QR phóng to trên nền trắng — nền tối của trang làm mã khó quét bằng máy khác,
 * còn bản chụp màn hình thì vỡ hạt khi zoom.
 */
export const QrZoomViewer: React.FC<Props> = ({ src, alt, onClose }) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setScale((prev) => {
        const next = prev * (event.deltaY < 0 ? 1.2 : 1 / 1.2);
        return Math.min(MAX_SCALE, Math.max(MIN_SCALE, next));
      });
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const reset = (): void => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-3 bg-slate-950/95 p-4 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={`Phóng to ${alt}`}
      onClick={(event) => {
        // Chỉ đóng khi bấm thẳng lên nền tối; bấm vào chữ hay nút ở hàng dưới nổi bọt lên đây là phụ.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={stageRef}
        className="relative flex aspect-square h-[min(74vh,92vw,620px)] touch-none items-center justify-center overflow-hidden rounded-2xl bg-white p-4"
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={reset}
        onPointerDown={(event) => {
          if (event.button !== 0 || scale <= 1) return;
          if (event.target instanceof HTMLElement && event.target.closest('button')) return;
          dragRef.current = { x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const last = dragRef.current;
          if (!last || scale <= 1) return;
          setOffset((prev) => ({
            x: prev.x + event.clientX - last.x,
            y: prev.y + event.clientY - last.y,
          }));
          dragRef.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerUp={(event) => {
          dragRef.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="max-h-full max-w-full select-none object-contain"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            cursor: scale > 1 ? 'grab' : 'zoom-in',
          }}
        />
        <div className="absolute right-2 top-2 flex gap-2">
          <button type="button" aria-label="Thu nhỏ" onClick={() => setScale((prev) => Math.max(MIN_SCALE, prev / 1.25))} className={BTN_CLASS}>
            <Minimize className="h-3.5 w-3.5" />
          </button>
          <span className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 font-mono text-[11px] text-slate-300">
            ×{scale.toFixed(1)}
          </span>
          <button type="button" aria-label="Phóng to" onClick={() => setScale((prev) => Math.min(MAX_SCALE, prev * 1.25))} className={BTN_CLASS}>
            <Maximize className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="text-[11px] text-slate-400">Lăn chuột để zoom, kéo để dịch, nhấp đúp để về 1×</span>
        <button type="button" onClick={reset} className={BTN_CLASS}>
          Đặt lại
        </button>
        <button type="button" onClick={onClose} aria-label="Đóng xem ảnh QR" className={BTN_CLASS}>
          <X className="h-3.5 w-3.5" /> Đóng
        </button>
      </div>
    </div>,
    document.body
  );
};
