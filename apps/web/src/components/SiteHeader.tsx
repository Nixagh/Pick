import React, { useEffect, useRef, useState } from 'react';
import { History as HistoryIcon, Trophy, Coins, LogIn, ScrollText, Shield, Home, BarChart3 } from 'lucide-react';
import { compareAppVersions } from '@banpick/shared';
import { SettingsModal } from './SettingsModal';
import { AccountMenu } from './AccountMenu';
import { useAuthStore } from '../store/useAuthStore';
import { GachaModal } from './cosmetics/GachaModal';

export type SiteTab = 'JOIN' | 'CREATE' | 'ADMIN' | 'HISTORY' | 'LEADERBOARD' | 'ROUNDS' | 'ACCOUNT' | 'PAYMENT' | 'CHANGELOG' | 'RECAP';

interface SiteHeaderProps {
  activeTab: SiteTab;
  onNavigate: (tab: SiteTab) => void;
}

/**
 * Quy ước: người dùng đã chốt nâng nav chính lên 6 mục (thêm Round stats). Các mục
 * ngoài nav (Tài khoản, Recap) vẫn vào qua dropdown tài khoản hoặc nút trong trang.
 */
const NAV_ITEMS: { tab: SiteTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { tab: 'CREATE', label: 'Trang chủ', icon: Home },
  { tab: 'HISTORY', label: 'Lịch sử', icon: HistoryIcon },
  { tab: 'LEADERBOARD', label: 'Xếp hạng', icon: Trophy },
  { tab: 'ROUNDS', label: 'Round stats', icon: BarChart3 },
  { tab: 'PAYMENT', label: 'Chia tiền', icon: Coins },
  { tab: 'CHANGELOG', label: 'Cập nhật', icon: ScrollText },
];

const SEEN_KEY = 'changelog_seen_version';
const readSeenVersion = (): string => localStorage.getItem(SEEN_KEY) ?? '';

export const SiteHeader: React.FC<SiteHeaderProps> = ({ activeTab, onNavigate }) => {
  const user = useAuthStore((state) => state.user);
  const [gachaOpen, setGachaOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [seenVersion, setSeenVersion] = useState(readSeenVersion);
  const barRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const isHome = activeTab === 'CREATE' || activeTab === 'JOIN';
  // Máy chưa từng xem mốc nào tính là chưa đọc; `compareAppVersions` trả 0 khi thiếu dữ liệu nên phải xét riêng.
  const hasUnread = !seenVersion || compareAppVersions(`v${__APP_VERSION__}`, seenVersion) > 0;

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const write = (): void => {
      document.documentElement.style.setProperty('--site-header-h', `${Math.round(bar.getBoundingClientRect().height)}px`);
    };
    write();
    const observer = new ResizeObserver(write);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  // Nav co lại khi màn hẹp nên tab đang bật phải luôn nằm trong tầm nhìn.
  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    active?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [activeTab, user]);

  // Vào tab Cập nhật là coi như đã đọc bản hiện tại, dấu chấm tắt trên máy này.
  useEffect(() => {
    if (activeTab !== 'CHANGELOG') return;
    const current = `v${__APP_VERSION__}`;
    localStorage.setItem(SEEN_KEY, current);
    setSeenVersion(current);
  }, [activeTab]);

  return (
    <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur-md sticky top-0 z-50">
      {/* Một dòng duy nhất: nav là phần co giãn được nên màn hẹp chỉ cuộn nav, không dồn header thành hai hàng. */}
      <div ref={barRef} className="max-w-7xl mx-auto flex items-center justify-between gap-x-4 px-4 py-3 lg:px-8">
        <div className="flex min-w-0 shrink-0 items-center gap-3">
          <button onClick={() => onNavigate('CREATE')} className="flex shrink-0 items-center gap-3 text-left cursor-pointer">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-brand-600 to-emerald-400 flex items-center justify-center shadow-lg shadow-brand-500/20">
              <Shield className="w-5 h-5 text-slate-950 font-bold" />
            </div>
            <div className="hidden lg:block">
              <h1 className="text-lg font-bold tracking-tight text-white">AutoChess BanPick</h1>
              <p className="text-xs text-slate-400">Đấu trường chia đội Realtime</p>
            </div>
          </button>
          {/* Nút riêng chứ không nằm trong h1: nhét button vào button là HTML sai. */}
          <button
            type="button"
            onClick={() => onNavigate('CHANGELOG')}
            title={`Phiên bản ${__APP_VERSION__} — xem lịch sử cập nhật`}
            aria-label={`Phiên bản ${__APP_VERSION__}, mở lịch sử cập nhật`}
            className="hidden lg:inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-brand-500/35 bg-brand-500/15 px-2.5 py-1 text-[11px] font-bold text-brand-50 transition-colors hover:bg-brand-500/25"
          >
            <span>PRO</span>
            <span className="text-brand-50/40">·</span>
            <span className="font-mono font-semibold text-emerald-300">v{__APP_VERSION__}</span>
          </button>
        </div>

        <div className="ml-auto flex min-w-0 max-w-full items-center gap-2">
          <nav ref={navRef} className="flex min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {NAV_ITEMS.map(({ tab, label, icon: Icon }) => {
              const isActive = tab === 'CREATE' ? isHome : activeTab === tab;
              return (
                <button
                  key={tab}
                  onClick={() => onNavigate(tab)}
                  title={label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-2 text-xs font-bold transition-colors cursor-pointer sm:px-3 ${
                    isActive
                      ? 'bg-brand-500/15 text-emerald-300 border-brand-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800 border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="hidden sm:inline">{label}</span>
                  {tab === 'CHANGELOG' && hasUnread && (
                    <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-slate-900" />
                  )}
                </button>
              );
            })}
          </nav>
          {user ? (
            <>
              <button
                type="button"
                onClick={() => setGachaOpen(true)}
                title="Mở gacha ngoại trang"
                className="flex shrink-0 items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
              >
                <Coins className="h-3.5 w-3.5" />
                {user.gachaTokens || 0}
              </button>
              <AccountMenu user={user} onNavigate={onNavigate} onOpenSettings={() => setSettingsOpen(true)} />
            </>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('ACCOUNT')}
              title="Đăng nhập hoặc tạo tài khoản"
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 text-xs font-bold text-slate-300 transition-colors hover:bg-slate-700 hover:text-white cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              <span className="hidden sm:inline">Đăng nhập</span>
            </button>
          )}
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
