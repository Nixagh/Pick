import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BadgeView } from '@banpick/shared';
import { BADGE_RARITY_LABELS, BADGE_RARITY_STYLES, formatBadgeDate } from '../lib/badgeUi';
import { BadgeIcon } from './BadgeIcon';

interface Props {
  badge: BadgeView;
  className?: string;
  showLabel?: boolean;
}

const CARD_WIDTH = 264;
const SHOW_DELAY_MS = 120;
const EDGE_GAP = 8;

/**
 * Bảng phóng to của một huy hiệu khi rê chuột vào icon. Dựng qua portal và `position: fixed`
 * vì ô bảng xếp hạng cắt phần tràn và mọi cách nôi dòng tại chỗ đều làm giãn hàng.
 * `z-[85]` vì icon cũng hiện trong modal soạn huy hiệu, nền mờ của modal ở `z-[80]`.
 */
const BadgePreviewCard: React.FC<{ badge: BadgeView; anchor: DOMRect }> = ({ badge, anchor }) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: anchor.left, top: anchor.bottom });

  useLayoutEffect(() => {
    const height = cardRef.current?.getBoundingClientRect().height ?? 0;
    const below = anchor.bottom + EDGE_GAP;
    const flip = below + height > window.innerHeight - EDGE_GAP;
    setPos({
      left: Math.min(
        Math.max(EDGE_GAP, anchor.left + anchor.width / 2 - CARD_WIDTH / 2),
        Math.max(EDGE_GAP, window.innerWidth - CARD_WIDTH - EDGE_GAP)
      ),
      top: flip ? Math.max(EDGE_GAP, anchor.top - EDGE_GAP - height) : below,
    });
  }, [anchor]);

  return (
    <div
      ref={cardRef}
      aria-hidden="true"
      className="animate-fade-in pointer-events-none fixed z-[85] rounded-xl border border-slate-700 bg-slate-900/95 p-3 shadow-2xl backdrop-blur-sm"
      style={{ left: pos.left, top: pos.top, width: CARD_WIDTH }}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm font-bold leading-tight text-white">{badge.name}</p>
        <span
          className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${BADGE_RARITY_STYLES[badge.rarity]}`}
        >
          {BADGE_RARITY_LABELS[badge.rarity]}
        </span>
      </div>
      <span
        className="mx-auto mt-2.5 flex h-32 w-32 items-center justify-center rounded-2xl border"
        style={{
          color: badge.color,
          borderColor: `${badge.color}55`,
          backgroundColor: `${badge.color}1a`,
        }}
      >
        <BadgeIcon
          iconType={badge.iconType}
          iconValue={badge.iconValue}
          color={badge.color}
          className="h-[112px] w-[112px]"
          style={{ fontSize: 96 }}
        />
      </span>
      {badge.description && (
        <p className="mt-2.5 text-[11px] leading-snug text-slate-300">{badge.description}</p>
      )}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-500">
        {badge.milestone !== undefined && <span>Mốc: {badge.milestone}</span>}
        {typeof badge.metricValue === 'number' && <span>Giá trị: {badge.metricValue}</span>}
        {badge.awardedAt && <span>Đạt {formatBadgeDate(badge.awardedAt)}</span>}
      </div>
    </div>
  );
};

export const AchievementBadge: React.FC<Props> = ({ badge, className = '', showLabel = false }) => {
  const chipRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<number>();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);

  const label = [
    badge.name,
    badge.description,
    typeof badge.metricValue === 'number' ? `Giá trị: ${badge.metricValue}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const hide = (): void => {
    window.clearTimeout(timerRef.current);
    setAnchor(null);
  };

  // Chuột phải rê một quãng ngắn mới hiện để lướt qua cả hàng không bị nháy bảng.
  const scheduleShow = (): void => {
    if (!window.matchMedia('(hover: hover)').matches) return;
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      const chip = chipRef.current;
      if (chip) setAnchor(chip.getBoundingClientRect());
    }, SHOW_DELAY_MS);
  };

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  // Bảng neo theo vị trí cũ nên cuộn trang phải đóng lại, không để nó treo giữa màn hình.
  useEffect(() => {
    if (!anchor) return;
    const close = (): void => setAnchor(null);
    window.addEventListener('scroll', close, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', close, { capture: true });
  }, [anchor]);

  return (
    <>
      <span
        ref={chipRef}
        aria-label={label}
        role="img"
        onMouseEnter={scheduleShow}
        onMouseLeave={hide}
        className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${className}`}
        style={{
          color: badge.color,
          borderColor: `${badge.color}55`,
          backgroundColor: `${badge.color}1a`,
        }}
      >
        <BadgeIcon
          iconType={badge.iconType}
          iconValue={badge.iconValue}
          color={badge.color}
          className="h-[18px] w-[18px]"
        />
        {!showLabel && badge.milestone !== undefined && (
          <span className="tabular-nums">{badge.milestone}</span>
        )}
        {showLabel && <span className="whitespace-nowrap">{badge.name}</span>}
      </span>
      {anchor && createPortal(<BadgePreviewCard badge={badge} anchor={anchor} />, document.body)}
    </>
  );
};
