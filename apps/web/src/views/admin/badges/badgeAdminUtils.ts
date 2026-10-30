import type {
  BadgeAwardMode,
  BadgeDefinitionView,
  BadgeIconType,
  BadgeRarity,
  BadgeRule,
  BadgeTieBreak,
  BadgeTiePolicy,
  BadgeTracking,
} from '@banpick/shared';

export const SERVER_URL = import.meta.env.VITE_BACKEND_URL || '';

export interface BadgeWritePayload {
  name: string;
  description: string;
  iconType: BadgeIconType;
  iconValue: string;
  color: string;
  rarity: BadgeRarity;
  awardMode: BadgeAwardMode;
  tracking: BadgeTracking;
  rule: BadgeRule | null;
  grantLimit: number | null;
  tiePolicy: BadgeTiePolicy;
  tieBreak: BadgeTieBreak;
  active: boolean;
  sortOrder: number;
}

export const definitionToPayload = (
  badge: BadgeDefinitionView,
  overrides: Partial<BadgeWritePayload> = {}
): BadgeWritePayload => ({
  name: badge.name,
  description: badge.description,
  iconType: badge.iconType,
  iconValue: badge.iconValue,
  color: badge.color,
  rarity: badge.rarity,
  awardMode: badge.awardMode,
  tracking: badge.tracking || 'PERMANENT',
  rule: badge.rule,
  grantLimit: badge.grantLimit,
  tiePolicy: badge.tiePolicy,
  tieBreak: badge.tieBreak,
  active: badge.active,
  sortOrder: badge.sortOrder,
  ...overrides,
});

export const awardModeLabel = (mode: BadgeAwardMode): string => {
  if (mode === 'AUTO') return 'Tự động';
  if (mode === 'MANUAL') return 'Trao tay';
  return 'Tự động + trao tay';
};
