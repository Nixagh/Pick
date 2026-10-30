import type { BadgeRarity, BadgeRule, BadgeWindow } from '@banpick/shared';
import { BADGE_METRIC_LABELS } from '@banpick/shared';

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

export const resolveBadgeIconUrl = (url: string): string => {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/')) return `${SERVER_URL.replace(/\/+$/, '')}${url}`;
  return url;
};

export const describeBadgeWindow = (window?: BadgeWindow): string => {
  if (!window || window.kind === 'ALL_TIME') return 'toàn thời gian';
  return `${window.size} trận gần nhất`;
};

export const describeBadgeRule = (rule: BadgeRule | null): string => {
  if (!rule) return 'Trao thủ công';

  if (rule.type === 'TOP_METRIC') {
    const metric = BADGE_METRIC_LABELS[rule.metric];
    const order = rule.order === 'ASC' ? 'thấp nhất' : 'cao nhất';
    return `${metric} ${order} · ${describeBadgeWindow(rule.window)}`;
  }
  if (rule.type === 'THRESHOLD') {
    const comparator =
      rule.comparator === 'GTE' ? '≥' : rule.comparator === 'LTE' ? '≤' : '=';
    return `${BADGE_METRIC_LABELS[rule.metric]} ${comparator} ${rule.value}`;
  }
  if (rule.type === 'STREAK') {
    const result =
      rule.result === 'WIN' ? 'thắng' : rule.result === 'LOSS' ? 'thua' : 'hòa';
    return `Chuỗi ${rule.count} trận ${result}`;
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
