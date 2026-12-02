import React from 'react';
import { useRoomStore } from '../store/useRoomStore';
import { useRoomPoster } from '../lib/roomPoster';

/** Nền poster mờ cho toàn bộ phase trong phòng; không có poster thì không render gì. */
export const RoomBackdrop: React.FC = () => {
  const roomCode = useRoomStore((s) => s.roomState?.code);
  const posterVersion = useRoomStore((s) => s.posterVersion);
  const posterUrl = useRoomPoster(roomCode, posterVersion);

  if (!posterUrl) return null;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <img
        src={posterUrl}
        alt=""
        className="h-full w-full scale-105 object-cover blur-[14px]"
        draggable={false}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/85 via-slate-950/75 to-slate-950/90" />
    </div>
  );
};
