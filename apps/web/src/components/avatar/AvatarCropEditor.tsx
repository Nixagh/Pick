import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Crop, Loader2, RotateCcw, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  AVATAR_SCALE_MAX,
  AVATAR_SCALE_MIN,
  AVATAR_TRANSFORM_RESET,
  avatarSquareToBlob,
  clampAvatarScale,
  drawAvatarSquare,
  loadAvatarImage,
  normalizeAvatarRotation,
  patchAvatarTransform,
  type AvatarTransform,
} from '../../lib/avatarImage';

/** Cỡ pixel vẽ canvas; khung hiển thị co theo màn hình nhưng vẫn cùng tỉ lệ ô vuông. */
const VIEW = 300;

const BTN_CLASS =
  'flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:text-white disabled:opacity-40 cursor-pointer';

interface Props {
  /** Object URL của ảnh tĩnh người dùng vừa chọn. */
  src: string;
  onCancel: () => void;
  /** Ném lỗi thì trình cắt giữ nguyên và hiện lỗi ngay dưới khung. */
  onApply: (blob: Blob) => void | Promise<void>;
}

/**
 * Chỉnh ảnh đại diện tĩnh trước khi tải lên: kéo để dịch, lăn chuột/nút để phóng,
 * xoay tự do hoặc ±90°. Kết quả xuất JPEG vuông 256px nên khung avatar tròn luôn đầy.
 */
export const AvatarCropEditor: React.FC<Props> = ({ src, onCancel, onApply }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [transform, setTransform] = useState<AvatarTransform>(AVATAR_TRANSFORM_RESET);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setImage(null);
    setLoadError('');
    setTransform(AVATAR_TRANSFORM_RESET);
    loadAvatarImage(src)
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
    const source = drawAvatarSquare(image, canvas.width, transform);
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
        patchAvatarTransform(prev, { scale: prev.scale * (event.deltaY < 0 ? 1.12 : 1 / 1.12) })
      );
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const patch = useCallback((next: Partial<AvatarTransform>) => {
    setTransform((prev) => patchAvatarTransform(prev, next));
  }, []);

  /** Cộng dồn theo tỉ lệ cạnh khung hiển thị (khung có thể nhỏ hơn VIEW trên điện thoại). */
  const shift = useCallback((dx: number, dy: number) => {
    const width = frameRef.current?.clientWidth || VIEW;
    setTransform((prev) =>
      patchAvatarTransform(prev, {
        offsetX: prev.offsetX + dx / width,
        offsetY: prev.offsetY + dy / width,
      })
    );
  }, []);

  const apply = async (): Promise<void> => {
    if (!image || busy) return;
    setBusy(true);
    setError('');
    try {
      await onApply(await avatarSquareToBlob(image, transform));
    } catch (err: any) {
      setError(err?.message || 'Không lưu được ảnh đại diện');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Chỉnh ảnh đại diện"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-2xl space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-bold text-white">
            <Crop className="h-4 w-4 text-brand-400" /> Chỉnh ảnh đại diện
          </p>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Đóng trình chỉnh ảnh"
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
              className="relative w-[min(300px,calc(100vw-48px))] shrink-0 touch-none overflow-hidden rounded-xl border border-slate-700 bg-slate-950 aspect-square"
            >
              <canvas
                ref={canvasRef}
                style={{ width: '100%', height: '100%' }}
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
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
                <div className="h-full w-full rounded-full border border-dashed border-white/40" />
              </div>
            </div>

            <div className="min-w-[200px] flex-1 space-y-3">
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
                    disabled={transform.scale <= AVATAR_SCALE_MIN}
                    className={BTN_CLASS}
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="range"
                    aria-label="Mức phóng to ảnh đại diện"
                    min={AVATAR_SCALE_MIN}
                    max={AVATAR_SCALE_MAX}
                    step={0.05}
                    value={transform.scale}
                    onChange={(event) => patch({ scale: clampAvatarScale(Number(event.target.value)) })}
                    className="min-w-0 flex-1 accent-emerald-500"
                  />
                  <button
                    type="button"
                    aria-label="Phóng to"
                    onClick={() => patch({ scale: transform.scale * 1.25 })}
                    disabled={transform.scale >= AVATAR_SCALE_MAX}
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
                  aria-label="Góc xoay ảnh đại diện"
                  min={-180}
                  max={180}
                  step={1}
                  value={transform.rotation}
                  onChange={(event) => patch({ rotation: normalizeAvatarRotation(Number(event.target.value)) })}
                  className="w-full accent-emerald-500"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => patch({ rotation: normalizeAvatarRotation(transform.rotation - 90) })}
                    className={BTN_CLASS}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> −90°
                  </button>
                  <button
                    type="button"
                    onClick={() => patch({ rotation: normalizeAvatarRotation(transform.rotation + 90) })}
                    className={BTN_CLASS}
                  >
                    <RotateCw className="h-3.5 w-3.5" /> +90°
                  </button>
                  <button type="button" onClick={() => setTransform(AVATAR_TRANSFORM_RESET)} className={BTN_CLASS}>
                    Đặt lại
                  </button>
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-slate-500">
                Kéo ảnh để dịch, lăn chuột hoặc dùng thanh trượt để phóng. Vòng nét đứt là
                khung avatar tròn — phần nằm ngoài vòng sẽ bị cắt.
              </p>

              {error && (
                <p className="text-[11px] text-rose-300" role="alert">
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
            onClick={() => void apply()}
            className="flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-1.5 text-[11px] font-bold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Dùng ảnh này
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
