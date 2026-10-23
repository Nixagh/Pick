import React, { useRef, useState, useEffect } from "react";
import { useRoomStore } from "../store/useRoomStore";
import { notify } from "../store/useToastStore";
import { confirmAction } from "../store/useConfirmStore";
import { socket } from "../socket";
import {
  Users,
  UserPlus,
  Play,
  Settings,
  Trash2,
  Crown,
  Sparkles,
  Award,
  ChevronRight,
  Info,
  CheckSquare,
  Square,
  CircleCheck,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Disc,
} from "lucide-react";
import { CaptainSelectionMethod } from "@banpick/shared";
import { PlayerAvatar } from "./PlayerAvatar";
import { EditableName } from "./EditableName";
import { PlayerTierBadge } from "./PlayerTierBadge";

export const LobbyView: React.FC = () => {
  const { roomState, currentRole, myPlayerId, setRoomState } = useRoomStore();
  const [manualName, setManualName] = useState("");
  const [manualScore, setManualScore] = useState("15.0");
  const [patternCustomInput, setPatternCustomInput] = useState(
    roomState?.config.draftPattern?.join(", ") || "1, 2, 1, 1, 1",
  );
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editedPlayers, setEditedPlayers] = useState<Record<string, string>>({});
  const [bulkInput, setBulkInput] = useState("");
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<
    string[]
  >([]);
  const [sortMode, setSortMode] = useState<
    "DEFAULT" | "SCORE_DESC" | "SCORE_ASC"
  >("DEFAULT");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [teamNameDrafts, setTeamNameDrafts] = useState({
    team1Name: "",
    team2Name: "",
  });
  const lastServerTeamNamesRef = useRef<{
    team1Name: string;
    team2Name: string;
  } | null>(null);

  const lobbyParticipantIds = roomState?.lobbyParticipantIds;
  const allPlayers = roomState?.allPlayers;

  // Chỉ đồng bộ khi server thay đổi tên đội, tránh ghi đè lúc host đang gõ
  useEffect(() => {
    if (!roomState) return;
    const serverNames = {
      team1Name: roomState.config.team1Name ?? "",
      team2Name: roomState.config.team2Name ?? "",
    };
    const last = lastServerTeamNamesRef.current;
    if (
      last &&
      last.team1Name === serverNames.team1Name &&
      last.team2Name === serverNames.team2Name
    ) {
      return;
    }
    lastServerTeamNamesRef.current = serverNames;
    setTeamNameDrafts((prev) => ({
      team1Name:
        !last || last.team1Name !== serverNames.team1Name
          ? serverNames.team1Name
          : prev.team1Name,
      team2Name:
        !last || last.team2Name !== serverNames.team2Name
          ? serverNames.team2Name
          : prev.team2Name,
    }));
  }, [roomState]);

  // Đồng bộ người tham gia theo server, loại bỏ id của người đã rời phòng
  useEffect(() => {
    if (!allPlayers) return;
    const validIds = (lobbyParticipantIds ?? []).filter((id) =>
      allPlayers.some((player) => player.id === id),
    );
    setSelectedParticipantIds((prev) =>
      prev.length === validIds.length &&
      prev.every((id, index) => id === validIds[index])
        ? prev
        : validIds,
    );

    const hasStale = (lobbyParticipantIds ?? []).some(
      (id) => !allPlayers.some((player) => player.id === id),
    );
    if (currentRole === "HOST" && hasStale && roomState) {
      socket.emit("UPDATE_LOBBY_SELECTION", {
        roomCode: roomState.code,
        participantIds: validIds,
      });
    }
  }, [lobbyParticipantIds, allPlayers, currentRole, roomState]);

  if (!roomState) return null;

  const isHost = currentRole === "HOST";
  const players = roomState.allPlayers || [];
  const config = roomState.config;

  // Sorted players based on sortMode
  const displayedPlayers = [...players].sort((a, b) => {
    if (sortMode === "SCORE_DESC") return b.score - a.score;
    if (sortMode === "SCORE_ASC") return a.score - b.score;
    return 0; // DEFAULT: order in room.allPlayers
  });

  // If specific participants are selected, count them; otherwise all players participate
  const effectiveParticipants =
    selectedParticipantIds.length > 0
      ? players.filter((p) => selectedParticipantIds.includes(p.id))
      : players;

  const canStartSpin = effectiveParticipants.length >= config.numCaptains;

  const toggleParticipant = (playerId: string) => {
    setSelectedParticipantIds((prev) => {
      const currentList = prev.length === 0 ? players.map((p) => p.id) : prev;
      const newList = currentList.includes(playerId)
        ? currentList.filter((id) => id !== playerId)
        : [...currentList, playerId];
      socket.emit('UPDATE_LOBBY_SELECTION', { roomCode: roomState.code, participantIds: newList });
      return newList;
    });
  };

  const selectAllParticipants = () => {
    const all = players.map((p) => p.id);
    setSelectedParticipantIds(all);
    socket.emit('UPDATE_LOBBY_SELECTION', { roomCode: roomState.code, participantIds: all });
  };

  const clearAllParticipants = () => {
    setSelectedParticipantIds([]);
    socket.emit('UPDATE_LOBBY_SELECTION', { roomCode: roomState.code, participantIds: [] });
  };

  const handleAddManualPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim() || isSubmitting) return;

    setIsSubmitting(true);
    socket.emit(
      "ADD_MANUAL_PLAYER",
      {
        roomCode: roomState.code,
        displayName: manualName.trim(),
        score: parseFloat(manualScore) || 15,
      },
      (res) => {
        setIsSubmitting(false);
        if (res?.success) {
          setManualName("");
          setManualScore("15.0");
        } else if (res?.error) {
          notify.error(res.error);
        }
      },
    );
  };

  const handleAddManualPlayersBulk = () => {
    if (!bulkInput.trim() || isSubmitting) return;

    setIsSubmitting(true);
    socket.emit(
      "ADD_MANUAL_PLAYERS_BULK",
      {
        roomCode: roomState.code,
        input: bulkInput,
      },
      (res) => {
        setIsSubmitting(false);
        if (res?.success) {
          setBulkInput("");
          notify.success(`Đã thêm ${res.addedCount || 0} người chơi thành công!`);
        } else if (res?.error) {
          notify.error(res.error);
        }
      },
    );
  };

  const handleApplyCustomPattern = () => {
    try {
      const parts = patternCustomInput
        .split(",")
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => !isNaN(n) && n > 0);
      if (parts.length === 0) {
        notify.warning("Vui lòng nhập danh sách số hợp lệ (ví dụ: 1, 2, 1, 1, 1)");
        return;
      }
      handleUpdateConfig("draftPattern", parts);
    } catch {
      notify.warning("Định dạng mảng không hợp lệ");
    }
  };

  const handleRemovePlayer = async (playerId: string) => {
    const confirmed = await confirmAction({
      title: 'Xóa người chơi',
      message: 'Bạn có chắc muốn xóa người chơi này khỏi phòng?',
      confirmLabel: 'Xóa',
      tone: 'danger',
    });
    if (!confirmed) return;
    socket.emit("REMOVE_PLAYER", {
      roomCode: roomState.code,
      playerId,
    });
  };

  const handleUpdateConfig = (key: string, value: any) => {
    socket.emit("UPDATE_CONFIG", {
      roomCode: roomState.code,
      config: { [key]: value },
    });
  };

  const commitTeamName = (key: "team1Name" | "team2Name", raw: string) => {
    const value = raw.trim().slice(0, 30);
    setTeamNameDrafts((prev) =>
      prev[key] === value ? prev : { ...prev, [key]: value },
    );
    if (value !== (config[key] ?? "")) {
      handleUpdateConfig(key, value);
    }
  };

  const handleToggleSurePick = (playerId: string) => {
    // Find player and toggle surePick status
    const player = roomState.allPlayers.find((p) => p.id === playerId);
    if (player) {
      const newSurePick = !player.isSurePick;
      
      // Update local state first for immediate feedback
      if (roomState) {
        const updatedRoom = { ...roomState };
        const playerIndex = updatedRoom.allPlayers.findIndex((p) => p.id === playerId);
        if (playerIndex !== -1) {
          updatedRoom.allPlayers[playerIndex].isSurePick = newSurePick;
          setRoomState(updatedRoom);
        }
      }
      
      socket.emit("UPDATE_PLAYER_PROFILE", {
        roomCode: roomState.code,
        playerId,
        surePick: newSurePick,
      });
    }
  };

  const handleNameChange = (playerId: string, newName: string) => {
    // Update local state first
    if (roomState) {
      const updatedRoom = { ...roomState };
      const playerIndex = updatedRoom.allPlayers.findIndex((p) => p.id === playerId);
      if (playerIndex !== -1) {
        updatedRoom.allPlayers[playerIndex].displayName = newName;
        setRoomState(updatedRoom);
      }
    }
    
    // Update on server
    socket.emit("UPDATE_PLAYER_PROFILE", {
      roomCode: roomState.code,
      playerId,
      displayName: newName,
    });
  };

  const handleStartSpin = () => {
    if (!canStartSpin) return;
    const participantIds =
      selectedParticipantIds.length > 0
        ? effectiveParticipants.map((player) => player.id)
        : undefined;
    socket.emit("START_SPIN", { roomCode: roomState.code, participantIds });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Left: Players List & Add Manual (7 cols) */}
      <div className="lg:col-span-7 space-y-6">
        {/* Header card */}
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
                  Hiện có{" "}
                  <span className="font-semibold text-brand-400">
                    {players.length}
                  </span>{" "}
                  người (Tối đa {config.maxPlayers} người cho vòng Ban/Pick)
                </p>
              </div>
            </div>
            {isHost && (
              <span className="text-xs bg-amber-500/10 text-amber-300 border border-amber-500/30 px-3 py-1 rounded-full font-medium">
                Bạn là Host
              </span>
            )}
          </div>

          {/* Quick Add Manual Player (Only for Host) */}
          {isHost && (
            <form
              onSubmit={handleAddManualPlayer}
              className="mt-4 p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                <UserPlus className="w-4 h-4 text-brand-400" />
                <span>
                  Thêm người chơi thủ công (dành cho người chưa vào web)
                </span>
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

          {/* Bulk Import Form (Only for Host) */}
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
                  onClick={() => setBulkInput("")}
                  className="text-xs text-slate-500 hover:text-rose-400 transition-colors"
                >
                  Clear
                </button>
              </div>
              <div className="text-[10px] text-slate-500 mb-1.5">
                <p>
                  Mỗi dòng:{" "}
                  <code className="text-purple-300 font-mono">tên điểm</code>
                </p>
                <p>
                  Ví dụ:{" "}
                  <code className="text-slate-400 font-mono">
                    Hoàng Bách 1200
                  </code>
                  ,{" "}
                  <code className="text-slate-400 font-mono">
                    Nguyễn A 1050
                  </code>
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

          {/* Participant Selection Controls & Sorting for Host */}
          {players.length > 0 && (
            <div className="mt-4 p-3 bg-slate-950/40 border border-slate-800 rounded-xl space-y-2.5">
              {/* Row 1: Participant selection (Host only) */}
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
                      onClick={selectAllParticipants}
                      className="px-2.5 py-1 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg transition-colors border border-slate-700"
                    >
                      Chọn tất cả
                    </button>
                    <button
                      type="button"
                      onClick={clearAllParticipants}
                      className="px-2.5 py-1 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 rounded-lg transition-colors border border-slate-700"
                    >
                      Mặc định (Tất cả)
                    </button>
                  </div>
                </div>
              )}

              {/* Row 2: Sort order controls */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
                  <ArrowUpDown className="w-3.5 h-3.5 text-brand-400" />
                  <span>Sắp xếp:</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSortMode("DEFAULT")}
                    className={`px-2 py-1 text-xs rounded-lg font-semibold transition-all ${
                      sortMode === "DEFAULT"
                        ? "bg-brand-500/20 text-brand-300 border border-brand-500/30"
                        : "bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800"
                    }`}
                  >
                    Thứ tự vào phòng
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortMode("SCORE_DESC")}
                    className={`px-2 py-1 text-xs rounded-lg font-semibold flex items-center gap-1 transition-all ${
                      sortMode === "SCORE_DESC"
                        ? "bg-brand-500/20 text-brand-300 border border-brand-500/30"
                        : "bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800"
                    }`}
                  >
                    <ArrowDown className="w-3 h-3" /> Điểm cao → thấp
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortMode("SCORE_ASC")}
                    className={`px-2 py-1 text-xs rounded-lg font-semibold flex items-center gap-1 transition-all ${
                      sortMode === "SCORE_ASC"
                        ? "bg-brand-500/20 text-brand-300 border border-brand-500/30"
                        : "bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800"
                    }`}
                  >
                    <ArrowUp className="w-3 h-3" /> Điểm thấp → cao
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Player Grid */}
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto pr-1">
            {displayedPlayers.map((p, idx) => {
              const isThisHost = p.id === roomState.hostId;
              const isSelected = isHost
                ? (selectedParticipantIds.length === 0 || selectedParticipantIds.includes(p.id))
                : (!roomState.lobbyParticipantIds || roomState.lobbyParticipantIds.length === 0 || roomState.lobbyParticipantIds.includes(p.id));

              return (
                <div
                  key={p.id}
                  role={isHost ? "button" : undefined}
                  tabIndex={isHost ? 0 : undefined}
                  aria-pressed={isHost ? isSelected : undefined}
                  onClick={() => isHost && toggleParticipant(p.id)}
                  onKeyDown={(e) => {
                    if (!isHost || e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleParticipant(p.id);
                    }
                  }}
                  className={`m-1 p-3.5 bg-slate-950/80 border rounded-xl flex items-center justify-between transition-all ${
                    isHost ? "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50" : ""
                  } ${
                    isSelected
                      ? "border-slate-800/80 hover:border-brand-500/50"
                      : "border-slate-900 opacity-50 bg-slate-950/40"
                  } ${
                    p.id === myPlayerId
                      ? "bg-purple-950/60 border border-emerald-400 shadow-md shadow-purple-500/20 rounded-xl p-3"
                      : ""
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {/* Checkbox for Host */}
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
                        <span className="absolute -top-2 -right-2 bg-emerald-500 text-white text-[8px] font-bold px-1.5 py-0.5 rounded-full border-2 border-slate-900 shadow-sm">
                          ✅
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <EditableName
                          initialName={p.displayName}
                          playerId={p.id}
                          isHost={isHost}
                          onNameChange={(newName) => handleNameChange(p.id, newName)}
                        />
                        <PlayerTierBadge 
                          score={p.score} 
                          displayName={p.displayName}
                          allPlayers={displayedPlayers.map(player => ({ score: player.score, displayName: player.displayName }))}
                        />
                        {isThisHost && (
                          <span title="Chủ phòng">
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
                          Điểm:{" "}
                          <strong className="text-brand-300 font-mono">
                            {p.score}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {isHost && (
                    <div className="flex items-center gap-2">
                      {/* Sure Pick Toggle */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleSurePick(p.id);
                        }}
                        className={`p-1.5 rounded-lg transition-all ${
                          p.isSurePick
                            ? "text-emerald-400 bg-emerald-500/20 ring-1 ring-emerald-500/40"
                            : "text-slate-500 hover:text-emerald-400 hover:bg-emerald-500/10"
                        }`}
                        title={p.isSurePick ? "Hủy chọn chắc chắn vào Top" : "Chọn chắc chắn vào Top"}
                      >
                        <CircleCheck className={`w-4 h-4 ${p.isSurePick ? 'fill-emerald-500/20' : ''}`} />
                      </button>

                      {/* Remove Player Button (Host cannot remove self) */}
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

      {/* Right: Room Config & Actions (5 cols) */}
      <div className="lg:col-span-5 space-y-6">
        {/* Settings Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white text-lg">
                Cấu hình Vòng đấu
              </h3>
              <p className="text-xs text-slate-400">
                Tùy chỉnh thể thức và quy tắc chia đội
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {/* Max Players */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Số người lấy vào vòng Draft (Top N)
              </label>
              <select
                disabled={!isHost}
                value={config.maxPlayers}
                onChange={(e) =>
                  handleUpdateConfig("maxPlayers", parseInt(e.target.value, 10))
                }
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500 disabled:opacity-60"
              >
                <option value={4}>4 người chơi (2 vs 2)</option>
                <option value={6}>6 người chơi (3 vs 3)</option>
                <option value={8}>8 người chơi (4 vs 4) - Chuẩn</option>
                <option value={10}>10 người chơi (5 vs 5)</option>
              </select>
            </div>

            {/* Captain Selection Mode */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Hình thức chọn Đội trưởng (Captains)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    handleUpdateConfig("captainSelectionMethod", "HOST_SELECT")
                  }
                  className={`p-3 rounded-xl border text-left transition-all ${
                    config.captainSelectionMethod === "HOST_SELECT"
                      ? "bg-brand-500/10 border-brand-500 text-white shadow-lg shadow-brand-500/10"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  } ${!isHost && "opacity-70 cursor-not-allowed"}`}
                >
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-amber-400" /> Host chỉ
                    định
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Host tự tay bấm chọn ai làm Captain
                  </p>
                </button>

                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    handleUpdateConfig("captainSelectionMethod", "RANDOM")
                  }
                  className={`p-3 rounded-xl border text-left transition-all ${
                    config.captainSelectionMethod === "RANDOM"
                      ? "bg-brand-500/10 border-brand-500 text-white shadow-lg shadow-brand-500/10"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  } ${!isHost && "opacity-70 cursor-not-allowed"}`}
                >
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-purple-400" /> Ngẫu
                    nhiên
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Hệ thống quay ngẫu nhiên 2 Captain
                  </p>
                </button>

                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    handleUpdateConfig("captainSelectionMethod", "RANDOM_SAME_TIER")
                  }
                  className={`p-3 rounded-xl border text-left transition-all ${
                    config.captainSelectionMethod === "RANDOM_SAME_TIER"
                      ? "bg-emerald-500/10 border-emerald-500 text-white shadow-lg shadow-emerald-500/10"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  } ${!isHost && "opacity-70 cursor-not-allowed"}`}
                >
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" /> Ngẫu nhiên (Cùng Tier)
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    2 Captain cùng Tier (cùng mức điểm)
                  </p>
                </button>
              </div>
            </div>

            {/* Manual Captain Configuration - Hidden for now */}
            {/* <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Cho phép thủ công làm Đội trưởng</span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  config.allowManualCaptain 
                    ? 'bg-emerald-500/20 text-emerald-400' 
                    : 'bg-slate-700 text-slate-400'
                }`}>
                  {config.allowManualCaptain ? 'BẬT' : 'TẮT'}
                </span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => handleUpdateConfig("allowManualCaptain", false)}
                  className={`flex-1 py-2 px-3 rounded-xl border text-left transition-all ${
                    !config.allowManualCaptain
                      ? "bg-brand-500/10 border-brand-500 text-white shadow-lg shadow-brand-500/10"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  } ${!isHost && "opacity-70 cursor-not-allowed"}`}
                >
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <CheckSquare className="w-3.5 h-3.5 text-slate-500" />
                    Chỉ chọn từ top spin
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Chỉ những người trong danh sách quay mới có thể làm captain
                  </p>
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => handleUpdateConfig("allowManualCaptain", true)}
                  className={`flex-1 py-2 px-3 rounded-xl border text-left transition-all ${
                    config.allowManualCaptain
                      ? "bg-emerald-500/10 border-emerald-500 text-white shadow-lg shadow-emerald-500/10"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  } ${!isHost && "opacity-70 cursor-not-allowed"}`}
                >
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Square className="w-3.5 h-3.5 text-emerald-400" />
                    Tất cả người chơi
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Bất kỳ ai trong phòng đều có thể làm captain
                  </p>
                </button>
              </div>
            </div> */}

            {/* Turn Timeout */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Thời gian đếm ngược mỗi lượt Pick (giây)
              </label>
              <select
                disabled={!isHost}
                value={config.turnTimeout}
                onChange={(e) =>
                  handleUpdateConfig(
                    "turnTimeout",
                    parseInt(e.target.value, 10),
                  )
                }
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500 disabled:opacity-60"
              >
                <option value={0}>∞ Không giới hạn thời gian (Vô tận)</option>
                <option value={15}>15 giây (Nhanh)</option>
                <option value={30}>30 giây (Chuẩn)</option>
                <option value={45}>45 giây (Thư thả)</option>
                <option value={60}>60 giây (Chiến thuật)</option>
              </select>
            </div>

            {/* Spin Mode V2 Selection */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Chế độ quay người vào Top (Spin Mode)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => handleUpdateConfig("spinMode", "TRADITIONAL")}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    (config.spinMode || "TRADITIONAL") === "TRADITIONAL"
                      ? "bg-purple-500/15 border-purple-500 text-white shadow-lg shadow-purple-500/10 ring-1 ring-purple-500/40"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  } ${!isHost && "opacity-70 cursor-not-allowed"}`}
                >
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-purple-400" /> Truyền Thống
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Quay ngẫu nhiên nhanh, không có hiệu ứng hoạt hình
                  </p>
                </button>

                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => handleUpdateConfig("spinMode", "NEW_V2")}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    config.spinMode === "NEW_V2"
                      ? "bg-emerald-500/15 border-emerald-500 text-white shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-500/40"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  } ${!isHost && "opacity-70 cursor-not-allowed"}`}
                >
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Disc className="w-3.5 h-3.5 text-emerald-400" /> UFO & Events V2
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Công viên 2.5D, UFO, Sấm Sét, Lốc Xoáy, Cảnh Sát, Nhấp nhả
                  </p>
                </button>
              </div>

              {/* Theme selector when SpinMode is NEW_V2 */}
              {config.spinMode === "NEW_V2" && (
                <div className="mt-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-300">Giao diện (Theme):</span>
                  <div className="flex items-center gap-1.5">
                    {(["DAY", "NIGHT", "GLOOMY"] as const).map((thm) => (
                      <button
                        key={thm}
                        type="button"
                        disabled={!isHost}
                        onClick={() => handleUpdateConfig("spinTheme", thm)}
                        className={`px-2.5 py-1 text-xs rounded-lg font-bold border transition-all ${
                          (config.spinTheme || "GLOOMY") === thm
                            ? "bg-brand-500/20 border-brand-500 text-brand-300"
                            : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
                        }`}
                      >
                        {thm === "DAY" ? "☀️ Ngày" : thm === "NIGHT" ? "🌙 Đêm" : "⛈️ Âm U"}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Team Names Configuration */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Cấu hình Tên 2 Đội
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <input
                    disabled={!isHost}
                    type="text"
                    placeholder="Tên Đội 1 (Xanh)"
                    value={teamNameDrafts.team1Name}
                    maxLength={30}
                    onChange={(e) =>
                      setTeamNameDrafts((prev) => ({
                        ...prev,
                        team1Name: e.target.value,
                      }))
                    }
                    onBlur={(e) => commitTeamName("team1Name", e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    className="w-full px-3 py-2 bg-slate-950 border border-blue-500/40 rounded-xl text-xs text-blue-300 focus:outline-none focus:border-blue-400 disabled:opacity-60 font-semibold"
                  />
                </div>
                <div>
                  <input
                    disabled={!isHost}
                    type="text"
                    placeholder="Tên Đội 2 (Đỏ)"
                    value={teamNameDrafts.team2Name}
                    maxLength={30}
                    onChange={(e) =>
                      setTeamNameDrafts((prev) => ({
                        ...prev,
                        team2Name: e.target.value,
                      }))
                    }
                    onBlur={(e) => commitTeamName("team2Name", e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    className="w-full px-3 py-2 bg-slate-950 border border-rose-500/40 rounded-xl text-xs text-rose-300 focus:outline-none focus:border-rose-400 disabled:opacity-60 font-semibold"
                  />
                </div>
              </div>
            </div>

            {/* First Pick Captain Option */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Đội trưởng nào được quyền Pick trước
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => handleUpdateConfig("firstPickCaptainIndex", 0)}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    (config.firstPickCaptainIndex || 0) === 0
                      ? "bg-blue-500/15 border-blue-500 text-white shadow-lg shadow-blue-500/10 ring-1 ring-blue-500/40"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  } ${!isHost && "opacity-70 cursor-not-allowed"}`}
                >
                  <span className="text-xs font-bold text-blue-400 block">
                    🔵 {config.team1Name || "Đội 1"}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Pick trước lượt đầu
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => handleUpdateConfig("firstPickCaptainIndex", 1)}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    config.firstPickCaptainIndex === 1
                      ? "bg-rose-500/15 border-rose-500 text-white shadow-lg shadow-rose-500/10 ring-1 ring-rose-500/40"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  } ${!isHost && "opacity-70 cursor-not-allowed"}`}
                >
                  <span className="text-xs font-bold text-rose-400 block">
                    🔴 {config.team2Name || "Đội 2"}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Pick trước lượt đầu
                  </span>
                </button>
              </div>
            </div>

            {/* Draft Pattern Customization */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Quy tắc Snake Draft</span>
                <span className="text-[11px] font-mono text-brand-400 font-bold">
                  [{config.draftPattern?.join(", ")}]
                </span>
              </label>
              <div className="grid grid-cols-3 gap-1.5 mb-2">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    handleUpdateConfig("draftPattern", [1, 2, 1, 1, 1])
                  }
                  className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border transition-all ${
                    config.draftPattern?.join(",") === "1,2,1,1,1"
                      ? "bg-brand-500/20 border-brand-500 text-brand-300"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  1-2-1-1-1 (Chuẩn)
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    handleUpdateConfig("draftPattern", [1, 2, 2, 1])
                  }
                  className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border transition-all ${
                    config.draftPattern?.join(",") === "1,2,2,1"
                      ? "bg-brand-500/20 border-brand-500 text-brand-300"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  1-2-2-1 (Rút gọn)
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    handleUpdateConfig("draftPattern", [1, 1, 1, 1, 1, 1])
                  }
                  className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border transition-all ${
                    config.draftPattern?.join(",") === "1,1,1,1,1,1"
                      ? "bg-brand-500/20 border-brand-500 text-brand-300"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  1-1-1-1-1-1 (1v1)
                </button>
              </div>

              {isHost && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Tùy chỉnh: 1, 2, 1, 1, 1..."
                    value={patternCustomInput}
                    onChange={(e) => setPatternCustomInput(e.target.value)}
                    className="flex-1 px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCustomPattern}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold transition-colors"
                  >
                    Lưu
                  </button>
                </div>
              )}
            </div>

            {/* Action Button: Start Spin */}
            <div className="pt-2">
              {isHost ? (
                <button
                  onClick={handleStartSpin}
                  disabled={!canStartSpin}
                  className="w-full py-3.5 px-6 bg-gradient-to-r from-brand-500 to-emerald-400 hover:from-brand-600 hover:to-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold rounded-xl shadow-lg shadow-brand-500/25 transition-all flex items-center justify-center gap-2 group"
                >
                  <Play className="w-5 h-5 fill-slate-950 group-hover:scale-110 transition-transform" />
                  <span>
                    Bắt đầu Quay Danh Sách{" "}
                    <span className="font-mono text-xs opacity-80">
                      ({effectiveParticipants.length} người)
                    </span>
                  </span>
                  <ChevronRight className="w-5 h-5" />
                </button>
              ) : (
                <div className="text-center py-4 px-3 bg-slate-950/50 border border-slate-800 rounded-xl text-sm text-slate-400">
                  ⏳ Đang chờ Host bắt đầu quay danh sách...
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
