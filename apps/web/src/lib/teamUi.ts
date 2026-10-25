import { RoomConfig, RoomState, Team } from '@banpick/shared';
import { TEAM_COLOR_PALETTE, resolveTeamColor, resolveTeamName } from '@banpick/shared';

export interface TeamPalette {
  token: string;
  hex: string;
  text: string;
  textStrong: string;
  bgSoft: string;
  bg: string;
  border: string;
  borderStrong: string;
  hoverBorder: string;
  hoverBg: string;
  panel: string;
  chip: string;
  solid: string;
  shadow: string;
}

const PALETTES: Record<string, TeamPalette> = {
  blue: {
    token: 'blue', hex: '#3b82f6',
    text: 'text-blue-300', textStrong: 'text-blue-400',
    bgSoft: 'bg-blue-500/10', bg: 'bg-blue-500/20',
    border: 'border-blue-500/30', borderStrong: 'border-blue-400', hoverBorder: 'hover:border-blue-400', hoverBg: 'hover:bg-blue-500/10',
    panel: 'bg-blue-950/20 border-blue-500/20',
    chip: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    solid: 'bg-blue-500 text-white', shadow: 'shadow-blue-500/20',
  },
  red: {
    token: 'red', hex: '#ef4444',
    text: 'text-red-300', textStrong: 'text-red-400',
    bgSoft: 'bg-red-500/10', bg: 'bg-red-500/20',
    border: 'border-red-500/30', borderStrong: 'border-red-400', hoverBorder: 'hover:border-red-400', hoverBg: 'hover:bg-red-500/10',
    panel: 'bg-red-950/20 border-red-500/20',
    chip: 'bg-red-500/20 text-red-300 border-red-500/30',
    solid: 'bg-red-500 text-white', shadow: 'shadow-red-500/20',
  },
  emerald: {
    token: 'emerald', hex: '#10b981',
    text: 'text-emerald-300', textStrong: 'text-emerald-400',
    bgSoft: 'bg-emerald-500/10', bg: 'bg-emerald-500/20',
    border: 'border-emerald-500/30', borderStrong: 'border-emerald-400', hoverBorder: 'hover:border-emerald-400', hoverBg: 'hover:bg-emerald-500/10',
    panel: 'bg-emerald-950/20 border-emerald-500/20',
    chip: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    solid: 'bg-emerald-500 text-white', shadow: 'shadow-emerald-500/20',
  },
  amber: {
    token: 'amber', hex: '#f59e0b',
    text: 'text-amber-300', textStrong: 'text-amber-400',
    bgSoft: 'bg-amber-500/10', bg: 'bg-amber-500/20',
    border: 'border-amber-500/30', borderStrong: 'border-amber-400', hoverBorder: 'hover:border-amber-400', hoverBg: 'hover:bg-amber-500/10',
    panel: 'bg-amber-950/20 border-amber-500/20',
    chip: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    solid: 'bg-amber-500 text-white', shadow: 'shadow-amber-500/20',
  },
  violet: {
    token: 'violet', hex: '#8b5cf6',
    text: 'text-violet-300', textStrong: 'text-violet-400',
    bgSoft: 'bg-violet-500/10', bg: 'bg-violet-500/20',
    border: 'border-violet-500/30', borderStrong: 'border-violet-400', hoverBorder: 'hover:border-violet-400', hoverBg: 'hover:bg-violet-500/10',
    panel: 'bg-violet-950/20 border-violet-500/20',
    chip: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
    solid: 'bg-violet-500 text-white', shadow: 'shadow-violet-500/20',
  },
  sky: {
    token: 'sky', hex: '#0ea5e9',
    text: 'text-sky-300', textStrong: 'text-sky-400',
    bgSoft: 'bg-sky-500/10', bg: 'bg-sky-500/20',
    border: 'border-sky-500/30', borderStrong: 'border-sky-400', hoverBorder: 'hover:border-sky-400', hoverBg: 'hover:bg-sky-500/10',
    panel: 'bg-sky-950/20 border-sky-500/20',
    chip: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
    solid: 'bg-sky-500 text-white', shadow: 'shadow-sky-500/20',
  },
  rose: {
    token: 'rose', hex: '#f43f5e',
    text: 'text-rose-300', textStrong: 'text-rose-400',
    bgSoft: 'bg-rose-500/10', bg: 'bg-rose-500/20',
    border: 'border-rose-500/30', borderStrong: 'border-rose-400', hoverBorder: 'hover:border-rose-400', hoverBg: 'hover:bg-rose-500/10',
    panel: 'bg-rose-950/20 border-rose-500/20',
    chip: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    solid: 'bg-rose-500 text-white', shadow: 'shadow-rose-500/20',
  },
  lime: {
    token: 'lime', hex: '#84cc16',
    text: 'text-lime-300', textStrong: 'text-lime-400',
    bgSoft: 'bg-lime-500/10', bg: 'bg-lime-500/20',
    border: 'border-lime-500/30', borderStrong: 'border-lime-400', hoverBorder: 'hover:border-lime-400', hoverBg: 'hover:bg-lime-500/10',
    panel: 'bg-lime-950/20 border-lime-500/20',
    chip: 'bg-lime-500/20 text-lime-300 border-lime-500/30',
    solid: 'bg-lime-500 text-white', shadow: 'shadow-lime-500/20',
  },
  teal: {
    token: 'teal', hex: '#14b8a6',
    text: 'text-teal-300', textStrong: 'text-teal-400',
    bgSoft: 'bg-teal-500/10', bg: 'bg-teal-500/20',
    border: 'border-teal-500/30', borderStrong: 'border-teal-400', hoverBorder: 'hover:border-teal-400', hoverBg: 'hover:bg-teal-500/10',
    panel: 'bg-teal-950/20 border-teal-500/20',
    chip: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
    solid: 'bg-teal-500 text-white', shadow: 'shadow-teal-500/20',
  },
  fuchsia: {
    token: 'fuchsia', hex: '#d946ef',
    text: 'text-fuchsia-300', textStrong: 'text-fuchsia-400',
    bgSoft: 'bg-fuchsia-500/10', bg: 'bg-fuchsia-500/20',
    border: 'border-fuchsia-500/30', borderStrong: 'border-fuchsia-400', hoverBorder: 'hover:border-fuchsia-400', hoverBg: 'hover:bg-fuchsia-500/10',
    panel: 'bg-fuchsia-950/20 border-fuchsia-500/20',
    chip: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/30',
    solid: 'bg-fuchsia-500 text-white', shadow: 'shadow-fuchsia-500/20',
  },
};

