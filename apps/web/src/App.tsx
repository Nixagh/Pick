import React, { useEffect, useState } from 'react';
import { socket } from './socket';
import { useRoomStore, getRoomIdentity, saveRoomIdentity, copyRoomIdentity } from './store/useRoomStore';
import { useAuthStore } from './store/useAuthStore';
import { notify } from './store/useToastStore';
import { Header } from './components/Header';
import { SiteHeader, SiteTab } from './components/SiteHeader';
import { AuthPanel } from './components/AuthPanel';
import { PlayerAvatar } from './components/PlayerAvatar';
import { PlayerName } from './components/PlayerName';
import { LobbyView } from './components/LobbyView';
import { SpinView } from './components/SpinView';
import { SpinEventView } from './components/SpinEventView';
import { CaptainAssignView } from './components/CaptainAssignView';
import { MinigameView } from './components/MinigameView';
import { DraftArenaView } from './components/DraftArenaView';
import { SummaryView } from './components/SummaryView';
import { AdminView } from './views/AdminView';
import { HistoryView } from './views/HistoryView';
import { LeaderboardView } from './views/LeaderboardView';
import { AccountView } from './views/AccountView';
import { PaymentCalculatorView, PaymentScreenMode } from './views/PaymentCalculatorView';
import { ChangelogView } from './views/ChangelogView';
import { RecapView } from './views/RecapView';
import { RoundStatsView } from './views/RoundStatsView';
import { LiveDanmakuOverlay } from './components/LiveDanmakuOverlay';
import { RoomChatDock } from './components/RoomChatDock';
import { RoomBackdrop } from './components/RoomBackdrop';
import { useRoomPoster } from './lib/roomPoster';
import { unlockAudio } from './lib/audioEngine';
import { setMusicSlot } from './lib/bgm';
import { invalidateCosmeticCache, invalidateCosmeticCatalog } from './lib/cosmeticCatalog';
import {
  invalidateHistoryQueries,
  invalidateLeaderboardQueries,
  invalidateProfileQueries,
} from './lib/queryKeys';
import { Shield, LogIn, Plus, ArrowRight, Loader2, Pencil } from 'lucide-react';

const PAYMENT_SHARE_PATTERN = /^\/payment\/([A-Za-z0-9_-]{16,64})\/?$/i;
const PAYMENT_NEW_PATTERN = /^\/payment\/new\/?$/i;
/** `/changelog` hoặc `/changelog/<version|id>` — mốc nào cũng là một route SPA thật. */
const CHANGELOG_PATTERN = /^\/changelog(?:\/([\w.-]+))?\/?$/i;

/** /payment/<mã> là link chia sẻ public nên phải đọc được từ URL ngay lần tải đầu. */
const readPaymentShareCode = (): string => {
  const match = window.location.pathname.match(PAYMENT_SHARE_PATTERN);
  return match ? match[1].toUpperCase() : '';
};

/** Ba màn hình của tab Chia tiền: danh sách link, bảng đang soạn, bản chia sẻ chỉ xem. */
const readPaymentMode = (): PaymentScreenMode => {
  const pathname = window.location.pathname;
  if (PAYMENT_SHARE_PATTERN.test(pathname)) return 'share';
  return PAYMENT_NEW_PATTERN.test(pathname) ? 'edit' : 'list';
};

/** Mốc đang xem trên tab Cập nhật; rỗng nghĩa là chưa chọn, mở mốc mới nhất. */
const readChangelogSlug = (): string => {
  const match = window.location.pathname.match(CHANGELOG_PATTERN);
  return (match?.[1] ?? '').toLowerCase();
};

