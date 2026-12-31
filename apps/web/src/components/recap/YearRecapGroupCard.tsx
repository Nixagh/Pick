import React from 'react';
import { CalendarDays, Crown, Flame, Sparkles, Swords, Trophy, Users } from 'lucide-react';
import { MONTH_LABELS, type YearGroupRecap } from '../../lib/yearRecapApi';

interface Props {
  group: YearGroupRecap;
  year: number;
}

const formatDate = (ts: number): string =>
  ts
    ? new Date(ts).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—';

const StatTile: React.FC<{ label: string; value: string; icon: React.ReactNode }> = ({
  label,
  value,
  icon,
}) => (
  <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-4">
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-400/10 text-cyan-300">
      {icon}
    </div>
    <div className="min-w-0">
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <p className="font-mono text-2xl font-black text-white">{value}</p>
    </div>
  </div>
);

const LeaderBlock: React.FC<{
  title: string;
  icon: React.ReactNode;
  entries: { name: string; value: string }[];
  emptyText: string;
  className?: string;
}> = ({ title, icon, entries, emptyText, className = '' }) => (
  <div className={`rounded-2xl border border-slate-800 bg-slate-900/80 p-5 ${className}`}>
    <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em] text-cyan-300">
      {icon}
      {title}
    </p>
    {entries.length === 0 ? (
      <p className="mt-3 text-sm text-slate-500">{emptyText}</p>
    ) : (
      <ul className="mt-3 space-y-2">
        {entries.map((entry, index) => (
          <li key={`${entry.name}-${index}`} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 text-base font-bold text-white">
              <span className="w-5 shrink-0 font-mono text-xs text-slate-500">#{index + 1}</span>
              <span className="truncate">{entry.name}</span>
            </span>
            <span className="shrink-0 font-mono text-lg font-black text-amber-300">{entry.value}</span>
          </li>
        ))}
      </ul>
    )}
  </div>
);

