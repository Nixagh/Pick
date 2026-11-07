import React, { useEffect, useId, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import type { PlayerCosmetics } from '@banpick/shared';
import { notify } from '../store/useToastStore';
import { resolveCosmeticAssetUrl } from '../lib/cosmeticApi';
import { useCosmeticMap } from '../lib/cosmeticCatalog';
import { playSfx } from '../lib/sfx';
import { AvatarLightbox } from './AvatarLightbox';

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
  const canZoom = zoomable && !!avatarUrl && !hasError;

  useEffect(() => setHasError(false), [avatarUrl]);

  const content = (
    <>
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-slate-800 text-slate-300">
        {avatarUrl && !hasError ? (
          <img
            src={avatarUrl}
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
      {zoomOpen && avatarUrl && (
        <AvatarLightbox
          displayName={displayName}
          avatarUrl={avatarUrl}
          frameUrl={frameUrl}
          onClose={() => setZoomOpen(false)}
        />
      )}
    </>
  );
};

export async function imageFileToAvatarDataUrl(file: File): Promise<string> {
  const supportedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!supportedTypes.includes(file.type)) {
    throw new Error('Vui lòng chọn ảnh JPG, PNG hoặc WebP');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Ảnh tải lên phải nhỏ hơn 8 MB');
  }

  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const size = 160;
    const cropSize = Math.min(bitmap.width, bitmap.height);
    const cropX = (bitmap.width - cropSize) / 2;
    const cropY = (bitmap.height - cropSize) / 2;
    canvas.width = size;
    canvas.height = size;

    const context = canvas.getContext('2d');
    if (!context) throw new Error('Không thể xử lý ảnh trên trình duyệt này');

    context.drawImage(bitmap, cropX, cropY, cropSize, cropSize, 0, 0, size, size);
    const result = canvas.toDataURL('image/jpeg', 0.78);
    if (result.length > 180_000) throw new Error('Ảnh sau khi xử lý vẫn quá lớn');
    return result;
  } finally {
    bitmap.close();
  }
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
  const [isProcessing, setIsProcessing] = useState(false);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    try {
      await onAvatarChange(await imageFileToAvatarDataUrl(file));
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Không thể tải ảnh đại diện');
    } finally {
      setIsProcessing(false);
      input.value = '';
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
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={handleFileChange}
          disabled={isProcessing}
        />
        <label
          htmlFor={inputId}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 transition-colors hover:border-brand-500/50 hover:text-white ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
          } ${isProcessing ? 'pointer-events-none opacity-60' : ''}`}
        >
          <ImagePlus className="h-4 w-4" />
          {isProcessing ? 'Đang xử lý...' : avatarUrl ? 'Đổi ảnh' : 'Tải ảnh lên'}
        </label>
        {!compact && <p className="mt-1 text-[11px] text-slate-500">JPG, PNG hoặc WebP · tối đa 8 MB</p>}
      </div>
    </div>
  );
};
