import React, { useEffect } from 'react';
import { useRoomStore } from '../store/useRoomStore';
import { loadPosterTone } from '../lib/roomPoster';

interface Props {
  posterUrl: string | null;
}

/** Nền poster gần nguyên bản; chỉ hai dải scrim cục bộ cho header và thanh quay. */
export const RoomBackdrop: React.FC<Props> = ({ posterUrl }) => {
  const setPosterTone = useRoomStore((s) => s.setPosterTone);

  useEffect(() => {
    if (!posterUrl) {
      setPosterTone(null);
      return;
    }
    let cancelled = false;
    loadPosterTone(posterUrl).then((tone) => {
      if (!cancelled) setPosterTone(tone);
    });
    return () => {
      cancelled = true;
    };
  }, [posterUrl, setPosterTone]);

  if (!posterUrl) return null;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <img
        src={posterUrl}
        alt=""
        className="h-full w-full object-cover"
        style={{ filter: 'blur(0.5px)', transform: 'scale(1.02)' }}
        draggable={false}
      />
      <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-slate-950/55 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-slate-950/55 to-transparent" />
    </div>
  );
};
