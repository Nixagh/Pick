export type CosmeticCategory = 'FRAME' | 'ACCESSORY' | 'NAMEPLATE' | 'NAME_COLOR' | 'NAME_FONT';

export type CosmeticRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';

export const COSMETIC_CATEGORIES: CosmeticCategory[] = [
  'FRAME',
  'ACCESSORY',
  'NAMEPLATE',
  'NAME_COLOR',
  'NAME_FONT',
];


export const COSMETIC_RARITIES: CosmeticRarity[] = [
  'COMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
  'MYTHIC',
];

export const COSMETIC_CATEGORY_LABELS: Record<CosmeticCategory, string> = {
  FRAME: 'Khung avatar',
  ACCESSORY: 'Vật phẩm sau tên',
  NAMEPLATE: 'Nameplate',
  NAME_COLOR: 'Màu chữ',
  NAME_FONT: 'Font chữ',
};

export const COSMETIC_RARITY_LABELS: Record<CosmeticRarity, string> = {
  COMMON: 'Thường',
  RARE: 'Hiếm',
  EPIC: 'Sử thi',
  LEGENDARY: 'Huyền thoại',
  MYTHIC: 'Thần thoại',
};

export interface PlayerCosmetics {
  frameId?: string;
  accessoryId?: string;
  nameplateId?: string;
  nameColorId?: string;
  nameFontId?: string;
}

export interface CosmeticDefinitionView {
  id: string;
  name: string;
  category: CosmeticCategory;
  rarity: CosmeticRarity;
  styleKey?: string;
  assetUrl?: string;
  active: boolean;
  sortOrder: number;
}

export interface CosmeticInventoryView {
  ownedIds: string[];
  /** ID đã sở hữu theo từng nhóm, để client lọc nhanh không cần quét toàn bộ. */
  ownedByCategory: Partial<Record<CosmeticCategory, string[]>>;
  equipped: PlayerCosmetics;
  tokens: number;
  pity: GachaPityState;
}

export interface GachaPityState {
  sinceLegendary: number;
  sinceMythic: number;
  totalPulls: number;
}

export interface GachaPullItem {
  definition: CosmeticDefinitionView;
  isNew: boolean;
  refund: number;
}

export interface GachaPullResponse {
  requestId: string;
  pulls: GachaPullItem[];
  tokens: number;
  pity: GachaPityState;
}

export interface CosmeticRewardConfig {
  participation: number;
  win: number;
  betWin: number;
}

export interface CosmeticGachaConfig {
  singleCost: number;
  tenPullCost: number;
  categoryWeights: Record<CosmeticCategory, number>;
  rarityWeights: Record<CosmeticRarity, number>;
  duplicateRefund: Record<CosmeticRarity, number>;
  pity: { legendaryAfter: number; mythicAfter: number };
  tenPullEpicGuarantee: boolean;
}

export interface CosmeticConfig {
  rewards: CosmeticRewardConfig;
  gacha: CosmeticGachaConfig;
}

export const DEFAULT_COSMETIC_CONFIG: CosmeticConfig = {
  rewards: { participation: 10, win: 20, betWin: 10 },
  gacha: {
    singleCost: 20,
    tenPullCost: 180,
    categoryWeights: {
      FRAME: 40,
      ACCESSORY: 25,
      NAMEPLATE: 12,
      NAME_COLOR: 15,
      NAME_FONT: 8,
    },
    rarityWeights: {
      COMMON: 50,
      RARE: 30,
      EPIC: 14.5,
      LEGENDARY: 5,
      MYTHIC: 0.5,
    },
    duplicateRefund: { COMMON: 0, RARE: 2, EPIC: 4, LEGENDARY: 8, MYTHIC: 20 },
    pity: { legendaryAfter: 50, mythicAfter: 120 },
    tenPullEpicGuarantee: true,
  },
};

