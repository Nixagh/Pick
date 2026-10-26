import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckSquare,
  Crown,
  CircleCheck,
  Square,
  Trash2,
  Award,
  UserPlus,
  Users,
} from 'lucide-react';
import { Player, PlayerSelectionPreview, RoomState } from '@banpick/shared';
import { socket } from '../../socket';
import { notify } from '../../store/useToastStore';
import { confirmAction } from '../../store/useConfirmStore';
import { PlayerAvatar } from '../PlayerAvatar';
import { EditableName } from '../EditableName';
import { PlayerTierBadge } from '../PlayerTierBadge';
import { playSfx } from '../../lib/sfx';

type SortMode = 'DEFAULT' | 'SCORE_DESC' | 'SCORE_ASC';

interface Props {
  room: RoomState;
  isHost: boolean;
  myPlayerId?: string | null;
  selectedParticipantIds: string[];
  selectionPreview: PlayerSelectionPreview | null;
  onToggleParticipant: (playerId: string) => void;
  onSelectAllParticipants: () => void;
  onClearParticipants: () => void;
  onNameChange: (playerId: string, newName: string) => void;
  onToggleSurePick: (playerId: string) => void;
}

const sortPlayers = (players: Player[], sortMode: SortMode): Player[] =>
  [...players].sort((a, b) => {
    if (sortMode === 'SCORE_DESC') return b.score - a.score;
    if (sortMode === 'SCORE_ASC') return a.score - b.score;
    return 0;
  });

