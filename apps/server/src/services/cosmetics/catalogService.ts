import {
  COSMETIC_CATEGORIES,
  COSMETIC_RARITIES,
  isKnownStyleKey,
  type CosmeticCategory,
  type CosmeticDefinitionView,
  type CosmeticRarity,
} from '@banpick/shared';
import { cosmeticRepository } from '../../repositories/CosmeticRepository';
import { emitDataChanged } from '../dataEvents';

const ITEM_ID_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,59}$/;

/**
 * Danh mục chỉ đổi khi admin sửa hoặc seed; cache ngắn giúp lịch sử/xếp hạng
 * không kéo lại toàn bộ definition và không chạm Mongo mỗi request.
 * Seed ghi DB trực tiếp sẽ thấy sau tối đa TTL này.
 */
const PUBLIC_CACHE_TTL_MS = 60_000;
let publicCache: { items: CosmeticDefinitionView[]; expiresAt: number } | null = null;

export const toCosmeticDefinitionView = (doc: any): CosmeticDefinitionView => ({
  id: doc.itemId,
  name: doc.name,
  category: doc.category,
  rarity: doc.rarity,
  ...(doc.styleKey ? { styleKey: doc.styleKey } : {}),
  ...(doc.assetUrl ? { assetUrl: doc.assetUrl } : {}),
  active: Boolean(doc.active),
  sortOrder: Number(doc.sortOrder) || 0,
});

const assertCategory = (value: unknown): CosmeticCategory => {
  if (!COSMETIC_CATEGORIES.includes(value as CosmeticCategory)) {
    throw new Error('Nhóm ngoại trang không hợp lệ');
  }
  return value as CosmeticCategory;
};

const assertRarity = (value: unknown): CosmeticRarity => {
  if (!COSMETIC_RARITIES.includes(value as CosmeticRarity)) {
    throw new Error('Độ hiếm không hợp lệ');
  }
  return value as CosmeticRarity;
};

const normalizeAssetUrl = (value: unknown): string | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const url = String(value).trim();
  if (!url.startsWith('/media/cosmetics/') || url.includes('..')) {
    throw new Error('Đường dẫn ảnh ngoại trang phải nằm trong /media/cosmetics/');
  }
  return url;
};

export const cosmeticCatalogService = {
  async listPublic(): Promise<CosmeticDefinitionView[]> {
    const now = Date.now();
    if (publicCache && publicCache.expiresAt > now) return publicCache.items;
    const docs = await cosmeticRepository.listActiveDefinitions();
    const items = docs.map(toCosmeticDefinitionView);
    publicCache = { items, expiresAt: now + PUBLIC_CACHE_TTL_MS };
    return items;
  },

  async listAdmin(): Promise<CosmeticDefinitionView[]> {
    const docs = await cosmeticRepository.listDefinitions();
    return docs.map(toCosmeticDefinitionView);
  },

  async create(input: any, actor?: string): Promise<CosmeticDefinitionView> {
    const itemId = String(input?.itemId || '').trim().toUpperCase();
    if (!ITEM_ID_REGEX.test(itemId)) {
      throw new Error('Mã vật phẩm phải gồm chữ, số, _ hoặc - và dài 2-60 ký tự');
    }
    if (await cosmeticRepository.findDefinitionsByIds([itemId]).then((rows) => rows.length > 0)) {
      throw new Error('Mã vật phẩm đã tồn tại');
    }
    const category = assertCategory(input?.category);
    const rarity = assertRarity(input?.rarity);
    const name = String(input?.name || '').trim();
    if (!name) throw new Error('Tên vật phẩm không được để trống');
    if (!isKnownStyleKey(category, input?.styleKey)) {
      throw new Error('styleKey không hợp lệ với nhóm ngoại trang');
    }
    const doc = await cosmeticRepository.createDefinition({
      itemId,
      name: name.slice(0, 80),
      category,
      rarity,
      styleKey: input?.styleKey ? String(input.styleKey) : undefined,
      assetUrl: normalizeAssetUrl(input?.assetUrl),
      active: input?.active !== false,
      sortOrder: Math.max(0, Math.trunc(Number(input?.sortOrder) || 0)),
      createdBy: actor,
    });
    publicCache = null;
    emitDataChanged(['cosmeticCatalog']);
    return toCosmeticDefinitionView(doc);
  },

  async update(itemId: string, input: any): Promise<CosmeticDefinitionView> {
    const existing = await cosmeticRepository.findDefinitionsByIds([itemId]);
    if (existing.length === 0) throw new Error('Không tìm thấy vật phẩm');
    const current = existing[0];
    const updates: Record<string, unknown> = {};
    if (input?.name !== undefined) {
      const name = String(input.name).trim();
      if (!name) throw new Error('Tên vật phẩm không được để trống');
      updates.name = name.slice(0, 80);
    }
    if (input?.rarity !== undefined) updates.rarity = assertRarity(input.rarity);
    if (input?.styleKey !== undefined) {
      if (!isKnownStyleKey(current.category, input.styleKey)) {
        throw new Error('styleKey không hợp lệ với nhóm ngoại trang');
      }
      updates.styleKey = input.styleKey || undefined;
    }
    if (input?.assetUrl !== undefined) updates.assetUrl = normalizeAssetUrl(input.assetUrl);
    if (input?.active !== undefined) updates.active = input.active !== false;
    if (input?.sortOrder !== undefined) {
      updates.sortOrder = Math.max(0, Math.trunc(Number(input.sortOrder) || 0));
    }
    const doc = await cosmeticRepository.updateDefinition(itemId, updates);
    publicCache = null;
    emitDataChanged(['cosmeticCatalog']);
    return toCosmeticDefinitionView(doc);
  },

  async remove(itemId: string): Promise<void> {
    const removed = await cosmeticRepository.deleteDefinition(itemId);
    if (!removed) throw new Error('Không tìm thấy vật phẩm');
    publicCache = null;
    emitDataChanged(['cosmeticCatalog']);
  },
};
