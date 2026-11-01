import React, { useEffect, useMemo, useState } from 'react';
import {
  COSMETIC_CATEGORIES,
  COSMETIC_CATEGORY_LABELS,
  COSMETIC_RARITIES,
  COSMETIC_RARITY_LABELS,
  DEFAULT_COSMETIC_CONFIG,
  type CosmeticCategory,
  type CosmeticConfig,
  type CosmeticDefinitionView,
  type CosmeticRarity,
} from '@banpick/shared';
import { Coins, Loader2, RotateCcw, Save, Search } from 'lucide-react';
import {
  adjustAdminTokens,
  fetchAdminCosmeticCatalog,
  fetchAdminCosmeticConfig,
  grantAdminCosmetic,
  updateAdminCosmetic,
  updateAdminCosmeticConfig,
} from '../../lib/cosmeticApi';
import { BADGE_RARITY_STYLES } from '../../lib/badgeUi';
import { CosmeticPreview } from '../../components/cosmetics/CosmeticPreview';
import { notify } from '../../store/useToastStore';

const PAGE_SIZE = 50;

const NumberField: React.FC<{
  label: string;
  value: number;
  step?: number;
  onChange: (value: number) => void;
}> = ({ label, value, step = 1, onChange }) => (
  <label className="block text-[11px] font-semibold text-slate-400">
    {label}
    <input
      type="number"
      step={step}
      value={value}
      onChange={(event) => onChange(Number(event.target.value) || 0)}
      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white focus:border-brand-500 focus:outline-none"
    />
  </label>
);