export const LobbyPlayersPanel: React.FC<Props> = ({
  room,
  isHost,
  myPlayerId,
  selectedParticipantIds,
  selectionPreview,
  onToggleParticipant,
  onSelectAllParticipants,
  onClearParticipants,
  onNameChange,
  onToggleSurePick,
}) => {
  const players = room.allPlayers || [];
  const config = room.config;

  const [manualName, setManualName] = useState('');
  const [manualScore, setManualScore] = useState('15.0');
  const [bulkInput, setBulkInput] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('DEFAULT');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const displayedPlayers = sortPlayers(players, sortMode);
  const selectionMode = config.playerSelectionMode ?? selectionPreview?.mode ?? 'UNIFORM';
  const profileById = new Map(
    (selectionPreview?.profiles ?? []).map((profile) => [profile.playerId, profile])
  );

  const handleAddManualPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim() || isSubmitting) return;

    setIsSubmitting(true);
    socket.emit(
      'ADD_MANUAL_PLAYER',
      {
        roomCode: room.code,
        displayName: manualName.trim(),
        score: parseFloat(manualScore) || 15,
      },
      (res) => {
        setIsSubmitting(false);
        if (res?.success) {
          setManualName('');
          setManualScore('15.0');
        } else if (res?.error) {
          notify.error(res.error);
        }
      }
    );
  };

  const handleAddManualPlayersBulk = () => {
    if (!bulkInput.trim() || isSubmitting) return;

    setIsSubmitting(true);
    socket.emit('ADD_MANUAL_PLAYERS_BULK', { roomCode: room.code, input: bulkInput }, (res) => {
      setIsSubmitting(false);
      if (res?.success) {
        setBulkInput('');
        notify.success(`Đã thêm ${res.addedCount || 0} người chơi thành công!`);
      } else if (res?.error) {
        notify.error(res.error);
      }
    });
  };

  const handleRemovePlayer = async (playerId: string) => {
    const confirmed = await confirmAction({
      title: 'Xóa người chơi',
      message: 'Bạn có chắc muốn xóa người chơi này khỏi phòng?',
      confirmLabel: 'Xóa',
      tone: 'danger',
    });
    if (!confirmed) return;
    socket.emit('REMOVE_PLAYER', { roomCode: room.code, playerId });
  };

  return (
    <div className="lg:col-span-7 space-y-6">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-brand-500/10 text-brand-400 border border-brand-500/20">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">
                Danh sách người chơi tham gia
              </h2>
              <p className="text-sm text-slate-400">
                Hiện có <span className="font-semibold text-brand-400">{players.length}</span> người
                (Tối đa {config.maxPlayers} người cho vòng Ban/Pick)
              </p>
            </div>
          </div>
          {isHost && (
            <span className="text-xs bg-amber-500/10 text-amber-300 border border-amber-500/30 px-3 py-1 rounded-full font-medium">
              Bạn là Host
            </span>
          )}
        </div>

        {isHost && (
          <form
            onSubmit={handleAddManualPlayer}
            className="mt-4 p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
              <UserPlus className="w-4 h-4 text-brand-400" />
              <span>Thêm người chơi thủ công (dành cho người chưa vào web)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <input
                type="text"
                placeholder="Tên người chơi..."
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                className="sm:col-span-7 px-3.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
                required
              />
              <input
                type="number"
                placeholder="Điểm / MMR"
                value={manualScore}
                onChange={(e) => setManualScore(e.target.value)}
                className="sm:col-span-3 px-3.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
              />
              <button
                type="submit"
                disabled={isSubmitting || !manualName.trim()}
                className="sm:col-span-2 px-3 py-2 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-slate-950 font-bold rounded-lg text-xs transition-colors flex items-center justify-center gap-1"
              >
                Thêm
              </button>
            </div>
          </form>
        )}

        {isHost && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddManualPlayersBulk();
            }}
            className="mt-4 p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                <Users className="w-4 h-4 text-purple-400" />
                <span>Nhập danh sách hàng loạt</span>
              </div>
              <button
                type="button"
                onClick={() => setBulkInput('')}
                className="text-xs text-slate-500 hover:text-rose-400 transition-colors"
              >
                Clear
              </button>
            </div>
            <div className="text-[10px] text-slate-500 mb-1.5">
              <p>
                Mỗi dòng: <code className="text-purple-300 font-mono">tên [điểm]</code>{' '}
                (điểm không bắt buộc, mặc định 15)
              </p>
              <p>
                Ví dụ: <code className="text-slate-400 font-mono">Hoàng Bách 1200</code>,{' '}
                <code className="text-slate-400 font-mono">Nguyễn A 1050</code>
              </p>
            </div>
            <textarea
              placeholder="Nhập danh sách người chơi..."
              value={bulkInput}
              onChange={(e) => setBulkInput(e.target.value)}
              rows={4}
              className="w-full px-3.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-purple-500 font-mono resize-none"
            />
            <button
              type="submit"
              disabled={isSubmitting || !bulkInput.trim()}
              className="w-full px-3 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold rounded-lg text-xs transition-colors flex items-center justify-center gap-1"
            >
              <Users className="w-4 h-4" />
              <span>Nhập hàng loạt (Tối đa 20 người)</span>
            </button>
          </form>
        )}

        {players.length > 0 && (
          <div className="mt-4 p-3 bg-slate-950/40 border border-slate-800 rounded-xl space-y-2.5">
            {isHost && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-300">
                    Chọn người tham gia quay số:
                  </span>
                  <span className="text-xs font-mono font-bold text-brand-400">
                    {selectedParticipantIds.length > 0
                      ? `${selectedParticipantIds.length} / ${players.length} người`
                      : `Tất cả (${players.length} người)`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onSelectAllParticipants}
                    className="px-2.5 py-1 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg transition-colors border border-slate-700"
                  >
                    Chọn tất cả
                  </button>
                  <button
                    type="button"
                    onClick={onClearParticipants}
                    className="px-2.5 py-1 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 rounded-lg transition-colors border border-slate-700"
                  >
                    Mặc định (Tất cả)
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-brand-400" />
                <span>Sắp xếp:</span>
              </span>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { mode: 'DEFAULT', label: 'Thứ tự vào phòng', icon: null },
                    { mode: 'SCORE_DESC', label: 'Điểm cao → thấp', icon: ArrowDown },
                    { mode: 'SCORE_ASC', label: 'Điểm thấp → cao', icon: ArrowUp },
                  ] as const
                ).map(({ mode, label, icon: Icon }) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setSortMode(mode);
                      playSfx('ui.click');
                    }}
                    className={`px-2 py-1 text-xs rounded-lg font-semibold flex items-center gap-1 transition-all ${
                      sortMode === mode
                        ? 'bg-brand-500/20 text-brand-300 border border-brand-500/30'
                        : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                    }`}
                  >
                    {Icon && <Icon className="w-3 h-3" />}
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto pr-1">
          {displayedPlayers.map((p, idx) => {
            const isThisHost = p.id === room.hostId;
            const isSelected = isHost
              ? selectedParticipantIds.length === 0 || selectedParticipantIds.includes(p.id)
              : !room.lobbyParticipantIds ||
                room.lobbyParticipantIds.length === 0 ||
                room.lobbyParticipantIds.includes(p.id);
            const selectionProfile = profileById.get(p.id);
            const showSelection = selectionMode === 'RECENT_WINDOW' && selectionProfile;

            return (
              <div
                key={p.id}
                role={isHost ? 'button' : undefined}
                tabIndex={isHost ? 0 : undefined}
                aria-pressed={isHost ? isSelected : undefined}
                onClick={() => isHost && onToggleParticipant(p.id)}
                onKeyDown={(e) => {
                  if (!isHost || e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onToggleParticipant(p.id);
                  }
                }}
                className={`m-1 p-3.5 bg-slate-950/80 border rounded-xl flex items-center justify-between transition-all animate-card-in ${
                  isHost
                    ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50'
                    : ''
                } ${
                  isSelected
                    ? 'border-slate-800/80 hover:border-brand-500/50'
                    : 'border-slate-900 opacity-50 bg-slate-950/40'
                } ${
                  p.id === myPlayerId
                    ? 'bg-purple-950/60 border border-emerald-400 shadow-md shadow-purple-500/20 rounded-xl p-3'
                    : ''
                } ${
                  selectionProfile?.restRequired ? 'opacity-65 ring-1 ring-rose-500/50' : ''
                }`}
                style={{ animationDelay: `${Math.min(idx, 10) * 24}ms` }}
              >
                <div className="flex items-center gap-3">
                  {isHost && (
                    <div className="text-brand-400 flex items-center justify-center">
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-brand-400" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-600" />
                      )}
                    </div>
                  )}

                  <div className="relative">
                    <PlayerAvatar
                      displayName={p.displayName}
                      avatarUrl={p.avatarUrl}
                      className="h-10 w-10 rounded-xl border border-slate-700"
                    />
                    <span className="absolute -bottom-1 -right-1 rounded bg-slate-700 px-1 text-[9px] font-bold text-white">
                      {idx + 1}
                    </span>
                    {p.isSurePick && (
                      <span className="absolute -top-2 -right-2 bg-emerald-500 text-white text-[8px] font-bold px-1.5 py-0.5 rounded-full border-2 border-slate-900 shadow-sm animate-pop-in">
                        ✅
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <EditableName
                        initialName={p.displayName}
                        isHost={isHost}
                        onNameChange={(newName) => onNameChange(p.id, newName)}
                      />
                      <PlayerTierBadge displayName={p.displayName} allPlayers={displayedPlayers} />
                      {isThisHost && (
                        <span title="Chủ phòng" className="animate-crown-drop">
                          <Crown className="w-4 h-4 text-amber-400" />
                        </span>
                      )}
                      {p.isManual && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-slate-700/30 text-slate-300 border-slate-600">
                          Thủ công
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5">
                      <Award className="w-3.5 h-3.5 text-brand-400" />
                      <span>
                        Điểm: <strong className="text-brand-300 font-mono">{p.score}</strong>
                      </span>
                    </div>
                    {showSelection && selectionProfile && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        <span
                          title={`Hệ số quay ${selectionProfile.weight} dựa trên ${selectionProfile.recentCount}/${selectionProfile.windowSize} trận gần nhất`}
                          className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                            selectionProfile.eligible
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                          }`}
                        >
                          {selectionProfile.eligible
                            ? `${selectionProfile.recentCount}/${selectionProfile.windowSize} trận · x${selectionProfile.weight.toFixed(2)}`
                            : `Đủ ${selectionProfile.windowSize}/${selectionProfile.windowSize} · nghỉ`}
                        </span>
                        {selectionProfile.ambiguousIdentity && (
                          <span
                            title="Không thể phân biệt danh tính xuyên lịch sử vì trùng tên"
                            className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[9px] font-bold text-amber-300"
                          >
                            Trùng tên
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {isHost && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!selectionProfile?.restRequired) onToggleSurePick(p.id);
                      }}
                      disabled={Boolean(selectionProfile?.restRequired)}
                      className={`p-1.5 rounded-lg transition-all disabled:cursor-not-allowed disabled:opacity-30 ${
                        p.isSurePick
                          ? 'text-emerald-400 bg-emerald-500/20 ring-1 ring-emerald-500/40'
                          : 'text-slate-500 hover:text-emerald-400 hover:bg-emerald-500/10'
                      }`}
                      title={
                        selectionProfile?.restRequired
                          ? 'Người này đang phải nghỉ theo cân bằng lượt chơi'
                          : p.isSurePick
                            ? 'Hủy chọn chắc chắn vào Top'
                            : 'Chọn chắc chắn vào Top'
                      }
                    >
                      <CircleCheck className={`w-4 h-4 ${p.isSurePick ? 'fill-emerald-500/20' : ''}`} />
                    </button>

                    {!isThisHost && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemovePlayer(p.id);
                        }}
                        className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                        title="Xóa người chơi"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
