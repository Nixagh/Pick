import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import { queryCache, type BadgeDefinitionView } from '@banpick/shared';
import { BadgeIcon } from '../../components/BadgeIcon';
import { Pagination } from '../../components/Pagination';
import { adminFetch } from '../../lib/adminApi';
import { CACHE_TTL, invalidateBadgeQueries, queryKeys } from '../../lib/queryKeys';
import { confirmAction } from '../../store/useConfirmStore';
import { notify } from '../../store/useToastStore';
import { describeBadgeRule } from '../../lib/badgeUi';
import { BadgeFormModal } from './badges/BadgeFormModal';
import { BadgeRecipientsModal } from './badges/BadgeRecipientsModal';
import {
  awardModeLabel,
  definitionToPayload,
  SERVER_URL,
} from './badges/badgeAdminUtils';

const PAGE_SIZE = 10;

export const AdminBadgesTab: React.FC = () => {
  const [badges, setBadges] = useState<BadgeDefinitionView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BadgeDefinitionView | null>(null);
  const [recipientsBadge, setRecipientsBadge] = useState<BadgeDefinitionView | null>(null);

  const fetchPage = useCallback(
    async (targetPage: number, showSpinner = true, force = false) => {
      const key = queryKeys.adminBadges(targetPage);
      const cached = queryCache.get<{
        badges: BadgeDefinitionView[];
        total: number;
        page: number;
      }>(key);
      if (cached) {
        setBadges(cached.data.badges);
        setTotal(cached.data.total);
        if (cached.data.page !== targetPage) setPage(cached.data.page);
        setLoading(false);
        if (!force && queryCache.isFresh(key, CACHE_TTL.adminList)) return;
      } else if (showSpinner) {
        setLoading(true);
      }
      setError('');
      try {
        const entry = await queryCache.fetch(key, async () => {
          const params = new URLSearchParams({
            page: String(targetPage),
            limit: String(PAGE_SIZE),
          });
          const res = await adminFetch(`${SERVER_URL}/api/admin/badges?${params.toString()}`);
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Không tải được danh sách huy hiệu');
          return {
            badges: Array.isArray(data.badges) ? data.badges : [],
            total: Number(data.total) || 0,
            page: Number(data.page) || targetPage,
          };
        });
        setBadges(entry.data.badges);
        setTotal(entry.data.total);
        if (entry.data.page !== targetPage) setPage(entry.data.page);
      } catch (err: any) {
        setError(err.message || 'Không tải được danh sách huy hiệu');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void fetchPage(page);
  }, [fetchPage, page]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (badge: BadgeDefinitionView) => {
    setEditing(badge);
    setFormOpen(true);
  };

  const toggleActive = async (badge: BadgeDefinitionView) => {
    setBusy(`toggle:${badge.id}`);
    try {
      const res = await adminFetch(`${SERVER_URL}/api/admin/badges/${badge.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(definitionToPayload(badge, { active: !badge.active })),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không cập nhật được trạng thái');
      notify.success(badge.active ? 'Đã tắt huy hiệu' : 'Đã bật huy hiệu');
      invalidateBadgeQueries();
      await fetchPage(page, false);
    } catch (err: any) {
      notify.error(err.message || 'Không cập nhật được trạng thái');
    } finally {
      setBusy('');
    }
  };

  const remove = async (badge: BadgeDefinitionView) => {
    const confirmed = await confirmAction({
      title: 'Xóa huy hiệu',
      message: `Xóa huy hiệu "${badge.name}"? Nếu huy hiệu đã có người nhận, hãy tắt thay vì xóa.`,
      confirmLabel: 'Xóa',
      tone: 'danger',
    });
    if (!confirmed) return;

    setBusy(`delete:${badge.id}`);
    try {
      const res = await adminFetch(`${SERVER_URL}/api/admin/badges/${badge.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không xóa được huy hiệu');
      notify.success('Đã xóa huy hiệu');
      invalidateBadgeQueries();
      await fetchPage(page, false);
    } catch (err: any) {
      notify.error(err.message || 'Không xóa được huy hiệu');
    } finally {
      setBusy('');
    }
  };

  const recalculate = async (badge: BadgeDefinitionView) => {
    setBusy(`recalc:${badge.id}`);
    try {
      const res = await adminFetch(
        `${SERVER_URL}/api/admin/badges/${badge.id}/recalculate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'ADD_ONLY' }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không tính lại được huy hiệu');
      notify.success(`Đã thêm ${data.added} huy hiệu`);
      invalidateBadgeQueries();
      await fetchPage(page, false);
    } catch (err: any) {
      notify.error(err.message || 'Không tính lại được huy hiệu');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <Award className="h-5 w-5 text-amber-400" />
            Quản lý huy hiệu
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Tạo huy hiệu, cấu hình điều kiện trao tự động, giới hạn số người nhận và trao tay.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchPage(page, true, true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-500 to-emerald-400 px-3 py-2 text-xs font-black text-slate-950 hover:from-brand-600 hover:to-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Tạo huy hiệu
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          <AlertTriangle className="h-4 w-4" />
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang tải huy hiệu...
        </div>
      ) : badges.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 p-10 text-center space-y-2">
          <Award className="mx-auto h-8 w-8 text-slate-600" />
          <p className="text-sm font-bold text-white">Chưa có huy hiệu nào</p>
          <p className="text-xs text-slate-500">
            Tạo huy hiệu đầu tiên hoặc chạy script seed để thêm 5 huy hiệu mặc định.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-800">
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-[10px] uppercase tracking-wider text-slate-500">
                <th className="px-3 py-2.5 font-bold">Huy hiệu</th>
                <th className="px-3 py-2.5 font-bold">Cách trao</th>
                <th className="px-3 py-2.5 font-bold">Điều kiện</th>
                <th className="px-3 py-2.5 text-right font-bold">Người nhận</th>
                <th className="px-3 py-2.5 text-center font-bold">Trạng thái</th>
                <th className="px-3 py-2.5 text-right font-bold">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {badges.map((badge) => {
                const overLimit =
                  badge.grantLimit !== null && badge.holdersCount > badge.grantLimit;
                return (
                <tr key={badge.id} className="border-b border-slate-800/60 last:border-0">
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border"
                        style={{
                          borderColor: `${badge.color}55`,
                          backgroundColor: `${badge.color}1a`,
                        }}
                      >
                        <BadgeIcon
                          iconType={badge.iconType}
                          iconValue={badge.iconValue}
                          color={badge.color}
                          className="h-4 w-4"
                        />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-bold text-white">{badge.name}</p>
                        <p className="flex items-center gap-1.5 font-mono text-[10px] text-slate-500">
                          <span>{badge.code}</span>
                          {badge.tracking === 'LIVE' && (
                            <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-sans font-bold text-cyan-300">
                              Đương kim
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-300">
                    {awardModeLabel(badge.awardMode)}
                  </td>
                  <td className="max-w-[240px] px-3 py-2.5 text-slate-400">
                    <span className="line-clamp-2">{describeBadgeRule(badge.rule)}</span>
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono ${
                      overLimit ? 'text-amber-300' : 'text-slate-300'
                    }`}
                    title={
                      overLimit
                        ? 'Số người nhận vượt giới hạn do đồng hạng'
                        : undefined
                    }
                  >
                    {badge.holdersCount}
                    <span className={overLimit ? 'text-amber-500/70' : 'text-slate-600'}>
                      /{badge.grantLimit === null ? '∞' : badge.grantLimit}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => toggleActive(badge)}
                      disabled={busy === `toggle:${badge.id}`}
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        badge.active
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : 'border-slate-600 bg-slate-800 text-slate-400'
                      } disabled:opacity-50`}
                    >
                      {busy === `toggle:${badge.id}`
                        ? '...'
                        : badge.active
                          ? 'Đang bật'
                          : 'Đang tắt'}
                    </button>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setRecipientsBadge(badge)}
                        className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
                        title="Người nhận"
                        aria-label={`Người nhận huy hiệu ${badge.name}`}
                      >
                        <Users className="h-3.5 w-3.5" />
                      </button>
                      {badge.awardMode !== 'MANUAL' && badge.rule && (
                        <button
                          type="button"
                          onClick={() => recalculate(badge)}
                          disabled={busy === `recalc:${badge.id}`}
                          className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-1.5 text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                          title="Tính lại (chỉ thêm)"
                          aria-label={`Tính lại huy hiệu ${badge.name}`}
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              busy === `recalc:${badge.id}` ? 'animate-spin' : ''
                            }`}
                          />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(badge)}
                        className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
                        title="Sửa"
                        aria-label={`Sửa huy hiệu ${badge.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(badge)}
                        disabled={busy === `delete:${badge.id}`}
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                        title="Xóa"
                        aria-label={`Xóa huy hiệu ${badge.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && (
        <Pagination
          currentPage={page}
          totalItems={total}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      )}

      {formOpen && (
        <BadgeFormModal
          key={editing?.id || 'new'}
          initial={editing}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            invalidateBadgeQueries();
            setPage(1);
            void fetchPage(1, false);
          }}
        />
      )}

      {recipientsBadge && (
        <BadgeRecipientsModal
          badge={recipientsBadge}
          onClose={() => setRecipientsBadge(null)}
          onChanged={() => {
            invalidateBadgeQueries();
            void fetchPage(page, false);
          }}
        />
      )}
    </div>
  );
};