/** Thẻ recap năm của cả hội, xuất ảnh ở bề rộng 1080px như RecapCard trận. */
export const YearRecapGroupCard: React.FC<Props> = ({ group, year }) => {
  const maxSeries = Math.max(1, ...group.monthly.map((entry) => entry.series));
  const leaders = group.championLeaders.map((entry) => ({
    name: entry.displayName,
    value: `${entry.value} lần`,
  }));

  return (
    <div
      className="relative w-[1080px] overflow-hidden bg-slate-950 px-14 py-12 font-sans text-white"
      style={{ fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif' }}
    >
      <div className="pointer-events-none absolute -left-48 -top-48 h-[560px] w-[560px] rounded-full bg-cyan-600/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-48 top-1/3 h-[560px] w-[560px] rounded-full bg-violet-600/15 blur-3xl" />

      <header className="relative flex items-start justify-between gap-6 border-b border-slate-800/80 pb-8">
        <div>
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-400/40 bg-cyan-400/10">
              <Sparkles className="h-6 w-6 text-cyan-300" />
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-[0.28em] text-cyan-300">
                AutoChess BanPick
              </p>
              <h1 className="mt-1 text-3xl font-black tracking-tight text-white">YEAR RECAP</h1>
            </div>
          </div>
          <p className="max-w-[620px] text-sm leading-relaxed text-slate-400">
            Một năm đã qua của cả hội: những gương mặt, những trận đấu và những con số đáng nhớ.
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-mono text-6xl font-black tracking-tight text-cyan-300">{year}</p>
          <p className="mt-1 flex items-center justify-end gap-1.5 text-xs font-semibold text-slate-400">
            <CalendarDays className="h-3.5 w-3.5" />
            {group.totalSeries} trận đã chốt
          </p>
        </div>
      </header>

      <section className="relative mt-8 grid grid-cols-4 gap-4">
        <StatTile
          label="Trận đã chốt"
          value={String(group.totalSeries)}
          icon={<Swords className="h-5 w-5" />}
        />
        <StatTile
          label="Người chơi"
          value={String(group.totalPlayers)}
          icon={<Users className="h-5 w-5" />}
        />
        <StatTile
          label="Ván đấu"
          value={String(group.totalRounds)}
          icon={<Sparkles className="h-5 w-5" />}
        />
        <StatTile
          label="Trận có kèo"
          value={String(group.betSeries)}
          icon={<Flame className="h-5 w-5" />}
        />
      </section>

      <section className="relative mt-8 grid grid-cols-4 gap-4">
        <LeaderBlock
          className="col-span-2"
          title="Người giữ hạng 1 nhiều nhất"
          icon={<Trophy className="h-3.5 w-3.5" />}
          entries={leaders}
          emptyText="Chưa có trận nào có người thắng rõ ràng."
        />
        <LeaderBlock
          className="col-span-2"
          title="Chuỗi thắng dài nhất"
          icon={<Flame className="h-3.5 w-3.5" />}
          entries={
            group.longestStreak && group.longestStreak.value > 0
              ? [{ name: group.longestStreak.displayName, value: `${group.longestStreak.value} trận` }]
              : []
          }
          emptyText="Chưa có chuỗi thắng nào."
        />
        <LeaderBlock
          className="col-span-2"
          title="Vua kèo"
          icon={<Crown className="h-3.5 w-3.5" />}
          entries={
            group.betKing
              ? [{ name: group.betKing.displayName, value: `${group.betKing.value} kèo thắng` }]
              : []
          }
          emptyText="Năm nay chưa có kèo nào được chốt thắng."
        />
        <LeaderBlock
          className="col-span-2"
          title="Chơi nhiều nhất"
          icon={<Swords className="h-3.5 w-3.5" />}
          entries={
            group.mostActive
              ? [{ name: group.mostActive.displayName, value: `${group.mostActive.value} trận` }]
              : []
          }
          emptyText="Chưa có dữ liệu."
        />
      </section>

      <section className="relative mt-8 grid grid-cols-4 gap-4">
        <div className="col-span-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
          <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
            <Trophy className="h-3.5 w-3.5" /> Top 5 xếp hạng cuối năm
          </p>
          <ul className="mt-3 space-y-2">
            {group.topStandings.map((row) => (
              <li
                key={row.userId}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-black ${
                      row.rank === 1
                        ? 'bg-amber-400 text-slate-950'
                        : row.rank === 2
                          ? 'bg-slate-300 text-slate-900'
                          : row.rank === 3
                            ? 'bg-amber-700 text-white'
                            : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {row.rank}
                  </span>
                  <span className="truncate text-sm font-bold text-white">{row.displayName}</span>
                </span>
                <span className="shrink-0 font-mono text-xs text-slate-400">
                  {row.matches} trận ·{' '}
                  <span className="text-base font-black text-amber-300">
                    {row.avgPoints.toFixed(2)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="col-span-2 flex flex-col gap-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
            <p className="text-[11px] font-black uppercase tracking-[0.2em] text-cyan-300">
              Nhịp chơi theo tháng
            </p>
            {/* Cột bao phải cao xác định (h-full) thì height:% của thanh mới có nghĩa. */}
            <div className="mt-4 flex h-28 gap-1.5">
              {group.monthly.map((entry, index) => {
                const pct = maxSeries > 0 ? (entry.series / maxSeries) * 100 : 0;
                const busiest =
                  !!group.busiestMonth && group.busiestMonth.month === index && entry.series > 0;
                return (
                  <div
                    key={index}
                    className="flex flex-1 items-end"
                    title={`${MONTH_LABELS[index]}: ${entry.series} ván`}
                  >
                    <div
                      className={`w-full rounded-t-sm ${
                        entry.series === 0
                          ? 'bg-slate-800'
                          : busiest
                            ? 'bg-cyan-400'
                            : 'bg-cyan-500/45'
                      }`}
                      style={{ height: `${entry.series === 0 ? 3 : Math.max(8, Math.round(pct))}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 flex gap-1.5">
              {MONTH_LABELS.map((label, index) => (
                <span
                  key={label}
                  className={`flex-1 text-center text-[9px] font-semibold ${
                    group.busiestMonth && group.busiestMonth.month === index
                      ? 'text-cyan-300'
                      : 'text-slate-500'
                  }`}
                >
                  {label}
                </span>
              ))}
            </div>
            {group.busiestMonth && (
              <p className="mt-3 text-xs text-slate-400">
                Tháng đông nhất:{' '}
                <span className="font-bold text-white">{MONTH_LABELS[group.busiestMonth.month]}</span>{' '}
                với {group.busiestMonth.series} trận.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <p className="text-[10px] font-black uppercase tracking-wider text-rose-300">
                Trận cách biệt nhất
              </p>
              {group.biggestBlowout ? (
                <>
                  <p className="mt-1 font-mono text-xl font-black text-white">
                    {group.biggestBlowout.roomCode}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Cách biệt {group.biggestBlowout.spread.toFixed(1)} điểm ·{' '}
                    {formatDate(group.biggestBlowout.lockedAt)}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-slate-500">Chưa có dữ liệu.</p>
              )}
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                Trận sát nút nhất
              </p>
              {group.closestSeries ? (
                <>
                  <p className="mt-1 font-mono text-xl font-black text-white">
                    {group.closestSeries.roomCode}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Cách biệt {group.closestSeries.spread.toFixed(1)} điểm ·{' '}
                    {formatDate(group.closestSeries.lockedAt)}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-slate-500">Chưa có dữ liệu.</p>
              )}
            </div>
          </div>
        </div>
      </section>

      <footer className="relative mt-10 border-t border-slate-800/80 pt-5 text-center text-[11px] font-semibold text-slate-500">
        Recap năm {year} · chỉ tính các trận đã chốt đủ 3 đợt xếp hạng trong năm · điểm thấp hơn xếp trên.
      </footer>
    </div>
  );
};
