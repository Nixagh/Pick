import { Server, Socket } from 'socket.io';
import { ClientToServerEvents, getSpinV2DurationMs, ServerToClientEvents } from '@banpick/shared';
import { RoomService } from '../services/roomService';
import { RoomStore } from '../store/roomStore';
import { mongoStore } from '../store/mongoStore';
import { authService } from '../services/authService';
import { AUTH_COOKIE, parseCookieHeader } from '../utils/authCookie';
import { validateDto } from '../dtos/validation';
import { UpdateRoomConfigSchema } from '../dtos/room';
import { v4 as uuidv4 } from 'uuid';

export function setupSocketHandlers(io: Server<ClientToServerEvents, ServerToClientEvents>) {
  const roomService = new RoomService();
  const roomStore = RoomStore.getInstance();

  // Xác định người chơi thật sự đứng sau socket, không tin dữ liệu client gửi lên
  const resolveActingPlayer = (socket: Socket<any, any>, roomCode: string) => {
    const room = roomService.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    const entry = roomStore.getSocketEntry(socket.id);
    if (!entry || entry.roomCode !== room.code.toUpperCase()) {
      throw new Error('Bạn không ở trong phòng này');
    }
    const player = room.allPlayers.find((p) => p.id === entry.playerId);
    if (!player) throw new Error('Người chơi không ở trong phòng');
    return { room, player };
  };

  const requireHost = (socket: Socket<any, any>, roomCode: string) => {
    const { room, player } = resolveActingPlayer(socket, roomCode);
    if (player.id !== room.hostId) {
      throw new Error('Chỉ có Host mới có quyền thực hiện thao tác này');
    }
    return { room, player };
  };

  // Bọc listener để lỗi bất ngờ (payload null, throw ngoài try/catch) không làm sập server
  const safeOn = (socket: Socket<any, any>, event: string, handler: (...args: any[]) => any) => {
    (socket as any).on(event, (...args: any[]) => {
      const fail = (err: any) => {
        console.error(`[socket:${event}]`, err);
        const callback = [...args].reverse().find((arg) => typeof arg === 'function');
        if (callback) {
          try {
            callback({ success: false, error: 'Yêu cầu không hợp lệ' });
          } catch {}
        }
      };

      // 'disconnect' nhận reason dạng string, không phải payload của client
      if (event !== 'disconnect' && args.length > 0 && args[0] !== null && typeof args[0] !== 'object') {
        fail(new Error('Payload không hợp lệ'));
        return;
      }

      try {
        const result = handler(...args);
        if (result && typeof result.then === 'function') {
          result.catch(fail);
        }
      } catch (err) {
        fail(err);
      }
    });
  };

  const handleTimeout = async (roomCode: string) => {
    try {
      const actingCaptainId = roomService.getRoom(roomCode)?.draftState?.currentTurnCaptainId || '';
      const result = await roomService.autoPick(roomCode, handleTimeout);
      if (result.pickedPlayer) {
        io.to(roomCode).emit('PICK_SUCCESS', {
          captainId: actingCaptainId,
          pickedPlayer: result.pickedPlayer,
          isAutoPick: true,
        });
      }

      if (result.isComplete && result.room.matchSummary) {
        io.to(roomCode).emit('DRAFT_COMPLETE', { summary: result.room.matchSummary });
      } else if (result.room?.status === 'DRAFTING' && result.room.draftState) {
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
    // 1. JOIN_ROOM — bắt buộc đăng nhập, danh tính lấy từ tài khoản trong cookie
    safeOn(socket, 'JOIN_ROOM', async ({ roomCode, sessionToken }, callback) => {
      try {
        const authUser = await authService.resolveToken(
          parseCookieHeader(socket.handshake.headers.cookie)[AUTH_COOKIE] || null
        );
        if (!authUser) {
          throw new Error('Bạn cần đăng nhập để vào phòng');
        }

        const cleanCode = roomCode.toUpperCase().trim();
        const { room, player, playerToken } = await roomService.joinRoom(
          cleanCode,
          authUser.displayName,
          socket.id,
          authUser.score,
          authUser.id,
          authUser.avatarUrl,
          sessionToken
        );

        roomStore.registerSocket(socket.id, cleanCode, player.id);
        socket.join(cleanCode);

        let role: 'HOST' | 'CAPTAIN' | 'PLAYER' = 'PLAYER';
        if (room.hostId === player.id) {
          role = 'HOST';
        } else if (player.isCaptain) {
          role = 'CAPTAIN';
        }

        socket.emit('ROOM_STATE_UPDATE', { state: room, role, playerId: player.id });
        socket.to(cleanCode).emit('ROOM_STATE_UPDATE', { state: room });

        if (callback) callback({ success: true, state: room, playerId: player.id, playerToken });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 2. UPDATE_PLAYER_PROFILE
    safeOn(socket, 'UPDATE_PLAYER_PROFILE', async ({ roomCode, playerId, score, avatarUrl, displayName, surePick }, callback) => {
      try {
        const updatedRoom = await roomService.updatePlayerProfile(roomCode, socket.id, playerId, {
          ...(score !== undefined ? { score } : {}),
          ...(avatarUrl !== undefined ? { avatarUrl } : {}),
          ...(displayName !== undefined ? { displayName } : {}),
          ...(surePick !== undefined ? { surePick } : {}),
        });
        io.to(updatedRoom.code.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    // 3. UPDATE_CONFIG
    safeOn(socket, 'UPDATE_CONFIG', async ({ roomCode, config }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const validatedConfig = validateDto(UpdateRoomConfigSchema, config);
        const updatedRoom = await roomService.updateConfig(roomCode, player.id, validatedConfig);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 4. ADD_MANUAL_PLAYER
    safeOn(socket, 'ADD_MANUAL_PLAYER', async ({ roomCode, displayName, score }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const { room: updatedRoom } = await roomService.addManualPlayer(roomCode, player.id, displayName, score);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 5. ADD_MANUAL_PLAYERS_BULK
    safeOn(socket, 'ADD_MANUAL_PLAYERS_BULK', async ({ roomCode, input }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const { room: updatedRoom, addedCount } = await roomService.addManualPlayersBulk(roomCode, player.id, input);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        io.to(roomCode.toUpperCase()).emit('ERROR_NOTIFICATION', {
          message: `Da them ${addedCount} nguoi choi thanh cong!`
        });
        if (callback) callback({ success: true, addedCount });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 6. REMOVE_PLAYER
    safeOn(socket, 'REMOVE_PLAYER', async ({ roomCode, playerId }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const updatedRoom = await roomService.removePlayer(roomCode, player.id, playerId);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 7. START_SPIN (supports both TRADITIONAL and NEW_V2 modes)
    const handleStartSpin = async (roomCode: string, participantIds?: string[], callback?: (res: { success: boolean; error?: string }) => void) => {
      try {
        const { player } = requireHost(socket, roomCode);

        const { room: spinningRoom, topPlayers } = await roomService.startSpin(roomCode, player.id, participantIds);
        const isV2 = spinningRoom.config.spinMode === 'NEW_V2';

        if (isV2 && spinningRoom.spinState?.spinResult) {
          const spinResult = spinningRoom.spinState.spinResult;
          const totalDuration = getSpinV2DurationMs(
            spinResult.feints?.length || 0,
            spinResult.winnerIds.length,
          );
          console.log(
            `[SPIN_V2] event=${spinResult.event} winners=${spinResult.winnerIds.length} feints=${spinResult.feints?.length || 0} duration=${totalDuration}ms`,
          );

          io.to(roomCode.toUpperCase()).emit('SPIN_V2_STARTED', {
            durationMs: totalDuration,
            event: {
              type: spinResult.event,
              prob: spinningRoom.config.eventProbabilities?.[spinResult.event] || 0.07,
              durationMs: totalDuration
            },
            feints: spinResult.feints,
            theme: spinResult.theme
          });
          io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: spinningRoom });

          // Auto complete after totalDuration
          setTimeout(async () => {
            try {
              const currentRoom = roomService.getRoom(roomCode);
              // If already moved past SPINNING, ignore
              if (!currentRoom || currentRoom.status !== 'SPINNING') return;

              const finalRoom = await roomService.completeSpin(roomCode);
              io.to(roomCode.toUpperCase()).emit('SPIN_V2_RESULT', {
                winnerIds: spinResult.winnerIds,
                event: spinResult.event
              });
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
            } catch (err: any) {
              console.error(`Spin V2 completion error for room ${roomCode}:`, err.message);
            }
          }, totalDuration);
        } else {
          // Traditional mode (3 seconds)
          io.to(roomCode.toUpperCase()).emit('SPIN_STARTED', { durationMs: 3000 });
          io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: spinningRoom });

          setTimeout(async () => {
            try {
              const currentRoom = roomService.getRoom(roomCode);
              if (!currentRoom || currentRoom.status !== 'SPINNING') return;

              const finalRoom = await roomService.completeSpin(roomCode);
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
            } catch (err: any) {
              console.error(`Spin completion error for room ${roomCode}:`, err.message);
            }
          }, 3000);
        }

        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    };

    safeOn(socket, 'START_SPIN', async ({ roomCode, participantIds }, callback) => {
      await handleStartSpin(roomCode, participantIds, callback);
    });

    safeOn(socket, 'START_SPIN_V2', async ({ roomCode, participantIds }, callback) => {
      await handleStartSpin(roomCode, participantIds, callback);
    });

    safeOn(socket, 'COMPLETE_SPIN_V2_ANIMATION', async ({ roomCode }, callback) => {
      try {
        const { room } = requireHost(socket, roomCode);
        if (room.status === 'SPINNING') {
          const finalRoom = await roomService.completeSpin(roomCode);
          const topPlayers = finalRoom.spinResultPlayerIds.map(id => finalRoom.allPlayers.find(p => p.id === id)!);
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
        }
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    // 8. SELECT_CAPTAINS
    safeOn(socket, 'SELECT_CAPTAINS', async ({ roomCode, captainPlayerIds }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const updatedRoom = await roomService.setSelectedCaptains(roomCode, player.id, captainPlayerIds);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 9. ASSIGN_CAPTAINS
    safeOn(socket, 'ASSIGN_CAPTAINS', async ({ roomCode, captainPlayerIds }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const updatedRoom = await roomService.assignCaptains(roomCode, player.id, captainPlayerIds);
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

    // 10. SWAP_CAPTAIN_TEAMS
    safeOn(socket, 'SWAP_CAPTAIN_TEAMS', async ({ roomCode }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const updatedRoom = await roomService.swapCaptains(roomCode, player.id);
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

    // 11. START_DRAFT
    safeOn(socket, 'START_DRAFT', async ({ roomCode, firstPickCaptainIndex }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const updatedRoom = await roomService.startDraft(roomCode, player.id, handleTimeout, firstPickCaptainIndex);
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

    // 12. MAKE_PICK
    safeOn(socket, 'MAKE_PICK', async ({ roomCode, selectedPlayerId }, callback) => {
      try {
        const { room, player } = resolveActingPlayer(socket, roomCode);
        if (!room.draftState) throw new Error('Phòng không trong giai đoạn Ban/Pick');

        const captainId = room.draftState.currentTurnCaptainId;
        if (captainId !== player.id) {
          throw new Error('Chưa đến lượt của bạn');
        }

        const result = await roomService.makePick(roomCode, player.id, selectedPlayerId, handleTimeout, false);

        io.to(roomCode.toUpperCase()).emit('PICK_SUCCESS', {
          captainId,
          pickedPlayer: result.pickedPlayer,
          isAutoPick: false,
        });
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

    // 13. RESET_ROOM
    safeOn(socket, 'RESET_ROOM', async ({ roomCode }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const oldCode = roomCode.toUpperCase().trim();
        const newRoom = await roomService.resetRoom(oldCode, player.id);

        // Phòng mới có code khác để không ghi đè lịch sử; client nhận code mới rồi tự rejoin
        io.to(oldCode).emit('ROOM_RESET', { code: newRoom.code });
        io.in(oldCode).socketsLeave(oldCode);
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 14. LEAVE_ROOM
    safeOn(socket, 'LEAVE_ROOM', ({ roomCode }, callback) => {
      try {
        const cleanCode = roomCode.toUpperCase().trim();
        const socketEntry = roomStore.getSocketEntry(socket.id);
        if (socketEntry) {
          const { playerId } = socketEntry;
          socket.leave(cleanCode);
          roomStore.unregisterSocket(socket.id);

          const { room, removed } = roomService.leaveRoom(cleanCode, playerId);
          if (removed) {
            if (room) {
              io.to(cleanCode).emit('ROOM_STATE_UPDATE', { state: room });
            } else {
              io.to(cleanCode).emit('ROOM_REMOVED', { message: 'Phòng đã bị xóa vì không còn người chơi' });
            }
          }
        }
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false });
      }
    });

    // 14b. FINISH_CLAN_REROLL
    safeOn(socket, 'FINISH_CLAN_REROLL', async ({ roomCode, result }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const updatedRoom = await roomService.finishClanReroll(roomCode, player.id, result);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 14c. Ranking: mỗi đợt quay tộc/hệ là một trận, host xếp hạng 1..N
    safeOn(socket, 'SAVE_RANKING', async ({ roomCode, roundNumber, playerIds }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const updatedRoom = await roomService.saveRankedMatch(roomCode, roundNumber, playerIds, player.id);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    safeOn(socket, 'LOCK_RANKING', async ({ roomCode, roundNumber, playerIds }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const updatedRoom = await roomService.lockRankedMatch(roomCode, roundNumber, playerIds, player.id);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    safeOn(socket, 'UNLOCK_RANKING', async ({ roomCode, roundNumber }, callback) => {
      try {
        const { player } = requireHost(socket, roomCode);
        const updatedRoom = await roomService.unlockRankedMatch(roomCode, roundNumber, player.id);
        io.to(roomCode.toUpperCase()).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
        socket.emit('ERROR_NOTIFICATION', { message: err.message });
      }
    });

    // 16. UPDATE_LOBBY_SELECTION — host broadcasts selected participant ids to all clients
    safeOn(socket, 'UPDATE_LOBBY_SELECTION', ({ roomCode, participantIds }, callback) => {
      try {
        const { room } = requireHost(socket, roomCode);
        if (room.status !== 'WAITING') throw new Error('Chỉ có thể chọn người tham gia khi phòng đang chờ');
        if (!Array.isArray(participantIds)) throw new Error('Danh sách người tham gia không hợp lệ');

        const validIds = participantIds.filter((id: unknown) =>
          typeof id === 'string' && room.allPlayers.some((p) => p.id === id)
        );
        room.lobbyParticipantIds = validIds;
        io.to(room.code).emit('ROOM_STATE_UPDATE', { state: room });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false });
      }
    });

    // 17. SEND_CHAT — broadcast a draft chat message
    safeOn(socket, 'SEND_CHAT', ({ roomCode, text }, callback) => {
      try {
        const clean = roomCode.toUpperCase().trim();
        const room = roomService.getRoom(clean);
        if (!room) throw new Error('Phong khong ton tai');

        const entry = roomStore.getSocketEntry(socket.id);
        const player = room.allPlayers.find(p => p.id === entry?.playerId || p.socketId === socket.id);
        if (!player) throw new Error('Nguoi choi khong o trong phong');

        const trimmed = String(text).trim().slice(0, 200);
        if (!trimmed) throw new Error('Tin nhan trong');

        const msg = {
          id: uuidv4(),
          playerId: player.id,
          displayName: player.displayName,
          avatarUrl: player.avatarUrl,
          text: trimmed,
          timestamp: Date.now(),
        };

        if (!room.chatMessages) room.chatMessages = [];
        room.chatMessages.push(msg);
        if (room.chatMessages.length > 100) room.chatMessages = room.chatMessages.slice(-100);

        io.to(clean).emit('CHAT_MESSAGE', msg);
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    // 18. PLACE_BET — player bets on a team (replaces previous bet)
    safeOn(socket, 'PLACE_BET', ({ roomCode, teamId }, callback) => {
      try {
        const clean = roomCode.toUpperCase().trim();
        const room = roomService.getRoom(clean);
        if (!room) throw new Error('Phòng không tồn tại');
        if (room.status !== 'DRAFTING' && room.status !== 'FINISHED') {
          throw new Error('Chỉ có thể đặt kèo trong giai đoạn Ban/Pick hoặc khi trận đã kết thúc');
        }
        if (room.betsLocked) {
          throw new Error('Kèo đã được Host chốt, không thể đặt hoặc đổi kèo');
        }

        const entry = roomStore.getSocketEntry(socket.id);
        const player = room.allPlayers.find(p => p.id === entry?.playerId || p.socketId === socket.id);
        if (!player) throw new Error('Người chơi không ở trong phòng');
        if (teamId !== 'team_1' && teamId !== 'team_2') throw new Error('Đội đặt kèo không hợp lệ');

        // Disallow betting if player is captain, already drafted, or waiting in the available player pool
        const isCaptain = room.captains?.some(c => c.playerId === player.id);
        const isInTeam = player.teamId != null;
        const isInPool = room.availablePlayerIds?.includes(player.id) ||
                         (room.spinResultPlayerIds?.includes(player.id) && !isInTeam && !isCaptain);
        if (isCaptain || isInTeam || isInPool) {
          throw new Error('Người chơi trong đội hoặc đang trong bể chọn không được đặt kèo');
        }

        if (!room.bets) room.bets = [];
        room.bets = room.bets.filter(b => b.playerId !== player.id);
        room.bets.push({
          playerId: player.id,
          displayName: player.displayName,
          avatarUrl: player.avatarUrl,
          teamId,
          timestamp: Date.now(),
        });
        room.serverTimeMs = Date.now();
        io.to(clean).emit('ROOM_STATE_UPDATE', { state: room });
        mongoStore.saveRoomWhenFinished(room).catch((err) => {
          console.error('Failed to persist bet to MongoDB:', err);
        });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    // 19. LOCK_BETS — host locks all team bets on the summary screen
    safeOn(socket, 'LOCK_BETS', ({ roomCode }, callback) => {
      try {
        const clean = roomCode.toUpperCase().trim();
        const room = roomService.getRoom(clean);
        if (!room) throw new Error('Phòng không tồn tại');

        const entry = roomStore.getSocketEntry(socket.id);
        const player = room.allPlayers.find(p => p.id === entry?.playerId || p.socketId === socket.id);
        if (!player) throw new Error('Người chơi không ở trong phòng');

        const updatedRoom = roomService.lockBets(clean, player.id);
        updatedRoom.serverTimeMs = Date.now();
        io.to(clean).emit('ROOM_STATE_UPDATE', { state: updatedRoom });
        if (callback) callback({ success: true });
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    // 15. Disconnect
    safeOn(socket, 'disconnect', () => {
      const socketEntry = roomStore.unregisterSocket(socket.id);
      if (!socketEntry) return;

      const { roomCode, playerId } = socketEntry;

      setTimeout(() => {
        if (roomStore.isPlayerConnected(playerId)) return;
        const { room, removed } = roomService.handlePlayerDisconnect(roomCode, playerId);
        if (!room) {
          if (removed) {
            io.to(roomCode).emit('ROOM_REMOVED', { message: 'Phong da bi xoa vi khong con nguoi choi' });
          }
          return;
        }
        io.to(roomCode).emit('ROOM_STATE_UPDATE', { state: room });
        roomService.ensureOfflineCaptainFallback(roomCode, handleTimeout);
      }, 2500);
    });
  });
}
