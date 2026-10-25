import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

// Stack các modal đang mở để Escape/Tab chỉ áp dụng cho modal trên cùng.
const openModals: symbol[] = [];

// modal lồng nhau (chi tiết → xác nhận) chỉ được mở khóa khi modal ngoài cùng đóng.
let lockCount = 0;
let savedScrollLock: { html: string; body: string; paddingRight: string } | null = null;

const lockPageScroll = () => {
  lockCount += 1;
  if (lockCount > 1 || savedScrollLock) return;

  const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
  savedScrollLock = {
    html: document.documentElement.style.overflow,
    body: document.body.style.overflow,
    paddingRight: document.body.style.paddingRight,
  };
  document.documentElement.style.overflow = 'hidden';
  document.body.style.overflow = 'hidden';
  if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`;
};

const unlockPageScroll = () => {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount > 0 || !savedScrollLock) return;

  document.documentElement.style.overflow = savedScrollLock.html;
  document.body.style.overflow = savedScrollLock.body;
  document.body.style.paddingRight = savedScrollLock.paddingRight;
  savedScrollLock = null;
};

interface ModalA11yOptions {
  active?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
}

export function useModalA11y<T extends HTMLElement = HTMLDivElement>(
  onClose: () => void,
  { active = true, initialFocusRef }: ModalA11yOptions = {}
) {
  const containerRef = useRef<T>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const container = containerRef.current;
    if (!active || !container) return;

    const modalId = Symbol('modal');
    openModals.push(modalId);
    lockPageScroll();

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const addedTabIndex = !container.hasAttribute('tabindex');
    if (addedTabIndex) container.setAttribute('tabindex', '-1');

    const getFocusable = () =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => element.getClientRects().length > 0
      );

    (initialFocusRef?.current ?? getFocusable()[0] ?? container).focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (openModals[openModals.length - 1] !== modalId) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement as HTMLElement | null;

      if (!activeElement || !container.contains(activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (event.shiftKey && activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      const index = openModals.indexOf(modalId);
      if (index !== -1) openModals.splice(index, 1);
      unlockPageScroll();
      if (addedTabIndex) container.removeAttribute('tabindex');
      if (previousFocus && document.contains(previousFocus)) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [active, initialFocusRef]);

  return containerRef;
}
