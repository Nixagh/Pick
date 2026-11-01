import React, { useMemo } from 'react';
import type { BadgeView, Clan } from '@banpick/shared';
import { CalendarDays, Crown, Shield, Swords, Trophy } from 'lucide-react';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerName } from './PlayerName';
import { PlayerTierBadge } from './PlayerTierBadge';
import { BadgeIcon } from './BadgeIcon';
import { getTeamPalette } from '../lib/teamUi';
import type { RecapModel } from '../lib/recapModel';

interface Props {
  model: RecapModel;
  clans: Clan[];
  badgesByUser?: Record<string, BadgeView[]>;
}

const formatDate = (value: number): string => {
  try {
    return new Date(value).toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '';
  }
};

const shortName = (value: string, max = 24): string =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;

export const RecapCard: React.FC<Props> = ({ model, clans, badgesByUser = {} }) => {
  const clanById = useMemo(() => new Map(clans.map((clan) => [clan.id, clan])), [clans]);
  const hasClans = model.clanRounds.length > 0;

  return (
    <div
      className="relative w-[1080px] min-h-[1350px] overflow-hidden bg-slate-950 px-14 py-12 font-sans text-white"
      style={{ fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif' }}
    >
      <div className="pointer-events-none absolute -left-48 -top-48 h-[560px] w-[560px] rounded-full bg-indigo-600/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-48 top-1/3 h-[560px] w-[560px] rounded-full bg-fuchsia-600/15 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 left-1/2 h-[380px] w-[760px] -translate-x-1/2 rounded-full bg-cyan-500/10 blur-3xl" />

      <header className="relative flex items-start justify-between gap-6 border-b border-slate-800/80 pb-8">
        <div>
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-400/10">
              <Trophy className="h-6 w-6 text-amber-300" />
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">
                AutoChess BanPick
              </p>
              <h1 className="mt-1 text-3xl font-black tracking-tight text-white">MATCH RECAP</h1>
            </div>
          </div>
          <p className="max-w-[620px] text-sm leading-relaxed text-slate-400">
            Kết quả chia đội, lựa chọn Tộc/Hệ và dấu ấn của từng người chơi.
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-mono text-2xl font-black tracking-wider text-amber-300">
            {model.roomCode || '—'}
          </p>
          <p className="mt-1 flex items-center justify-end gap-1.5 text-xs font-semibold text-slate-400">
            <CalendarDays className="h-3.5 w-3.5" />
            {formatDate(model.finishedAt)}
          </p>
        </div>
      </header>

      <section className="relative mt-8 overflow-hidden rounded-3xl border border-amber-400/25 bg-amber-400/5 px-8 py-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="relative flex items-center justify-between gap-8">
          <div className="flex min-w-0 items-center gap-5">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-amber-300/40 bg-amber-300/15">
              {model.isDraw ? (
                <Swords className="h-8 w-8 text-amber-200" />
              ) : (
                <Trophy className="h-8 w-8 text-amber-200" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-[0.25em] text-amber-300/80">
                {model.isDraw ? 'KẾT QUẢ' : model.winnerTeamName ? 'ĐỘI CHIẾN THẮNG' : 'KẾT QUẢ TRẬN ĐẤU'}
              </p>
              <h2 className="mt-1 truncate text-5xl font-black tracking-tight text-white">
                {model.isDraw ? 'HÒA' : model.winnerTeamName || 'Chưa chốt'}
              </h2>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Chênh lệch đội hình
            </p>
            <p className="mt-1 font-mono text-3xl font-black text-amber-300">
              {model.scoreDiff} <span className="text-sm font-bold text-amber-300/70">MMR</span>
            </p>
          </div>
        </div>
      </section>

      <section className="relative mt-8 grid grid-cols-2 gap-5">
        {model.teams.map((team) => {
          const palette = getTeamPalette(team.color);
          const isWinner = team.id === model.winnerTeamId;
          return (
            <div
              key={team.id}
              className="relative overflow-hidden rounded-2xl border bg-slate-900/80 p-5"
              style={{ borderColor: `${palette.hex}55` }}
            >
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-24 opacity-20"
                style={{ background: `linear-gradient(180deg, ${palette.hex}, transparent)` }}
              />
              <div className="relative flex items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg font-black"
                    style={{ backgroundColor: `${palette.hex}33`, color: palette.hex }}
                  >
                    {team.teamIndex}
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-xl font-black text-white">{team.name}</h3>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Đội {team.teamIndex}
                      {isWinner ? ' · Vô địch' : ''}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Tổng điểm
                  </p>
                  <p className="font-mono text-2xl font-black" style={{ color: palette.hex }}>
                    {team.score}
                  </p>
                  {team.rankingPoints !== undefined && (
                    <p className="text-[10px] font-semibold text-slate-500">
                      Hạng {team.rank ?? '—'} · {team.rankingPoints} điểm
                    </p>
                  )}
                </div>
              </div>

              <div className="relative mt-4 space-y-2">
                {team.players.map((player, index) => {
                  const badges = (player.userId && badgesByUser[player.userId]) || [];
                  return (
                    <div
                      key={player.id}
                      className="flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-800/70 bg-slate-950/50 px-2.5 py-2"
                    >
                      <span className="w-4 shrink-0 font-mono text-[10px] text-slate-600">
                        {index + 1}.
                      </span>
                      <PlayerAvatar
                        displayName={player.displayName}
                        avatarUrl={player.avatarUrl}
                        cosmetics={player.cosmetics}
                        className="h-8 w-8 shrink-0 rounded-full border border-slate-700"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <PlayerName
                            displayName={shortName(player.displayName, 22)}
                            cosmetics={player.cosmetics}
                            className="min-w-0 truncate text-xs font-bold"
                          />
                          <PlayerTierBadge
                            tier={player.tier}
                            compact
                            className="border-slate-600 bg-slate-700/40 text-slate-300"
                          />
                          {player.isCaptain && (
                            <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                          )}
                          {badges.slice(0, 2).map((badge) => (
                            <BadgeIcon
                              key={badge.code}
                              iconType={badge.iconType}
                              iconValue={badge.iconValue}
                              color={badge.color}
                              className="h-3.5 w-3.5"
                            />
                          ))}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] font-bold text-slate-300">
                        {player.score}
                      </span>
                    </div>
                  );
                })}
                {team.players.length === 0 && (
                  <p className="py-3 text-center text-xs text-slate-500">Chưa có người chơi</p>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {hasClans && (
        <section className="relative mt-8 rounded-2xl border border-purple-500/20 bg-purple-500/5 p-5">
          <div className="mb-4 flex items-center gap-2">
            <Shield className="h-4 w-4 text-purple-300" />
            <h3 className="text-xs font-black uppercase tracking-[0.2em] text-purple-300">
              Tộc / Hệ đã chọn
            </h3>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              áp dụng cho tất cả các đội
            </span>
          </div>
          <div className="grid grid-cols-3 items-start gap-4">
            {model.clanRounds.map((round) => (
              <div
                key={round.round}
                className="rounded-xl border border-purple-500/25 bg-slate-950/60 p-4"
              >
                <div className="mb-3 flex items-center gap-2 border-b border-slate-800/80 pb-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-purple-600 text-xs font-black text-white">
                    {round.round}
                  </span>
                  <h4 className="text-xs font-black uppercase tracking-wider text-white">
                    Đợt {round.round}
                  </h4>
                </div>
                <div className="space-y-2.5">
                  {round.clanIds.map((clanId) => {
                    const clan = clanById.get(clanId);
                    return (
                      <div
                        key={clanId}
                        className="flex items-center gap-3 rounded-lg border border-slate-800/80 bg-slate-900/70 px-3 py-2"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-700 bg-slate-950">
                          {clan?.image ? (
                            <img
                              src={clan.image}
                              alt=""
                              className="h-full w-full object-cover"
                              crossOrigin="anonymous"
                            />
                          ) : (
                            <span className="text-[11px] font-black text-slate-400">
                              {(clan?.name || clanId).slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-black text-white">
                            {clan?.name || clanId}
                          </p>
                          {clan?.description && (
                            <p className="line-clamp-2 text-[10px] leading-snug text-slate-400">
                              {clan.description}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <footer className="relative mt-10 flex items-center justify-between border-t border-slate-800/80 pt-5 text-[11px] text-slate-500">
        <span className="font-semibold">AutoChess BanPick Arena</span>
        <span className="font-mono tracking-wider">#{model.roomCode}</span>
      </footer>
    </div>
  );
};
