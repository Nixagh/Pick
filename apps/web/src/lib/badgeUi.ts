import type {
  BadgeMetricFilters,
  BadgeRarity,
  BadgeRule,
  BadgeWindow,
} from '@banpick/shared';
import {
  BADGE_ICON_ASSET_VERSION,
  BADGE_METRIC_LABELS,
  MINIGAME_DEFINITIONS,
} from '@banpick/shared';

const SERVER_URL = import.meta.env.VITE_BACKEND_URL || '';

export const BADGE_RARITY_STYLES: Record<BadgeRarity, string> = {
  COMMON: 'border-slate-600/60 bg-slate-800/60 text-slate-300',
  RARE: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  EPIC: 'border-violet-500/40 bg-violet-500/10 text-violet-300',
  LEGENDARY: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  MYTHIC: 'border-fuchsia-500/50 bg-fuchsia-500/10 text-fuchsia-300',
  UNIQUE:
    'border-rose-400/60 bg-gradient-to-r from-rose-500/15 via-amber-500/15 to-cyan-500/15 text-rose-200',
};

export const BADGE_RARITY_LABELS: Record<BadgeRarity, string> = {
  COMMON: 'Thường',
  RARE: 'Hiếm',
  EPIC: 'Sử thi',
  LEGENDARY: 'Huyền thoại',
  MYTHIC: 'Thần thoại',
  UNIQUE: 'Độc nhất',
};

/**
 * Icon dựng sẵn có tên file cố định nên phá cache bằng `?v=`; ảnh admin tải lên
 * đã mang timestamp trong tên file, giữ nguyên đường dẫn.
 */
export const resolveBadgeIconUrl = (url: string): string => {
  if (!url) return '';
  const withVersion =
    /^\/media\/badges\/[\w.-]+\.svg$/i.test(url) && !url.includes('?')
      ? `${url}?v=${BADGE_ICON_ASSET_VERSION}`
      : url;
  if (/^https?:\/\//i.test(withVersion)) return withVersion;
  if (withVersion.startsWith('/')) return `${SERVER_URL.replace(/\/+$/, '')}${withVersion}`;
  return withVersion;
};

export const describeBadgeWindow = (window?: BadgeWindow): string => {
  if (!window || window.kind === 'ALL_TIME') return 'toàn thời gian';
  return `${window.size} trận gần nhất`;
};

const ROLE_FILTER_LABELS: Record<NonNullable<BadgeMetricFilters['role']>, string> = {
  CAPTAIN: 'khi làm đội trưởng',
  MEMBER: 'khi không làm đội trưởng',
  HOST: 'khi làm chủ phòng',
};

const BET_OUTCOME_LABELS: Record<NonNullable<BadgeMetricFilters['betOutcome']>, string> = {
  WIN: 'kèo thắng',
  LOSS: 'kèo thua',
  DRAW: 'kèo hòa',
};

export const describeBadgeFilters = (filters?: BadgeMetricFilters): string => {
  if (!filters) return '';
  const parts: string[] = [];
  if (filters.role) parts.push(ROLE_FILTER_LABELS[filters.role]);
  if (filters.minigame) {
    const name =
      MINIGAME_DEFINITIONS.find((definition) => definition.id === filters.minigame)?.name ||
      filters.minigame;
    parts.push(`trò ${name}`);
  }
  if (filters.minigameContext) {
    parts.push(filters.minigameContext === 'FIRST_PICK' ? 'phiên đầu draft' : 'phiên pick đội viên');
  }
  if (filters.clanId) parts.push(`tộc/hệ ${filters.clanId}`);
  if (filters.teamCount !== undefined) parts.push(`phòng ${filters.teamCount} đội`);
  if (filters.betOutcome) parts.push(BET_OUTCOME_LABELS[filters.betOutcome]);
  return parts.length > 0 ? ` (${parts.join(', ')})` : '';
};

export const describeBadgeRule = (rule: BadgeRule | null): string => {
  if (!rule) return 'Trao thủ công';

  if (rule.type === 'TOP_METRIC') {
    const metric = BADGE_METRIC_LABELS[rule.metric];
    const order = rule.order === 'ASC' ? 'thấp nhất' : 'cao nhất';
    return `${metric} ${order} · ${describeBadgeWindow(rule.window)}${describeBadgeFilters(
      rule.filters
    )}`;
  }
  if (rule.type === 'THRESHOLD') {
    const comparator =
      rule.comparator === 'GTE' ? '≥' : rule.comparator === 'LTE' ? '≤' : '=';
    return `${BADGE_METRIC_LABELS[rule.metric]} ${comparator} ${rule.value} · ${describeBadgeWindow(
      rule.window
    )}${describeBadgeFilters(rule.filters)}`;
  }
  if (rule.type === 'STREAK') {
    const result =
      rule.result === 'WIN' ? 'thắng' : rule.result === 'LOSS' ? 'thua' : 'hòa';
    return `Chuỗi ${rule.count} trận ${result} · ${describeBadgeWindow(rule.window)}`;
  }
  return `Đứng nhất ≥ ${rule.count} trận · ${describeBadgeWindow(rule.window)}`;
};

export const formatBadgeDate = (timestamp?: number): string => {
  if (!timestamp) return '';
  return new Date(timestamp).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};
