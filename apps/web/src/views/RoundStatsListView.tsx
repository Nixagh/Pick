import React, { useState } from 'react';
import { BarChart3, Search } from 'lucide-react';
import { PvpRoomPicker } from '../components/rounds/PvpRoomPicker';
import { isValidPvpId } from '../lib/roundStatsApi';

const RECENT_KEY = 'round_stats_recent_pvp';
const RECENT_LIMIT = 8;

export const readRecentPvpIds = (): string[] => {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((item) => typeof item === 'string').slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
};

export const rememberPvpId = (pvpId: string): string[] => {
  const next = [pvpId, ...readRecentPvpIds().filter((item) => item !== pvpId)].slice(0, RECENT_LIMIT);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Bỏ qua khi trình duyệt chặn localStorage (chế độ ẩn danh).
  }
  return next;
};

interface Props {
  onOpen: (pvpId: string) => void;
}

/** Màn danh sách: chọn trận đã có pvpId trong DB hoặc nhập pvpId thủ công rồi mở màn chi tiết. */
export const RoundStatsListView: React.FC<Props> = ({ onOpen }) => {
  const [input, setInput] = useState('');
  const [recent, setRecent] = useState<string[]>(readRecentPvpIds);
  const [error, setError] = useState('');

  const open = (value: string): void => {
    const next = value.trim();
    if (!next) return;
    if (!isValidPvpId(next)) {
      setError('pvpId không hợp lệ (8–64 ký tự chữ, số, _ hoặc -).');
      return;
    }
    setError('');
    setRecent(rememberPvpId(next));
    onOpen(next);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-5">
      <div className="border-b border-slate-800 pb-4">
        <p className="inline-flex items-center gap-2 rounded-full border border-sky-500/20 bg-sky-500/10 px-3 py-1 text-xs font-bold text-sky-300">
          <BarChart3 className="h-3.5 w-3.5" /> ROUND STATISTICS
        </p>
        <h2 className="mt-2 text-2xl sm:text-3xl font-black text-white">Thống kê chi tiết trận</h2>
        <p className="mt-1 max-w-2xl text-xs sm:text-sm text-slate-400">
          Chọn một trận đã đồng bộ xếp hạng bên dưới, hoặc nhập <span className="font-mono text-slate-300">pvpId</span>{' '}
          của ván AutoChess để xem đội hình, sát thương, kinh tế, trang bị và tộc/hệ từng round của 8 người chơi.
        </p>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          open(input);
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Nhập pvpId…"
            aria-label="Nhập pvpId"
            className="w-full rounded-xl border border-slate-700 bg-slate-950/70 py-2 pl-9 pr-3 font-mono text-xs text-white placeholder-slate-600 focus:border-brand-500 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={!input.trim()}
          className="rounded-xl bg-brand-500 px-4 py-2 text-xs font-black text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          Xem thống kê
        </button>
      </form>
      {error && <p className="text-[11px] text-rose-300">{error}</p>}

      <PvpRoomPicker onPick={open} />

      {recent.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
          <span className="font-semibold uppercase tracking-wider">Đã xem gần đây:</span>
          {recent.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => open(item)}
              className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 font-mono text-[10px] text-slate-300 transition-colors hover:border-slate-600 cursor-pointer"
            >
              {item.slice(0, 10)}…
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
