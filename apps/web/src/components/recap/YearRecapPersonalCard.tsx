import React from 'react';
import { Award, CalendarDays, Flame, Medal, Target, Trophy } from 'lucide-react';
import { PlayerAvatar } from '../PlayerAvatar';
import { BadgeIcon } from '../BadgeIcon';
import { MONTH_LABELS, type YearPersonalRecap } from '../../lib/yearRecapApi';

interface Props {
  user: YearPersonalRecap;
  year: number;
}

const Tile: React.FC<{ label: string; value: string; hint?: string; tone?: string }> = ({
  label,
  value,
  hint,
  tone = 'text-white',
}) => (
  <div className="rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-4">
    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
    <p className={`mt-1 font-mono text-2xl font-black ${tone}`}>{value}</p>
    {hint && <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>}
  </div>
);

/** Thẻ recap năm của một người, dựng cùng khổ 1080px với thẻ của hội. */
export const YearRecapPersonalCard: React.FC<Props> = ({ user, year }) => {
  const maxMatches = Math.max(1, ...user.monthly.map((entry) => entry.matches));
  return (
    <div
      className="relative w-[1080px] overflow-hidden bg-slate-950 px-14 py-12 font-sans text-white"
      style={{ fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif' }}
    >
      <div className="pointer-events-none absolute -left-48 -top-48 h-[520px] w-[520px] rounded-full bg-amber-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-40 bottom-0 h-[480px] w-[480px] rounded-full bg-cyan-600/15 blur-3xl" />

      <header className="relative flex items-center justify-between gap-6 border-b border-slate-800/80 pb-8">
        <div className="flex min-w-0 items-center gap-5">
          <PlayerAvatar
            displayName={user.displayName}
            avatarUrl={user.avatarUrl}
            className="h-24 w-24 rounded-full border-4 border-amber-400/50"
            zoomable={false}
          />
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">
              YEAR RECAP · {year}
            </p>
            <h1 className="mt-1 truncate text-5xl font-black tracking-tight text-white">
              {user.displayName}
            </h1>
            <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <CalendarDays className="h-3.5 w-3.5" />
              {user.matches} trận đã chốt trong năm
            </p>
          </div>
        </div>
        {user.rank !== null && (
          <div className="flex shrink-0 flex-col items-center rounded-2xl border border-amber-400/40 bg-amber-400/10 px-6 py-4">
            <Medal className="h-6 w-6 text-amber-300" />
            <p className="mt-1 font-mono text-4xl font-black text-amber-300">#{user.rank}</p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-200/80">
              trên {user.participants} người
            </p>
          </div>
        )}
      </header>

      <section className="relative mt-8 grid grid-cols-4 gap-4">
        <Tile label="Số trận" value={String(user.matches)} tone="text-white" />
        <Tile
          label="Điểm TB"
          value={user.avgPoints.toFixed(2)}
          hint="thấp hơn tốt hơn"
          tone="text-amber-300"
        />
        <Tile
          label="Tỉ lệ thắng"
          value={`${Math.round(user.winRate * 100)}%`}
          hint={`${user.wins} thắng · ${user.losses} thua · ${user.draws} hòa`}
          tone="text-emerald-300"
        />
        <Tile
          label="Chuỗi thắng dài nhất"
          value={String(user.longestWinStreak)}
          hint="trận liên tiếp"
          tone="text-cyan-300"
        />
      </section>

      <section className="relative mt-6 grid grid-cols-4 gap-4">
        <Tile
          label="Hạng trung bình"
          value={user.avgPlacement ? String(user.avgPlacement) : '—'}
          hint={`tốt nhất #${user.bestPlacement} · xấu nhất #${user.worstPlacement}`}
          tone="text-white"
        />
        <Tile
          label="Vào top 3"
          value={`${user.top3Count} lần`}
          hint={`${Math.round(user.podiumRate * 100)}% số trận`}
          tone="text-white"
        />
        <Tile
          label="Thành tích hạng"
          value={Object.entries(user.placementCounts)
            .sort((a, b) => Number(a[0]) - Number(b[0]))
            .slice(0, 3)
            .map(([place, count]) => `#${place}×${count}`)
            .join('  ') || '—'}
          tone="text-white"
        />
        <Tile
          label="Huy hiệu mới trong năm"
          value={String(user.badges.length)}
          tone="text-fuchsia-300"
        />
      </section>

      <section className="relative mt-8 grid grid-cols-4 gap-4">
        <div className="col-span-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
          <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em] text-cyan-300">
            <Target className="h-3.5 w-3.5" /> Phong độ theo tháng
          </p>
          {/* Cột bao phải cao xác định thì height:% của thanh mới có nghĩa. */}
          <div className="mt-4 flex h-28 gap-1.5">
            {user.monthly.map((entry, index) => {
              const pct = maxMatches > 0 ? (entry.matches / maxMatches) * 100 : 0;
              return (
                <div
                  key={index}
                  className="flex flex-1 items-end"
                  title={`${MONTH_LABELS[index]}: ${entry.matches} trận · hạng TB #${entry.avgPlacement}`}
                >
                  <div
                    className={`w-full rounded-t-sm ${
                      entry.matches === 0 ? 'bg-slate-800' : 'bg-cyan-500/55'
                    }`}
                    style={{
                      height: `${entry.matches === 0 ? 3 : Math.max(8, Math.round(pct))}%`,
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex gap-1.5">
            {MONTH_LABELS.map((label) => (
              <span
                key={label}
                className="flex-1 text-center text-[9px] font-semibold text-slate-500"
              >
                {label}
              </span>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-400">
            Tháng rực rỡ nhất:{' '}
            {(() => {
              const best = user.monthly.reduce(
                (current, entry) => (entry.matches > current.matches ? entry : current),
                user.monthly[0],
              );
              return best && best.matches > 0
                ? `${MONTH_LABELS[best.month]} · ${best.matches} trận · hạng TB #${best.avgPlacement}`
                : 'chưa có trận nào';
            })()}
          </p>
        </div>

        <div className="col-span-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
          <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em] text-fuchsia-300">
            <Award className="h-3.5 w-3.5" /> Huy hiệu mới nhận
          </p>
          {user.badges.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Năm nay chưa nhận thêm huy hiệu nào.</p>
          ) : (
            <ul className="mt-3 grid grid-cols-2 gap-2">
              {user.badges.slice(0, 8).map((badge) => (
                <li
                  key={badge.code}
                  className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-2.5 py-2"
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
                    style={{
                      color: badge.color,
                      borderColor: `${badge.color}55`,
                      backgroundColor: `${badge.color}1a`,
                    }}
                  >
                    <BadgeIcon
                      iconType={badge.iconType}
                      iconValue={badge.iconValue}
                      color={badge.color}
                      className="h-5 w-5"
                    />
                  </span>
                  <span className="truncate text-[11px] font-bold text-slate-200">
                    {badge.name}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <footer className="relative mt-10 flex items-center justify-center gap-2 border-t border-slate-800/80 pt-5 text-[11px] font-semibold text-slate-500">
        <Trophy className="h-3.5 w-3.5" />
        Recap năm {year} · chỉ tính các trận đã chốt đủ 3 đợt xếp hạng mà bạn tham gia.
        <Flame className="h-3.5 w-3.5" />
      </footer>
    </div>
  );
};
