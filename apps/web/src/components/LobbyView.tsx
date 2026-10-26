import React, { useEffect, useRef, useState } from "react";
import { useRoomStore } from "../store/useRoomStore";
import { socket } from "../socket";
import { Player, PlayerSelectionPreview } from "@banpick/shared";
import { LobbyPlayersPanel } from "./lobby/LobbyPlayersPanel";
import { LobbyConfigPanel } from "./lobby/LobbyConfigPanel";
import { playSfx } from "../lib/sfx";

export const LobbyView: React.FC = () => {
  const { roomState, currentRole, myPlayerId, setRoomState } = useRoomStore();
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<
    string[]
  >([]);
  const [selectionPreview, setSelectionPreview] =
    useState<PlayerSelectionPreview | null>(null);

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

  useEffect(() => {
    if (!roomState || roomState.status !== "WAITING" || selectionMode !== "RECENT_WINDOW") {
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
  const eligibleParticipants =
    selectionMode === "RECENT_WINDOW" && selectionPreview
      ? effectiveParticipants.filter(
          (player) => profileById.get(player.id)?.eligible ?? true,
        )
      : effectiveParticipants;
  const canStartSpin = eligibleParticipants.length >= config.numCaptains;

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

  const handleUpdateConfig = (key: string, value: any) => {
    playSfx("ui.click");
    socket.emit("UPDATE_CONFIG", {
      roomCode: room.code,
      config: { [key]: value },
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

  const handleNameChange = (playerId: string, newName: string) => {
    patchLocalPlayer(playerId, { displayName: newName });
    socket.emit("UPDATE_PLAYER_PROFILE", {
      roomCode: room.code,
      playerId,
      displayName: newName,
    });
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
        onNameChange={handleNameChange}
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
  );
};