/** Key nameplate được phép dùng; web map sang CSS, không render style tùy ý từ DB. */
export const NAMEPLATE_KEYS = [
  'np_none',
  'np_slate',
  'np_ocean',
  'np_ember',
  'np_forest',
  'np_violet',
  'np_sunset',
  'np_aurora',
  'np_neon',
  'np_gold',
  'np_galaxy',
  'np_prismatic',
] as const;

export type NameplateKey = (typeof NAMEPLATE_KEYS)[number];

export const NAME_COLOR_KEYS = [
  'nc_default',
  'nc_white',
  'nc_red',
  'nc_orange',
  'nc_amber',
  'nc_lime',
  'nc_emerald',
  'nc_teal',
  'nc_cyan',
  'nc_sky',
  'nc_blue',
  'nc_indigo',
  'nc_violet',
  'nc_fuchsia',
  'nc_rose',
  'nc_gold',
] as const;

export type NameColorKey = (typeof NAME_COLOR_KEYS)[number];

export const NAME_FONT_KEYS = [
  'font_default',
  'font_be_vietnam',
  'font_montserrat',
  'font_lora',
  'font_playfair',
  'font_oswald',
  'font_jetbrains',
] as const;

export type NameFontKey = (typeof NAME_FONT_KEYS)[number];

export interface NameplateStyle {
  background: string;
  border?: string;
  boxShadow?: string;
  animation?: 'pulse' | 'shimmer' | 'rainbow';
}

export interface NameplatePreset {
  key: NameplateKey;
  name: string;
  rarity: CosmeticRarity | 'FREE';
  style: NameplateStyle;
}

export interface NameColorPreset {
  key: NameColorKey;
  name: string;
  rarity: CosmeticRarity | 'FREE';
  color: string;
  textShadow?: string;
}

export interface NameFontPreset {
  key: NameFontKey;
  name: string;
  rarity: CosmeticRarity | 'FREE';
  fontFamily: string;
}

export const NAMEPLATE_PRESETS: NameplatePreset[] = [
  { key: 'np_none', name: 'Không nền', rarity: 'FREE', style: { background: 'transparent' } },
  {
    key: 'np_slate',
    name: 'Slate',
    rarity: 'COMMON',
    style: {
      background: 'linear-gradient(135deg, rgba(51,65,85,0.92), rgba(15,23,42,0.92))',
      border: '1px solid rgba(148,163,184,0.35)',
    },
  },
  {
    key: 'np_ocean',
    name: 'Ocean',
    rarity: 'COMMON',
    style: {
      background: 'linear-gradient(135deg, rgba(8,145,178,0.9), rgba(15,23,42,0.92))',
      border: '1px solid rgba(34,211,238,0.35)',
    },
  },
  {
    key: 'np_ember',
    name: 'Ember',
    rarity: 'RARE',
    style: {
      background: 'linear-gradient(135deg, rgba(154,52,18,0.95), rgba(69,26,3,0.92))',
      border: '1px solid rgba(251,146,60,0.45)',
    },
  },
  {
    key: 'np_forest',
    name: 'Forest',
    rarity: 'RARE',
    style: {
      background: 'linear-gradient(135deg, rgba(6,78,59,0.95), rgba(15,23,42,0.92))',
      border: '1px solid rgba(52,211,153,0.35)',
    },
  },
  {
    key: 'np_violet',
    name: 'Violet Aura',
    rarity: 'RARE',
    style: {
      background: 'linear-gradient(135deg, rgba(76,29,149,0.95), rgba(15,23,42,0.92))',
      border: '1px solid rgba(167,139,250,0.4)',
    },
  },
  {
    key: 'np_sunset',
    name: 'Sunset',
    rarity: 'EPIC',
    style: {
      background: 'linear-gradient(90deg, rgba(249,115,22,0.92), rgba(219,39,119,0.92))',
      boxShadow: '0 0 12px rgba(249,115,22,0.35)',
    },
  },
  {
    key: 'np_aurora',
    name: 'Aurora',
    rarity: 'EPIC',
    style: {
      background: 'linear-gradient(90deg, rgba(34,211,238,0.9), rgba(129,140,248,0.92), rgba(232,121,249,0.9))',
      boxShadow: '0 0 14px rgba(129,140,248,0.35)',
      animation: 'shimmer',
    },
  },
  {
    key: 'np_neon',
    name: 'Neon Pulse',
    rarity: 'EPIC',
    style: {
      background: 'rgba(2,6,23,0.95)',
      border: '1px solid rgba(34,211,238,0.8)',
      boxShadow: '0 0 14px rgba(34,211,238,0.55)',
      animation: 'pulse',
    },
  },
  {
    key: 'np_gold',
    name: 'Gold Shimmer',
    rarity: 'LEGENDARY',
    style: {
      background: 'linear-gradient(90deg, rgba(120,53,15,0.95), rgba(245,158,11,0.95), rgba(253,230,138,0.95), rgba(245,158,11,0.95))',
      boxShadow: '0 0 16px rgba(245,158,11,0.45)',
      animation: 'shimmer',
    },
  },
  {
    key: 'np_galaxy',
    name: 'Galaxy',
    rarity: 'LEGENDARY',
    style: {
      background: 'linear-gradient(120deg, rgba(30,27,75,0.96), rgba(126,34,206,0.9), rgba(14,116,144,0.9), rgba(30,27,75,0.96))',
      boxShadow: '0 0 18px rgba(126,34,206,0.4)',
      animation: 'shimmer',
    },
  },
  {
    key: 'np_prismatic',
    name: 'Prismatic',
    rarity: 'MYTHIC',
    style: {
      background: 'linear-gradient(90deg, rgba(244,63,94,0.9), rgba(249,115,22,0.9), rgba(250,204,21,0.9), rgba(34,197,94,0.9), rgba(59,130,246,0.9), rgba(168,85,247,0.9))',
      boxShadow: '0 0 22px rgba(168,85,247,0.5)',
      animation: 'rainbow',
    },
  },
];

