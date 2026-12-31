import fs from 'fs';
import path from 'path';
import type {
  RoundStatsCatalogChampion,
  RoundStatsCatalogEquipment,
  RoundStatsCatalogRelic,
  RoundStatsCatalogSynergy,
} from '@banpick/shared';
import { config } from '../../config';

export interface RoundStatsCatalog {
  version: string;
  champions: Record<string, RoundStatsCatalogChampion>;
  equipment: Record<string, RoundStatsCatalogEquipment>;
  synergy: Record<string, RoundStatsCatalogSynergy>;
  relics: Record<string, RoundStatsCatalogRelic>;
}

const EMPTY_CATALOG: RoundStatsCatalog = {
  version: 'missing',
  champions: {},
  equipment: {},
  synergy: {},
  relics: {},
};

let cached: { mtimeMs: number; catalog: RoundStatsCatalog } | null = null;

/** Nạp catalog EN đã build sẵn trong assets; thiếu file thì trả catalog rỗng (UI fallback chữ). */
export const loadRoundStatsCatalog = (): RoundStatsCatalog => {
  const file = path.join(config.roundStatsDir, 'catalog.json');
  try {
    const stat = fs.statSync(file);
    if (cached && cached.mtimeMs === stat.mtimeMs) return cached.catalog;
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const catalog: RoundStatsCatalog = {
      version: String(parsed?.version || 'unknown'),
      champions: parsed?.champions || {},
      equipment: parsed?.equipment || {},
      synergy: parsed?.synergy || {},
      relics: parsed?.relics || {},
    };
    cached = { mtimeMs: stat.mtimeMs, catalog };
    return catalog;
  } catch {
    return EMPTY_CATALOG;
  }
};

export const __resetRoundStatsCatalogCacheForTests = (): void => {
  cached = null;
};
