import React from 'react';
import {
  ACHIEVEMENT_BADGES,
  AchievementBadgeId,
} from '@banpick/shared';

const BADGE_STYLES: Record<AchievementBadgeId, string> = {
  MOST_WINS: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  MOST_LOSSES: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  MOST_DRAWS: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  LOWEST_AVG: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  MOST_MATCHES: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
};

const BadgeGlyph: React.FC<{ id: AchievementBadgeId }> = ({ id }) => {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (id) {
    case 'MOST_WINS':
      return (
        <svg viewBox="0 0 32 32" aria-hidden="true" className="h-4 w-4">
          <path {...common} d="M16 3l10 4v7c0 7-4.5 12-10 15-5.5-3-10-8-10-15V7l10-4Z" />
          <path {...common} d="M10 15l2.5-4 3.5 3 3.5-3 2.5 4v3H10v-3Z" />
        </svg>
      );
    case 'MOST_LOSSES':
      return (
        <svg viewBox="0 0 32 32" aria-hidden="true" className="h-4 w-4">
          <circle {...common} cx="16" cy="14" r="10" />
          <path {...common} d="M16 7l-3 5 4 2-3 6M12 27l4-3 4 3" />
        </svg>
      );
    case 'MOST_DRAWS':
      return (
        <svg viewBox="0 0 32 32" aria-hidden="true" className="h-4 w-4">
          <path {...common} d="M16 5v21M8 9h16M9 9l-4 8h8L9 9ZM23 9l-4 8h8l-4-8Z" />
          <path {...common} d="M10 27h12" />
        </svg>
      );
    case 'LOWEST_AVG':
      return (
        <svg viewBox="0 0 32 32" aria-hidden="true" className="h-4 w-4">
          <path {...common} d="M16 3l10 6v9c0 6-4 9-10 11-6-2-10-5-10-11V9l10-6Z" />
          <path {...common} d="M10 12l6 6 6-6M16 10v10" />
        </svg>
      );
    case 'MOST_MATCHES':
      return (
        <svg viewBox="0 0 32 32" aria-hidden="true" className="h-4 w-4">
          <circle {...common} cx="16" cy="13" r="8" />
          <path {...common} d="M12 20l-2 9 6-3 6 3-2-9M16 8v5l3 2" />
        </svg>
      );
    default:
      return null;
  }
};

interface Props {
  id: AchievementBadgeId;
  metric?: number;
  className?: string;
  showLabel?: boolean;
}

export const AchievementBadge: React.FC<Props> = ({
  id,
  metric,
  className = '',
  showLabel = false,
}) => {
  const meta = ACHIEVEMENT_BADGES[id];
  const metricLabel = metric === undefined ? '' : `\nGiá trị: ${metric}`;
  const label = `${meta.title}\n${meta.description}${metricLabel}`;
  return (
    <span
      title={label}
      aria-label={label}
      role="img"
      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${BADGE_STYLES[id]} ${className}`}
    >
      <BadgeGlyph id={id} />
      {showLabel && <span className="whitespace-nowrap">{meta.title}</span>}
    </span>
  );
};
