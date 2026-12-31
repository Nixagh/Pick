import React, { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { ImagePlus } from 'lucide-react';
import type { PlayerCosmetics } from '@banpick/shared';
import { notify } from '../store/useToastStore';
import { resolveCosmeticAssetUrl } from '../lib/cosmeticApi';
import { useCosmeticMap } from '../lib/cosmeticCatalog';
import { playSfx } from '../lib/sfx';
import { uploadAvatar } from '../lib/authApi';
import { resolveAvatarUrl } from '../lib/avatarUrl';
import { AvatarLightbox } from './AvatarLightbox';
import { AvatarCropEditor } from './avatar/AvatarCropEditor';

interface PlayerAvatarProps {
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  className?: string;
  /** Ẩn khung khi không gian quá nhỏ (chip, admin table...). */
  hideFrame?: boolean;
  /** Bấm avatar để mở ảnh phóng to; tắt khi avatar nằm trong <button> khác. */
  zoomable?: boolean;
}

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  displayName,
  avatarUrl,
  cosmetics,
  className = '',
  hideFrame = false,
  zoomable = true,
}) => {
  const [hasError, setHasError] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const catalog = useCosmeticMap();
  const frame = cosmetics?.frameId ? catalog.get(cosmetics.frameId) : undefined;
  const frameUrl =
    !hideFrame && frame?.assetUrl ? resolveCosmeticAssetUrl(frame.assetUrl) : undefined;
  const resolvedAvatarUrl = resolveAvatarUrl(avatarUrl);
  const canZoom = zoomable && !!resolvedAvatarUrl && !hasError;

  useEffect(() => setHasError(false), [avatarUrl]);

  const content = (
    <>
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-slate-800 text-slate-300">
        {resolvedAvatarUrl && !hasError ? (
          <img
            src={resolvedAvatarUrl}
            alt={`Ảnh đại diện của ${displayName}`}
            className="h-full w-full object-cover"
            onError={() => setHasError(true)}
          />
        ) : (
          <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
            <rect width="100" height="100" fill="#1e293b" />
            {displayName.trim() ? (
              <text
                x="50"
                y="54"
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="46"
                fontWeight="700"
                fill="#e2e8f0"
              >
                {displayName.trim().charAt(0).toUpperCase()}
              </text>
            ) : (
              <circle cx="50" cy="40" r="16" fill="#64748b" />
            )}
          </svg>
        )}
      </div>
      {frameUrl && (
        <img
          src={frameUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-[140%] w-[140%] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain"
        />
      )}
    </>
  );

  const wrapperClass = `relative flex shrink-0 items-center justify-center ${className}`;

  if (!canZoom) {
    return (
      <div className={wrapperClass} aria-label={`Ảnh đại diện của ${displayName}`}>
        {content}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          // Chặn hành vi của hàng/thẻ cha (mở hồ sơ, chọn người...) để chỉ phóng ảnh.
          event.preventDefault();
          event.stopPropagation();
          playSfx('ui.click');
          setZoomOpen(true);
        }}
        onKeyDown={(event) => event.stopPropagation()}
        aria-label={`Phóng to ảnh đại diện của ${displayName}`}
        title="Xem ảnh đại diện"
        className={`${wrapperClass} cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60`}
      >
        {content}
      </button>
      {zoomOpen && resolvedAvatarUrl && (
        <AvatarLightbox
          displayName={displayName}
          avatarUrl={resolvedAvatarUrl}
          frameUrl={frameUrl}
          onClose={() => setZoomOpen(false)}
        />
      )}
    </>
  );
};

const STATIC_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ACCEPTED_AVATAR_TYPES = [...STATIC_AVATAR_TYPES, 'image/gif'];
const MAX_STATIC_AVATAR_BYTES = 8 * 1024 * 1024;
// Canvas không giữ được animation nên GIF gửi nguyên byte gốc; trần khớp AVATAR_MAX_FILE_MB của server.
const MAX_GIF_AVATAR_BYTES = 3 * 1024 * 1024;

interface GifPreview {
  url: string;
  file: File;
}

interface AvatarPickerProps {
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  onAvatarChange: (avatarUrl: string) => void | Promise<void>;
  compact?: boolean;
}

