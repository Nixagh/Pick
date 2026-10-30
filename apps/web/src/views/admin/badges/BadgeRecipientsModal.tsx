import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { BadgeDefinitionView } from '@banpick/shared';
import { BadgeIcon } from '../../../components/BadgeIcon';
import { adminFetch } from '../../../lib/adminApi';
import { confirmAction } from '../../../store/useConfirmStore';
import { notify } from '../../../store/useToastStore';
import { useModalA11y } from '../../../hooks/useModalA11y';
import { formatBadgeDate } from '../../../lib/badgeUi';
import { awardModeLabel, SERVER_URL } from './badgeAdminUtils';

interface Candidate {
  userId: string;
  displayName: string;
  metricValue: number;
  alreadyAwarded: boolean;
}

interface PreviewState {
  candidates: Candidate[];
  existingCount: number;
  grantLimit: number | null;
  tiePolicy: string;
}

interface AwardRow {
  userId: string;
  displayName?: string;
  source: 'AUTO' | 'MANUAL';
  metricValue?: number;
  note?: string;
  awardedAt: number;
  revokedAt?: number;
}

interface UserOption {
  id: string;
  displayName: string;
  username?: string;
  score?: number;
}

interface BadgeRecipientsModalProps {
  badge: BadgeDefinitionView;
  onClose: () => void;
  onChanged: () => void;
}

