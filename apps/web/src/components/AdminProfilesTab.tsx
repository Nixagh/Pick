import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  GitMerge,
  ListOrdered,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Unlink,
  UserCog,
  X,
} from 'lucide-react';
import { adminFetch, ManualRankingView } from '../lib/adminApi';
import { notify } from '../store/useToastStore';
import { confirmAction } from '../store/useConfirmStore';
import { PlayerAvatar } from './PlayerAvatar';
import { AdminManualRankingModal } from './AdminManualRankingModal';

interface AdminProfile {
  id: string;
  canonicalName: string;
  displayName: string;
  aliases: string[];
  avatarUrl?: string;
  userId?: string;
  claimStatus: string;
  claimed: boolean;
  manualRanking?: ManualRankingView | null;
}

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

const sortByName = (list: AdminProfile[]): AdminProfile[] =>
  [...list].sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi'));

export const AdminProfilesTab: React.FC = () => {
  const [profiles, setProfiles] = useState<AdminProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [aliasTarget, setAliasTarget] = useState<string | null>(null);
  const [aliasDraft, setAliasDraft] = useState('');
  const [mergeSource, setMergeSource] = useState<AdminProfile | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [merging, setMerging] = useState(false);
  const [manualTarget, setManualTarget] = useState<AdminProfile | null>(null);

  const loadProfiles = async (term = search) => {
    setLoading(true);
    try {
      const res = await adminFetch(
        `${serverUrl}/api/admin/profiles?search=${encodeURIComponent(term.trim())}`
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Không thể tải danh sách hồ sơ');
      }
      const data = await res.json();
      setProfiles(sortByName(Array.isArray(data.profiles) ? data.profiles : []));
    } catch (err: any) {
      notify.error(err.message || 'Không thể tải danh sách hồ sơ');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfiles('');
  }, []);

  const replaceProfile = (updated: AdminProfile) => {
    setProfiles((prev) => sortByName(prev.map((p) => (p.id === updated.id ? updated : p))));
  };

  const handleAddAlias = async (profile: AdminProfile) => {
    const alias = aliasDraft.trim();
    if (!alias) return;
    setBusyId(profile.id);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/profiles/${profile.id}/aliases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alias }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không thể thêm tên phụ');
      replaceProfile(data.profile);
      setAliasDraft('');
      setAliasTarget(null);
      notify.success(`Đã thêm tên phụ "${alias}"`);
    } catch (err: any) {
      notify.error(err.message || 'Không thể thêm tên phụ');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveAlias = async (profile: AdminProfile, alias: string) => {
    setBusyId(profile.id);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/profiles/${profile.id}/aliases/remove`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alias }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không thể xóa tên phụ');
      replaceProfile(data.profile);
      notify.success(`Đã xóa tên phụ "${alias}"`);
    } catch (err: any) {
      notify.error(err.message || 'Không thể xóa tên phụ');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnclaim = async (profile: AdminProfile) => {
    const confirmed = await confirmAction({
      title: 'Gỡ chủ hồ sơ',
      message: `Gỡ chủ hồ sơ "${profile.displayName}"?`,
      confirmLabel: 'Gỡ chủ',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusyId(profile.id);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/profiles/${profile.id}/unclaim`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không thể gỡ chủ hồ sơ');
      replaceProfile(data.profile);
      notify.success('Đã gỡ chủ hồ sơ');
    } catch (err: any) {
      notify.error(err.message || 'Không thể gỡ chủ hồ sơ');
    } finally {
      setBusyId(null);
    }
  };

  const handleMerge = async () => {
    if (!mergeSource || !mergeTargetId) return;
    const target = profiles.find((p) => p.id === mergeTargetId);
    const confirmed = await confirmAction({
      title: 'Gộp hồ sơ',
      message:
        `Gộp "${mergeSource.displayName}" vào "${target?.displayName || ''}"?\n\n` +
        'Toàn bộ tên phụ và lịch sử đấu sẽ được tính chung.',
      confirmLabel: 'Gộp hồ sơ',
      tone: 'warning',
    });
    if (!confirmed) return;

    setMerging(true);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/profiles/merge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceId: mergeSource.id, targetId: mergeTargetId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không thể gộp hồ sơ');
      notify.success(`Đã gộp "${mergeSource.displayName}" vào "${data.target.displayName}"`);
      setMergeSource(null);
      setMergeTargetId('');
      loadProfiles();
    } catch (err: any) {
      notify.error(err.message || 'Không thể gộp hồ sơ');
    } finally {
      setMerging(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <UserCog className="h-5 w-5 text-brand-400" />
            Hồ sơ người chơi
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Quản lý tên chính, tên phụ và chủ sở hữu hồ sơ dùng cho bảng xếp hạng.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') loadProfiles();
              }}
              placeholder="Tìm hồ sơ..."
              className="w-full sm:w-64 rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
            />
          </div>
          <button
            onClick={() => loadProfiles()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Tải lại
          </button>
        </div>
      </div>

      {mergeSource && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
          <p className="text-xs text-amber-200">
            Gộp hồ sơ <span className="font-bold">{mergeSource.displayName}</span> vào hồ sơ đích. Toàn bộ tên phụ
            và lịch sử đấu sẽ được tính chung.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={mergeTargetId}
              onChange={(event) => setMergeTargetId(event.target.value)}
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-brand-500 focus:outline-none"
            >
              <option value="">Chọn hồ sơ đích...</option>
              {profiles
                .filter((profile) => profile.id !== mergeSource.id)
                .map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.displayName}
                    {profile.aliases.length ? ` (${profile.aliases.join(', ')})` : ''}
                  </option>
                ))}
            </select>
            <button
              onClick={handleMerge}
              disabled={!mergeTargetId || merging}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-50"
            >
              {merging ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GitMerge className="h-3.5 w-3.5" />}
              Gộp hồ sơ
            </button>
            <button
              onClick={() => {
                setMergeSource(null);
                setMergeTargetId('');
              }}
              className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-300 transition-colors hover:bg-slate-700"
            >
              Hủy
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-400">
          <Loader2 className="h-5 w-5 animate-spin text-brand-400" />
          Đang tải hồ sơ...
        </div>
      ) : profiles.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 p-10 text-center text-xs text-slate-500">
          Chưa có hồ sơ nào. Hồ sơ được tạo tự động từ các trận đã khóa trong bảng xếp hạng.
        </div>
      ) : (
        <div className="space-y-2">
          {profiles.map((profile) => (
            <div
              key={profile.id}
              className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 space-y-2"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-2.5">
                  <PlayerAvatar
                    displayName={profile.displayName}
                    avatarUrl={profile.avatarUrl}
                    className="h-9 w-9 border border-slate-700"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-white">
                        {profile.displayName}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                          profile.claimed
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                            : 'border-slate-600 bg-slate-800 text-slate-400'
                        }`}
                      >
                        <BadgeCheck className="h-3 w-3" />
                        {profile.claimed ? 'Đã có chủ' : 'Chưa có chủ'}
                      </span>
                      {profile.manualRanking && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          <ListOrdered className="h-3 w-3" />
                          Thủ công {profile.manualRanking.wins}-{profile.manualRanking.losses}-
                          {profile.manualRanking.draws}
                        </span>
                      )}
                    </div>
                    <p className="truncate font-mono text-[10px] text-slate-500">
                      {profile.canonicalName}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => {
                      setAliasTarget(aliasTarget === profile.id ? null : profile.id);
                      setAliasDraft('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 transition-colors hover:bg-slate-700"
                  >
                    <Plus className="h-3 w-3" />
                    Tên phụ
                  </button>
                  {profile.claimed && profile.userId && (
                    <button
                      onClick={() => setManualTarget(profile)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 transition-colors hover:bg-amber-500/20"
                    >
                      <ListOrdered className="h-3 w-3" />
                      Điểm thủ công
                    </button>
                  )}
                  {profile.claimed && (
                    <button
                      onClick={() => handleUnclaim(profile)}
                      disabled={busyId === profile.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 transition-colors hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      <Unlink className="h-3 w-3" />
                      Gỡ chủ
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setMergeSource(profile);
                      setMergeTargetId('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 transition-colors hover:bg-slate-700"
                  >
                    <GitMerge className="h-3 w-3" />
                    Gộp
                  </button>
                </div>
              </div>

              {profile.aliases.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {profile.aliases.map((alias) => (
                    <span
                      key={alias}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300"
                    >
                      {alias}
                      <button
                        onClick={() => handleRemoveAlias(profile, alias)}
                        disabled={busyId === profile.id}
                        className="text-slate-500 transition-colors hover:text-rose-300 disabled:opacity-50"
                        aria-label={`Xóa tên phụ ${alias}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {aliasTarget === profile.id && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    handleAddAlias(profile);
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={aliasDraft}
                    onChange={(event) => setAliasDraft(event.target.value)}
                    placeholder="Nhập tên phụ (ví dụ: tên trong Excel cũ)..."
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={!aliasDraft.trim() || busyId === profile.id}
                    className="inline-flex items-center gap-1 rounded-lg bg-brand-500 px-3 py-2 text-[11px] font-bold text-slate-950 transition-colors hover:bg-brand-600 disabled:opacity-50"
                  >
                    {busyId === profile.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Plus className="h-3 w-3" />
                    )}
                    Thêm
                  </button>
                </form>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="text-[11px] text-slate-500">
        Tổng: {profiles.length} hồ sơ · {profiles.filter((p) => p.claimed).length} đã có chủ. Xóa tên phụ chỉ bỏ
        liên kết tên đó khỏi hồ sơ, không xóa hồ sơ hay lịch sử trận.
      </p>

      {manualTarget?.userId && (
        <AdminManualRankingModal
          userId={manualTarget.userId}
          displayName={manualTarget.displayName}
          initial={manualTarget.manualRanking || null}
          onClose={() => setManualTarget(null)}
          onSaved={(userId, manualRanking) => {
            setProfiles((previous) =>
              previous.map((profile) =>
                profile.userId === userId
                  ? { ...profile, manualRanking: manualRanking || null }
                  : profile
              )
            );
          }}
        />
      )}
    </div>
  );
};