export const AdminCosmeticsTab: React.FC = () => {
  const [config, setConfig] = useState<CosmeticConfig>(DEFAULT_COSMETIC_CONFIG);
  const [items, setItems] = useState<CosmeticDefinitionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [category, setCategory] = useState<CosmeticCategory | 'ALL'>('ALL');
  const [rarity, setRarity] = useState<CosmeticRarity | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [grantUserId, setGrantUserId] = useState('');
  const [grantItemId, setGrantItemId] = useState('');
  const [tokenUserId, setTokenUserId] = useState('');
  const [tokenAmount, setTokenAmount] = useState(0);
  const [tokenNote, setTokenNote] = useState('');
  const [page, setPage] = useState(1);

  const load = async () => {
    setLoading(true);
    try {
      const [nextConfig, nextItems] = await Promise.all([
        fetchAdminCosmeticConfig(),
        fetchAdminCosmeticCatalog(),
      ]);
      setConfig(nextConfig);
      setItems(nextItems);
    } catch (err) {
      notify.error(err instanceof Error ? err.message : 'Không tải được dữ liệu ngoại trang');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items
      .filter((item) => category === 'ALL' || item.category === category)
      .filter((item) => rarity === 'ALL' || item.rarity === rarity)
      .filter(
        (item) =>
          !term ||
          item.name.toLowerCase().includes(term) ||
          item.id.toLowerCase().includes(term),
      );
  }, [items, category, rarity, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visibleItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [category, rarity, search]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const patchConfig = (updater: (current: CosmeticConfig) => CosmeticConfig) =>
    setConfig((current) => updater(current));

  const saveConfig = async () => {
    setSavingConfig(true);
    try {
      const next = await updateAdminCosmeticConfig(config);
      setConfig(next);
      notify.success('Đã lưu cấu hình kinh tế & tỉ lệ');
    } catch (err) {
      notify.error(err instanceof Error ? err.message : 'Không lưu được config');
    } finally {
      setSavingConfig(false);
    }
  };

  const saveItem = async (item: CosmeticDefinitionView, patch: Partial<CosmeticDefinitionView>) => {
    try {
      await updateAdminCosmetic(item.id, patch);
      setItems((current) =>
        current.map((entry) => (entry.id === item.id ? { ...entry, ...patch } : entry)),
      );
      notify.success('Đã cập nhật vật phẩm');
    } catch (err) {
      notify.error(err instanceof Error ? err.message : 'Không cập nhật được vật phẩm');
    }
  };

  const handleGrant = async () => {
    if (!grantUserId.trim() || !grantItemId.trim()) return;
    try {
      const res = await grantAdminCosmetic(grantUserId.trim(), grantItemId.trim());
      notify.success(res.created ? 'Đã cấp vật phẩm' : 'Người chơi đã sở hữu vật phẩm này');
    } catch (err) {
      notify.error(err instanceof Error ? err.message : 'Không cấp được vật phẩm');
    }
  };

  const handleTokens = async () => {
    if (!tokenUserId.trim() || tokenAmount === 0) return;
    try {
      const res = await adjustAdminTokens(tokenUserId.trim(), tokenAmount, tokenNote);
      notify.success(`Đã điều chỉnh token. Số dư mới: ${res.tokens}`);
      setTokenAmount(0);
      setTokenNote('');
    } catch (err) {
      notify.error(err instanceof Error ? err.message : 'Không điều chỉnh được token');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-10 text-sm text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" /> Đang tải ngoại trang...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">Kinh tế & tỉ lệ</h2>
            <p className="text-[11px] text-slate-400">
              Thay đổi áp dụng cho lần cấp/quay kế tiếp; không hồi tố token đã cấp.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfig(DEFAULT_COSMETIC_CONFIG)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Mặc định
            </button>
            <button
              type="button"
              disabled={savingConfig}
              onClick={() => void saveConfig()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand-500/40 bg-brand-500/15 px-3 py-1.5 text-xs font-bold text-brand-200 hover:bg-brand-500/25 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" /> {savingConfig ? 'Đang lưu...' : 'Lưu config'}
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <NumberField
            label="Token tham gia"
            value={config.rewards.participation}
            onChange={(value) =>
              patchConfig((current) => ({ ...current, rewards: { ...current.rewards, participation: value } }))
            }
          />
          <NumberField
            label="Token thắng"
            value={config.rewards.win}
            onChange={(value) =>
              patchConfig((current) => ({ ...current, rewards: { ...current.rewards, win: value } }))
            }
          />
          <NumberField
            label="Token bet đúng"
            value={config.rewards.betWin}
            onChange={(value) =>
              patchConfig((current) => ({ ...current, rewards: { ...current.rewards, betWin: value } }))
            }
          />
          <NumberField
            label="Giá 1 lượt"
            value={config.gacha.singleCost}
            onChange={(value) =>
              patchConfig((current) => ({ ...current, gacha: { ...current.gacha, singleCost: value } }))
            }
          />
          <NumberField
            label="Giá 10 lượt"
            value={config.gacha.tenPullCost}
            onChange={(value) =>
              patchConfig((current) => ({ ...current, gacha: { ...current.gacha, tenPullCost: value } }))
            }
          />
          <NumberField
            label="Pity legendary"
            value={config.gacha.pity.legendaryAfter}
            onChange={(value) =>
              patchConfig((current) => ({
                ...current,
                gacha: { ...current.gacha, pity: { ...current.gacha.pity, legendaryAfter: value } },
              }))
            }
          />
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">
              Trọng số nhóm
            </p>
            <div className="grid grid-cols-2 gap-2">
              {COSMETIC_CATEGORIES.map((key) => (
                <NumberField
                  key={key}
                  label={COSMETIC_CATEGORY_LABELS[key]}
                  value={config.gacha.categoryWeights[key]}
                  step={0.5}
                  onChange={(value) =>
                    patchConfig((current) => ({
                      ...current,
                      gacha: {
                        ...current.gacha,
                        categoryWeights: { ...current.gacha.categoryWeights, [key]: value },
                      },
                    }))
                  }
                />
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">
              Trọng số độ hiếm
            </p>
            <div className="grid grid-cols-2 gap-2">
              {COSMETIC_RARITIES.map((key) => (
                <NumberField
                  key={key}
                  label={COSMETIC_RARITY_LABELS[key]}
                  value={config.gacha.rarityWeights[key]}
                  step={0.5}
                  onChange={(value) =>
                    patchConfig((current) => ({
                      ...current,
                      gacha: {
                        ...current.gacha,
                        rarityWeights: { ...current.gacha.rarityWeights, [key]: value },
                      },
                    }))
                  }
                />
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">
              Hoàn token khi trùng
            </p>
            <div className="grid grid-cols-2 gap-2">
              {COSMETIC_RARITIES.map((key) => (
                <NumberField
                  key={key}
                  label={COSMETIC_RARITY_LABELS[key]}
                  value={config.gacha.duplicateRefund[key]}
                  onChange={(value) =>
                    patchConfig((current) => ({
                      ...current,
                      gacha: {
                        ...current.gacha,
                        duplicateRefund: { ...current.gacha.duplicateRefund, [key]: value },
                      },
                    }))
                  }
                />
              ))}
            </div>
          </div>
          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/50 p-3">
            <NumberField
              label="Pity mythic"
              value={config.gacha.pity.mythicAfter}
              onChange={(value) =>
                patchConfig((current) => ({
                  ...current,
                  gacha: { ...current.gacha, pity: { ...current.gacha.pity, mythicAfter: value } },
                }))
              }
            />
            <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-300">
              <input
                type="checkbox"
                checked={config.gacha.tenPullEpicGuarantee}
                onChange={(event) =>
                  patchConfig((current) => ({
                    ...current,
                    gacha: { ...current.gacha, tenPullEpicGuarantee: event.target.checked },
                  }))
                }
                className="accent-emerald-400"
              />
              Bảo hiểm EPIC+ cho 10 lượt
            </label>
            <p className="text-[10px] text-slate-500">
              Tổng trọng số nhóm: {Object.values(config.gacha.categoryWeights).reduce((a, b) => a + Number(b || 0), 0).toFixed(1)}
              {' · '}
              độ hiếm: {Object.values(config.gacha.rarityWeights).reduce((a, b) => a + Number(b || 0), 0).toFixed(1)}
            </p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h2 className="text-sm font-bold text-white">Cấp vật phẩm</h2>
          <p className="mt-1 text-[11px] text-slate-400">Nhập User ID hoặc username tài khoản nhận.</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <input
              value={grantUserId}
              onChange={(event) => setGrantUserId(event.target.value)}
              placeholder="User ID hoặc username (vd qa.badge01)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <input
              value={grantItemId}
              onChange={(event) => setGrantItemId(event.target.value)}
              placeholder="Item ID (vd FRAME_448)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleGrant()}
            className="mt-2 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
          >
            Cấp vật phẩm
          </button>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-white">
            <Coins className="h-4 w-4 text-amber-300" /> Điều chỉnh token
          </h2>
          <p className="mt-1 text-[11px] text-slate-400">Nhập User ID hoặc username tài khoản nhận.</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <input
              value={tokenUserId}
              onChange={(event) => setTokenUserId(event.target.value)}
              placeholder="User ID hoặc username (vd qa.badge01)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="number"
              value={tokenAmount}
              onChange={(event) => setTokenAmount(Number(event.target.value) || 0)}
              placeholder="± token"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <input
              value={tokenNote}
              onChange={(event) => setTokenNote(event.target.value)}
              placeholder="Ghi chú"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleTokens()}
            className="mt-2 rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
          >
            Cập nhật token
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold text-white">Danh mục ngoại trang</h2>
          <span className="text-[11px] text-slate-500">{items.length} vật phẩm</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Tìm tên/mã"
                className="rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-7 pr-2 text-xs text-white"
              />
            </div>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value as CosmeticCategory | 'ALL')}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
            >
              <option value="ALL">Mọi nhóm</option>
              {COSMETIC_CATEGORIES.map((key) => (
                <option key={key} value={key}>
                  {COSMETIC_CATEGORY_LABELS[key]}
                </option>
              ))}
            </select>
            <select
              value={rarity}
              onChange={(event) => setRarity(event.target.value as CosmeticRarity | 'ALL')}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
            >
              <option value="ALL">Mọi độ hiếm</option>
              {COSMETIC_RARITIES.map((key) => (
                <option key={key} value={key}>
                  {COSMETIC_RARITY_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 max-h-[560px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-900 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-2 py-2">Vật phẩm</th>
                <th className="px-2 py-2">Nhóm</th>
                <th className="px-2 py-2">Độ hiếm</th>
                <th className="px-2 py-2">Active</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((item) => (
                <tr key={item.id} className="border-t border-slate-800/70">
                  <td className="px-2 py-1.5">
                    <div className="flex items-center gap-2">
                      <div className={`flex h-8 w-8 items-center justify-center rounded-lg border ${BADGE_RARITY_STYLES[item.rarity]}`}>
                        <CosmeticPreview item={item} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-white">{item.name}</p>
                        <p className="truncate text-[10px] text-slate-500">{item.id}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-1.5 text-slate-400">{COSMETIC_CATEGORY_LABELS[item.category]}</td>
                  <td className="px-2 py-1.5">
                    <select
                      value={item.rarity}
                      onChange={(event) =>
                        void saveItem(item, { rarity: event.target.value as CosmeticRarity })
                      }
                      className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-[10px] text-white"
                    >
                      {COSMETIC_RARITIES.map((key) => (
                        <option key={key} value={key}>
                          {COSMETIC_RARITY_LABELS[key]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={item.active}
                      onChange={(event) => void saveItem(item, { active: event.target.checked })}
                      className="accent-emerald-400"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">Không có vật phẩm phù hợp.</p>
          )}
        </div>
        {pageCount > 1 && (
          <div className="mt-3 flex items-center justify-center gap-2 text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-semibold text-slate-300 disabled:opacity-40"
            >
              Trước
            </button>
            <span className="text-slate-400">
              Trang {page}/{pageCount} · {filtered.length} vật phẩm
            </span>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-semibold text-slate-300 disabled:opacity-40"
            >
              Sau
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