export const BadgeRecipientsModal: React.FC<BadgeRecipientsModalProps> = ({
  badge,
  onClose,
  onChanged,
}) => {
  const containerRef = useModalA11y<HTMLDivElement>(onClose);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [awards, setAwards] = useState<AwardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<UserOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [grantNote, setGrantNote] = useState('');

  const load = async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError('');
    try {
      const [previewRes, awardsRes] = await Promise.all([
        adminFetch(`${SERVER_URL}/api/admin/badges/${badge.id}/preview`),
        adminFetch(`${SERVER_URL}/api/admin/badges/${badge.id}/awards?limit=100`),
      ]);
      const previewData = await previewRes.json().catch(() => ({}));
      const awardsData = await awardsRes.json().catch(() => ({}));
      if (!previewRes.ok) throw new Error(previewData.error || 'Không tải được ứng viên');
      if (!awardsRes.ok) throw new Error(awardsData.error || 'Không tải được người nhận');
      setPreview(previewData.preview);
      setAwards(awardsData.awards || []);
    } catch (err: any) {
      setError(err.message || 'Không tải được dữ liệu huy hiệu');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [badge.id]);

  const recalculate = async (mode: 'ADD_ONLY' | 'SYNC') => {
    if (mode === 'SYNC') {
      const confirmed = await confirmAction({
        title: 'Đồng bộ huy hiệu',
        message:
          'Chế độ này có thể thu hồi huy hiệu tự động của người không còn đạt điều kiện. Huy hiệu trao tay được giữ nguyên.',
        confirmLabel: 'Đồng bộ',
        tone: 'warning',
      });
      if (!confirmed) return;
    }

    setBusy(`recalc:${mode}`);
    try {
      const res = await adminFetch(
        `${SERVER_URL}/api/admin/badges/${badge.id}/recalculate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không tính lại được huy hiệu');
      notify.success(
        `Đã thêm ${data.added} huy hiệu${
          mode === 'SYNC' || isLive ? `, thu hồi ${data.revoked}` : ''
        }`,
      );
      await load(false);
      onChanged();
    } catch (err: any) {
      notify.error(err.message || 'Không tính lại được huy hiệu');
    } finally {
      setBusy('');
    }
  };

  const grant = async (userId: string, note?: string) => {
    setBusy(`grant:${userId}`);
    try {
      const res = await adminFetch(`${SERVER_URL}/api/admin/badges/${badge.id}/grant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, ...(note ? { note } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không trao được huy hiệu');
      notify.success('Đã trao huy hiệu');
      setGrantNote('');
      await load(false);
      onChanged();
    } catch (err: any) {
      notify.error(err.message || 'Không trao được huy hiệu');
    } finally {
      setBusy('');
    }
  };

  const revoke = async (award: AwardRow) => {
    const confirmed = await confirmAction({
      title: 'Thu hồi huy hiệu',
      message: `Thu hồi huy hiệu của ${award.displayName || award.userId}?`,
      confirmLabel: 'Thu hồi',
      tone: 'danger',
    });
    if (!confirmed) return;

    setBusy(`revoke:${award.userId}`);
    try {
      const res = await adminFetch(
        `${SERVER_URL}/api/admin/badges/${badge.id}/awards/${award.userId}`,
        { method: 'DELETE' },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không thu hồi được huy hiệu');
      notify.success('Đã thu hồi huy hiệu');
      await load(false);
      onChanged();
    } catch (err: any) {
      notify.error(err.message || 'Không thu hồi được huy hiệu');
    } finally {
      setBusy('');
    }
  };

  const searchUsers = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!search.trim()) return;
    setSearching(true);
    try {
      const res = await adminFetch(
        `${SERVER_URL}/api/admin/users?search=${encodeURIComponent(search.trim())}&limit=8`,
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không tìm được người chơi');
      setSearchResults(data.users || []);
    } catch (err: any) {
      notify.error(err.message || 'Không tìm được người chơi');
    } finally {
      setSearching(false);
    }
  };

  const isLive = badge.tracking === 'LIVE';
  const activeAwards = awards.filter((award) => !award.revokedAt);
  const revokedAwards = awards.filter((award) => award.revokedAt);
  const limitLabel =
    preview?.grantLimit === null || preview?.grantLimit === undefined
      ? 'không giới hạn'
      : preview.grantLimit;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Người nhận huy hiệu ${badge.name}`}
        className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-5 py-4 backdrop-blur">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border"
              style={{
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
            <div className="min-w-0">
              <h3 className="truncate text-lg font-bold text-white">{badge.name}</h3>
              <p className="text-xs text-slate-400">
                {awardModeLabel(badge.awardMode)}
                {isLive ? ' · Đương kim' : ''} · {activeAwards.length}/{limitLabel} người nhận
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {badge.awardMode !== 'MANUAL' && (
              <>
                <button
                  type="button"
                  onClick={() => recalculate('ADD_ONLY')}
                  disabled={!!busy}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                >
                  {busy === 'recalc:ADD_ONLY' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  {isLive ? 'Tính lại đương kim' : 'Tính lại (chỉ thêm)'}
                </button>
                {!isLive && (
                  <button
                    type="button"
                    onClick={() => recalculate('SYNC')}
                    disabled={!!busy}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
                  >
                    Đồng bộ & thu hồi
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => load()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang tải người nhận...
            </div>
          ) : (
            <>
              {preview && preview.candidates.length > 0 && (
                <section className="space-y-2">
                  <h4 className="flex items-center gap-2 text-sm font-bold text-white">
                    <Award className="h-4 w-4 text-amber-400" />
                    {isLive ? 'Người đang đạt hiện tại' : 'Ứng viên đủ điều kiện'} (
                    {preview.candidates.length})
                  </h4>
                  <div className="space-y-1.5">
                    {preview.candidates.map((candidate) => (
                      <div
                        key={candidate.userId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="truncate font-semibold text-slate-200">
                            {candidate.displayName}
                          </span>
                          <span className="ml-2 font-mono text-[10px] text-slate-500">
                            giá trị {candidate.metricValue}
                          </span>
                        </div>
                        {isLive ? (
                          <span className="shrink-0 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                            {candidate.alreadyAwarded ? 'Đang giữ' : 'Sẽ đồng bộ'}
                          </span>
                        ) : candidate.alreadyAwarded ? (
                          <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                            Đã nhận
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => grant(candidate.userId)}
                            disabled={!!busy}
                            className="shrink-0 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                          >
                            {busy === `grant:${candidate.userId}` ? 'Đang trao...' : 'Trao'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="space-y-2">
                <h4 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Award className="h-4 w-4 text-emerald-400" />
                  {isLive ? 'Đương kim hiện tại' : 'Đang giữ huy hiệu'} ({activeAwards.length})
                </h4>
                {activeAwards.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-700 p-4 text-center text-xs text-slate-500">
                    Chưa có ai nhận huy hiệu này.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activeAwards.map((award) => (
                      <div
                        key={award.userId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="truncate font-semibold text-slate-200">
                            {award.displayName || award.userId}
                          </span>
                          <span className="ml-2 text-[10px] text-slate-500">
                            {award.source === 'AUTO' ? 'Tự động' : 'Trao tay'} ·{' '}
                            {formatBadgeDate(award.awardedAt)}
                            {typeof award.metricValue === 'number'
                              ? ` · giá trị ${award.metricValue}`
                              : ''}
                          </span>
                        </div>
                        {!isLive && (
                          <button
                            type="button"
                            onClick={() => revoke(award)}
                            disabled={!!busy}
                            className="shrink-0 rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                            aria-label={`Thu hồi huy hiệu của ${award.displayName || award.userId}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {isLive && (
                <p className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 px-3 py-2 text-[11px] text-cyan-200">
                  Huy hiệu đương kim tự cập nhật theo dữ liệu; không hỗ trợ trao hoặc thu hồi tay.
                </p>
              )}

              {!isLive && (
              <section className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/40 p-3">
                <h4 className="flex items-center gap-2 text-sm font-bold text-white">
                  <UserPlus className="h-4 w-4 text-sky-400" />
                  Trao tay
                </h4>
                <form onSubmit={searchUsers} className="flex gap-2">
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Tìm theo tên hiển thị hoặc Game ID"
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={searching}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                  >
                    {searching ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                    Tìm
                  </button>
                </form>
                <input
                  value={grantNote}
                  onChange={(event) => setGrantNote(event.target.value)}
                  placeholder="Ghi chú (không bắt buộc)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
                />
                {searchResults.length > 0 && (
                  <div className="space-y-1">
                    {searchResults.map((user) => (
                      <div
                        key={user.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-1.5 text-xs"
                      >
                        <span className="min-w-0 truncate text-slate-200">
                          {user.displayName}
                          {user.username && (
                            <span className="ml-2 text-[10px] text-slate-500">
                              @{user.username}
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => grant(user.id, grantNote.trim() || undefined)}
                          disabled={!!busy}
                          className="shrink-0 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[10px] font-bold text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
                        >
                          Trao
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              )}

              {revokedAwards.length > 0 && (
                <details className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
                  <summary className="cursor-pointer text-xs font-bold text-slate-400">
                    Đã thu hồi ({revokedAwards.length})
                  </summary>
                  <div className="mt-2 space-y-1">
                    {revokedAwards.map((award) => (
                      <div
                        key={award.userId}
                        className="flex items-center justify-between rounded-lg px-2 py-1 text-[11px] text-slate-500"
                      >
                        <span>{award.displayName || award.userId}</span>
                        <span>{formatBadgeDate(award.revokedAt)}</span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
