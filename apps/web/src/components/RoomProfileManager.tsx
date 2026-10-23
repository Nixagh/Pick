import React, { useEffect, useState } from 'react';
import { Pencil, UserRound, X } from 'lucide-react';
import { useRoomStore } from '../store/useRoomStore';
import { useAuthStore } from '../store/useAuthStore';
import { socket } from '../socket';
import { AvatarPicker, PlayerAvatar } from './PlayerAvatar';

export const RoomProfileManager: React.FC = () => {
  const { roomState, currentRole, myPlayerId, setMyScore, setMyAvatarUrl, setMyDisplayName } = useRoomStore();
  const currentUser = useAuthStore((state) => state.user);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState(myPlayerId || '');
  const [scoreInput, setScoreInput] = useState('');
  const [isSavingScore, setIsSavingScore] = useState(false);
  const [message, setMessage] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);

  const isHost = currentRole === 'HOST';
  const players = roomState?.allPlayers || [];
  // myPlayerId có thể mất sau reload; tài khoản đã đăng nhập là fallback an toàn
  const currentPlayer =
    players.find((player) => player.id === myPlayerId) ||
    players.find((player) => player.userId && player.userId === currentUser?.id) ||
    null;
  const activePlayerId = currentPlayer?.id || myPlayerId || '';
  const targetPlayer = players.find((player) => player.id === selectedPlayerId) || currentPlayer;
  const canEditScore = roomState?.status === 'WAITING';

  useEffect(() => {
    if (!isHost) setSelectedPlayerId(activePlayerId);
    else if (!players.some((player) => player.id === selectedPlayerId)) {
      setSelectedPlayerId(activePlayerId || players[0]?.id || '');
    }
  }, [isHost, activePlayerId, players, selectedPlayerId]);

  useEffect(() => {
    setScoreInput(targetPlayer ? String(targetPlayer.score) : '');
  }, [targetPlayer?.id, targetPlayer?.score]);

  useEffect(() => {
    setNameInput(targetPlayer ? targetPlayer.displayName : '');
  }, [targetPlayer?.id, targetPlayer?.displayName]);

  if (!roomState || !currentPlayer || !targetPlayer) return null;

  const emitProfileUpdate = (
    payload: {
      roomCode: string;
      playerId: string;
      score?: number;
      avatarUrl?: string;
      displayName?: string;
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
    updates: { score?: number; avatarUrl?: string }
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
      if (updates.score !== undefined) setMyScore(String(updates.score));
      if (updates.avatarUrl !== undefined) setMyAvatarUrl(updates.avatarUrl);
    }
  };

  const handleSaveName = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed || trimmed === targetPlayer.displayName || isSavingName) return;

    setIsSavingName(true);
    setMessage('');
    try {
      const response = await emitProfileUpdate({
        roomCode: roomState.code,
        playerId: targetPlayer.id,
        displayName: trimmed,
      });
      if (!response.success) {
        throw new Error(response.error || 'Không thể cập nhật tên');
      }
      setMessage('Đã cập nhật tên');
      if (targetPlayer.id === activePlayerId) {
        setMyDisplayName(trimmed);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể cập nhật tên');
    } finally {
      setIsSavingName(false);
    }
  };

  const handleSaveScore = (event: React.FormEvent) => {
    event.preventDefault();
    const score = Number(scoreInput);
    if (!Number.isFinite(score) || score < 0 || score > 30 || !canEditScore || isSavingScore) return;

    setIsSavingScore(true);
    setMessage('');
    void sendProfileUpdate({ score })
      .catch((error) => setMessage(error instanceof Error ? error.message : 'Không thể cập nhật điểm'))
      .finally(() => setIsSavingScore(false));
  };

  return (
    <div className="relative">
      <button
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
          className="h-9 w-9 border border-slate-700"
        />
        <span className="hidden max-w-24 truncate text-xs font-semibold text-slate-200 sm:inline">
          Hồ sơ
        </span>
        <Pencil className="h-3.5 w-3.5 text-slate-400" />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full z-[60] mt-2 w-[min(92vw,24rem)] rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">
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
                    {player.displayName}{player.isManual ? ' · Thủ công' : ''}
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
                onAvatarChange={(avatarUrl) => {
                  void sendProfileUpdate({ avatarUrl }).catch((error) =>
                    setMessage(error instanceof Error ? error.message : 'Không thể cập nhật ảnh đại diện')
                  );
                }}
              />
            </div>

            <form onSubmit={handleSaveName} className="border-t border-slate-800 pt-4">
              <label className="block text-xs font-semibold text-slate-300">
                Tên hiển thị
                <input
                  type="text"
                  maxLength={30}
                  value={nameInput}
                  onChange={(event) => setNameInput(event.target.value)}
                  placeholder="Nhập tên..."
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </label>
              <button
                type="submit"
                disabled={
                  isSavingName ||
                  !nameInput.trim() ||
                  nameInput.trim() === targetPlayer.displayName
                }
                className="mt-2 w-full rounded-lg bg-brand-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-brand-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSavingName ? 'Đang lưu...' : 'Lưu tên'}
              </button>
            </form>

            <form onSubmit={handleSaveScore} className="border-t border-slate-800 pt-4">
              <label className="block text-xs font-semibold text-slate-300">
                Điểm / MMR
                <input
                  type="number"
                  min="0"
                  max="30"
                  step="0.1"
                  value={scoreInput}
                  onChange={(event) => setScoreInput(event.target.value)}
                  disabled={!canEditScore}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-50"
                />
              </label>
              <button
                type="submit"
                disabled={
                  !canEditScore ||
                  isSavingScore ||
                  !scoreInput ||
                  Number(scoreInput) === targetPlayer.score
                }
                className="mt-2 w-full rounded-lg bg-brand-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-brand-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSavingScore ? 'Đang lưu...' : 'Lưu điểm'}
              </button>
              {!canEditScore && (
                <p className="mt-2 text-[11px] text-amber-300">
                  Chỉ có thể sửa điểm khi phòng đang chờ.
                </p>
              )}
            </form>
            {message && <p role="status" className="text-xs text-brand-300">{message}</p>}
          </div>
        </div>
      )}
    </div>
  );
};