export const NAME_COLOR_PRESETS: NameColorPreset[] = [
  { key: 'nc_default', name: 'Mặc định', rarity: 'FREE', color: '#e2e8f0' },
  { key: 'nc_white', name: 'Trắng', rarity: 'COMMON', color: '#f8fafc' },
  { key: 'nc_red', name: 'Đỏ', rarity: 'COMMON', color: '#fca5a5' },
  { key: 'nc_orange', name: 'Cam', rarity: 'COMMON', color: '#fdba74' },
  { key: 'nc_amber', name: 'Hổ phách', rarity: 'COMMON', color: '#fcd34d' },
  { key: 'nc_lime', name: 'Lime', rarity: 'COMMON', color: '#bef264' },
  { key: 'nc_emerald', name: 'Emerald', rarity: 'COMMON', color: '#6ee7b7' },
  { key: 'nc_teal', name: 'Teal', rarity: 'RARE', color: '#5eead4' },
  { key: 'nc_cyan', name: 'Cyan', rarity: 'RARE', color: '#67e8f9' },
  { key: 'nc_sky', name: 'Sky', rarity: 'RARE', color: '#7dd3fc' },
  { key: 'nc_blue', name: 'Blue', rarity: 'RARE', color: '#93c5fd' },
  { key: 'nc_indigo', name: 'Indigo', rarity: 'EPIC', color: '#a5b4fc' },
  { key: 'nc_violet', name: 'Violet', rarity: 'EPIC', color: '#c4b5fd' },
  { key: 'nc_fuchsia', name: 'Fuchsia', rarity: 'EPIC', color: '#f0abfc' },
  {
    key: 'nc_rose',
    name: 'Rose Glow',
    rarity: 'LEGENDARY',
    color: '#fda4af',
    textShadow: '0 0 10px rgba(251,113,133,0.75)',
  },
  {
    key: 'nc_gold',
    name: 'Gold Glow',
    rarity: 'LEGENDARY',
    color: '#fde047',
    textShadow: '0 0 10px rgba(250,204,21,0.75)',
  },
];

