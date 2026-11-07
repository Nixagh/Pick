import React from 'react';
import type { BadgeRarity, BadgeView } from '@banpick/shared';
import { AchievementBadge } from '../AchievementBadge';
import { BadgeIcon } from '../BadgeIcon';
import { BADGE_RARITY_LABELS, BADGE_RARITY_STYLES } from '../../lib/badgeUi';

interface BadgePreviewProps {
  name: string;
  description?: string;
  iconType: BadgeView['iconType'];
  iconValue: string;
  color: string;
  rarity: BadgeRarity;
  milestone?: number;
  variant?: 'chip' | 'chip-label' | 'collection' | 'bare';
  /** Cạnh icon cho variant "bare" (px). */
  size?: number;
}

/**
 * Xem trước huy hiệu bằng đúng các component hiển thị thật (chip milestone, thẻ bộ sưu tập),
 * để admin thấy trước ở kích thước ngoài người dùng.
 */
export const BadgePreview: React.FC<BadgePreviewProps> = ({
  name,
  description = '',
  iconType,
  iconValue,
  color,
  rarity,
  milestone,
  variant = 'chip',
  size = 18,
}) => {
  const badge: BadgeView = {
    code: 'PREVIEW',
    name,
    description,
    iconType,
    iconValue,
    color,
    rarity,
    milestone,
  };

  if (variant === 'chip') {
    return <AchievementBadge badge={badge} />;
  }

  if (variant === 'chip-label') {
    return <AchievementBadge badge={badge} showLabel />;
  }

  if (variant === 'bare') {
    return (
      <BadgeIcon
        iconType={iconType}
        iconValue={iconValue}
        color={color}
        className="shrink-0"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3">
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
        style={{ color, borderColor: `${color}55`, backgroundColor: `${color}1a` }}
      >
        <BadgeIcon iconType={iconType} iconValue={iconValue} color={color} className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="truncate text-sm font-bold text-white">{name || 'Tên huy hiệu'}</p>
          <span
            className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${BADGE_RARITY_STYLES[rarity]}`}
          >
            {BADGE_RARITY_LABELS[rarity]}
          </span>
        </div>
        {description && (
          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">{description}</p>
        )}
      </div>
    </div>
  );
};