export const getTeamPalette = (color?: string): TeamPalette =>
  (color && PALETTES[color]) || PALETTES.blue;

export const teamColorHex = (color?: string): string => getTeamPalette(color).hex;

export interface TeamView {
  id: string;
  teamIndex: number;
  name: string;
  color: string;
  palette: TeamPalette;
  team?: Team;
}

export const buildTeamViews = (
  config: RoomConfig | undefined,
  teams: RoomState['teams'] | Team[] | undefined,
  numTeams?: number
): TeamView[] => {
  const list: Array<Team & { color?: string }> = Array.isArray(teams)
    ? teams
    : Object.values(teams || {});
  const count = Math.max(numTeams || config?.numCaptains || 0, list.length, 2);
  const views: TeamView[] = [];
  for (let i = 0; i < count; i += 1) {
    const teamIndex = i + 1;
    const team = list.find((t) => t.teamIndex === teamIndex);
    // API lịch sử trả sẵn color của trận; ưu tiên màu đã lưu hơn màu suy ra từ cấu hình.
    const color =
      team?.color ||
      (config
        ? resolveTeamColor(config, i)
        : TEAM_COLOR_PALETTE[i % TEAM_COLOR_PALETTE.length]);
    views.push({
      id: team?.id || `team_${teamIndex}`,
      teamIndex,
      name: team?.name || (config ? resolveTeamName(config, i) : `Đội ${teamIndex}`),
      color,
      palette: getTeamPalette(color),
      team,
    });
  }
  return views;
};
