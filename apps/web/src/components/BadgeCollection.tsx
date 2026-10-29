import React from 'react';
import type { BadgeView } from '@banpick/shared';
import { BadgeIcon } from './BadgeIcon';
import {
  BADGE_RARITY_LABELS,
  BADGE_RARITY_STYLES,
  formatBadgeDate,
} from '../lib/badgeUi';

interface BadgeCollectionProps {
  badges: BadgeView[];
  emptyText?: string;
  className?: string;
}

export const BadgeCollection: React.FC<BadgeCollectionProps> = ({
  badges,
  emptyText = 'Chưa có huy hiệu nào.',
  className = '',
}) => {
  if (badges.length === 0) {
    return (
      <div className={`rounded-xl border border-dashed border-slate-700 p-5 text-center text-xs text-slate-500 ${className}`}>
        {emptyText}
      </div>
    );
  }

  return (
    <div className={`grid grid-cols-1 gap-2 sm:grid-cols-2 ${className}`}>
      {badges.map((badge) => (
        <div
          key={badge.code}
          className="flex items-start gap-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3"
        >
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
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
              className="h-5 w-5"
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="truncate text-sm font-bold text-white">{badge.name}</p>
              <span
                className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${BADGE_RARITY_STYLES[badge.rarity]}`}
              >
                {BADGE_RARITY_LABELS[badge.rarity]}
              </span>
            </div>
            {badge.description && (
              <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">
                {badge.description}
              </p>
            )}
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-500">
              {badge.awardedAt && <span>Đạt {formatBadgeDate(badge.awardedAt)}</span>}
              {typeof badge.metricValue === 'number' && (
                <span>Giá trị: {badge.metricValue}</span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
