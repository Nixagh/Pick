import React, { useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, Trash2 } from 'lucide-react';
import { socket } from '../../socket';
import { notify } from '../../store/useToastStore';
import { imageFileToPosterPayload, useRoomPoster } from '../../lib/roomPoster';
import { playSfx } from '../../lib/sfx';

interface Props {
  roomCode: string;
  isHost: boolean;
  posterVersion: number | null;
}

/** Khối poster nền phòng trong panel cấu hình Lobby (host sửa khi phòng còn chờ). */
export const LobbyPosterSection: React.FC<Props> = ({ roomCode, isHost, posterVersion }) => {
  const posterUrl = useRoomPoster(roomCode, posterVersion);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const emitPoster = (payload: { posterUrl: string; posterThumbUrl?: string }) =>
    new Promise<void>((resolve, reject) => {
      socket.emit('UPDATE_ROOM_POSTER', { roomCode, ...payload }, (res) => {
        if (res?.success) resolve();
        else reject(new Error(res?.error || 'Không cập nhật được poster'));
      });
    });

  const handleFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const payload = await imageFileToPosterPayload(file);
      await emitPoster(payload);
      notify.success('Đã cập nhật poster phòng');
      playSfx('ui.click');
    } catch (err: any) {
      notify.error(err?.message || 'Không thể xử lý ảnh poster');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleRemove = async () => {
    setBusy(true);
    try {
      await emitPoster({ posterUrl: '' });
      notify.success('Đã xoá poster phòng');
    } catch (err: any) {
      notify.error(err?.message || 'Không xoá được poster');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="glass-card rounded-xl border border-slate-800 bg-slate-950/40 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
          <ImageIcon className="w-3.5 h-3.5 text-indigo-300" />
          Poster nền phòng
        </span>
        {isHost && posterUrl && (
          <button
            type="button"
            onClick={handleRemove}
            disabled={busy}
            className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors disabled:opacity-50"
            title="Xoá poster"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="flex items-center gap-3">
        <div className="h-14 w-24 shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-slate-900 flex items-center justify-center">
          {posterUrl ? (
            <img src={posterUrl} alt="Poster phòng" className="h-full w-full object-cover" />
          ) : (
            <span className="text-[10px] text-slate-500">16:9</span>
          )}
        </div>
        {isHost ? (
          <div className="min-w-0 space-y-1.5">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
              {posterUrl ? 'Đổi ảnh' : 'Chọn ảnh'}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            <p className="text-[11px] leading-relaxed text-slate-500">
              Hiển thị nền mờ cho mọi người trong phòng ở mọi màn. Tự nén 1920×1080.
            </p>
          </div>
        ) : (
          <p className="text-[11px] leading-relaxed text-slate-500">
            {posterUrl ? 'Ảnh nền do Host đặt cho phòng.' : 'Host có thể thêm ảnh nền cho phòng.'}
          </p>
        )}
      </div>
    </div>
  );
};
