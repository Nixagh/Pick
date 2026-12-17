import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, RotateCcw, RotateCw, Scan, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  QR_SCALE_MAX,
  QR_SCALE_MIN,
  QR_TRANSFORM_RESET,
  clampQrScale,
  drawQrSquare,
  encodeQrSquare,
  loadImage,
  normalizeQrRotation,
  patchQrTransform,
  type QrTransform,
} from '../../lib/qrImage';

/** Cạnh ô cắt tính bằng px CSS; offset lưu theo tỉ lệ nên cỡ này không ảnh hưởng ảnh xuất. */
const VIEW = 300;

const BTN_CLASS =
  'flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:text-white disabled:opacity-40 cursor-pointer';

interface Props {
  /** Data URL gốc vừa dán/chọn; ảnh đã cắt rồi vẫn mở lại được từ chính ô vuông. */
  src: string;
  onCancel: () => void;
  onApply: (dataUrl: string) => void;
}

/**
 * Cắt ảnh QR thành hình vuông: phóng to bằng con lăn hoặc nút, kéo để dịch, xoay tự do.
 * Ảnh xuất luôn vuông kèm viền trắng nên app ngân hàng quét được trên mọi kích thước màn hình.
 */
export const QrCropEditor: React.FC<Props> = ({ src, onCancel, onApply }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [transform, setTransform] = useState<QrTransform>(QR_TRANSFORM_RESET);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setImage(null);
    setLoadError('');
    setTransform(QR_TRANSFORM_RESET);
    loadImage(src)
      .then((loaded) => {
        if (!cancelled) setImage(loaded);
      })
      .catch((err: Error) => {
        if (!cancelled) setLoadError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [src]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onCancel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(VIEW * ratio);
    canvas.height = Math.round(VIEW * ratio);
    const source = drawQrSquare(image, canvas.width, transform);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0);
  }, [image, transform]);

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setTransform((prev) =>
        patchQrTransform(prev, { scale: prev.scale * (event.deltaY < 0 ? 1.12 : 1 / 1.12) })
      );
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const patch = useCallback((next: Partial<QrTransform>) => {
    setTransform((prev) => patchQrTransform(prev, next));
  }, []);

  /** Cộng dồn theo px chuột đã dịch; dùng giá trị `prev` để hai cú kéo liền nhau không bị nuốt. */
  const shift = useCallback((dx: number, dy: number) => {
    setTransform((prev) =>
      patchQrTransform(prev, { offsetX: prev.offsetX + dx / VIEW, offsetY: prev.offsetY + dy / VIEW })
    );
  }, []);

  const apply = (): void => {
    if (!image) return;
    setBusy(true);
    setError('');
    try {
      onApply(encodeQrSquare(image, transform));
    } catch (err: any) {
      setError(err?.message || 'Không cắt được ảnh');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Cắt ảnh QR thành hình vuông"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-2xl space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-bold text-white">
            <Scan className="h-4 w-4 text-brand-400" /> Cắt ảnh QR hình vuông
          </p>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Đóng trình cắt QR"
            className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loadError ? (
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {loadError}
          </p>
        ) : (
          <div className="flex flex-wrap items-start gap-4">
            <div
              ref={frameRef}
              className="relative shrink-0 touch-none overflow-hidden rounded-xl border border-slate-700 bg-white"
              style={{ width: VIEW, height: VIEW }}
            >
              <canvas
                ref={canvasRef}
                style={{ width: VIEW, height: VIEW }}
                className="block cursor-grab active:cursor-grabbing"
                onPointerDown={(event) => {
                  dragRef.current = { x: event.clientX, y: event.clientY };
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  const last = dragRef.current;
                  if (!last) return;
                  shift(event.clientX - last.x, event.clientY - last.y);
                  dragRef.current = { x: event.clientX, y: event.clientY };
                }}
                onPointerUp={() => {
                  dragRef.current = null;
                }}
                onPointerCancel={() => {
                  dragRef.current = null;
                }}
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-6 rounded-lg border border-dashed border-brand-500/60"
              />
            </div>

            <div className="min-w-[240px] flex-1 space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                  <span>Phóng to</span>
                  <span className="font-mono text-slate-300">
                    ×{transform.scale.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Thu nhỏ"
                    onClick={() => patch({ scale: transform.scale / 1.25 })}
                    disabled={transform.scale <= QR_SCALE_MIN}
                    className={BTN_CLASS}
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="range"
                    aria-label="Mức phóng to ảnh QR"
                    min={QR_SCALE_MIN}
                    max={QR_SCALE_MAX}
                    step={0.05}
                    value={transform.scale}
                    onChange={(event) => patch({ scale: clampQrScale(Number(event.target.value)) })}
                    className="min-w-0 flex-1 accent-emerald-500"
                  />
                  <button
                    type="button"
                    aria-label="Phóng to"
                    onClick={() => patch({ scale: transform.scale * 1.25 })}
                    disabled={transform.scale >= QR_SCALE_MAX}
                    className={BTN_CLASS}
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                  <span>Xoay</span>
                  <span className="font-mono text-slate-300">{Math.round(transform.rotation)}°</span>
                </div>
                <input
                  type="range"
                  aria-label="Góc xoay ảnh QR"
                  min={-180}
                  max={180}
                  step={1}
                  value={transform.rotation}
                  onChange={(event) => patch({ rotation: normalizeQrRotation(Number(event.target.value)) })}
                  className="w-full accent-emerald-500"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => patch({ rotation: normalizeQrRotation(transform.rotation - 90) })}
                    className={BTN_CLASS}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> −90°
                  </button>
                  <button
                    type="button"
                    onClick={() => patch({ rotation: normalizeQrRotation(transform.rotation + 90) })}
                    className={BTN_CLASS}
                  >
                    <RotateCw className="h-3.5 w-3.5" /> +90°
                  </button>
                  <button type="button" onClick={() => setTransform(QR_TRANSFORM_RESET)} className={BTN_CLASS}>
                    Đặt lại
                  </button>
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-slate-500">
                Kéo ảnh để dịch, lăn chuột để phóng. Ô nét đứt là vùng lấy — ảnh xuất ra vuông đúng
                vùng đó và có viền trắng quanh mã.
              </p>

              {(error || busy) && (
                <p
                  className={`text-[11px] ${error ? 'text-rose-300' : 'text-slate-400'}`}
                  role={error ? 'alert' : undefined}
                >
                  {error}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onCancel} className={BTN_CLASS}>
            Hủy
          </button>
          <button
            type="button"
            disabled={!image || busy || Boolean(loadError)}
            onClick={apply}
            className="flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-1.5 text-[11px] font-bold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Áp dụng ảnh vuông
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