export const AvatarPicker: React.FC<AvatarPickerProps> = ({
  displayName,
  avatarUrl,
  cosmetics,
  onAvatarChange,
  compact = false,
}) => {
  const inputId = useId();
  const [isUploading, setIsUploading] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [gifPreview, setGifPreview] = useState<GifPreview | null>(null);
  const cropUrlRef = React.useRef<string | null>(null);
  const gifUrlRef = React.useRef<string | null>(null);

  const revoke = (urlRef: React.MutableRefObject<string | null>): void => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  };

  const closeCrop = (): void => {
    revoke(cropUrlRef);
    setCropSrc(null);
  };

  const closeGifPreview = (): void => {
    revoke(gifUrlRef);
    setGifPreview(null);
  };

  useEffect(
    () => () => {
      revoke(cropUrlRef);
      revoke(gifUrlRef);
    },
    []
  );

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (file.type === 'image/gif') {
      if (file.size > MAX_GIF_AVATAR_BYTES) {
        notify.error('Ảnh GIF phải nhỏ hơn 3 MB');
        return;
      }
      revoke(gifUrlRef);
      gifUrlRef.current = URL.createObjectURL(file);
      setGifPreview({ url: gifUrlRef.current, file });
      return;
    }
    if (!STATIC_AVATAR_TYPES.includes(file.type)) {
      notify.error('Vui lòng chọn ảnh JPG, PNG, WebP hoặc GIF');
      return;
    }
    if (file.size > MAX_STATIC_AVATAR_BYTES) {
      notify.error('Ảnh tải lên phải nhỏ hơn 8 MB');
      return;
    }
    revoke(cropUrlRef);
    cropUrlRef.current = URL.createObjectURL(file);
    setCropSrc(cropUrlRef.current);
  };

  // Ném lỗi ra ngoài để trình cắt giữ nguyên ảnh và hiện lý do ngay dưới khung.
  const handleCropApply = async (blob: Blob): Promise<void> => {
    setIsUploading(true);
    try {
      const url = await uploadAvatar(blob);
      await onAvatarChange(url);
      closeCrop();
    } finally {
      setIsUploading(false);
    }
  };

  const confirmGif = async (): Promise<void> => {
    const preview = gifPreview;
    if (!preview || isUploading) return;
    setIsUploading(true);
    try {
      const url = await uploadAvatar(preview.file);
      await onAvatarChange(url);
      closeGifPreview();
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Không thể tải ảnh đại diện');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className={`flex items-center ${compact ? 'gap-2' : 'gap-3'}`}>
      <PlayerAvatar
        displayName={displayName}
        avatarUrl={avatarUrl}
        cosmetics={cosmetics}
        className={compact ? 'h-9 w-9 border border-slate-700 rounded-full' : 'h-14 w-14 border-2 border-slate-700 rounded-full'}
      />
      <div className="min-w-0">
        <input
          id={inputId}
          type="file"
          accept={ACCEPTED_AVATAR_TYPES.join(',')}
          className="sr-only"
          onChange={handleFileChange}
          disabled={isUploading}
        />
        <label
          htmlFor={inputId}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 transition-colors hover:border-brand-500/50 hover:text-white ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
          } ${isUploading ? 'pointer-events-none opacity-60' : ''}`}
        >
          <ImagePlus className="h-4 w-4" />
          {isUploading ? 'Đang tải...' : avatarUrl ? 'Đổi ảnh' : 'Tải ảnh lên'}
        </label>
        {!compact && (
          <p className="mt-1 text-[11px] text-slate-500">
            JPG, PNG, WebP hoặc GIF · tối đa 8 MB (GIF 3 MB)
          </p>
        )}
      </div>

      {cropSrc && (
        <AvatarCropEditor
          src={cropSrc}
          onCancel={() => {
            if (!isUploading) closeCrop();
          }}
          onApply={handleCropApply}
        />
      )}

      {gifPreview &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-label="Xem trước ảnh GIF"
            onClick={closeGifPreview}
          >
            <div
              className="w-full max-w-sm space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <p className="text-sm font-bold text-white">Ảnh GIF</p>
              <div className="flex justify-center">
                <img
                  src={gifPreview.url}
                  alt="Xem trước ảnh đại diện GIF"
                  className="h-32 w-32 rounded-full border border-slate-700 object-cover"
                />
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                GIF giữ nguyên khung hình gốc, không cắt hay xoay. Ảnh sẽ chạy ở mọi khung
                avatar.
              </p>
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={closeGifPreview}
                  disabled={isUploading}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:text-white disabled:opacity-40 cursor-pointer"
                >
                  Chọn ảnh khác
                </button>
                <button
                  type="button"
                  onClick={() => void confirmGif()}
                  disabled={isUploading}
                  className="rounded-lg bg-brand-500 px-4 py-1.5 text-[11px] font-bold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {isUploading ? 'Đang tải...' : 'Dùng ảnh này'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
