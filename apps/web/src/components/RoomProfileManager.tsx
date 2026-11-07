import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, UserRound, X } from 'lucide-react';
import { useRoomStore } from '../store/useRoomStore';
import { useAuthStore } from '../store/useAuthStore';
import { socket } from '../socket';
import { AvatarPicker, PlayerAvatar } from './PlayerAvatar';

export const RoomProfileManager: React.FC = () => {
  const { roomState, currentRole, myPlayerId, setMyAvatarUrl } = useRoomStore();
  const currentUser = useAuthStore((state) => state.user);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState(myPlayerId || '');
  const [message, setMessage] = useState('');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [panelStyle, setPanelStyle] = useState<React.CSSProperties | null>(null);

  const isHost = currentRole === 'HOST';
  const players = roomState?.allPlayers || [];
  // myPlayerId có thể mất sau reload; tài khoản đã đăng nhập là fallback an toàn
  const currentPlayer =
    players.find((player) => player.id === myPlayerId) ||
    players.find((player) => player.userId && player.userId === currentUser?.id) ||
    null;
  const activePlayerId = currentPlayer?.id || myPlayerId || '';
  const targetPlayer = players.find((player) => player.id === selectedPlayerId) || currentPlayer;

  useEffect(() => {
    if (!isHost) setSelectedPlayerId(activePlayerId);
    else if (!players.some((player) => player.id === selectedPlayerId)) {
      setSelectedPlayerId(activePlayerId || players[0]?.id || '');
    }
  }, [isHost, activePlayerId, players, selectedPlayerId]);

  const updatePanelPosition = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPanelStyle({
      position: 'fixed',
      top: rect.bottom + 8,
      right: Math.max(8, window.innerWidth - rect.right),
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    updatePanelPosition();
    window.addEventListener('resize', updatePanelPosition);
    window.addEventListener('scroll', updatePanelPosition, true);
    return () => {
      window.removeEventListener('resize', updatePanelPosition);
      window.removeEventListener('scroll', updatePanelPosition, true);
    };
  }, [isOpen]);

  if (!roomState || !currentPlayer || !targetPlayer) return null;

  const emitProfileUpdate = (
    payload: {
      roomCode: string;
      playerId: string;
      avatarUrl?: string;
      surePick?: boolean;
    }
  ): Promise<{ success: boolean; error?: string }> =>
    new Promise((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('Máy chủ không phản hồi. Vui lòng thử lại.'));
      }, 10_000);
      socket.emit('UPDATE_PLAYER_PROFILE', payload, (response) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(response || { success: false, error: 'Không có phản hồi từ máy chủ' });
      });
    });

  const sendProfileUpdate = async (
    updates: { avatarUrl?: string }
  ): Promise<void> => {
    const response = await emitProfileUpdate({
      roomCode: roomState.code,
      playerId: targetPlayer.id,
      ...updates,
    });
    if (!response.success) {
      throw new Error(response.error || 'Không thể cập nhật hồ sơ');
    }
    setMessage('Đã cập nhật hồ sơ');
    if (targetPlayer.id === activePlayerId) {
      if (updates.avatarUrl !== undefined) setMyAvatarUrl(updates.avatarUrl);
    }
  };

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setIsOpen((open) => !open);
          setMessage('');
        }}
        aria-label="Chỉnh sửa hồ sơ"
        aria-expanded={isOpen}
        className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/90 p-1.5 pr-2.5 text-left transition hover:border-brand-500/50"
      >
        <PlayerAvatar
          displayName={currentPlayer.displayName}
          avatarUrl={currentPlayer.avatarUrl}
          cosmetics={currentPlayer.cosmetics}
          className="h-9 w-9 rounded-full border border-slate-700"
          zoomable={false}
        />
        <span className="hidden max-w-24 truncate text-xs font-semibold text-slate-200 sm:inline">
          Hồ sơ
        </span>
        <Pencil className="h-3.5 w-3.5 text-slate-400" />
      </button>

      {isOpen && panelStyle && createPortal(
        <div style={panelStyle} className="z-[110] w-[min(92vw,24rem)] rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <UserRound className="h-4 w-4 text-brand-400" />
              Hồ sơ người chơi
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Đóng hồ sơ"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {isHost && (
            <label className="mb-4 block text-xs font-semibold text-slate-300">
              Người chơi
              <select
                value={targetPlayer.id}
                onChange={(event) => {
                  setSelectedPlayerId(event.target.value);
                  setMessage('');
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {players.map((player) => (
                  <option key={player.id} value={player.id}>
                    {player.displayName}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-300">Ảnh đại diện</p>
              <AvatarPicker
                compact
                displayName={targetPlayer.displayName}
                avatarUrl={targetPlayer.avatarUrl}
                cosmetics={targetPlayer.cosmetics}
                onAvatarChange={(avatarUrl) => {
                  void sendProfileUpdate({ avatarUrl }).catch((error) =>
                    setMessage(error instanceof Error ? error.message : 'Không thể cập nhật ảnh đại diện')
                  );
                }}
              />
            </div>

            <p className="border-t border-slate-800 pt-3 text-[11px] leading-relaxed text-slate-500">
              Tên và điểm được đồng bộ từ tài khoản. Chỉ có thể thay đổi ảnh đại diện tại đây.
            </p>
            {message && <p role="status" className="text-xs text-brand-300">{message}</p>}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
