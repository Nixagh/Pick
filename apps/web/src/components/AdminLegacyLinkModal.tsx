import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  Link2,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { LegacyProfileView } from '../lib/authApi';
import { adminFetch } from '../lib/adminApi';
import { notify } from '../store/useToastStore';
import { confirmAction } from '../store/useConfirmStore';
import { PlayerAvatar } from './PlayerAvatar';
import { Pagination } from './Pagination';
import { useModalA11y } from '../hooks/useModalA11y';

const PAGE_SIZE = 8;

const formatDate = (value?: string): string => {
  if (!value) return '—';
  const date = new Date(value);
  if (isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

interface AdminLegacyLinkModalProps {
  user: { id: string; displayName: string; score: number };
  onClose: () => void;
  onLinked: (userId: string, linkedUser: any) => void;
}

export const AdminLegacyLinkModal: React.FC<AdminLegacyLinkModalProps> = ({
  user,
  onClose,
  onLinked,
}) => {
  const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

  const [search, setSearch] = useState('');
  const [results, setResults] = useState<LegacyProfileView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<LegacyProfileView[]>([]);
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useModalA11y<HTMLDivElement>(onClose);

  const loadProfiles = async (term: string, targetPage = 1) => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({
        search: term.trim(),
        page: String(targetPage),
        limit: String(PAGE_SIZE),
      });
      const res = await adminFetch(`${serverUrl}/api/admin/legacy-profiles?${query}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || 'Không thể tìm hồ sơ cũ');
      }
      const data = await res.json();
      setResults(data.profiles || []);
      setTotal(data.total || 0);
      setPage(data.page || targetPage);
    } catch (err: any) {
      setError(err.message || 'Không thể tìm hồ sơ cũ');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfiles('', 1);
  }, [user.id]);

  const toggle = (profile: LegacyProfileView) => {
    setSelected((previous) =>
      previous.some((item) => item.id === profile.id)
        ? previous.filter((item) => item.id !== profile.id)
        : [...previous, profile]
    );
  };

  const handleLink = async () => {
    if (linking || selected.length === 0) return;

    const primary = selected.reduce((latest, item) =>
      new Date(item.createdAt || 0).getTime() > new Date(latest.createdAt || 0).getTime()
        ? item
        : latest
    );
    const names = selected.map((profile) => `“${profile.displayName}”`).join(', ');
    const confirmed = await confirmAction({
      title: 'Liên kết hồ sơ cũ',
      message:
        `Liên kết ${selected.length} hồ sơ cũ cho tài khoản “${user.displayName}”: ${names}?\n\n` +
        `Tên và điểm chính sẽ lấy theo hồ sơ mới nhất “${primary.displayName}”. ` +
        'Các trận xếp hạng cũ sẽ được cập nhật sang tài khoản này (điểm hạng giữ nguyên), ' +
        'sau đó tất cả hồ sơ cũ bị xóa. Mỗi tài khoản chỉ được liên kết 1 lần.',
      confirmLabel: 'Liên kết',
      tone: 'warning',
    });
    if (!confirmed) return;

    setLinking(true);
    setError(null);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/users/${user.id}/link-legacy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ legacyIds: selected.map((profile) => profile.id) }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || 'Không thể liên kết hồ sơ cũ');
      }
      const data = await res.json();
      onLinked(user.id, data.user);
      notify.success(`Đã liên kết ${selected.length} hồ sơ cũ cho ${user.displayName}`);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Không thể liên kết hồ sơ cũ');
    } finally {
      setLinking(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Liên kết hồ sơ cũ cho ${user.displayName}`}
        className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 font-black text-white">
              <Link2 className="h-5 w-5 shrink-0 text-brand-400" />
              Liên kết hồ sơ cũ
              <span className="truncate text-slate-300">· {user.displayName}</span>
            </h3>
            <p className="mt-1 text-[11px] text-slate-400">
              Chọn một hoặc nhiều hồ sơ khách cũ để gán cho tài khoản này. Admin thao tác thay người chơi; quy tắc
              một lượt và viết lại lịch sử xếp hạng vẫn được áp dụng.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng liên kết hồ sơ"
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            setSelected([]);
            loadProfiles(search, 1);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm hồ sơ cũ theo tên hiển thị..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700 cursor-pointer"
          >
            Tìm
          </button>
        </form>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tìm hồ sơ cũ...
          </div>
        ) : results.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-500">
            Không tìm thấy hồ sơ khách cũ nào.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              {results.map((profile) => {
                const isSelected = selected.some((item) => item.id === profile.id);
                return (
                  <button
                    type="button"
                    key={profile.id}
                    onClick={() => toggle(profile)}
                    disabled={linking}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer ${
                      isSelected
                        ? 'border-brand-500/50 bg-brand-500/10'
                        : 'border-slate-800 bg-slate-950/50 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                          isSelected
                            ? 'border-brand-400 bg-brand-500 text-slate-950'
                            : 'border-slate-600 bg-slate-950'
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3" />}
                      </span>
                      <PlayerAvatar
                        displayName={profile.displayName}
                        avatarUrl={profile.avatarUrl}
                        className="h-9 w-9 border border-slate-700"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{profile.displayName}</p>
                        <p className="text-[11px] text-slate-500">
                          {profile.score} điểm
                          {profile.createdAt ? ` · tạo ${formatDate(profile.createdAt)}` : ''}
                        </p>
                      </div>
                    </div>
                    {isSelected && (
                      <span className="shrink-0 text-[10px] font-bold text-brand-300">Đã chọn</span>
                    )}
                  </button>
                );
              })}
            </div>

            <Pagination
              currentPage={page}
              totalItems={total}
              pageSize={PAGE_SIZE}
              onPageChange={(nextPage) => loadProfiles(search, nextPage)}
            />
          </div>
        )}

        {selected.length > 0 && (
          <div className="flex flex-col gap-2 rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 text-[11px] leading-relaxed text-slate-300">
              Đã chọn <span className="font-bold text-white">{selected.length}</span> hồ sơ:{' '}
              <span className="text-slate-400">
                {selected.map((profile) => profile.displayName).join(', ')}
              </span>
            </p>
            <button
              type="button"
              onClick={handleLink}
              disabled={linking}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-500 to-emerald-400 px-3 py-2 text-xs font-black text-slate-950 transition-all hover:from-brand-600 hover:to-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {linking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Link2 className="h-3.5 w-3.5" />
              )}
              {linking ? 'Đang liên kết...' : `Liên kết ${selected.length} hồ sơ`}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
