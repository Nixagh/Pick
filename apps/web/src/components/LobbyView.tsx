import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRoomStore } from "../store/useRoomStore";
import { socket } from "../socket";
import { Player, PlayerSelectionPreview } from "@banpick/shared";
import { LobbyPlayersPanel } from "./lobby/LobbyPlayersPanel";
import { LobbyConfigPanel } from "./lobby/LobbyConfigPanel";
import { playSfx } from "../lib/sfx";
import { Eye, EyeOff } from "lucide-react";

const UI_HIDDEN_KEY = "banpick.lobby.hideUi";

export const LobbyView: React.FC = () => {
  const { roomState, currentRole, myPlayerId, setRoomState } = useRoomStore();
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<
    string[]
  >([]);
  const [selectionPreview, setSelectionPreview] =
    useState<PlayerSelectionPreview | null>(null);
  // Ẩn/hiện toàn bộ panel Lobby — lưu theo trình duyệt nên mỗi người tự chọn riêng.
  const [uiHidden, setUiHidden] = useState(() => {
    try {
      return window.localStorage.getItem(UI_HIDDEN_KEY) === "1";
    } catch {
      return false;
    }
  });

  const toggleUiHidden = () => {
    const next = !uiHidden;
    setUiHidden(next);
    try {
      window.localStorage.setItem(UI_HIDDEN_KEY, next ? "1" : "0");
    } catch {}
    playSfx("ui.click");
  };

  const lobbyParticipantIds = roomState?.lobbyParticipantIds;
  const allPlayers = roomState?.allPlayers;
  const playerIdsKey = (allPlayers ?? []).map((player) => player.id).join("|");
  const joinedPlayerIdsRef = useRef<Set<string> | null>(null);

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

  useEffect(() => {
    if (!allPlayers) return;
    const currentIds = new Set(allPlayers.map((player) => player.id));
    const previousIds = joinedPlayerIdsRef.current;
    joinedPlayerIdsRef.current = currentIds;
    if (!previousIds) return;

    let hasNewPlayer = false;
    currentIds.forEach((id) => {
      if (!previousIds.has(id)) hasNewPlayer = true;
    });
    if (hasNewPlayer) playSfx("lobby.join");
  }, [playerIdsKey]);

  const selectionMode = roomState?.config.playerSelectionMode ?? "UNIFORM";
  const selectionConfigKey = roomState
    ? [
        roomState.code,
        roomState.status,
        selectionMode,
        roomState.config.playerSelectionWindowSize ?? 5,
        roomState.config.playerSelectionFullWindowPolicy ?? "ALLOW",
        (lobbyParticipantIds ?? []).join("|"),
        playerIdsKey,
      ].join("|")
    : "";

  // Nghỉ cửa sổ và nghỉ thua liên tục áp dụng cho cả UNIFORM nên luôn cần preview khi còn chờ.
  useEffect(() => {
    if (!roomState || roomState.status !== "WAITING") {
      setSelectionPreview(null);
      return;
    }

    let cancelled = false;
    const request = window.setTimeout(() => {
      socket.emit("GET_PLAYER_SELECTION_PREVIEW", { roomCode: roomState.code }, (res) => {
        if (cancelled) return;
        if (res?.preview) setSelectionPreview(res.preview);
        else setSelectionPreview(null);
      });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(request);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionConfigKey]);

  if (!roomState) return null;

  const isHost = currentRole === "HOST";
  const config = roomState.config;
  const room = roomState;

  // If specific participants are selected, count them; otherwise all players participate
  const effectiveParticipants =
    selectedParticipantIds.length > 0
      ? room.allPlayers.filter((p) => selectedParticipantIds.includes(p.id))
      : room.allPlayers;

  const profileById = new Map(
    (selectionPreview?.profiles ?? []).map((profile) => [profile.playerId, profile]),
  );
  const eligibleParticipants = selectionPreview
    ? effectiveParticipants.filter(
        (player) => profileById.get(player.id)?.eligible ?? true,
      )
    : effectiveParticipants;
  const requiredPlayers = config.teamFormat ? 8 : config.numCaptains;
  const canStartSpin = eligibleParticipants.length >= requiredPlayers;

  const emitSelection = (participantIds: string[]) =>
    socket.emit("UPDATE_LOBBY_SELECTION", {
      roomCode: room.code,
      participantIds,
    });

  const toggleParticipant = (playerId: string) => {
    playSfx("ui.click");
    setSelectedParticipantIds((prev) => {
      const currentList =
        prev.length === 0 ? room.allPlayers.map((p) => p.id) : prev;
      const newList = currentList.includes(playerId)
        ? currentList.filter((id) => id !== playerId)
        : [...currentList, playerId];
      emitSelection(newList);
      return newList;
    });
  };

  const selectAllParticipants = () => {
    playSfx("ui.click");
    setSelectedParticipantIds(room.allPlayers.map((p) => p.id));
    emitSelection(room.allPlayers.map((p) => p.id));
  };

  const clearAllParticipants = () => {
    playSfx("ui.click");
    setSelectedParticipantIds([]);
    emitSelection([]);
  };

  const handleUpdateConfig = (
    key: string,
    value: any,
    options?: { resetAssignment?: boolean },
  ) => {
    playSfx("ui.click");
    socket.emit("UPDATE_CONFIG", {
      roomCode: room.code,
      config: {
        [key]: value,
        ...(options?.resetAssignment ? { teamAssignmentMode: "CAPTAIN_DRAFT" } : {}),
      },
    });
  };

  // Cập nhật cục bộ trước để có phản hồi tức thì, server sẽ phát lại trạng thái chuẩn
  const patchLocalPlayer = (playerId: string, patch: Partial<Player>) => {
    const playerIndex = room.allPlayers.findIndex((p) => p.id === playerId);
    if (playerIndex === -1) return;
    const updatedPlayers = [...room.allPlayers];
    updatedPlayers[playerIndex] = { ...updatedPlayers[playerIndex], ...patch };
    setRoomState({ ...room, allPlayers: updatedPlayers });
  };

  const handleToggleSurePick = (playerId: string) => {
    const player = room.allPlayers.find((p) => p.id === playerId);
    if (!player) return;
    const newSurePick = !player.isSurePick;
    playSfx(newSurePick ? "lobby.surePick" : "ui.click");
    patchLocalPlayer(playerId, { isSurePick: newSurePick });
    socket.emit("UPDATE_PLAYER_PROFILE", {
      roomCode: room.code,
      playerId,
      surePick: newSurePick,
    });
  };

  const handleStartSpin = () => {
    if (!canStartSpin) return;
    playSfx("ui.click");
    socket.emit("START_SPIN", {
      roomCode: room.code,
      participantIds:
        selectedParticipantIds.length > 0
          ? effectiveParticipants.map((player) => player.id)
          : undefined,
    });
  };

  return (
    <>
      {createPortal(
        <button
          type="button"
          onClick={toggleUiHidden}
          aria-pressed={uiHidden}
          aria-label={uiHidden ? "Hiện giao diện" : "Ẩn giao diện để ngắm poster"}
          title={uiHidden ? "Hiện giao diện" : "Ẩn giao diện để ngắm poster"}
          className="glass-chrome fixed bottom-6 left-6 z-40 flex h-11 w-11 items-center justify-center rounded-full border border-slate-700 bg-slate-900/90 text-slate-200 shadow-lg backdrop-blur transition-colors hover:bg-slate-800 hover:text-white"
        >
          {uiHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
        </button>,
        document.body
      )}
    {!uiHidden && (
    <div className="max-w-7xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
      <LobbyPlayersPanel
        room={room}
        isHost={isHost}
        myPlayerId={myPlayerId}
        selectedParticipantIds={selectedParticipantIds}
        selectionPreview={selectionPreview}
        onToggleParticipant={toggleParticipant}
        onSelectAllParticipants={selectAllParticipants}
        onClearParticipants={clearAllParticipants}
        onToggleSurePick={handleToggleSurePick}
      />
      <LobbyConfigPanel
        room={room}
        isHost={isHost}
        participantCount={effectiveParticipants.length}
        eligibleParticipantCount={eligibleParticipants.length}
        canStartSpin={canStartSpin}
        selectionPreview={selectionPreview}
        onUpdateConfig={handleUpdateConfig}
        onStartSpin={handleStartSpin}
      />
    </div>
    )}
      {uiHidden && <span data-lobby-focus hidden />}
    </>
  );
};
