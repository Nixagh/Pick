import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Coins, Loader2, Sparkles, X } from 'lucide-react';
import type { CosmeticRarity } from '@banpick/shared';
import { useModalA11y } from '../../hooks/useModalA11y';
import { useCosmeticMap } from '../../lib/cosmeticCatalog';
import {
  fetchGachaHistory,
  fetchTokenHistory,
  type CosmeticGachaHistoryEntry,
  type CosmeticTokenHistoryEntry,
} from '../../lib/cosmeticApi';
import { BADGE_RARITY_LABELS, BADGE_RARITY_STYLES } from '../../lib/badgeUi';
import { CosmeticPreview } from './CosmeticPreview';

type HistoryTab = 'TOKENS' | 'PULLS';

const TOKEN_KIND_LABELS: Record<string, string> = {
  REWARD_PARTICIPATION: 'Tham gia trận',
  REWARD_WIN: 'Thắng trận',
  REWARD_BET_WIN: 'Thắng kèo',
  GACHA_PULL: 'Quay gacha',
  GACHA_REFUND: 'Hoàn token trùng',
  ADMIN_ADJUST: 'Admin điều chỉnh',
};

const PAGE_SIZE = 20;

const formatTime = (timestamp: number): string => {
  if (!timestamp) return '';
  return new Date(timestamp).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

interface CosmeticHistoryModalProps {
  onClose: () => void;
}

export const CosmeticHistoryModal: React.FC<CosmeticHistoryModalProps> = ({ onClose }) => {
  const containerRef = useModalA11y<HTMLDivElement>(onClose);
  const catalog = useCosmeticMap();
  const [tab, setTab] = useState<HistoryTab>('TOKENS');
  const [tokenEntries, setTokenEntries] = useState<CosmeticTokenHistoryEntry[]>([]);
  const [pullEntries, setPullEntries] = useState<CosmeticGachaHistoryEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = async (nextTab: HistoryTab, nextPage: number, append: boolean) => {
    setLoading(true);
    setError('');
    try {
      if (nextTab === 'TOKENS') {
        const data = await fetchTokenHistory(nextPage, PAGE_SIZE);
        setTokenEntries((current) => (append ? [...current, ...data.entries] : data.entries));
        setTotal(data.total);
      } else {
        const data = await fetchGachaHistory(nextPage, PAGE_SIZE);
        setPullEntries((current) => (append ? [...current, ...data.entries] : data.entries));
        setTotal(data.total);
      }
      setPage(nextPage);
    } catch (err: any) {
      setError(err?.message || 'Không tải được lịch sử');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(tab, 1, false);
  }, [tab]);

  const entries = tab === 'TOKENS' ? tokenEntries : pullEntries;
  const hasMore = entries.length < total;

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Lịch sử ngoại trang"
        className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-bold text-white">
              <Coins className="h-5 w-5 text-amber-300" />
              Lịch sử ngoại trang
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Token nhận/tiêu và các lượt quay, chỉ đọc.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-1 border-b border-slate-800 px-3 pt-2">
          {(
            [
              ['TOKENS', 'Token'],
              ['PULLS', 'Lượt quay'],
            ] as Array<[HistoryTab, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              aria-current={tab === value ? 'page' : undefined}
              className={`rounded-t-lg px-3 py-2 text-xs font-bold transition-colors ${
                tab === value
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto self-center pb-2 text-[10px] text-slate-500">
            {total} mục
          </span>
        </div>

        <div className="min-h-24 flex-1 overflow-y-auto p-4">
          {error && <p className="text-xs text-rose-300">{error}</p>}
          {!error && entries.length === 0 && !loading && (
            <p className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">
              Chưa có dữ liệu.
            </p>
          )}

          {tab === 'TOKENS' && tokenEntries.length > 0 && (
            <ul className="space-y-1.5">
              {tokenEntries.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-2"
                >
                  <span
                    className={`w-14 shrink-0 text-right text-sm font-black tabular-nums ${
                      entry.amount >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {entry.amount >= 0 ? '+' : ''}
                    {entry.amount}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">
                      {TOKEN_KIND_LABELS[entry.kind] || entry.kind}
                      {entry.roomCode && (
                        <span className="ml-1.5 rounded bg-slate-800 px-1 font-mono text-[10px] text-slate-300">
                          {entry.roomCode}
                        </span>
                      )}
                    </p>
                    <p className="truncate text-[10px] text-slate-500">
                      {formatTime(entry.createdAt)}
                      {entry.note ? ` · ${entry.note}` : ''}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {tab === 'PULLS' && pullEntries.length > 0 && (
            <ul className="space-y-2">
              {pullEntries.map((entry) => (
                <li
                  key={entry.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/50 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <Sparkles className="h-3.5 w-3.5 text-fuchsia-300" />
                      {entry.count} lượt · {entry.cost} token
                    </p>
                    <span className="text-[10px] text-slate-500">
                      {formatTime(entry.createdAt)} · còn {entry.tokensAfter}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {entry.results.map((result, index) => {
                      const definition = catalog.get(result.itemId);
                      return (
                        <span
                          key={`${entry.id}-${result.itemId}-${index}`}
                          title={
                            definition?.name || result.itemId
                          }
                          className={`flex items-center gap-1 rounded-lg border px-1.5 py-1 ${
                            BADGE_RARITY_STYLES[(result.rarity as CosmeticRarity) || 'COMMON']
                          }`}
                        >
                          {definition ? (
                            <CosmeticPreview item={definition} className="h-5 w-5" />
                          ) : null}
                          <span className="text-[9px] font-bold">
                            {BADGE_RARITY_LABELS[(result.rarity as CosmeticRarity) || 'COMMON']}
                            {result.isNew ? ' · mới' : result.refund ? ` · +${result.refund}` : ''}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {loading && (
            <p className="mt-3 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang tải...
            </p>
          )}
        </div>

        {hasMore && !loading && (
          <div className="border-t border-slate-800 p-3 text-center">
            <button
              type="button"
              onClick={() => void load(tab, page + 1, true)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              Xem thêm
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
