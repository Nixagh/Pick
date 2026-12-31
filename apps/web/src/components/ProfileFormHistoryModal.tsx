import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Loader2, AlertTriangle, X } from 'lucide-react';
import { RoomCodeLink } from './RoomCodeLink';
import { fetchProfileForm, type ProfileFormPage } from '../lib/authApi';
import { useModalA11y } from '../hooks/useModalA11y';

interface Props {
  userId: string;
  displayName: string;
  season?: string;
  onClose: () => void;
}

const PAGE_SIZE = 20;

const FORMAT_LABELS: Record<string, string> = { SOLO: 'Đơn', DUO: 'Đôi', SQUAD: 'Đội' };

const RESULT_LABELS: Record<string, string> = {
  '': 'Mọi kết quả',
  WIN: 'Thắng',
  LOSS: 'Thua',
  DRAW: 'Hòa',
  NONE: 'Không rõ',
};

const RANGE_DAYS: Array<{ value: string; label: string; days: number }> = [
  { value: 'all', label: 'Toàn thời gian', days: 0 },
  { value: '7', label: '7 ngày', days: 7 },
  { value: '30', label: '30 ngày', days: 30 },
  { value: '90', label: '90 ngày', days: 90 },
];

const resultClass = (result: string | null): string => {
  if (result === 'WIN') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
  if (result === 'LOSS') return 'border-rose-500/30 bg-rose-500/10 text-rose-300';
  if (result === 'DRAW') return 'border-amber-500/30 bg-amber-500/10 text-amber-300';
  return 'border-slate-700 bg-slate-800/60 text-slate-400';
};

const resultText = (result: string | null): string =>
  result === 'WIN' ? 'Thắng' : result === 'LOSS' ? 'Thua' : result === 'DRAW' ? 'Hòa' : 'Không rõ';

const formatDate = (timestamp: number): string =>
  timestamp
    ? new Date(timestamp).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—';

const selectClass =
  'rounded-lg border border-slate-700 bg-slate-950/60 px-2 py-1 text-[11px] font-bold text-slate-200 focus:border-brand-500 focus:outline-none';

export const ProfileFormHistoryModal: React.FC<Props> = ({ userId, displayName, season, onClose }) => {
  const [data, setData] = useState<ProfileFormPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [result, setResult] = useState('');
  const [format, setFormat] = useState('');
  const [range, setRange] = useState('all');
  const containerRef = useModalA11y<HTMLDivElement>(onClose);

  useEffect(() => {
    setPage(0);
  }, [result, format, range, userId]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    const days = Number(RANGE_DAYS.find((item) => item.value === range)?.days ?? 0);
    fetchProfileForm(userId, {
      page,
      pageSize: PAGE_SIZE,
      result: (result || undefined) as any,
      format: (format || undefined) as any,
      from: days ? Date.now() - days * 86_400_000 : undefined,
      season: season || 'current',
    })
      .then((next) => {
        if (alive) setData(next);
      })
      .catch((err: any) => {
        if (alive) setError(err.message || 'Không thể tải lịch sử phong độ');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [userId, page, result, format, range, season]);

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Toàn bộ phong độ của ${displayName}`}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-3">
          <div className="min-w-0">
            <h4 className="truncate text-sm font-bold text-white">Toàn bộ phong độ</h4>
            <p className="text-[10px] text-slate-500">
              {displayName} · {data ? data.total : '…'} series đã chốt khớp bộ lọc
            </p>
          </div>
          <button
            onClick={onClose}
            className="shrink-0 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-5 py-2.5">
          <select className={selectClass} value={result} onChange={(e) => setResult(e.target.value)}>
            {Object.entries(RESULT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select className={selectClass} value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="">Mọi thể thức</option>
            {['SOLO', 'DUO', 'SQUAD'].map((value) => (
              <option key={value} value={value}>
                {FORMAT_LABELS[value]}
              </option>
            ))}
          </select>
          <select className={selectClass} value={range} onChange={(e) => setRange(e.target.value)}>
            {RANGE_DAYS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          {data && data.totalSeries > 0 && (
            <span className="ml-auto text-[10px] text-slate-500">
              hệ thống có {data.totalSeries} series
            </span>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {loading ? (
            <div className="flex flex-col items-center gap-2 py-12 text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
              <span className="text-xs">Đang tải lịch sử...</span>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <AlertTriangle className="h-6 w-6 text-rose-400" />
              <p className="text-xs text-rose-300">{error}</p>
            </div>
          ) : !data || data.items.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">
              Không có series nào khớp bộ lọc.
            </p>
          ) : (
            <table className="w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-1.5 pr-2 font-bold">Ngày</th>
                  <th className="py-1.5 pr-2 font-bold">Phòng</th>
                  <th className="py-1.5 pr-2 font-bold">Thể thức</th>
                  <th className="py-1.5 pr-2 text-right font-bold">Hạng</th>
                  <th className="py-1.5 pr-2 text-right font-bold">Điểm</th>
                  <th className="py-1.5 text-right font-bold">Kết quả</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => (
                  <tr
                    key={row.matchKey}
                    className="border-t border-slate-800/70 text-slate-300 hover:bg-slate-800/40"
                  >
                    <td className="whitespace-nowrap py-1.5 pr-2 text-slate-500">
                      {formatDate(row.lockedAt)}
                    </td>
                    <td className="py-1.5 pr-2">
                      <RoomCodeLink code={row.roomCode} className="text-[11px]" />
                    </td>
                    <td className="py-1.5 pr-2">
                      {row.format ? (
                        <span className="text-slate-400">
                          {FORMAT_LABELS[row.format]}
                          {row.teamCount ? ` · ${row.teamCount} đội` : ''}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="py-1.5 pr-2 text-right font-mono font-bold text-white">
                      {row.placement}
                    </td>
                    <td className="py-1.5 pr-2 text-right font-mono text-slate-400">
                      {row.totalPoints}
                    </td>
                    <td className="py-1.5 text-right">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold ${resultClass(
                          row.result
                        )}`}
                      >
                        {resultText(row.result)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {data && data.total > PAGE_SIZE && (
          <div className="flex items-center justify-between gap-2 border-t border-slate-800 px-5 py-2.5">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((current) => Math.max(0, current - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-bold text-slate-300 transition-colors hover:border-brand-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Trước
            </button>
            <span className="text-[11px] text-slate-500">
              Trang {page + 1}/{pages}
            </span>
            <button
              type="button"
              disabled={page + 1 >= pages}
              onClick={() => setPage((current) => Math.min(pages - 1, current + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-bold text-slate-300 transition-colors hover:border-brand-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              Sau <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
