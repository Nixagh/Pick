import React, { useState } from 'react';
import { useRoomStore } from '../store/useRoomStore';
import { socket } from '../socket';
import { Shield, Copy, Check, Wifi, WifiOff, LogOut, Link2, Sliders, Crown, Star, Coins } from 'lucide-react';
import { RoomProfileManager } from './RoomProfileManager';
import { DanmakuSettingsModal } from './DanmakuSettingsModal';
import { confirmAction } from '../store/useConfirmStore';
import { SoundControl } from './SoundControl';
import { useAuthStore } from '../store/useAuthStore';
import { GachaModal } from './cosmetics/GachaModal';

export const Header: React.FC = () => {
  const { roomState, currentRole, isConnected, leaveRoom } = useRoomStore();
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isDanmakuModalOpen, setIsDanmakuModalOpen] = useState(false);
  const [gachaOpen, setGachaOpen] = useState(false);
  const authUser = useAuthStore((state) => state.user);

  const copyCode = () => {
    if (roomState?.code) {
      navigator.clipboard.writeText(roomState.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const copyLink = () => {
    if (roomState?.code) {
      const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${roomState.code}`;
      navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const getStatusLabel = () => {
    switch (roomState?.status) {
      case 'WAITING':
        return { text: 'Phòng chờ', color: 'bg-amber-500/10 text-amber-400 border-amber-500/20' };
      case 'SPINNING':
        return { text: 'Đang quay', color: 'bg-purple-500/10 text-purple-400 border-purple-500/20 animate-pulse' };
      case 'CAPTAIN_PICK':
        return { text: 'Chọn Captain', color: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20' };
      case 'DRAFTING':
        return { text: 'Ban / Pick', color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 animate-pulse' };
      case 'FINISHED':
        return { text: 'Hoàn tất', color: 'bg-blue-500/10 text-blue-400 border-blue-500/20' };
      default:
        return { text: 'Sảnh chờ', color: 'bg-slate-800 text-slate-400 border-slate-700' };
    }
  };

  const statusInfo = getStatusLabel();

  return (
    <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur-md sticky top-0 z-50 px-3 sm:px-4 lg:px-8 py-2.5">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        {/* Brand */}
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-brand-600 to-emerald-400 flex items-center justify-center shadow-lg shadow-brand-500/20">
            <Shield className="w-5 h-5 text-slate-950 font-bold" />
          </div>
          <div className="hidden lg:block">
            <h1 className="text-lg font-bold tracking-tight text-white flex items-center gap-2 whitespace-nowrap">
              AutoChess BanPick
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-brand-500/20 text-brand-400 border border-brand-500/30">
                PRO
              </span>
            </h1>
            <p className="text-xs text-slate-400">Đấu trường chia đội Realtime</p>
          </div>
        </div>

        {/* Room Info & Status */}
        {roomState && (
          <div className="flex flex-wrap items-center gap-2">
            <RoomProfileManager />
            {authUser && (
              <button
                type="button"
                onClick={() => setGachaOpen(true)}
                title="Mở gacha mỹ phẩm"
                className="flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/20"
              >
                <Coins className="h-3.5 w-3.5" />
                {authUser.gachaTokens || 0}
              </button>
            )}

            {/* Status Badge */}
            <div className={`px-3 py-1 rounded-full text-xs font-semibold border whitespace-nowrap ${statusInfo.color}`}>
              {statusInfo.text}
            </div>

            {/* Room Code & Copy Link */}
            <div className="flex items-center gap-1 bg-slate-800/80 border border-slate-700 rounded-lg p-1">
              <div className="hidden md:flex items-center px-2 py-0.5 gap-2">
                <span className="text-[10px] sm:text-xs text-slate-400 uppercase tracking-wider font-semibold">Mã:</span>
                <button
                  onClick={copyCode}
                  title="Sao chép mã phòng"
                  className="font-mono text-sm sm:text-base font-bold text-amber-400 tracking-wider hover:text-amber-300 transition-colors cursor-pointer"
                >
                  {roomState.code}
                </button>
                <button
                  onClick={copyCode}
                  title="Sao chép mã phòng"
                  aria-label="Sao chép mã phòng"
                  className="p-1 hover:bg-slate-700 rounded text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* Màn hẹp: chỉ giữ một nút sao chép để header không vỡ thành 3 hàng */}
              <button
                onClick={copyCode}
                title="Sao chép mã phòng"
                className="flex md:hidden items-center gap-1 px-2 py-0.5"
              >
                <span className="font-mono text-sm font-bold text-amber-400 tracking-wider">
                  {roomState.code}
                </span>
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>

              <div className="hidden md:block h-4 w-px bg-slate-700" />

              <button
                onClick={copyLink}
                title="Sao chép đường link tham gia phòng"
                className="hidden md:flex px-2 py-1 bg-slate-900/60 hover:bg-slate-700/80 text-xs font-semibold text-slate-300 hover:text-white rounded-md transition-all items-center gap-1 cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-[11px] text-emerald-400">Đã copy link</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5 text-brand-400" />
                    <span className="hidden lg:inline text-[11px]">Copy Link</span>
                  </>
                )}
              </button>
            </div>

            <SoundControl />

            {/* Danmaku Settings Button for every player */}
            <button
              onClick={() => setIsDanmakuModalOpen(true)}
              title="Cài đặt chữ chạy chat trên màn hình"
              aria-label="Cài đặt chữ chạy"
              className="p-2 rounded-lg border bg-slate-800 text-slate-400 hover:text-white border-slate-700 hover:bg-slate-700 transition-all flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
            >
              <Sliders className="w-4 h-4 text-brand-400" />
              <span className="hidden xl:inline">Chữ chạy</span>
            </button>
            <DanmakuSettingsModal
              isOpen={isDanmakuModalOpen}
              onClose={() => setIsDanmakuModalOpen(false)}
            />

            {/* Role indicator */}
            <div className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs whitespace-nowrap">
              <span className="text-slate-400">Vai trò:</span>
              <span className="font-semibold text-slate-200 flex items-center gap-1">
                {currentRole === 'HOST' ? (
                  <>
                    <Crown className="w-3.5 h-3.5 text-amber-400" />
                    Host
                  </>
                ) : currentRole === 'CAPTAIN' ? (
                  <>
                    <Star className="w-3.5 h-3.5 text-brand-400" />
                    Đội trưởng
                  </>
                ) : (
                  'Người chơi'
                )}
              </span>
            </div>
          </div>
        )}

        {/* Connection status & Leave Room */}
        <div className="ml-auto flex items-center gap-2.5 text-xs">
          {isConnected ? (
            <div className="flex items-center gap-1.5 text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
              <Wifi className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Online</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-rose-400 bg-rose-500/10 px-2.5 py-1 rounded-full border border-rose-500/20">
              <WifiOff className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mất kết nối</span>
            </div>
          )}

          {roomState && (
            <button
              onClick={async () => {
                const confirmed = await confirmAction({
                  title: 'Rời phòng',
                  message: 'Bạn có chắc chắn muốn rời khỏi phòng này?',
                  confirmLabel: 'Rời phòng',
                  tone: 'danger',
                });
                if (!confirmed) return;
                socket.emit('LEAVE_ROOM', { roomCode: roomState.code });
                leaveRoom();
                window.history.pushState({}, '', window.location.pathname);
              }}
              title="Rời khỏi phòng"
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-700 hover:border-rose-500/30 transition-all flex items-center gap-1 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline font-semibold text-xs">Rời phòng</span>
            </button>
          )}
        </div>
      </div>
      <GachaModal open={gachaOpen} onClose={() => setGachaOpen(false)} />
    </header>
  );
};
