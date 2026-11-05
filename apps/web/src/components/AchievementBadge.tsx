import React from 'react';
import type { BadgeView } from '@banpick/shared';
import { BadgeIcon } from './BadgeIcon';

interface Props {
  badge: BadgeView;
  className?: string;
  showLabel?: boolean;
}

export const AchievementBadge: React.FC<Props> = ({
  badge,
  className = '',
  showLabel = false,
}) => {
  const metricLabel =
    typeof badge.metricValue === 'number' ? `\nGiá trị: ${badge.metricValue}` : '';
  const label = `${badge.name}\n${badge.description}${metricLabel}`;

  return (
    <span
      title={label}
      aria-label={label}
      role="img"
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
  );
};
