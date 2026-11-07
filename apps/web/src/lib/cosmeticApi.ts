import type {
  CosmeticConfig,
  CosmeticDefinitionView,
  CosmeticInventoryView,
  GachaPullResponse,
} from '@banpick/shared';
import { authFetch, readApiError } from './authApi';
import { adminFetch } from './adminApi';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

const adminJsonFetch = (path: string, init: RequestInit = {}): Promise<Response> => {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return adminFetch(`${serverUrl}${path}`, { ...init, headers });
};

export const resolveCosmeticAssetUrl = (url?: string): string => {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  if (url.startsWith('/')) return `${serverUrl.replace(/\/+$/, '')}${url}`;
  return url;
};

export const fetchCosmeticCatalog = async (): Promise<CosmeticDefinitionView[]> => {
  const res = await authFetch('/api/cosmetics/catalog');
  if (!res.ok) throw new Error(await readApiError(res, 'Không tải được danh mục ngoại trang'));
  const data = await res.json();
  return data.items || [];
};

export const fetchCosmeticConfig = async (): Promise<CosmeticConfig> => {
  const res = await authFetch('/api/cosmetics/config');
  if (!res.ok) throw new Error(await readApiError(res, 'Không tải được cấu hình ngoại trang'));
  const data = await res.json();
  return data.config;
};

export const fetchCosmeticInventory = async (): Promise<CosmeticInventoryView> => {
  const res = await authFetch('/api/cosmetics/me');
  if (!res.ok) throw new Error(await readApiError(res, 'Không tải được tủ đồ'));
  const data = await res.json();
  return data.inventory;
};

export const equipCosmetic = async (
  slot: 'frame' | 'accessory' | 'nameplate' | 'nameColor' | 'nameFont',
  itemId: string | null,
): Promise<void> => {
  const res = await authFetch('/api/cosmetics/equip', {
    method: 'POST',
    body: JSON.stringify({ slot, itemId }),
  });
  if (!res.ok) throw new Error(await readApiError(res, 'Không trang bị được vật phẩm'));
};

export const pullGacha = async (
  count: 1 | 10,
  requestId: string,
): Promise<GachaPullResponse> => {
  const res = await authFetch('/api/cosmetics/gacha/pull', {
    method: 'POST',
    body: JSON.stringify({ count, requestId }),
  });
  if (!res.ok) throw new Error(await readApiError(res, 'Không quay được gacha'));
  const data = await res.json();
  return data.result;
};

export interface CosmeticTokenHistoryEntry {
  id: string;
  kind: string;
  amount: number;
  roomCode?: string;
  note?: string;
  itemIds: string[];
  createdAt: number;
}

export interface CosmeticTokenHistoryPage {
  page: number;
  limit: number;
  total: number;
  entries: CosmeticTokenHistoryEntry[];
}

export interface CosmeticGachaHistoryEntry {
  id: string;
  count: number;
  cost: number;
  tokensAfter: number;
  createdAt: number;
  results: Array<{
    itemId: string;
    rarity: string;
    category: string;
    isNew: boolean;
    refund: number;
  }>;
}

export interface CosmeticGachaHistoryPage {
  page: number;
  limit: number;
  total: number;
  entries: CosmeticGachaHistoryEntry[];
}

export const fetchTokenHistory = async (
  page = 1,
  limit = 20,
): Promise<CosmeticTokenHistoryPage> => {
  const res = await authFetch(`/api/cosmetics/tokens/history?page=${page}&limit=${limit}`);
  if (!res.ok) throw new Error(await readApiError(res, 'Không tải được lịch sử token'));
  return res.json();
};

export const fetchGachaHistory = async (
  page = 1,
  limit = 10,
): Promise<CosmeticGachaHistoryPage> => {
  const res = await authFetch(`/api/cosmetics/gacha/history?page=${page}&limit=${limit}`);
  if (!res.ok) throw new Error(await readApiError(res, 'Không tải được lịch sử quay'));
  return res.json();
};

export const fetchAdminCosmeticCatalog = async (): Promise<CosmeticDefinitionView[]> => {
  const res = await adminJsonFetch('/api/admin/cosmetics');
  if (!res.ok) throw new Error(await readApiError(res, 'Không tải được danh mục'));
  const data = await res.json();
  return data.items || [];
};

export const createAdminCosmetic = async (input: Record<string, unknown>) => {
  const res = await adminJsonFetch('/api/admin/cosmetics', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readApiError(res, 'Không tạo được vật phẩm'));
  return res.json();
};

export const updateAdminCosmetic = async (itemId: string, input: Record<string, unknown>) => {
  const res = await adminJsonFetch(`/api/admin/cosmetics/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readApiError(res, 'Không cập nhật được vật phẩm'));
  return res.json();
};

export const deleteAdminCosmetic = async (itemId: string) => {
  const res = await adminJsonFetch(`/api/admin/cosmetics/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(await readApiError(res, 'Không xoá được vật phẩm'));
};

export const fetchAdminCosmeticConfig = async (): Promise<CosmeticConfig> => {
  const res = await adminJsonFetch('/api/admin/cosmetics/config');
  if (!res.ok) throw new Error(await readApiError(res, 'Không tải được config'));
  const data = await res.json();
  return data.config;
};

export const updateAdminCosmeticConfig = async (config: CosmeticConfig): Promise<CosmeticConfig> => {
  const res = await adminJsonFetch('/api/admin/cosmetics/config', {
    method: 'PATCH',
    body: JSON.stringify(config),
  });
  if (!res.ok) throw new Error(await readApiError(res, 'Không lưu được config'));
  const data = await res.json();
  return data.config;
};

export const grantAdminCosmetic = async (userRef: string, itemId: string) => {
  const res = await adminJsonFetch('/api/admin/cosmetics/grant', {
    method: 'POST',
    body: JSON.stringify({ user: userRef, itemId }),
  });
  if (!res.ok) throw new Error(await readApiError(res, 'Không cấp được vật phẩm'));
  return res.json();
};

export const adjustAdminTokens = async (userRef: string, amount: number, note: string) => {
  const res = await adminJsonFetch('/api/admin/cosmetics/tokens', {
    method: 'POST',
    body: JSON.stringify({ user: userRef, amount, note }),
  });
  if (!res.ok) throw new Error(await readApiError(res, 'Không điều chỉnh được token'));
  return res.json();
};