export const App: React.FC = () => {
  const {
    roomState,
    setRoomState,
    setPosterVersion,
    posterVersion,
    posterTone,
    setCurrentRole,
    setMyDisplayName,
    setMyScore,
    setMyAvatarUrl,
    setMyPlayerId,
    setIsConnected,
  } = useRoomStore();
  const { user, initialized, fetchMe } = useAuthStore();
  const roomPosterUrl = useRoomPoster(roomState?.code, posterVersion);

  const urlParams = new URLSearchParams(window.location.search);
  const initialUrlRoom = urlParams.get('room') || '';

  const getInitialTab = (): SiteTab => {
    // express.static đổi hướng /changelog → /changelog/ vì có thư mục trùng tên, phải cắt gạch cuối.
    const pathname = window.location.pathname.toLowerCase().replace(/\/+$/, '');
    if (pathname === '/admin') return 'ADMIN';
    if (pathname === '/history') return 'HISTORY';
    if (pathname === '/leaderboard') return 'LEADERBOARD';
    if (pathname === '/rounds' || pathname.startsWith('/rounds/')) return 'ROUNDS';
    if (pathname === '/account') return 'ACCOUNT';
    if (pathname.startsWith('/payment')) return 'PAYMENT';
    if (pathname.startsWith('/recap')) return 'RECAP';
    if (CHANGELOG_PATTERN.test(pathname)) return 'CHANGELOG';
    if (initialUrlRoom) return 'JOIN';
    return 'CREATE';
  };

  const [activeTab, setActiveTab] = useState<SiteTab>(getInitialTab);
  // Tăng để remount trang Round stats khi bấm lại tab hoặc đổi URL /rounds/<pvpId>.
  const [roundRouteVersion, setRoundRouteVersion] = useState(0);
  const [paymentShareCode, setPaymentShareCode] = useState(readPaymentShareCode);
  const [paymentMode, setPaymentMode] = useState<PaymentScreenMode>(readPaymentMode);
  const [changelogSlug, setChangelogSlug] = useState(readChangelogSlug);

  // Sync activeTab with URL pathname or popstate
  const navigateTab = (tab: SiteTab) => {
    setActiveTab(tab);
    if (tab === 'ADMIN') {
      window.history.pushState({}, '', '/admin');
    } else if (tab === 'HISTORY') {
      window.history.pushState({}, '', '/history');
    } else if (tab === 'LEADERBOARD') {
      window.history.pushState({}, '', '/leaderboard');
    } else if (tab === 'ROUNDS') {
      window.history.pushState({}, '', '/rounds');
      setRoundRouteVersion((version) => version + 1);
    } else if (tab === 'ACCOUNT') {
      window.history.pushState({}, '', '/account');
    } else if (tab === 'PAYMENT') {
      setPaymentShareCode('');
      setPaymentMode('list');
      window.history.pushState({}, '', '/payment');
    } else if (tab === 'CHANGELOG') {
      setChangelogSlug('');
      window.history.pushState({}, '', '/changelog');
    } else {
      const roomParam = new URLSearchParams(window.location.search).get('room');
      window.history.pushState({}, '', roomParam ? `/?room=${roomParam}` : '/');
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      setActiveTab(getInitialTab());
      setRoundRouteVersion((version) => version + 1);
      setPaymentShareCode(readPaymentShareCode());
      setPaymentMode(readPaymentMode());
      setChangelogSlug(readChangelogSlug());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (!initialized) fetchMe();
  }, [initialized, fetchMe]);

  // Trình duyệt chỉ cho phát âm thanh sau thao tác đầu tiên của người dùng.
  useEffect(() => {
    let unlocked = false;
    const handleFirstInteraction = () => {
      if (unlocked) return;
      void unlockAudio().then((ready) => {
        if (!ready) return;
        unlocked = true;
        window.removeEventListener('pointerdown', handleFirstInteraction);
        window.removeEventListener('keydown', handleFirstInteraction);
      });
    };
    window.addEventListener('pointerdown', handleFirstInteraction);
    window.addEventListener('keydown', handleFirstInteraction);
    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, []);

  const roomStatus = roomState?.status;

  useEffect(() => {
    if (roomStatus === 'WAITING') setMusicSlot('lobby');
    // Quay số và xem kết quả quay chỉ dùng hiệu ứng âm thanh, không phát nhạc nền của vòng pick
    else if (roomStatus === 'SPINNING') setMusicSlot(null);
    else if (roomStatus === 'FINISHED') setMusicSlot('summary');
    else if (roomStatus) setMusicSlot('draft');
    // Mọi màn ngoài phòng, kể cả Admin/History/Leaderboard/Account, dùng nhạc Lobby.
    else setMusicSlot('lobby');
  }, [roomStatus]);

  // Danh tính trong phòng luôn lấy từ tài khoản đang đăng nhập
  useEffect(() => {
    if (!user) return;
    setMyDisplayName(user.displayName);
    setMyScore(String(user.score));
    setMyAvatarUrl(user.avatarUrl || '');
  }, [user?.id, user?.displayName, user?.score, user?.avatarUrl, setMyDisplayName, setMyScore, setMyAvatarUrl]);

  const [roomCodeInput, setRoomCodeInput] = useState(initialUrlRoom);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setErrorMsg('');
  }, [user?.id, activeTab]);

  // Socket event listeners (đăng ký một lần)
  useEffect(() => {
    socket.on('connect', () => {
      console.log('[Socket] Connected to server');
      setIsConnected(true);
      // Chỉ tự join lại khi đang ở trong phòng và socket vừa kết nối lại.
      const store = useRoomStore.getState();
      const currentRoom = store.roomState;
      if (!currentRoom || !store.myDisplayName) return;

      const identity = getRoomIdentity(currentRoom.code);
      socket.emit('JOIN_ROOM', {
        roomCode: currentRoom.code,
        displayName: store.myDisplayName,
        score: Number(store.myScore) || 15,
        userId: useAuthStore.getState().user?.id,
        avatarUrl: store.myAvatarUrl || undefined,
        sessionToken: identity?.token,
      }, (res) => {
        if (res?.success && res.state) {
          if (res.playerId) {
            setMyPlayerId(res.playerId);
            saveRoomIdentity(currentRoom.code, res.playerId, res.playerToken);
          }
          setRoomState(res.state);
          setPosterVersion(res.state.posterVersion ?? null);
        } else if (res?.error) {
          console.warn('[Socket] Rejoin failed:', res.error);
          notify.error(res.error);
          store.leaveRoom();
        }
      });
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    socket.on('ROOM_STATE_UPDATE', ({ state, role, playerId }) => {
      setRoomState(state);
      setPosterVersion(state.posterVersion ?? null);
      const store = useRoomStore.getState();
      if (playerId) setMyPlayerId(playerId);
      const myId = playerId || store.myPlayerId;

      // Server chỉ gửi role cho socket vừa join; các client còn lại tự suy ra
      // để cập nhật đúng khi host cũ rời phòng và quyền host được chuyển giao.
      if (role) {
        setCurrentRole(role);
      } else if (myId) {
        const myPlayer = state.allPlayers.find((player) => player.id === myId);
        if (state.hostId === myId || state.tempHostPlayerId === myId) setCurrentRole('HOST');
        else if (myPlayer?.isCaptain || state.captains?.some((c) => c.playerId === myId)) setCurrentRole('CAPTAIN');
        else setCurrentRole('PLAYER');
      }

      const myPlayer = state.allPlayers.find((player) => player.id === myId);
      if (myPlayer) {
        store.setMyScore(String(myPlayer.score));
        store.setMyAvatarUrl(myPlayer.avatarUrl || '');
      }
    });

    socket.on('ROOM_POSTER_UPDATED', ({ posterVersion }) => {
      setPosterVersion(posterVersion);
    });

    socket.on('DATA_CHANGED', ({ scopes }) => {
      if (
        scopes.includes('leaderboard') ||
        scopes.includes('account') ||
        scopes.includes('cosmetics')
      ) {
        invalidateLeaderboardQueries();
      }
      if (scopes.includes('history')) {
        invalidateHistoryQueries();
      }
      if (scopes.includes('profile')) {
        invalidateProfileQueries();
      }
      if (scopes.includes('cosmetics')) {
        invalidateCosmeticCache();
      }
      if (scopes.includes('cosmeticCatalog')) {
        invalidateCosmeticCatalog();
      }
      if (scopes.includes('account')) {
        void useAuthStore.getState().fetchMe();
      }
    });

    socket.on('ERROR_NOTIFICATION', ({ message }) => {
      notify.error(message);
    });

    socket.on('ROOM_REMOVED', () => {
      useRoomStore.getState().leaveRoom();
      window.location.reload();
    });

    socket.on('ROOM_RESET', ({ code }) => {
      const store = useRoomStore.getState();
      const oldCode = store.roomState?.code;
      if (oldCode) copyRoomIdentity(oldCode, code);

      const identity = getRoomIdentity(code);
      if (!store.myDisplayName) {
        window.location.href = `/?room=${code}`;
        return;
      }

      socket.emit('JOIN_ROOM', {
        roomCode: code,
        displayName: store.myDisplayName,
        score: Number(store.myScore) || 15,
        userId: useAuthStore.getState().user?.id,
        avatarUrl: store.myAvatarUrl || undefined,
        sessionToken: identity?.token,
      }, (res) => {
        if (res?.success && res.state) {
          if (res.playerId) {
            store.setMyPlayerId(res.playerId);
            saveRoomIdentity(code, res.playerId, res.playerToken);
          }
          store.setRoomState(res.state);
          window.history.pushState({}, '', `?room=${code}`);
        } else {
          console.error('[Socket] Rejoin after reset failed:', res?.error);
          store.leaveRoom();
          window.location.href = '/';
        }
      });
    });

    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('ROOM_STATE_UPDATE');
      socket.off('ROOM_POSTER_UPDATED');
      socket.off('DATA_CHANGED');
      socket.off('ERROR_NOTIFICATION');
      socket.off('ROOM_REMOVED');
      socket.off('ROOM_RESET');
    };
  }, []);

  // Kết nối lại sau khi đăng nhập/đăng xuất để handshake mang cookie mới
  useEffect(() => {
    if (!initialized) return;
    if (socket.connected) socket.disconnect();
    socket.connect();
  }, [initialized, user?.id]);

  useEffect(() => () => {
    socket.disconnect();
  }, []);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isLoading) return;

    setIsLoading(true);
    setErrorMsg('');

    try {
      const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
      const res = await fetch(`${serverUrl}/api/rooms`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: { teamFormat: 'SQUAD' } }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Lỗi khi tạo phòng');
      }

      const { code, hostPlayer, playerToken } = await res.json();
      setMyDisplayName(user.displayName);
      setMyScore(String(user.score));
      setMyAvatarUrl(user.avatarUrl || '');
      setMyPlayerId(hostPlayer.id);
      setCurrentRole('HOST');
      saveRoomIdentity(code, hostPlayer.id, playerToken);

      socket.emit(
        'JOIN_ROOM',
        {
          roomCode: code,
          displayName: user.displayName,
          score: user.score,
          userId: user.id,
          avatarUrl: user.avatarUrl,
          sessionToken: playerToken,
        },
        (joinRes) => {
          setIsLoading(false);
          if (joinRes?.success && joinRes.state) {
            if (joinRes.playerId) {
              setMyPlayerId(joinRes.playerId);
              saveRoomIdentity(code, joinRes.playerId, joinRes.playerToken || playerToken);
            }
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
    if (!user || !roomCodeInput.trim() || isLoading) return;

    setIsLoading(true);
    setErrorMsg('');

    const cleanCode = roomCodeInput.trim().toUpperCase();
    const identity = getRoomIdentity(cleanCode);

    socket.emit(
      'JOIN_ROOM',
      {
        roomCode: cleanCode,
        displayName: user.displayName,
        score: user.score,
        userId: user.id,
        avatarUrl: user.avatarUrl,
        sessionToken: identity?.token,
      },
      (res) => {
        setIsLoading(false);
        if (res?.success && res.state) {
          if (res.playerId) {
            setMyPlayerId(res.playerId);
            saveRoomIdentity(cleanCode, res.playerId, res.playerToken);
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
      <div
        className="min-h-screen bg-slate-950 flex flex-col relative isolate"
        data-poster-on={roomPosterUrl ? '1' : undefined}
        data-poster-tone={roomPosterUrl ? posterTone ?? undefined : undefined}
      >
        <RoomBackdrop posterUrl={roomPosterUrl} />
        <LiveDanmakuOverlay />
        <RoomChatDock />
        <Header />
        <main key={roomState.status} className="flex-1 pb-24 animate-phase-in">
          {roomState.status === 'WAITING' && <LobbyView />}
          {roomState.status === 'SPINNING' && (
            roomState.config?.spinMode === 'NEW_V2' ? <SpinEventView /> : <SpinView />
          )}
          {roomState.status === 'CAPTAIN_PICK' && <CaptainAssignView />}
          {roomState.status === 'MINIGAME' && <MinigameView />}
          {roomState.status === 'DRAFTING' && <DraftArenaView />}
          {roomState.status === 'FINISHED' && <SummaryView />}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col">
      <SiteHeader activeTab={activeTab} onNavigate={navigateTab} />

      {activeTab === 'HISTORY' && (
        <main className="flex-1 pb-16">
          <HistoryView />
        </main>
      )}

      {activeTab === 'LEADERBOARD' && (
        <main className="flex-1 pb-16">
          <LeaderboardView />
        </main>
      )}

      {activeTab === 'ACCOUNT' && (
        <main className="flex-1 pb-16">
          <AccountView />
        </main>
      )}

      {activeTab === 'PAYMENT' && (
        <main className="flex-1 pb-16">
          <PaymentCalculatorView
            mode={paymentMode}
            shareCode={paymentShareCode || undefined}
            onOpenShare={(code) => {
              const upper = code.toUpperCase();
              window.history.pushState({}, '', `/payment/${upper}`);
              setPaymentShareCode(upper);
              setPaymentMode('share');
              setActiveTab('PAYMENT');
            }}
            onOpenEditor={() => {
              window.history.pushState({}, '', '/payment/new');
              setPaymentShareCode('');
              setPaymentMode('edit');
            }}
            onCloseEditor={() => {
              window.history.pushState({}, '', '/payment');
              setPaymentShareCode('');
              setPaymentMode('list');
            }}
          />
        </main>
      )}

      {activeTab === 'CHANGELOG' && (        <main className="flex-1 pb-16">
          <ChangelogView
            slug={changelogSlug}
            onSelect={(value) => {
              const normalized = value.toLowerCase();
              setChangelogSlug(normalized);
              window.history.pushState({}, '', normalized ? `/changelog/${normalized}` : '/changelog');
            }}
          />
        </main>
      )}

      {activeTab === 'ADMIN' && <AdminView />}

      {activeTab === 'RECAP' && (
        <main className="flex-1 pb-16">
          <RecapView />
        </main>
      )}

      {activeTab === 'ROUNDS' && (
        <main className="flex-1 pb-16">
          <RoundStatsView key={roundRouteVersion} />
        </main>
      )}

      {(activeTab === 'CREATE' || activeTab === 'JOIN') && (
        <main className="flex-1 relative flex justify-center px-4 py-10 md:py-14">
          {/* Background radial glow */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] max-w-full h-[600px] bg-brand-500/10 rounded-full blur-[120px] pointer-events-none" />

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

            {!initialized ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-10 flex flex-col items-center gap-3 text-slate-400">
                <Loader2 className="h-7 w-7 animate-spin text-brand-400" />
                <span className="text-sm">Đang kiểm tra đăng nhập...</span>
              </div>
            ) : !user ? (
              <div className="space-y-4">
                {initialUrlRoom && (
                  <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center text-xs text-amber-200">
                    Bạn được mời vào phòng{' '}
                    <span className="font-mono font-bold text-amber-300">{initialUrlRoom}</span>.
                    Đăng nhập để tiếp tục.
                  </p>
                )}
                <AuthPanel
                  subtitle="Đăng nhập hoặc tạo tài khoản để tạo phòng, tham gia phòng và giữ hồ sơ thi đấu của bạn."
                  onSuccess={() => setActiveTab(initialUrlRoom ? 'JOIN' : 'CREATE')}
                />
              </div>
            ) : (
              <>
                {/* Account identity */}
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerAvatar
                      displayName={user.displayName}
                      avatarUrl={user.avatarUrl}
                      cosmetics={user.cosmetics}
                      className="h-11 w-11 border border-slate-700 rounded-full"
                    />
                    <div className="min-w-0">
                      <PlayerName
                        displayName={user.displayName}
                        cosmetics={user.cosmetics}
                        className="font-bold text-white"
                      />
                      <p className="text-[11px] text-slate-400">
                        @{user.username} · {user.score} điểm
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTab('ACCOUNT')}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Chỉnh sửa
                  </button>
                </div>

                {/* Tab Selector */}
                <div className="p-1 bg-slate-900 border border-slate-800 rounded-xl grid grid-cols-2 gap-1">
                  <button
                    onClick={() => setActiveTab('CREATE')}
                    className={`py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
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
                    className={`py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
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

                  {activeTab === 'CREATE' ? (
                    <form onSubmit={handleCreateRoom} className="space-y-4">
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Phòng sẽ dùng tên hiển thị, điểm và ảnh đại diện từ tài khoản của bạn.
                        Bạn có thể chỉnh các thông tin này trong mục Tài khoản.
                      </p>
                      <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full py-3.5 bg-gradient-to-r from-brand-500 to-emerald-400 hover:from-brand-600 hover:to-emerald-500 disabled:opacity-50 text-slate-950 font-black rounded-xl shadow-lg shadow-brand-500/20 transition-all flex items-center justify-center gap-2 text-sm cursor-pointer"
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
                      <button
                        type="submit"
                        disabled={isLoading || !roomCodeInput.trim()}
                        className="w-full py-3.5 bg-gradient-to-r from-brand-500 to-emerald-400 hover:from-brand-600 hover:to-emerald-500 disabled:opacity-50 text-slate-950 font-black rounded-xl shadow-lg shadow-brand-500/20 transition-all flex items-center justify-center gap-2 text-sm cursor-pointer"
                      >
                        <span>{isLoading ? 'Đang tham gia...' : 'Gia Nhập Phòng Đấu'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </form>
                  )}
                </div>
              </>
            )}

            <div className="text-center text-xs text-slate-500">
              Hỗ trợ chuẩn thể thức Snake Draft • Tự động cân bằng ELO/MMR • Đếm ngược Realtime
            </div>
          </div>
        </main>
      )}
    </div>
  );
};
export default App;
