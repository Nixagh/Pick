import React, { useEffect, useState } from 'react';
import { Edit2, ListOrdered, RefreshCw, Save, Search, Trash2, X } from 'lucide-react';
import { PlayerAvatar } from '../../components/PlayerAvatar';
import { PlayerName } from '../../components/PlayerName';
import { Pagination } from '../../components/Pagination';
import { AdminManualRankingModal } from '../../components/AdminManualRankingModal';
import { notify } from '../../store/useToastStore';
import { confirmAction } from '../../store/useConfirmStore';
import { adminFetch, ManualRankingView } from '../../lib/adminApi';
import { queryCache } from '@banpick/shared';
import {
  CACHE_TTL,
  invalidateAdminUsersQueries,
  queryKeys,
} from '../../lib/queryKeys';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
const PAGE_SIZE = 10;

interface ManualRankingTarget {
  userId: string;
  displayName: string;
  username: string;
  manualRanking: ManualRankingView | null;
}

export const AdminUsersTab: React.FC = () => {
  const [usersList, setUsersList] = useState<any[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingScore, setEditingScore] = useState('');
  const [editingGameId, setEditingGameId] = useState('');
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [manualRankingUser, setManualRankingUser] = useState<ManualRankingTarget | null>(null);

  const fetchUsers = async (
    targetPage = page,
    term = search,
    force = false
  ) => {
    const key = queryKeys.adminUsers(targetPage, term);
    const cached = queryCache.get<{ users: any[]; total: number }>(key);
    if (cached) {
      setUsersList(cached.data.users);
      setTotalUsers(cached.data.total);
      setLoading(false);
      if (!force && queryCache.isFresh(key, CACHE_TTL.adminList)) return;
    } else {
      setLoading(true);
    }
    try {
      const entry = await queryCache.fetch(key, async () => {
        const query = new URLSearchParams({
          page: String(targetPage),
          limit: String(PAGE_SIZE),
          search: term.trim(),
        });
        const res = await adminFetch(`${serverUrl}/api/admin/users?${query}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Không thể tải danh sách người dùng');
        }
        const data = await res.json();
        return {
          users: Array.isArray(data.users) ? data.users : [],
          total: data.total ?? (data.users?.length || 0),
        };
      });
      setUsersList(entry.data.users);
      setTotalUsers(entry.data.total);
    } catch (err) {
      console.error('Failed to fetch users:', err);
      notify.error(err instanceof Error ? err.message : 'Không thể tải danh sách người dùng');
    } finally {
      setLoading(false);
    }
  };

  // Debounce tìm kiếm để mỗi lần gõ không gửi một request.
  useEffect(() => {
    const timer = setTimeout(() => fetchUsers(page, search), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, search]);

  const handleSaveScore = async (targetUserId: string) => {
    const num = parseFloat(editingScore);
    if (isNaN(num) || num < 0 || num > 30) {
      notify.warning('Điểm số phải từ 0 đến 30');
      return;
    }
    const gameId = editingGameId.trim().toUpperCase();
    if (gameId && !/^[A-Za-z0-9_]{4,16}$/.test(gameId)) {
      notify.warning('Game ID phải dài 4-16 ký tự, chỉ gồm chữ, số và dấu gạch dưới');
      return;
    }

    try {
      const res = await adminFetch(`${serverUrl}/api/admin/users/${targetUserId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score: num, gameId }),
      });

      if (res.ok) {
        invalidateAdminUsersQueries();
        setUsersList((prev) =>
          prev.map((u) =>
            u.id === targetUserId ? { ...u, score: num, gameId: gameId || undefined } : u
          )
        );
        setEditingUserId(null);
      } else {
        const data = await res.json();
        notify.error(data.error || 'Lỗi khi cập nhật tài khoản');
      }
    } catch (err: any) {
      notify.error('Lỗi cập nhật: ' + err.message);
    }
  };

  const handleDelete = async (targetUserId: string, displayName: string) => {
    const confirmed = await confirmAction({
      title: 'Xóa người dùng',
      message: `Bạn có chắc chắn muốn xóa người dùng "${displayName}" khỏi hệ thống?`,
      confirmLabel: 'Xóa',
      tone: 'danger',
    });
    if (!confirmed) return;

    setDeletingUserId(targetUserId);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/users/${targetUserId}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        invalidateAdminUsersQueries();
        if (usersList.length === 1 && page > 1) {
          setPage((current) => current - 1);
        } else {
          setUsersList((prev) => prev.filter((u) => u.id !== targetUserId));
          setTotalUsers((prev) => Math.max(0, prev - 1));
          // Điểm thủ công đã bị xóa nên MMR hiển thị cần lấy lại từ server.
          void fetchUsers(page, search);
        }
      } else {
        const data = await res.json();
        notify.error(data.error || 'Lỗi khi xóa người dùng');
      }
    } catch (err: any) {
      notify.error('Lỗi khi xóa: ' + err.message);
    } finally {
      setDeletingUserId(null);
    }
  };

  const handleManualRankingSaved = (targetUserId: string, manualRanking: ManualRankingView | null) => {
    setUsersList((previous) =>
      previous.map((item) =>
        item.id === targetUserId ? { ...item, manualRanking: manualRanking || undefined } : item
      )
    );
    // Server vừa tính lại MMR từ điểm trung bình nên tải lại để thấy số mới.
    invalidateAdminUsersQueries();
    void fetchUsers(page, search);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm tài khoản hoặc Game ID..."
            className="w-full pl-9 pr-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
          />
        </div>
        <button
          onClick={() => fetchUsers(page, search, true)}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Tải lại</span>
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-slate-400 text-xs">Đang tải danh sách người dùng...</div>
      ) : usersList.length === 0 ? (
        <div className="py-12 text-center text-slate-500 text-xs">Không tìm thấy tài khoản nào</div>
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 border-b border-slate-800 text-slate-400 font-semibold uppercase">
                <tr>
                  <th className="py-3 px-4">Người chơi</th>
                  <th className="py-3 px-4">Tài khoản</th>
                  <th className="py-3 px-4">Game ID</th>
                  <th className="py-3 px-4">Điểm / MMR</th>
                  <th className="py-3 px-4">Ngày tạo (Mới nhất)</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {usersList.map((u) => {
                  const isEditing = editingUserId === u.id;
                  const isDeleting = deletingUserId === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-950/40">
                      <td className="py-3 px-4 flex items-center gap-2.5">
                        <PlayerAvatar
                          displayName={u.displayName}
                          avatarUrl={u.avatarUrl}
                          cosmetics={u.cosmetics}
                          className="w-7 h-7 rounded-full"
                        />
                        <PlayerName displayName={u.displayName} cosmetics={u.cosmetics} className="text-sm font-bold text-white" />
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono text-[11px] text-slate-400">@{u.username}</span>
                      </td>
                      <td className="py-3 px-4">
                        {isEditing ? (
                          <input
                            value={editingGameId}
                            onChange={(e) => setEditingGameId(e.target.value.toUpperCase())}
                            placeholder="GXVKZH"
                            maxLength={16}
                            className="w-28 px-2 py-1 bg-slate-950 border border-brand-500 rounded text-xs uppercase text-white"
                          />
                        ) : u.gameId ? (
                          <span className="font-mono text-[11px] font-bold text-sky-300">{u.gameId}</span>
                        ) : (
                          <span className="text-[11px] text-slate-600">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {isEditing ? (
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max="30"
                            value={editingScore}
                            onChange={(e) => setEditingScore(e.target.value)}
                            className="w-20 px-2 py-1 bg-slate-950 border border-brand-500 rounded text-xs text-white"
                            autoFocus
                          />
                        ) : (
                          <>
                            <span className="font-mono font-bold text-brand-400 text-sm">{u.score}</span>
                            {u.manualRanking && (
                              <p className="mt-0.5 text-[10px] text-slate-500">
                                Thủ công: {u.manualRanking.wins}-{u.manualRanking.losses}-
                                {u.manualRanking.draws}
                                {u.manualRanking.points?.length
                                  ? ` · ${u.manualRanking.points.length} trận`
                                  : ''}
                              </p>
                            )}
                          </>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-400 font-mono">
                        {u.createdAt ? new Date(u.createdAt).toLocaleString('vi-VN') : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isEditing ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleSaveScore(u.id)}
                              className="p-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold"
                              title="Lưu"
                            >
                              <Save className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setEditingUserId(null)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400"
                              title="Hủy"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setEditingUserId(u.id);
                                setEditingScore(String(u.score));
                                setEditingGameId(u.gameId || '');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                              title="Sửa điểm"
                            >
                              <Edit2 className="w-3 h-3 text-brand-400" />
                              <span>Sửa điểm</span>
                            </button>
                            {u.username && (
                              <button
                                onClick={() =>
                                  setManualRankingUser({
                                    userId: u.id,
                                    displayName: u.displayName,
                                    username: u.username,
                                    manualRanking: u.manualRanking || null,
                                  })
                                }
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-brand-500/20 text-slate-400 hover:text-brand-300 transition-colors cursor-pointer"
                                title="Nhập điểm xếp hạng thủ công"
                              >
                                <ListOrdered className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              onClick={() => handleDelete(u.id, u.displayName)}
                              disabled={isDeleting}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50"
                              title="Xóa người dùng"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pagination currentPage={page} totalItems={totalUsers} pageSize={PAGE_SIZE} onPageChange={setPage} />
        </div>
      )}

      {manualRankingUser && (
        <AdminManualRankingModal
          userId={manualRankingUser.userId}
          displayName={manualRankingUser.displayName}
          username={manualRankingUser.username}
          initial={manualRankingUser.manualRanking}
          onClose={() => setManualRankingUser(null)}
          onSaved={handleManualRankingSaved}
        />
      )}
    </div>
  );
};
