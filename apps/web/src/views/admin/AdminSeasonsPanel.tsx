import React, { useEffect, useState } from 'react';
import { CalendarRange, Loader2, RotateCcw } from 'lucide-react';
import { adminFetch } from '../../lib/adminApi';
import {
  fetchSeasons,
  formatSeasonDate,
  type SeasonListResponse,
} from '../../lib/seasonApi';
import { notify } from '../../store/useToastStore';
import { confirmAction } from '../../store/useConfirmStore';
import { invalidateLeaderboardQueries } from '../../lib/queryKeys';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

/** Khối quản lý mùa giải trong trang Admin: xem mùa đang mở, số trận và mở mùa mới thủ công. */
export const AdminSeasonsPanel: React.FC = () => {
  const [data, setData] = useState<SeasonListResponse | null>(null);
  const [seriesTotal, setSeriesTotal] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async (): Promise<void> => {
    setError('');
    try {
      const seasons = await fetchSeasons();
      setData(seasons);
      const res = await fetch(`${serverUrl}/api/leaderboard?limit=1&season=current`);
      const payload = res.ok ? await res.json() : null;
      setSeriesTotal(Number(payload?.seriesTotal) || 0);
    } catch (err: any) {
      setError(err?.message || 'Không tải được thông tin mùa giải');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const openNewSeason = async (): Promise<void> => {
    if (busy) return;
    const confirmed = await confirmAction({
      title: 'Mở mùa mới?',
      message:
        'Mùa hiện tại sẽ chốt tại thời điểm này và bảng xếp hạng, điểm TB, Tier tính lại từ đầu mùa mới. ' +
        'Lịch sử trận, huy hiệu và ngoại trang KHÔNG bị xóa; mùa cũ vẫn xem lại được trong bộ chọn mùa.',
      confirmLabel: 'Mở mùa mới',
      tone: 'warning',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/seasons/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() || undefined }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload.error || 'Không mở được mùa mới');
      }
      const payload = await res.json();
      notify.success(`Đã mở ${payload.season?.name || 'mùa mới'}`);
      setName('');
      invalidateLeaderboardQueries();
      await load();
    } catch (err: any) {
      notify.error(err?.message || 'Không mở được mùa mới');
    } finally {
      setBusy(false);
    }
  };

  const current = data?.current || null;
  const endedSeasons = (data?.seasons || []).filter((season) => season.endedAt !== undefined);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <CalendarRange className="h-4 w-4 text-cyan-400" />
            Mùa giải
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Mặc định mùa tự sang đầu mỗi năm dương lịch (giờ Việt Nam). Bấm mở mùa mới để reset bảng
            xếp hạng giữa năm — lịch sử trận và huy hiệu vẫn giữ nguyên.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang tải mùa giải...
        </div>
      ) : error ? (
        <p className="text-xs text-rose-300">{error}</p>
      ) : current ? (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Mùa đang mở</p>
              <p className="mt-0.5 text-sm font-bold text-white">{current.name}</p>
              <p className="font-mono text-[10px] text-slate-500">{current.key}</p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Bắt đầu</p>
              <p className="mt-0.5 text-sm font-bold text-white">{formatSeasonDate(current.startedAt)}</p>
              <p className="text-[10px] text-slate-500">
                {current.auto ? 'Tự mở theo năm' : 'Admin mở thủ công'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Trận trong mùa</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-white">
                {seriesTotal === null ? '—' : seriesTotal}
              </p>
              <p className="text-[10px] text-slate-500">series đã chốt</p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2 border-t border-slate-800 pt-3">
            <label className="block text-xs font-semibold text-slate-300 flex-1 min-w-[200px]">
              Tên mùa mới (tùy chọn)
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={40}
                placeholder="Để trống sẽ tự đặt tên theo năm/đợt"
                className="mt-1.5 w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-brand-500"
              />
            </label>
            <button
              type="button"
              onClick={() => void openNewSeason()}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2 text-xs font-black text-amber-200 transition-colors hover:bg-amber-400/20 disabled:opacity-50 cursor-pointer"
              title="Đóng mùa hiện tại tại bây giờ và mở mùa kế tiếp"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
              Mở mùa mới
            </button>
          </div>

          {endedSeasons.length > 0 && (
            <p className="text-[11px] text-slate-500">
              Mùa đã đóng: {endedSeasons.map((season) => `${season.name} (${formatSeasonDate(season.startedAt)} → ${formatSeasonDate(season.endedAt)})`).join(' · ')}
            </p>
          )}
        </>
      ) : null}
    </div>
  );
};
