import React, { useEffect, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { formatSeasonDate, useSeasons, type SeasonSelection } from '../../lib/seasonApi';
import {
  fetchRoundStatsRooms,
  type RoundStatsRoomEntry,
} from '../../lib/roundStatsApi';

const PAGE_SIZE = 8;

interface Props {
  onPick: (pvpId: string) => void;
  activePvpId?: string | null;
}

const timeOf = (value: number | string | null): number => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

/**
 * Danh sách phòng đã lưu pvpId (mới nhất trước) để chọn thẳng trận + đợt cần xem,
 * có tìm theo mã trận/tên đội và phân trang phía server.
 */
export const PvpRoomPicker: React.FC<Props> = ({ onPick, activePvpId }) => {
  const { seasons, activeKey } = useSeasons();
  const [season, setSeason] = useState<SeasonSelection>('current');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [rooms, setRooms] = useState<RoundStatsRoomEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    fetchRoundStatsRooms({ page, limit: PAGE_SIZE, q: search, season })
      .then((data) => {
        if (!alive) return;
        setRooms(data.rooms);
        setTotal(data.total);
        setTotalPages(data.totalPages);
      })
      .catch((err: any) => {
        if (!alive) return;
        setRooms([]);
        setError(err?.message || 'Không tải được danh sách trận');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [page, search, season]);

  const seasonOptions = [
    { value: 'current', label: 'Mùa hiện tại' },
    { value: 'all', label: 'Mọi mùa' },
    ...seasons
      .filter((item) => item.key !== activeKey)
      .map((item) => ({ value: item.key, label: item.name })),
  ];

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="text-xs font-black text-slate-200 hover:text-white cursor-pointer"
        >
          {open ? '▾' : '▸'} Chọn trận đã có pvpId
          <span className="ml-1.5 font-mono text-[11px] font-bold text-slate-500">({total})</span>
        </button>
        {open && (
          <>
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
              Mùa
              <select
                value={season}
                onChange={(event) => {
                  setSeason(event.target.value);
                  setPage(1);
                }}
                aria-label="Lọc theo mùa"
                className="rounded-lg border border-slate-700 bg-slate-950/70 px-2 py-1.5 text-[11px] font-bold text-white focus:border-brand-500 focus:outline-none"
              >
                {seasonOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                setSearch(searchInput);
                setPage(1);
              }}
              className="flex flex-1 items-center gap-1.5"
            >
              <div className="relative min-w-[140px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                <input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Tìm mã trận, tên đội…"
                  aria-label="Tìm trận theo mã hoặc tên đội"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/70 py-1.5 pl-7 pr-2 text-[11px] text-white placeholder-slate-600 focus:border-brand-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Tìm
              </button>
            </form>
          </>
        )}
      </div>

      {open && (
        <div className="border-t border-slate-800/80 px-3 py-2.5">
          {loading ? (
            <p className="flex items-center gap-2 py-4 text-[11px] text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-300" /> Đang tải danh sách trận…
            </p>
          ) : error ? (
            <p className="py-4 text-[11px] text-rose-300">{error}</p>
          ) : rooms.length === 0 ? (
            <p className="py-4 text-[11px] text-slate-500">
              Chưa có phòng nào lưu pvpId{search ? ` với từ khóa “${search}”` : ''}. Danh sách này lấy
              từ các trận đã đồng bộ xếp hạng có kèm pvpId.
            </p>
          ) : (
            <ul className="divide-y divide-slate-800/70">
              {rooms.map((room) => (
                <li key={room.code} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
                  <div className="min-w-[150px]">
                    <p className="font-mono text-[11px] font-black text-white">{room.code}</p>
                    <p className="text-[10px] text-slate-500">
                      {timeOf(room.finishedAt) ? formatSeasonDate(timeOf(room.finishedAt)) : '—'}
                      {room.teamNames.length > 0 && (
                        <span className="text-slate-400"> · {room.teamNames.join(' vs ')}</span>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {room.rounds.map((entry) => {
                      const active = entry.pvpId === activePvpId;
                      return (
                        <button
                          key={entry.pvpId}
                          type="button"
                          onClick={() => onPick(entry.pvpId)}
                          title={`${entry.pvpId}${entry.stored ? ' — đã lưu, mở ngay' : ' — sẽ tải từ game khi mở'}`}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                            active
                              ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                              : entry.stored
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400/60'
                                : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-brand-500'
                          }`}
                        >
                          Đợt {entry.round}
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${entry.stored ? 'bg-emerald-400' : 'bg-slate-600'}`}
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {!loading && totalPages > 1 && (
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-800/70 pt-2 text-[11px] text-slate-400">
              <span className="font-mono">
                Trang {page} / {totalPages} · {total} trận
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-bold text-slate-200 hover:border-brand-500 disabled:opacity-40 cursor-pointer"
                >
                  ◀ Trước
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-bold text-slate-200 hover:border-brand-500 disabled:opacity-40 cursor-pointer"
                >
                  Sau ▶
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