export const NAME_FONT_PRESETS: NameFontPreset[] = [
  {
    key: 'font_default',
    name: 'Plus Jakarta Sans',
    rarity: 'FREE',
    fontFamily: "'Plus Jakarta Sans', 'Be Vietnam Pro', sans-serif",
  },
  {
    key: 'font_be_vietnam',
    name: 'Be Vietnam Pro',
    rarity: 'COMMON',
    fontFamily: "'Be Vietnam Pro', 'Plus Jakarta Sans', sans-serif",
  },
  {
    key: 'font_montserrat',
    name: 'Montserrat',
    rarity: 'RARE',
    fontFamily: "'Montserrat', 'Plus Jakarta Sans', sans-serif",
  },
  {
    key: 'font_lora',
    name: 'Lora',
    rarity: 'RARE',
    fontFamily: "'Lora', Georgia, serif",
  },
  {
    key: 'font_playfair',
    name: 'Playfair Display',
    rarity: 'EPIC',
    fontFamily: "'Playfair Display', Georgia, serif",
  },
  {
    key: 'font_oswald',
    name: 'Oswald',
    rarity: 'LEGENDARY',
    fontFamily: "'Oswald', 'Plus Jakarta Sans', sans-serif",
  },
  {
    key: 'font_jetbrains',
    name: 'JetBrains Mono',
    rarity: 'MYTHIC',
    fontFamily: "'JetBrains Mono', ui-monospace, monospace",
  },
];

export const DEFAULT_PLAYER_COSMETICS: PlayerCosmetics = {};

const nameplateByKey = new Map(NAMEPLATE_PRESETS.map((preset) => [preset.key, preset]));
const nameColorByKey = new Map(NAME_COLOR_PRESETS.map((preset) => [preset.key, preset]));
const nameFontByKey = new Map(NAME_FONT_PRESETS.map((preset) => [preset.key, preset]));

export const resolveNameplateStyle = (ids?: PlayerCosmetics): NameplateStyle =>
  nameplateByKey.get((ids?.nameplateId as NameplateKey) || 'np_none')?.style ?? { background: 'transparent' };

export const resolveNameColor = (ids?: PlayerCosmetics): NameColorPreset =>
  nameColorByKey.get((ids?.nameColorId as NameColorKey) || 'nc_default') ?? NAME_COLOR_PRESETS[0];

export const resolveNameFont = (ids?: PlayerCosmetics): NameFontPreset =>
  nameFontByKey.get((ids?.nameFontId as NameFontKey) || 'font_default') ?? NAME_FONT_PRESETS[0];

export const isKnownStyleKey = (category: CosmeticCategory, key?: string): boolean => {
  if (!key) return category === 'FRAME' || category === 'ACCESSORY';
  if (category === 'NAMEPLATE') return NAMEPLATE_KEYS.includes(key as NameplateKey);
  if (category === 'NAME_COLOR') return NAME_COLOR_KEYS.includes(key as NameColorKey);
  if (category === 'NAME_FONT') return NAME_FONT_KEYS.includes(key as NameFontKey);
  return false;
};

export const DEFAULT_COSMETIC_ITEM_BY_CATEGORY: Partial<Record<CosmeticCategory, string>> = {
  NAMEPLATE: 'np_none',
  NAME_COLOR: 'nc_default',
  NAME_FONT: 'font_default',
};

/** Weighted pick dùng chung cho test/server; trả null nếu tổng trọng số <= 0. */
export const pickWeighted = <T>(
  entries: Array<{ item: T; weight: number }>,
  random: () => number = Math.random
): T | null => {
  const valid = entries.filter((entry) => entry.weight > 0);
  const total = valid.reduce((sum, entry) => sum + entry.weight, 0);
  if (total <= 0) return null;
  let threshold = random() * total;
  for (const entry of valid) {
    threshold -= entry.weight;
    if (threshold <= 0) return entry.item;
  }
  return valid[valid.length - 1]?.item ?? null;
};
