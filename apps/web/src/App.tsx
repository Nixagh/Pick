import React, { useEffect, useState } from 'react';
import { socket } from './socket';
import { useRoomStore, getCurrentUserId } from './store/useRoomStore';
import { Header } from './components/Header';
import { LobbyView } from './components/LobbyView';
import { SpinView } from './components/SpinView';
import { CaptainAssignView } from './components/CaptainAssignView';
import { DraftArenaView } from './components/DraftArenaView';
import { SummaryView } from './components/SummaryView';
import { AvatarPicker } from './components/PlayerAvatar';
import { AdminView } from './views/AdminView';
import { Shield, Sparkles, LogIn, Plus, ArrowRight, Dices, LayoutDashboard } from 'lucide-react';
import { useUserProfile } from './hooks/useUserProfile';

export const App: React.FC = () => {
  const {
    roomState,
    myDisplayName,
    myScore,
    myAvatarUrl,
    setRoomState,
    setCurrentRole,
    setMyDisplayName,
    setMyScore,
    setMyAvatarUrl,
    setMyPlayerId,
    setIsConnected,
  } = useRoomStore();

  const urlParams = new URLSearchParams(window.location.search);
  const initialUrlRoom = urlParams.get('room') || '';
  
  // Get fixed user ID per browser
  const userId = getCurrentUserId();

  const [activeTab, setActiveTab] = useState<'JOIN' | 'CREATE' | 'ADMIN'>(initialUrlRoom ? 'JOIN' : 'CREATE');
  const [displayNameInput, setDisplayNameInput] = useState(myDisplayName || '');
  const [scoreInput, setScoreInput] = useState(myScore || '15.0');
  const [avatarInput, setAvatarInput] = useState(myAvatarUrl || '');
  const [roomCodeInput, setRoomCodeInput] = useState(initialUrlRoom);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isProfileSynced, setIsProfileSynced] = useState(false);

  // Sync user profile to MongoDB when component mounts (every page load)
  useEffect(() => {
    const syncUserProfile = async () => {
      if (userId && myDisplayName) {
        const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
        try {
          await fetch(`${serverUrl}/api/rooms/profile`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId,
              displayName: myDisplayName,
              score: Number(myScore) || 15,
              avatarUrl: myAvatarUrl,
            }),
          });
          setIsProfileSynced(true);
        } catch (err) {
          console.error('Failed to sync user profile:', err);
        }
      }
    };
    syncUserProfile();
  }, [userId, myDisplayName, myScore, myAvatarUrl]);

  // Fetch latest profile from DB when userId is available
  const { profile: dbProfile, loading: profileLoading } = useUserProfile(userId);

  // Auto-sync profile when DB profile changes (from Excel sync or admin update)
  useEffect(() => {
    if (dbProfile && myDisplayName !== dbProfile.displayName) {
      setMyDisplayName(dbProfile.displayName);
    }
    if (dbProfile && myScore !== String(dbProfile.score)) {
      setMyScore(String(dbProfile.score));
    }
    if (dbProfile && myAvatarUrl !== dbProfile.avatarUrl) {
      setMyAvatarUrl(dbProfile.avatarUrl || '');
    }
  }, [dbProfile, myDisplayName, myScore, myAvatarUrl]);

  // Socket Lifecycle setup
  useEffect(() => {
    socket.connect();

    socket.on('connect', () => {
      console.log('[Socket] Connected to server');
      setIsConnected(true);
      const roomParam = new URLSearchParams(window.location.search).get('room');
      const savedProfile = useRoomStore.getState();
      if (roomParam && savedProfile.myDisplayName) {
        socket.emit('JOIN_ROOM', {
          roomCode: roomParam,
          displayName: savedProfile.myDisplayName,
          score: Number(savedProfile.myScore) || 15,
          userId: savedProfile.myPlayerId || userId,
          avatarUrl: savedProfile.myAvatarUrl || undefined,
        }, (res) => {
          if (res?.state) {
            if (res.playerId) setMyPlayerId(res.playerId);
            setRoomState(res.state);
          }
        });
      }
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    socket.on('ROOM_STATE_UPDATE', ({ state, role, playerId }) => {
      console.log('[Socket] ROOM_STATE_UPDATE received:', state.code, state.allPlayers.map(p => p.displayName));
      setRoomState(state);
      if (role) setCurrentRole(role);
      if (playerId) setMyPlayerId(playerId);
      const store = useRoomStore.getState();
      const myId = playerId || store.myPlayerId;
      const myPlayer = state.allPlayers.find((player) => player.id === myId);
      if (myPlayer) {
        store.setMyScore(String(myPlayer.score));
        store.setMyAvatarUrl(myPlayer.avatarUrl || '');
      }
    });

    socket.on('ERROR_NOTIFICATION', ({ message }) => {
      alert(`[Thông báo] ${message}`);
    });

    socket.on('ROOM_REMOVED', () => {
      // Room was removed (host left or reset), clear room and URL
      useRoomStore.getState().leaveRoom();
      window.location.reload();
    });

    socket.on('LEAVE_ROOM_CONFIRM', ({ roomCode }) => {
      // User was removed from room, clear room and URL
      useRoomStore.getState().leaveRoom();
      // Don't reload, just clear room state
    });

    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('ROOM_STATE_UPDATE');
      socket.off('ERROR_NOTIFICATION');
      socket.off('ROOM_REMOVED');
      socket.off('LEAVE_ROOM_CONFIRM');
    };
  }, []);

  useEffect(() => {
    if (!roomState) {
      setScoreInput(myScore || '15.0');
      setAvatarInput(myAvatarUrl || '');
    }
  }, [roomState, myScore, myAvatarUrl]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayNameInput.trim() || isLoading) return;

    setIsLoading(true);
    setErrorMsg('');

    try {
      const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
      const requestedScore = Number(scoreInput);
      const parsedScore = Number.isFinite(requestedScore) ? requestedScore : 15;
      const res = await fetch(`${serverUrl}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostDisplayName: displayNameInput.trim(),
          hostScore: parsedScore,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Lỗi khi tạo phòng');
      }

      const { code, hostPlayer, room } = await res.json();
      setMyDisplayName(displayNameInput.trim());
      setMyScore(scoreInput.trim());
      setMyAvatarUrl(avatarInput);
      setMyPlayerId(hostPlayer.id);
      setCurrentRole('HOST');

      // Join room via socket
      socket.emit(
        'JOIN_ROOM',
        {
          roomCode: code,
          displayName: displayNameInput.trim(),
          score: parsedScore,
          userId: userId, // Use fixed userId from localStorage
          avatarUrl: avatarInput || undefined,
        },
        (joinRes) => {
          setIsLoading(false);
          console.log('JOIN_ROOM response:', joinRes);
          if (joinRes?.success && joinRes.state) {
            if (joinRes.playerId) setMyPlayerId(joinRes.playerId);
            setRoomState(joinRes.state);
            window.history.pushState({}, '', `?room=${code}`);
          } else if (joinRes?.error) {
            console.error('JOIN_ROOM error:', joinRes.error);
            setErrorMsg(joinRes.error);
          }
        }
      );
    } catch (err: any) {
      setIsLoading(false);
      setErrorMsg(err.message);
    }
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayNameInput.trim() || !roomCodeInput.trim() || isLoading) return;

    setIsLoading(true);
    setErrorMsg('');

    const cleanCode = roomCodeInput.trim().toUpperCase();
    setMyDisplayName(displayNameInput.trim());
    setMyScore(scoreInput.trim());
    setMyAvatarUrl(avatarInput);
    const requestedScore = Number(scoreInput);
    const parsedScore = Number.isFinite(requestedScore) ? requestedScore : 15;

    socket.emit(
      'JOIN_ROOM',
      {
        roomCode: cleanCode,
        displayName: displayNameInput.trim(),
        score: parsedScore,
        userId: userId, // Use fixed userId from localStorage
        avatarUrl: avatarInput || undefined,
      },
      (res) => {
        setIsLoading(false);
        if (res?.success && res.state) {
          if (res.playerId) {
            setMyPlayerId(res.playerId);
          }
          setRoomState(res.state);
          window.history.pushState({}, '', `?room=${cleanCode}`);
        } else {
          setErrorMsg(res?.error || 'Không thể tham gia phòng này');
        }
      }
    );
  };

  // If inside a room, render the phase components
  if (roomState) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col">
        <Header />
        <main className="flex-1 pb-16">
          {roomState.status === 'WAITING' && <LobbyView />}
          {roomState.status === 'SPINNING' && <SpinView />}
          {roomState.status === 'CAPTAIN_PICK' && <CaptainAssignView />}
          {roomState.status === 'DRAFTING' && <DraftArenaView />}
          {roomState.status === 'FINISHED' && <SummaryView />}
        </main>
      </div>
    );
  }

  // Welcome / Entry Screen
  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden">
      {/* Background radial glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-brand-500/10 rounded-full blur-[120px] pointer-events-none" />

      <div className="max-w-md w-full relative z-10 space-y-8">
        {/* Brand Header */}
        <div className="text-center space-y-3">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-tr from-brand-600 to-emerald-400 flex items-center justify-center shadow-xl shadow-brand-500/25">
            <Shield className="w-8 h-8 text-slate-950 font-black" />
          </div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight">
            AutoChess BanPick Arena
          </h1>
          <p className="text-sm text-slate-400">
            Hệ thống tạo phòng bốc thăm, chọn đội trưởng và Snake Draft realtime dành cho giải đấu & giao lưu
          </p>
        </div>

        {/* Tab Selector */}
        <div className="p-1 bg-slate-900 border border-slate-800 rounded-xl grid grid-cols-2 gap-1">
          <button
            onClick={() => setActiveTab('CREATE')}
            className={`py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'CREATE'
                ? 'bg-brand-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>Tạo phòng mới</span>
          </button>
          <button
            onClick={() => setActiveTab('JOIN')}
            className={`py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'JOIN'
                ? 'bg-brand-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <LogIn className="w-4 h-4" />
            <span>Gia nhập phòng</span>
          </button>
        </div>

        {/* Card Form */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-2xl backdrop-blur-sm space-y-4">
          {errorMsg && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-400 rounded-xl text-xs font-medium">
              {errorMsg}
            </div>
          )}

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <AvatarPicker
              displayName={displayNameInput || 'Người chơi'}
              avatarUrl={avatarInput}
              onAvatarChange={(avatarUrl) => {
                setAvatarInput(avatarUrl);
                setMyAvatarUrl(avatarUrl);
              }}
            />
            <p className="mt-2 text-xs text-slate-500">
              Ảnh đại diện sẽ được chia sẻ với mọi người trong phòng.
            </p>
          </div>

          {activeTab === 'CREATE' ? (
            <form onSubmit={handleCreateRoom} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                  Tên của bạn (Host)
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: Hoàng Bách, ProPlayer99..."
                  value={displayNameInput}
                  onChange={(e) => setDisplayNameInput(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-500 transition-colors"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                  Điểm / MMR của bạn (0 - 24 điểm)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="30"
                  placeholder="Ví dụ: 18.5"
                  value={scoreInput}
                  onChange={(e) => setScoreInput(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-500 transition-colors"
                  required
                />
                <span className="text-[11px] text-slate-500 mt-1 block">
                  Thang điểm AutoChess: Trung bình cao nhất là 24 điểm
                </span>
              </div>

              <button
                type="submit"
                disabled={isLoading || !displayNameInput.trim()}
                className="w-full py-3.5 bg-gradient-to-r from-brand-500 to-emerald-400 hover:from-brand-600 hover:to-emerald-500 disabled:opacity-50 text-slate-950 font-black rounded-xl shadow-lg shadow-brand-500/20 transition-all flex items-center justify-center gap-2 text-sm"
              >
                <span>{isLoading ? 'Đang tạo phòng...' : 'Tạo Phòng & Trở Thành Host'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoinRoom} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                  Mã phòng (Room Code)
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: AB3K9P"
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  maxLength={8}
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-xl font-mono text-center tracking-widest text-lg font-bold text-amber-400 uppercase placeholder-slate-600 focus:outline-none focus:border-brand-500 transition-colors"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                  Tên hiển thị của bạn
                </label>
                <input
                  type="text"
                  placeholder="Nhập tên thi đấu của bạn..."
                  value={displayNameInput}
                  onChange={(e) => setDisplayNameInput(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-500 transition-colors"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                  Điểm / MMR của bạn (0 - 24 điểm)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="30"
                  placeholder="Ví dụ: 18.5"
                  value={scoreInput}
                  onChange={(e) => setScoreInput(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-500 transition-colors"
                  required
                />
                <span className="text-[11px] text-slate-500 mt-1 block">
                  Thang điểm AutoChess: Trung bình cao nhất là 24 điểm
                </span>
              </div>

              <button
                type="submit"
                disabled={isLoading || !displayNameInput.trim() || !roomCodeInput.trim()}
                className="w-full py-3.5 bg-gradient-to-r from-brand-500 to-emerald-400 hover:from-brand-600 hover:to-emerald-500 disabled:opacity-50 text-slate-950 font-black rounded-xl shadow-lg shadow-brand-500/20 transition-all flex items-center justify-center gap-2 text-sm"
              >
                <span>{isLoading ? 'Đang tham gia...' : 'Gia Nhập Phòng Đấu'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>

        <div className="text-center text-xs text-slate-500">
          Hỗ trợ chuẩn thể thức Snake Draft • Tự động cân bằng ELO/MMR • Đếm ngược Realtime
        </div>
        
        {/* Admin Link */}
        <div className="text-center">
          <button
            onClick={() => setActiveTab('ADMIN')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-400 hover:text-brand-400 transition-colors"
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Quản trị viên</span>
          </button>
        </div>
      </div>
    </div>
  );
  
  // Admin Dashboard Route
  if (activeTab === 'ADMIN') {
    return <AdminView />;
  }
  
  return null;
};
export default App;
