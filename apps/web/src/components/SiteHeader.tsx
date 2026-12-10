import React, { useState } from 'react';
import { Shield, History as HistoryIcon, Trophy, UserRound, LayoutDashboard, Home, Coins, ScrollText, Settings as SettingsIcon } from 'lucide-react';
import { SettingsModal } from './SettingsModal';
import { useAuthStore } from '../store/useAuthStore';
import { PlayerAvatar } from './PlayerAvatar';
import { GachaModal } from './cosmetics/GachaModal';

export type SiteTab = 'JOIN' | 'CREATE' | 'ADMIN' | 'HISTORY' | 'LEADERBOARD' | 'ACCOUNT' | 'PAYMENT' | 'CHANGELOG';

interface SiteHeaderProps {
  activeTab: SiteTab;
  onNavigate: (tab: SiteTab) => void;
}

const NAV_ITEMS: { tab: SiteTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { tab: 'CREATE', label: 'Trang chủ', icon: Home },
  { tab: 'HISTORY', label: 'Lịch sử', icon: HistoryIcon },
  { tab: 'LEADERBOARD', label: 'Xếp hạng', icon: Trophy },
  { tab: 'PAYMENT', label: 'Chia tiền', icon: Coins },
  { tab: 'ACCOUNT', label: 'Tài khoản', icon: UserRound },
  // Tab cập nhật đọc tệp tĩnh nên khách chưa đăng nhập vẫn xem được.
  { tab: 'CHANGELOG', label: 'Cập nhật', icon: ScrollText },
  { tab: 'ADMIN', label: 'Quản trị', icon: LayoutDashboard },
];

export const SiteHeader: React.FC<SiteHeaderProps> = ({ activeTab, onNavigate }) => {
  const user = useAuthStore((state) => state.user);
  const [gachaOpen, setGachaOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const isHome = activeTab === 'CREATE' || activeTab === 'JOIN';

  return (
    <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur-md sticky top-0 z-50">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 lg:px-8">
        <button
          onClick={() => onNavigate('CREATE')}
          className="flex shrink-0 items-center gap-3 text-left cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-brand-600 to-emerald-400 flex items-center justify-center shadow-lg shadow-brand-500/20">
            <Shield className="w-5 h-5 text-slate-950 font-bold" />
          </div>
          <div className="hidden lg:block">
            <h1 className="text-lg font-bold tracking-tight text-white flex items-center gap-2">
              AutoChess BanPick
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-brand-500/20 text-brand-400 border border-brand-500/30">
                PRO
              </span>
            </h1>
            <p className="text-xs text-slate-400">Đấu trường chia đội Realtime</p>
          </div>
        </button>

        <div className="ml-auto flex items-center gap-2">
          {user && (
            <div className="flex items-center gap-2">
              <PlayerAvatar
                displayName={user.displayName}
                avatarUrl={user.avatarUrl}
                cosmetics={user.cosmetics}
                className="h-8 w-8 rounded-full border border-slate-700"
              />
              <button
                type="button"
                onClick={() => setGachaOpen(true)}
                title="Mở gacha ngoại trang"
                className="flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/20"
              >
                <Coins className="h-3.5 w-3.5" />
                {user.gachaTokens || 0}
              </button>
            </div>
          )}
          <nav className="flex items-center gap-1.5 overflow-x-auto">
            {/* Trang quản trị có ô nhập token ngay trong đó, nên chỉ ẩn nav khi chưa đăng nhập. */}
            {NAV_ITEMS.filter(({ tab }) => tab !== 'ADMIN' || !!user).map(({ tab, label, icon: Icon }) => {
              const isActive = tab === 'CREATE' ? isHome : activeTab === tab;
              return (
                <button
                  key={tab}
                  onClick={() => onNavigate(tab)}
                  title={label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-brand-500/15 text-brand-300 border-brand-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800 border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </nav>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="Cài đặt âm thanh và nhạc nền"
            aria-label="Cài đặt"
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2 py-2 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-700 hover:text-white"
          >
            <SettingsIcon className="h-4 w-4 text-brand-400" />
            <span className="hidden xl:inline">Cài đặt</span>
          </button>
        </div>
      </div>
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <GachaModal
        open={gachaOpen}
        onClose={() => setGachaOpen(false)}
        onOpenCollection={() => {
          setGachaOpen(false);
          onNavigate('ACCOUNT');
        }}
      />
    </header>
  );
};
