import React from 'react';
import type { AccountProfileStats } from '../lib/authApi';

interface Props {
  profile: AccountProfileStats;
}

const formClass = (result?: string | null): string => {
  if (result === 'WIN') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
  if (result === 'LOSS') return 'border-rose-500/30 bg-rose-500/10 text-rose-300';
  if (result === 'DRAW') return 'border-amber-500/30 bg-amber-500/10 text-amber-300';
  return 'border-slate-700 bg-slate-800/60 text-slate-300';
};

export const ProfilePlacementStats: React.FC<Props> = ({ profile }) => {
  if (profile.totalMatches <= 0) return null;
  const placements = Object.entries(profile.placementCounts).sort(
    ([left], [right]) => Number(left) - Number(right)
  );
  const maxPlacement = Math.max(...Object.values(profile.placementCounts), 1);

  return (
    <>
      <p className="text-[10px] text-slate-500">
        Thống kê xếp hạng dựa trên {profile.totalMatches} trận đã chốt ranking (không gồm điểm nhập
        tay).
      </p>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
          <p className="text-[10px] uppercase tracking-wider text-slate-500">Tỉ lệ thắng</p>
          <p className="mt-1 font-mono text-xl font-black text-emerald-300">
            {Math.round(profile.winRate * 100)}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
          <p className="text-[10px] uppercase tracking-wider text-slate-500">Vào top 3</p>
          <p className="mt-1 font-mono text-xl font-black text-amber-300">
            {Math.round(profile.podiumRate * 100)}%
          </p>
          <p className="text-[10px] text-slate-500">{profile.top3Count} lần</p>
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
          <p className="text-[10px] uppercase tracking-wider text-slate-500">Hạng TB</p>
          <p className="mt-1 font-mono text-xl font-black text-white">{profile.avgPlacement}</p>
          <p className="text-[10px] text-slate-500">
            Tốt nhất {profile.bestPlacement} · xấu nhất {profile.worstPlacement}
          </p>
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
          <p className="text-[10px] uppercase tracking-wider text-slate-500">Chuỗi thắng</p>
          <p className="mt-1 font-mono text-xl font-black text-white">
            {profile.currentWinStreak}
            <span className="text-xs font-semibold text-slate-500">
              {' '}
              hiện tại · {profile.longestWinStreak} dài nhất
            </span>
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Phân bố hạng
          </p>
          <div className="space-y-1.5">
            {placements.map(([placement, count]) => (
              <div key={placement} className="flex items-center gap-2">
                <span className="w-10 shrink-0 text-[10px] text-slate-500">Hạng {placement}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-brand-500"
                    style={{ width: `${(count / maxPlacement) * 100}%` }}
                  />
                </div>
                <span className="w-6 text-right font-mono text-[10px] text-slate-400">{count}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Phong độ 10 trận gần nhất
          </p>
          {profile.form.length === 0 ? (
            <p className="text-[11px] text-slate-500">Chưa có trận nào đã chốt ranking.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {profile.form.map((entry) => (
                <span
                  key={entry.matchKey}
                  title={`${entry.roomCode || entry.matchKey} · hạng ${entry.placement}`}
                  className={`inline-flex h-7 min-w-7 items-center justify-center rounded-lg border px-1 font-mono text-[10px] font-bold ${formClass(
                    entry.result
                  )}`}
                >
                  {entry.placement}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
};
