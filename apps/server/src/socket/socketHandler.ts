import { Server, Socket } from 'socket.io';
import { ClientToServerEvents, ServerToClientEvents } from '@banpick/shared';
import { RoomService } from '../services/roomService';
import { RoomStore } from '../store/roomStore';

export function setupSocketHandlers(io: Server<ClientToServerEvents, ServerToClientEvents>) {
  const roomService = new RoomService();
  const roomStore = RoomStore.getInstance();

  const handleTimeout = (roomCode: string) => {
    try {
      const result = roomService.autoPick(roomCode, handleTimeout);
      if (result.pickedPlayer) {
        io.to(roomCode).emit('PICK_SUCCESS', {
          captainId: result.room.draftState?.currentTurnCaptainId || '',
          pickedPlayer: result.pickedPlayer,
          isAutoPick: true,
        });
      }

      if (result.isComplete && result.room.matchSummary) {
        io.to(roomCode).emit('DRAFT_COMPLETE', { summary: result.room.matchSummary });
      } else if (result.room.draftState) {
        const currentCaptain = result.room.captains[result.room.draftState.currentCaptainIndex];
        io.to(roomCode).emit('TURN_STARTED', {
          captainId: result.room.draftState.currentTurnCaptainId,
          teamIndex: currentCaptain.teamIndex,
          picksLeft: result.room.draftState.picksRemainingInStep,
          deadlineMs: result.room.draftState.turnDeadlineMs,
        });
      }

      io.to(roomCode).emit('ROOM_STATE_UPDATE', { state: result.room });
    } catch (err: any) {
      console.error(`Auto-pick error for room ${roomCode}:`, err.message);
    }
  };

  io.on('connection', (socket: Socket<ClientToServerEvents, ServerToClientEvents>) => {
    console.log('[Socket] New client connected:', socket.id);
    
    // 1. JOIN_ROOM
    socket.on('JOIN_ROOM', ({ roomCode, displayName, score, userId, avatarUrl }, callback) => {
      console.log('[Socket] JOIN_ROOM received:', { roomCode, displayName, score, userId });
      try {
        const cleanCode = roomCode.toUpperCase().trim();
        const numericScore = typeof score === 'number' ? score : (score ? parseFloat(score as any) : undefined);
        const { room, player } = roomService.joinRoom(
          cleanCode,
          displayName,
          socket.id,
          Number.isFinite(numericScore) ? numericScore : undefined,
          userId,
          avatarUrl
        );

        socket.join(cleanCode);

        // Determine user role
        let role: 'HOST' | 'CAPTAIN' | 'PLAYER' = 'PLAYER';
        if (room.hostId === player.id) {
          role = 'HOST';
        } else if (player.isCaptain) {
          role = 'CAPTAIN';
        }

        console.log('[Socket] JOIN_ROOM success, emitting to client:', { code: cleanCode, playerId: player.id });
        socket.emit('ROOM_STATE_UPDATE', { state: room, role, playerId: player.id });
        // Broadcast updated room state to everyone else in the room
        socket.to(cleanCode).emit('ROOM_STATE_UPDATE', { state: room });

        if (callback) callback({ success: true, state: room, playerId: player.id });
      } catch (err: any) {
        console.error('[Socket] JOIN_ROOM error:', err.message);
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    socket.on('UPDATE_PLAYER_PROFILE', ({ roomCode, playerId, score, avatarUrl }, callback) => {
      try {
        const updatedRoom = roomService.updatePlayerProfile(roomCode, socket.id, playerId, {
          ...(score !== undefined ? { score } : {}),
          ...(avatarUrl !== undefined ? { avatarUrl } : {}),
        });
        io.to(updatedRoom.code.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    // 2. UPDATE_CONFIG
    socket.on('UPDATE_CONFIG', ({ roomCode, config }, callback) => {
      try {
        const socketEntry = roomStore.getSocketEntry(socket.id);
        const hostPlayerId = socketEntry?.playerId;
        // Or get from room
        const room = roomService.getRoom(roomCode);
        if (!room) throw new Error('Phòng không tồn tại');

        const updatedRoom = roomService.updateConfig(roomCode, hostPlayerId || room.hostId, config);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 3. ADD_MANUAL_PLAYER
    socket.on('ADD_MANUAL_PLAYER', ({ roomCode, displayName, score }, callback) => {
      try {
        const room = roomService.getRoom(roomCode);
        if (!room) throw new Error('Phòng không tồn tại');

        const { room: updatedRoom } = roomService.addManualPlayer(roomCode, room.hostId, displayName, score);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 3b. ADD_MANUAL_PLAYERS_BULK
    socket.on('ADD_MANUAL_PLAYERS_BULK', ({ roomCode, input }, callback) => {
      try {
        const room = roomService.getRoom(roomCode);
        if (!room) throw new Error('Phòng không tồn tại');

        const { room: updatedRoom, addedCount } = roomService.addManualPlayersBulk(roomCode, room.hostId, input);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        io.to(roomCode.toUpperCase()).emit('ERROR_NOTIFICATION', { 
          message: `Đã thêm ${addedCount} người chơi thành công!` 
        });
        if (callback) callback({ success: true, addedCount });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 4. REMOVE_PLAYER
    socket.on('REMOVE_PLAYER', ({ roomCode, playerId }, callback) => {
      try {
        const room = roomService.getRoom(roomCode);
        if (!room) throw new Error('Phòng không tồn tại');

        const updatedRoom = roomService.removePlayer(roomCode, room.hostId, playerId);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 5. START_SPIN
    socket.on('START_SPIN', ({ roomCode, participantIds }, callback) => {
      try {
        const room = roomService.getRoom(roomCode);
        if (!room) throw new Error('Phòng không tồn tại');

        const { room: spinningRoom, topPlayers } = roomService.startSpin(roomCode, room.hostId, participantIds);

        // Broadcast SPIN_STARTED with 3-second animation duration
        io.to(roomCode.toUpperCase()).emit('SPIN_STARTED', { durationMs: 3000 });
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: spinningRoom });

        // After 3 seconds, complete spin and broadcast result
        setTimeout(() => {
          const finalRoom = roomService.completeSpin(roomCode);
          io.to(roomCode.toUpperCase()).emit('SPIN_RESULT', {
            topPlayers,
            nextStep: finalRoom.config.captainSelectionMethod === 'HOST_SELECT' ? 'HOST_ASSIGN' : 'RANDOM_CAPTAINS',
          });

          if (finalRoom.captains.length > 0) {
            io.to(roomCode.toUpperCase()).emit('CAPTAINS_ASSIGNED', {
              captains: finalRoom.captains,
              draftReady: true,
            });
          }

          io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: finalRoom });
        }, 3000);

        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 6. SELECT_CAPTAINS (Realtime sync selection by Host for all viewers)
    socket.on('SELECT_CAPTAINS', ({ roomCode, captainPlayerIds }, callback) => {
      try {
        const room = roomService.getRoom(roomCode);
        if (!room) throw new Error('Phòng không tồn tại');

        const updatedRoom = roomService.setSelectedCaptains(roomCode, room.hostId, captainPlayerIds);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 6b. ASSIGN_CAPTAINS (Host confirms captains)
    socket.on('ASSIGN_CAPTAINS', ({ roomCode, captainPlayerIds }, callback) => {
      try {
        const room = roomService.getRoom(roomCode);
        if (!room) throw new Error('Phòng không tồn tại');

        const updatedRoom = roomService.assignCaptains(roomCode, room.hostId, captainPlayerIds);
        
        // Emit TEAM_COLORS_SET for frontend
        io.to(roomCode.toUpperCase()).emit('TEAM_COLORS_SET', {
          team1Color: updatedRoom.config.teamColors?.[0] || 'blue',
          team2Color: updatedRoom.config.teamColors?.[1] || 'red',
        });
        
        io.to(roomCode.toUpperCase()).emit('CAPTAINS_ASSIGNED', {
          captains: updatedRoom.captains,
          draftReady: true,
        });
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 6c. SWAP_CAPTAIN_TEAMS (Host swaps which team Captain 1 & 2 belong to)
    socket.on('SWAP_CAPTAIN_TEAMS', ({ roomCode }, callback) => {
      try {
        const room = roomService.getRoom(roomCode);
        if (!room) throw new Error('Phòng không tồn tại');

        const updatedRoom = roomService.swapCaptains(roomCode, room.hostId);
        io.to(roomCode.toUpperCase()).emit('CAPTAINS_ASSIGNED', {
          captains: updatedRoom.captains,
          draftReady: true,
        });
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 7. START_DRAFT
    socket.on('START_DRAFT', ({ roomCode, firstPickCaptainIndex }, callback) => {
      try {
        const room = roomService.getRoom(roomCode);
        if (!room) throw new Error('Phòng không tồn tại');

        const updatedRoom = roomService.startDraft(roomCode, room.hostId, handleTimeout, firstPickCaptainIndex);
        if (updatedRoom.draftState) {
          const currentCaptain = updatedRoom.captains[updatedRoom.draftState.currentCaptainIndex];
          io.to(roomCode.toUpperCase()).emit('TURN_STARTED', {
            captainId: updatedRoom.draftState.currentTurnCaptainId,
            teamIndex: currentCaptain.teamIndex,
            picksLeft: updatedRoom.draftState.picksRemainingInStep,
            deadlineMs: updatedRoom.draftState.turnDeadlineMs,
          });
        }
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 8. MAKE_PICK
    socket.on('MAKE_PICK', ({ roomCode, selectedPlayerId }, callback) => {
      try {
        const room = roomService.getRoom(roomCode);
        if (!room || !room.draftState) throw new Error('Phòng không trong giai đoạn Ban/Pick');

        const captainId = room.draftState.currentTurnCaptainId;
        const result = roomService.makePick(roomCode, captainId, selectedPlayerId, handleTimeout, false);

        io.to(roomCode.toUpperCase()).emit('PICK_SUCCESS', {
          captainId,
          pickedPlayer: result.pickedPlayer,
          isAutoPick: false,
        });

        // Emit PLAYER_PICKED for frontend animation
        io.to(roomCode.toUpperCase()).emit('PLAYER_PICKED', {
          pickedPlayerId: selectedPlayerId,
          teamIndex: result.pickedPlayer.teamId ? parseInt(result.pickedPlayer.teamId.split('_')[1]) : 0,
          teamColor: result.pickedPlayer.teamColor || 'gray',
        });

        if (result.isComplete && result.room.matchSummary) {
          io.to(roomCode.toUpperCase()).emit('DRAFT_COMPLETE', { summary: result.room.matchSummary });
        } else if (result.room.draftState) {
          const currentCaptain = result.room.captains[result.room.draftState.currentCaptainIndex];
          io.to(roomCode.toUpperCase()).emit('TURN_STARTED', {
            captainId: result.room.draftState.currentTurnCaptainId,
            teamIndex: currentCaptain.teamIndex,
            picksLeft: result.room.draftState.picksRemainingInStep,
            deadlineMs: result.room.draftState.turnDeadlineMs,
          });
        }

        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: result.room });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 9. RESET_ROOM
    socket.on('RESET_ROOM', ({ roomCode }, callback) => {
      try {
        const room = roomService.getRoom(roomCode);
        if (!room) throw new Error('Phòng không tồn tại');

        const updatedRoom = roomService.resetRoom(roomCode, room.hostId);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 10. LEAVE_ROOM
    socket.on('LEAVE_ROOM', ({ roomCode }, callback) => {
      try {
        const cleanCode = roomCode.toUpperCase().trim();
        const socketEntry = roomStore.unregisterSocket(socket.id);
        if (socketEntry) {
          const { room } = roomService.handlePlayerDisconnect(cleanCode, socketEntry.playerId);
          socket.leave(cleanCode);
          if (room) {
            io.to(cleanCode).emit('ROOM_STATE_UPDATE', { state: room });
          }
        }
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false });
      }
    });

    // 11. Disconnect (Tự động xóa người chơi nếu đóng tab / tắt trình duyệt khi ở phòng chờ)
    socket.on('disconnect', () => {
      const socketEntry = roomStore.unregisterSocket(socket.id);
      if (!socketEntry) return;

      const { roomCode, playerId } = socketEntry;

      // Chờ 2.5 giây: nếu người chơi không reconnect lại (do F5 refresh), tiến hành xóa khỏi phòng chờ
      setTimeout(() => {
        if (!roomStore.isPlayerConnected(playerId)) {
          const { room, removed } = roomService.handlePlayerDisconnect(roomCode, playerId);
          if (removed && room) {
            io.to(roomCode).emit('ROOM_STATE_UPDATE', { state: room });
          }
        }
      }, 2500);
    });
  });
}
