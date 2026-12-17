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
  Users,
} from 'lucide-react';
import { Player, PlayerSelectionPreview, PlayerSelectionProfile, RoomState } from '@banpick/shared';
import { socket } from '../../socket';
import { confirmAction } from '../../store/useConfirmStore';
import { PlayerAvatar } from '../PlayerAvatar';
import { PlayerName } from '../PlayerName';
import { PlayerTierBadge } from '../PlayerTierBadge';
import { RoomPlayerInfoButton } from '../room/RoomPlayerInfoButton';
import { LobbyIdlePlayersPanel } from './LobbyIdlePlayersPanel';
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
  onToggleSurePick: (playerId: string) => void;
}

const sortPlayers = (players: Player[], sortMode: SortMode): Player[] =>
  [...players].sort((a, b) => {
    if (sortMode === 'SCORE_DESC') return b.score - a.score;
    if (sortMode === 'SCORE_ASC') return a.score - b.score;
    return 0;
  });

/** Nhãn chip cân bằng lượt chơi; thua liên tục ưu tiên hiển thị cao hơn nghỉ cửa sổ. */
const selectionChipText = (
  profile: PlayerSelectionProfile,
  selectionMode: string
): string => {
  if (profile.restReason === 'LOSS_STREAK') {
    return `Thua ${profile.lossStreak} series · nghỉ`;
  }
  if (!profile.eligible) {
    return `Đủ ${profile.windowSize}/${profile.windowSize} · nghỉ`;
  }
  if (profile.guaranteed) {
    return `${profile.recentCount}/${profile.windowSize} · chắc chắn vào`;
  }
  return selectionMode === 'RECENT_WINDOW'
    ? `${profile.recentCount}/${profile.windowSize} trận · x${profile.weight.toFixed(2)}`
    : `${profile.recentCount}/${profile.windowSize} trận gần nhất`;
};

const selectionBalanceTitle = (profile: PlayerSelectionProfile): string => {
  if (profile.balanceObservedRooms === null || profile.balanceCount === null) {
    return `Hệ số gốc ×${profile.baseWeight.toFixed(2)}. Chưa xác định được ngày tạo tài khoản nên giữ hệ số gốc.`;
  }
  if (profile.balanceObservedRooms === 0) {
    return `Hệ số gốc ×${profile.baseWeight.toFixed(2)}. Chưa có trận nào sau ngày tạo tài khoản nên giữ hệ số gốc.`;
  }
  const base = `Gốc ×${profile.baseWeight.toFixed(2)} · ${profile.balanceCount}/${profile.balanceObservedRooms} trận sau ngày tạo tài khoản`;
  if (profile.balanceMeanRate === null || profile.balanceExpectedCount === null) {
    return `${base} · hệ số cuối ×${profile.weight.toFixed(2)}`;
  }
  const meanRate = `${Math.round(profile.balanceMeanRate * 100)}%`;
  return profile.balanceMultiplier > 1
    ? `${base} · trung bình ${meanRate} · bù ×${profile.balanceMultiplier.toFixed(2)} → hệ số ×${profile.weight.toFixed(2)}`
    : `${base} · trung bình ${meanRate} · không cần bù → hệ số ×${profile.weight.toFixed(2)}`;
};

const selectionChipTitle = (
  profile: PlayerSelectionProfile,
  selectionMode: string
): string => {
  if (profile.restReason === 'LOSS_STREAK') {
    return `Thua cả ${profile.lossStreak} series gần nhất nên chắc chắn nghỉ lượt quay này (cấu hình admin). Vắng mặt hoặc hòa một series là đứt chuỗi.`;
  }
  if (!profile.eligible) {
    return `Đã vào Top ${profile.windowSize}/${profile.windowSize} trận gần nhất nên phải nghỉ một lượt (cấu hình admin)`;
  }
  if (profile.guaranteed) {
    return 'Chưa vào Top trận nào trong cửa sổ nên được ưu tiên cứng vào Top (cấu hình admin)';
  }
  return selectionMode === 'RECENT_WINDOW'
    ? selectionBalanceTitle(profile)
    : `Vào Top ${profile.recentCount}/${profile.windowSize} trận gần nhất. Chế độ quay đồng đều không dùng hệ số.`;
};

