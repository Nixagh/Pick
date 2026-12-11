import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, LayoutDashboard, Settings as SettingsIcon, UserRound } from 'lucide-react';
import { PlayerAvatar } from './PlayerAvatar';
import type { SiteTab } from './SiteHeader';
import type { AuthUser } from '../lib/authApi';

/** Bề rộng panel, khớp lớp `w-[14.5rem]` — cần số thật để kẹp menu vào trong màn hình. */
const MENU_WIDTH = 232;
const GAP = 8;

interface AccountMenuProps {
  user: AuthUser;
  onNavigate: (tab: SiteTab) => void;
  onOpenSettings: () => void;
}

/**
 * Cụm tài khoản ở góc phải: avatar mở dropdown chứa các mục không đáng chiếm chỗ trên hàng nav.
 * Panel cổng xuống <body> vì header có backdrop-filter, mà backdrop-filter biến header thành
 * containing block của descendant position:fixed — đặt trong header thì toạ độ sai và menu bị cắt.
 */
export const AccountMenu: React.FC<AccountMenuProps> = ({ user, onNavigate, onOpenSettings }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);

  useLayoutEffect(() => {
    if (!open) return;
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({
      top: rect.bottom + GAP,
      left: Math.max(12, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 12)),
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    const close = (): void => setOpen(false);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    // Menu neo theo vị trí trigger nên cuộn hoặc đổi cỡ là lệch, thà đóng còn hơn trôi.
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
      return;
    }
    if (restoreFocus.current) {
      restoreFocus.current = false;
      triggerRef.current?.focus();
    }
  }, [open]);

  const items: { label: string; icon: React.ComponentType<{ className?: string }>; hint?: string; run: () => void }[] = [
    { label: 'Tài khoản', icon: UserRound, run: () => onNavigate('ACCOUNT') },
    // Trang quản trị có ô nhập token riêng nên chỉ hiện khi đã đăng nhập, giống điều kiện ở nav.
    { label: 'Quản trị', icon: LayoutDashboard, run: () => onNavigate('ADMIN') },
    { label: 'Cài đặt', icon: SettingsIcon, hint: 'âm thanh', run: onOpenSettings },
  ];

  const pick = (run: () => void): void => {
    setOpen(false);
    run();
  };

  const moveFocus = (index: number, step: number): void => {
    const nodes = panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [];
    if (!nodes.length) return;
    const next = (index + step + nodes.length) % nodes.length;
    nodes[next].focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent): void => {
    const nodes = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const current = nodes.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveFocus(current, 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(current, -1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      nodes[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      nodes[nodes.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          restoreFocus.current = true;
          setOpen((value) => !value);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="site-account-menu"
        aria-label={`Menu của ${user.displayName}`}
        className={`flex shrink-0 items-center gap-0.5 rounded-full border p-0.5 transition-colors cursor-pointer ${
          open ? 'border-brand-500/40 bg-brand-500/10' : 'border-transparent hover:border-slate-700'
        }`}
      >
        <PlayerAvatar
          displayName={user.displayName}
          avatarUrl={user.avatarUrl}
          cosmetics={user.cosmetics}
          zoomable={false}
          className="h-8 w-8 rounded-full border border-slate-700"
        />
        <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && createPortal(
        <div
          ref={panelRef}
          id="site-account-menu"
          role="menu"
          aria-label="Tài khoản"
          onKeyDown={handleKeyDown}
          style={{ top: pos.top, left: pos.left, width: MENU_WIDTH }}
          className="fixed z-[70] rounded-xl border border-slate-700 bg-slate-900 p-1.5 shadow-2xl shadow-black/50"
        >
          <div className="border-b border-slate-800 px-2.5 pb-2.5 pt-1.5">
            <p className="truncate text-[13px] font-bold text-white">{user.displayName}</p>
            {user.username && <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">@{user.username}</p>}
          </div>
          {items.map(({ label, icon: Icon, hint, run }, index) => (
            <React.Fragment key={label}>
              {index === 2 && <div className="my-1.5 h-px bg-slate-800" />}
              <button
                type="button"
                role="menuitem"
                onClick={() => pick(run)}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-semibold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                <span className="flex-1">{label}</span>
                {hint && <span className="text-[10px] text-slate-600">{hint}</span>}
              </button>
            </React.Fragment>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
};
