import { useEffect, useState } from 'react';

export interface RoomPosterPayload {
  posterUrl: string;
  posterThumbUrl: string;
}

const POSTER_WIDTH = 1920;
const POSTER_HEIGHT = 1080;
const POSTER_MAX_LENGTH = 900_000;
const THUMB_WIDTH = 240;
const THUMB_HEIGHT = 135;
const THUMB_MAX_LENGTH = 40_000;
const SUPPORTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const renderCover = (
  bitmap: ImageBitmap,
  width: number,
  height: number,
  qualities: number[],
  maxLength: number
): string => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Không thể xử lý ảnh trên trình duyệt này');

  const scale = Math.max(width / bitmap.width, height / bitmap.height);
  const drawWidth = bitmap.width * scale;
  const drawHeight = bitmap.height * scale;
  context.drawImage(
    bitmap,
    (width - drawWidth) / 2,
    (height - drawHeight) / 2,
    drawWidth,
    drawHeight
  );

  let result = '';
  for (const quality of qualities) {
    result = canvas.toDataURL('image/jpeg', quality);
    if (result.length <= maxLength) return result;
  }
  if (!result || result.length > maxLength) {
    throw new Error('Ảnh sau khi xử lý vẫn quá lớn, vui lòng chọn ảnh khác');
  }
  return result;
};

/** Chọn ảnh poster: crop cover 16:9, nén JPEG tới khi ≤ 450k ký tự, kèm thumb cho lịch sử. */
export async function imageFileToPosterPayload(file: File): Promise<RoomPosterPayload> {
  if (!SUPPORTED_TYPES.includes(file.type)) {
    throw new Error('Vui lòng chọn ảnh JPG, PNG hoặc WebP');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Ảnh tải lên phải nhỏ hơn 8 MB');
  }

  const bitmap = await createImageBitmap(file);
  try {
    const posterUrl = renderCover(
      bitmap,
      POSTER_WIDTH,
      POSTER_HEIGHT,
      [0.82, 0.75, 0.68, 0.6, 0.5],
      POSTER_MAX_LENGTH
    );
    const posterThumbUrl = renderCover(
      bitmap,
      THUMB_WIDTH,
      THUMB_HEIGHT,
      [0.6, 0.5],
      THUMB_MAX_LENGTH
    );
    return { posterUrl, posterThumbUrl };
  } finally {
    bitmap.close();
  }
}

interface PosterCacheEntry {
  version: number | null;
  url: string | null;
}

const posterCache = new Map<string, PosterCacheEntry>();

/**
 * Tải poster của phòng khi code/version đổi. Ảnh cố ý không nằm trong RoomState nên
 * mỗi client chỉ tải một lần qua HTTP và cache theo posterVersion.
 */
export function useRoomPoster(
  roomCode?: string | null,
  posterVersion?: number | null
): string | null {
  const key = roomCode ? roomCode.toUpperCase() : null;
  const version = posterVersion ?? null;
  const [url, setUrl] = useState<string | null>(() => {
    if (!key) return null;
    const hit = posterCache.get(key);
    return hit && hit.version === version ? hit.url : null;
  });

  useEffect(() => {
    if (!key) {
      setUrl(null);
      return;
    }
    const hit = posterCache.get(key);
    if (hit && hit.version === version) {
      setUrl(hit.url);
      return;
    }

    let cancelled = false;
    const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
    fetch(`${serverUrl}/api/rooms/${encodeURIComponent(key)}/poster`)
      .then(async (res) => {
        if (!res.ok) {
          posterCache.set(key, { version, url: null });
          if (!cancelled) setUrl(null);
          return;
        }
        const data = await res.json();
        const nextUrl: string | null = typeof data?.posterUrl === 'string' ? data.posterUrl : null;
        posterCache.set(key, { version, url: nextUrl });
        if (!cancelled) setUrl(nextUrl);
      })
      .catch(() => {
        if (!cancelled) setUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [key, version]);

  return url;
}

const toneCache = new Map<string, 'light' | 'dark'>();

/** Đo độ sáng trung bình (canvas 1×1) để chọn alpha panel phù hợp. */
export async function loadPosterTone(posterUrl: string): Promise<'light' | 'dark'> {
  const cached = toneCache.get(posterUrl);
  if (cached) return cached;

  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      try {
        const size = 16;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) return resolve('dark');
        context.drawImage(image, 0, 0, size, size);
        const { data } = context.getImageData(0, 0, size, size);
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) {
          sum += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
        }
        const luminance = sum / (data.length / 4);
        const tone = luminance >= 0.5 ? 'light' : 'dark';
        toneCache.set(posterUrl, tone);
        resolve(tone);
      } catch {
        resolve('dark');
      }
    };
    image.onerror = () => resolve('dark');
    image.src = posterUrl;
  });
}