export const LobbyPlayersPanel: React.FC<Props> = ({
  room,
  isHost,
  myPlayerId,
  selectedParticipantIds,
  selectionPreview,
  onToggleParticipant,
  onSelectAllParticipants,
  onClearParticipants,
  onToggleSurePick,
}) => {
  const players = room.allPlayers;
  const config = room.config;

  const [sortMode, setSortMode] = useState<SortMode>('DEFAULT');

  const displayedPlayers = sortPlayers(players, sortMode);
  const selectionMode = config.playerSelectionMode ?? selectionPreview?.mode ?? 'UNIFORM';
  const profileById = new Map(
    (selectionPreview?.profiles ?? []).map((profile) => [profile.playerId, profile])
  );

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
      <div className="glass-panel bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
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

        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/40 px-3.5 py-2.5 text-xs text-slate-400">
          Chỉ người chơi đã đăng nhập và vào phòng bằng mã phòng mới có thể tham gia.
        </div>

        <LobbyIdlePlayersPanel roomCode={room.code} memberCount={players.length} />

        {players.length > 0 && (
          <div className="mt-4 p-3 glass-card bg-slate-950/40 border border-slate-800 rounded-xl space-y-2.5">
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
            const showSelection =
              !!selectionProfile &&
              (selectionMode === 'RECENT_WINDOW' || selectionProfile.restRequired);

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
                className={`m-1 p-3.5 glass-card bg-slate-950/80 border rounded-xl flex items-center justify-between transition-all animate-card-in ${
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
                      cosmetics={p.cosmetics}
                      className="h-10 w-10 rounded-full border border-slate-700"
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
                      <PlayerName
                        displayName={p.displayName}
                        cosmetics={p.cosmetics}
                        className="max-w-[130px] text-sm font-semibold text-white"
                      />
                      <PlayerTierBadge tier={room.tierByPlayerId?.[p.id]} compact />
                      {isThisHost && (
                        <span title="Chủ phòng" className="animate-crown-drop">
                          <Crown className="w-4 h-4 text-amber-400" />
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
                          title={selectionChipTitle(selectionProfile, selectionMode)}
                          className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                            !selectionProfile.eligible
                              ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                              : `border-emerald-500/30 bg-emerald-500/10 text-emerald-300 ${
                                  selectionProfile.guaranteed ? 'ring-1 ring-emerald-500/40' : ''
                                }`
                          }`}
                        >
                          {selectionChipText(selectionProfile, selectionMode)}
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

                <div className="flex items-center gap-2">
                  <RoomPlayerInfoButton player={p} />
                  {isHost && (
                    <>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!selectionProfile?.restRequired && !selectionProfile?.guaranteed) {
                            onToggleSurePick(p.id);
                          }
                        }}
                        disabled={Boolean(selectionProfile?.restRequired || selectionProfile?.guaranteed)}
                        className={`p-1.5 rounded-lg transition-all disabled:cursor-not-allowed disabled:opacity-30 ${
                          p.isSurePick
                            ? 'text-emerald-400 bg-emerald-500/20 ring-1 ring-emerald-500/40'
                            : 'text-slate-500 hover:text-emerald-400 hover:bg-emerald-500/10'
                        }`}
                        title={
                          selectionProfile?.restRequired
                            ? 'Người này đang phải nghỉ theo cân bằng lượt chơi'
                            : selectionProfile?.guaranteed
                              ? 'Đã chắc chắn vào theo cân bằng lượt chơi (0/N), không cần sure-pick'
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
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
