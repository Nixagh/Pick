import React, { useEffect, useState, useMemo } from 'react';
import {
  Users,
  Settings,
  RefreshCw,
  Check,
  X,
  History as HistoryIcon,
  Trash2,
  Eye,
  Search,
  Scale,
  Sparkles,
  Clock,
  Edit2,
  Save,
  AlertTriangle,
  Swords,
  Disc,
  Unlock,
  Trophy,
  Link2,
  ListOrdered,
} from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { notify } from '../store/useToastStore';
import { confirmAction } from '../store/useConfirmStore';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { RoomDetailModal } from '../components/RoomDetailModal';
import { AdminRankingEditorModal } from '../components/AdminRankingEditorModal';
import { AdminLegacyLinkModal } from '../components/AdminLegacyLinkModal';
import { AdminManualRankingModal } from '../components/AdminManualRankingModal';
import { Pagination } from '../components/Pagination';
import { AdminClansTab } from '../components/AdminClansTab';
import { AdminProfilesTab } from '../components/AdminProfilesTab';
import { useClans, invalidateClansCache } from '../hooks/useClans';
import { adminFetch, getAdminToken, setAdminToken, ManualRankingView } from '../lib/adminApi';



export const AdminView: React.FC = () => {
  const { user } = useAuthStore();

  const [activeTab, setActiveTab] = useState<'CONFIG' | 'SYNC' | 'USERS' | 'HISTORY' | 'CLANS' | 'SPIN'>('CONFIG');
  const { clans, loading: clansLoading, reload: reloadClans } = useClans();

  // Spin V2 Config state
  const [spinProbs, setSpinProbs] = useState({
    ufo: 0.72,
    lightning: 0.07,
    sunbeam: 0.07,
    police: 0.07,
    tornado: 0.07,
  });
  const [defaultSpinMode, setDefaultSpinMode] = useState<'TRADITIONAL' | 'NEW_V2'>('TRADITIONAL');
  const [defaultSpinTheme, setDefaultSpinTheme] = useState<'DAY' | 'NIGHT' | 'GLOOMY'>('GLOOMY');
  const [spinSaving, setSpinSaving] = useState(false);

  const [excelUrl, setExcelUrl] = useState('');
  const [selectedSheet, setSelectedSheet] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [syncResult, setSyncResult] = useState<any>(null);

  // User management state
  const [usersList, setUsersList] = useState<any[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'new' | 'legacy' | 'all' | 'profiles'>('new');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingScore, setEditingScore] = useState<string>('');
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [resettingUserId, setResettingUserId] = useState<string | null>(null);
  const [legacyLinkUser, setLegacyLinkUser] = useState<any | null>(null);
  const [manualRankingUser, setManualRankingUser] = useState<any | null>(null);
  const [userPage, setUserPage] = useState(1);
  const userPageSize = 10;

  // History management state
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [totalHistory, setTotalHistory] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedHistoryRoom, setSelectedHistoryRoom] = useState<any | null>(null);
  const [rankingEditorRoom, setRankingEditorRoom] = useState<any | null>(null);
  const [loadingRankingRoomId, setLoadingRankingRoomId] = useState<string | null>(null);
  const [deletingRoomId, setDeletingRoomId] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const historyPageSize = 10;

  const [adminTokenInput, setAdminTokenInput] = useState(getAdminToken());

  const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

  // Fetch users list from server with pagination, search & type filter
  const fetchUsers = async (
    page = userPage,
    search = userSearch,
    filter = userFilter
  ) => {
    if (filter === 'profiles') return;
    setUsersLoading(true);
    try {
      const query = new URLSearchParams({
        page: String(page),
        limit: String(userPageSize),
        search: search.trim(),
        type: filter,
      });
      const res = await adminFetch(`${serverUrl}/api/admin/users?${query}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Không thể tải danh sách người dùng');
      }
      const data = await res.json();
      setUsersList(data.users || []);
      setTotalUsers(data.total ?? (data.users?.length || 0));
    } catch (err) {
      console.error('Failed to fetch users:', err);
      notify.error(err instanceof Error ? err.message : 'Không thể tải danh sách người dùng');
    } finally {
      setUsersLoading(false);
    }
  };

  // Fetch history list from server with pagination
  const fetchHistory = async (page = historyPage) => {
    setHistoryLoading(true);
    try {
      const res = await fetch(`${serverUrl}/api/rooms/history?page=${page}&limit=${historyPageSize}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Không thể tải lịch sử trận đấu');
      }
      const data = await res.json();
      setHistoryList(data.rooms || []);
      setTotalHistory(data.total ?? (data.rooms?.length || 0));
    } catch (err) {
      console.error('Failed to fetch history:', err);
      notify.error(err instanceof Error ? err.message : 'Không thể tải lịch sử trận đấu');
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'HISTORY') {
      fetchHistory(historyPage);
    } else if (activeTab === 'SPIN') {
      fetchSpinConfig();
    }
  }, [activeTab, historyPage]);

  useEffect(() => {
    if (activeTab !== 'USERS' || userFilter === 'profiles') return;
    const timer = setTimeout(() => {
      fetchUsers(userPage, userSearch, userFilter);
    }, 300);
    return () => clearTimeout(timer);
  }, [activeTab, userPage, userSearch, userFilter]);

  const fetchSpinConfig = async () => {
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/spin-config`);
      if (res.ok) {
        const data = await res.json();
        if (data.config) {
          if (data.config.eventProbabilities) setSpinProbs(data.config.eventProbabilities);
          if (data.config.defaultSpinMode) setDefaultSpinMode(data.config.defaultSpinMode);
          if (data.config.defaultTheme) setDefaultSpinTheme(data.config.defaultTheme);
        }
      }
    } catch (err) {
      console.error('Failed to load spin config:', err);
    }
  };

  const handleSaveSpinConfig = async () => {
    const sum = Object.values(spinProbs).reduce((a, b) => a + b, 0);
    if (Math.abs(sum - 1.0) > 0.01) {
      notify.warning(`Tổng xác suất các sự kiện phải bằng 1.0 (100%). Hiện tại: ${(sum * 100).toFixed(1)}%`);
      return;
    }

    setSpinSaving(true);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/spin-config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventProbabilities: spinProbs,
          defaultSpinMode,
          defaultTheme: defaultSpinTheme,
        }),
      });
      if (res.ok) {
        notify.success('Đã lưu cấu hình Spin V2 thành công!');
      } else {
        const data = await res.json().catch(() => ({}));
        notify.error(data.error || 'Lưu cấu hình thất bại');
      }
    } catch (err: any) {
      notify.error('Lỗi: ' + err.message);
    } finally {
      setSpinSaving(false);
    }
  };

  const handleSync = async () => {
    if (!excelUrl) {
      notify.warning('Vui lòng nhập URL file Excel');
      return;
    }

    setIsLoading(true);
    setSyncResult(null);

    try {
      const response = await adminFetch(`${serverUrl}/api/admin/sync-excel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ excelUrl }),
      });

      const result = await response.json();
      setSyncResult(result);
    } catch (err: any) {
      notify.error('Lỗi khi sync: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveUserScore = async (targetUserId: string) => {
    const num = parseFloat(editingScore);
    if (isNaN(num) || num < 0 || num > 30) {
      notify.warning('Điểm số phải từ 0 đến 30');
      return;
    }

    try {
      const res = await adminFetch(`${serverUrl}/api/admin/users/${targetUserId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score: num }),
      });

      if (res.ok) {
        setUsersList((prev) =>
          prev.map((u) => (u.externalId === targetUserId ? { ...u, score: num } : u))
        );
        setEditingUserId(null);
      } else {
        const data = await res.json();
        notify.error(data.error || 'Lỗi khi cập nhật điểm');
      }
    } catch (err: any) {
      notify.error('Lỗi cập nhật: ' + err.message);
    }
  };

  const handleDeleteUser = async (targetUserId: string, displayName: string) => {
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
        if (usersList.length === 1 && userPage > 1) {
          setUserPage((page) => page - 1);
        } else {
          setUsersList((prev) => prev.filter((u) => u.externalId !== targetUserId));
          setTotalUsers((prev) => Math.max(0, prev - 1));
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

  const handleLegacyLinked = (targetUserId: string, linkedUser: any) => {
    setUsersList((prev) =>
      prev.map((u) =>
        u.id === targetUserId
          ? {
              ...u,
              displayName: linkedUser.displayName,
              score: linkedUser.score,
              avatarUrl: linkedUser.avatarUrl,
              legacyLinked: linkedUser.legacyLinked,
              legacyProfileName: linkedUser.legacyProfileName,
              legacyLinkedAt: linkedUser.legacyLinkedAt,
            }
          : u
      )
    );
    // Legacy docs were deleted server-side, so reload to drop stale rows and counts.
    void fetchUsers(userPage, userSearch);
  };

  const handleManualRankingSaved = (targetUserId: string, manualRanking: ManualRankingView | null) => {
    setUsersList((previous) =>
      previous.map((item) =>
        item.id === targetUserId ? { ...item, manualRanking: manualRanking || undefined } : item
      )
    );
  };

  const handleResetLegacyLink = async (targetUserId: string, displayName: string) => {
    const confirmed = await confirmAction({
      title: 'Mở khóa liên kết hồ sơ',
      message:
        `Mở khóa lượt liên kết hồ sơ cũ cho "${displayName}"?\n\n` +
        'Hồ sơ đã liên kết trước đó vẫn bị xóa; người chơi chỉ có thể liên kết một hồ sơ khác.',
      confirmLabel: 'Mở khóa',
      tone: 'warning',
    });
    if (!confirmed) return;

    setResettingUserId(targetUserId);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/users/${targetUserId}/reset-legacy-link`, {
        method: 'POST',
      });

      if (res.ok) {
        setUsersList((prev) =>
          prev.map((u) =>
            u.externalId === targetUserId
              ? { ...u, legacyLinked: false, legacyProfileName: undefined, legacyLinkedAt: undefined }
              : u
          )
        );
        notify.success('Đã mở khóa lượt liên kết hồ sơ cũ');
      } else {
        const data = await res.json();
        notify.error(data.error || 'Không thể mở khóa liên kết');
      }
    } catch (err: any) {
      notify.error('Lỗi khi mở khóa: ' + err.message);
    } finally {
      setResettingUserId(null);
    }
  };

  const handleDeleteHistory = async (roomId: string) => {
    const confirmed = await confirmAction({
      title: 'Xóa trận đấu',
      message: 'Bạn có chắc chắn muốn xóa trận đấu này khỏi lịch sử?',
      confirmLabel: 'Xóa',
      tone: 'danger',
    });
    if (!confirmed) return;

    setDeletingRoomId(roomId);
    try {
      const res = await adminFetch(`${serverUrl}/api/rooms/history/${roomId}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        if (historyList.length === 1 && historyPage > 1) {
          setHistoryPage((page) => page - 1);
        } else {
          setHistoryList((prev) => prev.filter((r) => r.id !== roomId && r.code !== roomId));
          setTotalHistory((prev) => Math.max(0, prev - 1));
        }
      } else {
        const data = await res.json();
        notify.error(data.error || 'Lỗi khi xóa trận đấu');
      }
    } catch (err: any) {
      notify.error('Lỗi khi xóa: ' + err.message);
    } finally {
      setDeletingRoomId(null);
    }
  };

  const handleUpdateWinningTeam = async (roomId: string, winningTeamId: string | null) => {
    try {
      const res = await adminFetch(`${serverUrl}/api/rooms/history/${roomId}/result`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ winningTeamId }),
      });

      if (res.ok) {
        setHistoryList((prev) =>
          prev.map((r) =>
            r.id === roomId || r.code === roomId
              ? { ...r, winningTeamId }
              : r
          )
        );
        if (selectedHistoryRoom && (selectedHistoryRoom._id === roomId || selectedHistoryRoom.code === roomId)) {
          setSelectedHistoryRoom((prev: any) => ({
            ...prev,
            matchSummary: {
              ...prev.matchSummary,
              winningTeamId,
            },
          }));
        }
      } else {
        const data = await res.json();
        notify.error(data.error || 'Lỗi khi cập nhật kết quả trận đấu');
      }
    } catch (err: any) {
      notify.error('Lỗi cập nhật: ' + err.message);
    }
  };

  const handleViewHistoryDetail = async (roomId: string) => {
    try {
      const res = await fetch(`${serverUrl}/api/rooms/history/${roomId}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Không thể tải chi tiết trận đấu');
      }
      const data = await res.json();
      if (!data.room) throw new Error('Không tìm thấy dữ liệu trận đấu');
      setSelectedHistoryRoom(data.room);
    } catch (err) {
      console.error('Failed to view detail:', err);
      notify.error(err instanceof Error ? err.message : 'Không thể tải chi tiết trận đấu');
    }
  };

  const handleEditRanking = async (roomId: string) => {
    setLoadingRankingRoomId(roomId);
    try {
      const res = await fetch(`${serverUrl}/api/rooms/history/${roomId}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || 'Không thể tải trận đấu');
      }
      const data = await res.json();
      setRankingEditorRoom(data.room);
    } catch (err: any) {
      notify.error(err.message || 'Không thể mở chỉnh xếp hạng');
    } finally {
      setLoadingRankingRoomId(null);
    }
  };

  const handleRankingSaved = (roomId: string, ranking: any) => {
    const teamResults: any[] = Array.isArray(ranking?.teamResults) ? ranking.teamResults : [];
    const rankingSummary = {
      finalized: !!ranking?.finalizedAt,
      winner: ranking?.winningTeamId || null,
      lockedMatches: Array.isArray(ranking?.matches)
        ? ranking.matches.filter((match: any) => match.status === 'LOCKED').length
        : 0,
      team1Points: teamResults.find((team) => team.teamId === 'team_1')?.totalPoints ?? null,
      team2Points: teamResults.find((team) => team.teamId === 'team_2')?.totalPoints ?? null,
    };

    setHistoryList((previous) =>
      previous.map((room) =>
        room.id === roomId || room.code === roomId ? { ...room, ranking: rankingSummary } : room
      )
    );
    setSelectedHistoryRoom((previous: any) =>
      previous && (previous._id === roomId || previous.code === roomId)
        ? { ...previous, matchSummary: { ...previous.matchSummary, ranking } }
        : previous
    );
    setRankingEditorRoom((previous: any) =>
      previous && (previous._id === roomId || previous.code === roomId)
        ? { ...previous, matchSummary: { ...previous.matchSummary, ranking } }
        : previous
    );
  };

  return (
    <>
      <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-8 space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Admin Dashboard</h1>
          <p className="text-xs text-slate-400">Quản lý người dùng, lịch sử và đồng bộ dữ liệu</p>
        </div>

        {/* User Info */}
        <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 flex items-center gap-4">
          <PlayerAvatar
            displayName={user?.displayName || 'Admin'}
            avatarUrl={user?.avatarUrl}
            className="h-12 w-12 border border-slate-700"
          />
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-white">Thông tin Admin</h2>
            {user ? (
              <>
                <p className="text-sm text-white">
                  {user.displayName}
                  {user.username && <span className="ml-2 text-xs text-slate-400">@{user.username}</span>}
                  {user.legacyLinked && (
                    <span className="ml-2 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                      Đã liên kết hồ sơ cũ
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-400">Điểm: {user.score}</p>
              </>
            ) : (
              <p className="text-xs text-slate-500">Chưa đăng nhập</p>
            )}
          </div>
        </div>

        {/* Admin token */}
        <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Admin token</h2>
            <p className="text-xs text-slate-500">
              Chỉ cần nhập khi server bật ADMIN_TOKEN. Token được lưu trong trình duyệt này.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={adminTokenInput}
              onChange={(e) => setAdminTokenInput(e.target.value)}
              placeholder="X-Admin-Token"
              className="flex-1 px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
            />
            <button
              onClick={() => {
                setAdminToken(adminTokenInput.trim());
                notify.success('Đã lưu admin token');
              }}
              className="px-4 py-2.5 bg-brand-500 hover:bg-brand-600 text-slate-950 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Lưu token
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 p-1 bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
          <button
            onClick={() => setActiveTab('CONFIG')}
            className={`flex-1 min-w-[130px] py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'CONFIG'
                ? 'bg-brand-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>Cấu hình Sync</span>
          </button>
          <button
            onClick={() => setActiveTab('SYNC')}
            className={`flex-1 min-w-[130px] py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'SYNC'
                ? 'bg-brand-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <RefreshCw className="w-4 h-4" />
            <span>Đồng bộ</span>
          </button>
          <button
            onClick={() => setActiveTab('USERS')}
            className={`flex-1 min-w-[130px] py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'USERS'
                ? 'bg-brand-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Người dùng &amp; Hồ sơ</span>
          </button>
          <button
            onClick={() => setActiveTab('HISTORY')}
            className={`flex-1 min-w-[130px] py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'HISTORY'
                ? 'bg-brand-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <HistoryIcon className="w-4 h-4" />
            <span>Lịch sử trận ({totalHistory})</span>
          </button>
          <button
            onClick={() => setActiveTab('CLANS')}
            className={`flex-1 min-w-[130px] py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'CLANS'
                ? 'bg-brand-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Swords className="w-4 h-4" />
            <span>Tộc / Hệ ({clans.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('SPIN')}
            className={`flex-1 min-w-[130px] py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'SPIN'
                ? 'bg-brand-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Disc className="w-4 h-4" />
            <span>Spin Method V2</span>
          </button>
        </div>


        {/* Tab Content */}
        <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-6">
          {/* TAB: CONFIG */}
          {activeTab === 'CONFIG' && (
            <div className="space-y-6">
              <h2 className="text-lg font-bold text-white">Cấu hình liên kết Excel</h2>
              <div className="space-y-4 max-w-2xl">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-2">
                    URL File Excel (SharePoint / OneDrive Link)
                  </label>
                  <input
                    type="text"
                    value={excelUrl}
                    onChange={(e) => setExcelUrl(e.target.value)}
                    placeholder="https://company.sharepoint.com/:x:/s/..."
                    className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
                  />
                  <p className="text-xs text-slate-500 mt-1">
                    Hỗ trợ link trực tiếp file .xlsx hoặc link chia sẻ SharePoint
                  </p>
                </div>

                <button
                  onClick={handleSync}
                  disabled={isLoading || !excelUrl}
                  className="px-6 py-2.5 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-slate-950 font-bold rounded-xl text-xs transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>{isLoading ? 'Đang đồng bộ...' : 'Kiểm tra & Đồng bộ ngay'}</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB: SYNC */}
          {activeTab === 'SYNC' && (
            <div className="space-y-6">
              <h2 className="text-lg font-bold text-white">Đồng bộ dữ liệu điểm số</h2>
              {syncResult ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-4">
                    <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800">
                      <p className="text-xs text-slate-400">Đã xử lý</p>
                      <p className="text-2xl font-bold text-white">{syncResult.processed}</p>
                    </div>
                    <div className="bg-slate-950/50 p-4 rounded-xl border border-emerald-500/20">
                      <p className="text-xs text-slate-400">Đã cập nhật</p>
                      <p className="text-2xl font-bold text-emerald-400">{syncResult.updated}</p>
                    </div>
                    <div className="bg-slate-950/50 p-4 rounded-xl border border-rose-500/20">
                      <p className="text-xs text-slate-400">Không tìm thấy</p>
                      <p className="text-2xl font-bold text-rose-400">{syncResult.notFound}</p>
                    </div>
                  </div>

                  {syncResult.notFoundNames && syncResult.notFoundNames.length > 0 && (
                    <div className="p-4 bg-slate-950/50 rounded-xl border border-slate-800">
                      <p className="text-xs font-semibold text-rose-400 mb-2">
                        Các tên không tìm thấy trong cơ sở dữ liệu:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {syncResult.notFoundNames.map((name: string) => (
                          <span
                            key={name}
                            className="px-2.5 py-1 bg-rose-950/40 rounded-lg text-xs text-rose-300 border border-rose-500/30 font-mono"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-12 text-center text-slate-500 text-sm">
                  Chưa có lượt đồng bộ nào trong phiên làm việc này. Sang tab Cấu hình để bắt đầu đồng bộ.
                </div>
              )}
            </div>
          )}

          {/* TAB: SPIN */}
          {activeTab === 'SPIN' && (() => {
            const eventLabels: Record<keyof typeof spinProbs, string> = {
              ufo: 'UFO',
              lightning: 'Sét',
              sunbeam: 'Hào quang',
              police: 'Cảnh sát',
              tornado: 'Lốc xoáy',
            };
            const totalPercent = Object.values(spinProbs).reduce((a, b) => a + b, 0) * 100;

            return (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-bold text-white">Mặc định Spin Method V2</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Áp dụng cho phòng tạo mới. Host vẫn có thể đổi lại trong phòng chờ.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
                  <label className="block text-xs font-semibold text-slate-300">
                    Chế độ quay mặc định
                    <select
                      value={defaultSpinMode}
                      onChange={(e) => setDefaultSpinMode(e.target.value as 'TRADITIONAL' | 'NEW_V2')}
                      className="mt-1.5 w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500"
                    >
                      <option value="TRADITIONAL">Truyền thống</option>
                      <option value="NEW_V2">Spin V2</option>
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-slate-300">
                    Theme mặc định
                    <select
                      value={defaultSpinTheme}
                      onChange={(e) => setDefaultSpinTheme(e.target.value as 'DAY' | 'NIGHT' | 'GLOOMY')}
                      className="mt-1.5 w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500"
                    >
                      <option value="DAY">Ban ngày</option>
                      <option value="NIGHT">Ban đêm</option>
                      <option value="GLOOMY">U ám</option>
                    </select>
                  </label>
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-300 mb-2">Xác suất sự kiện (%)</p>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 max-w-3xl">
                    {(Object.keys(eventLabels) as Array<keyof typeof spinProbs>).map((key) => (
                      <label key={key} className="block text-[11px] font-semibold text-slate-400">
                        {eventLabels[key]}
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          value={Math.round(spinProbs[key] * 100)}
                          onChange={(e) => {
                            const percent = Number(e.target.value);
                            setSpinProbs((prev) => ({
                              ...prev,
                              [key]: Number.isFinite(percent) ? percent / 100 : 0,
                            }));
                          }}
                          className="mt-1 w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-brand-500"
                        />
                      </label>
                    ))}
                  </div>
                  <p className={`text-xs mt-2 font-mono ${Math.abs(totalPercent - 100) > 1 ? 'text-rose-400' : 'text-emerald-400'}`}>
                    Tổng: {totalPercent.toFixed(1)}%
                  </p>
                </div>

                <button
                  onClick={handleSaveSpinConfig}
                  disabled={spinSaving}
                  className="px-6 py-2.5 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-slate-950 font-bold rounded-xl text-xs transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{spinSaving ? 'Đang lưu...' : 'Lưu cấu hình'}</span>
                </button>
              </div>
            );
          })()}

          {/* TAB: USERS & PROFILES */}
          {activeTab === 'USERS' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/60 p-1">
                {(
                  [
                    { value: 'new', label: 'Tài khoản mới' },
                    { value: 'legacy', label: 'Hồ sơ cũ' },
                    { value: 'all', label: 'Tất cả' },
                    { value: 'profiles', label: 'Hồ sơ xếp hạng' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.value}
                    onClick={() => {
                      setUserFilter(item.value);
                      setUserPage(1);
                      setEditingUserId(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      userFilter === item.value
                        ? 'bg-brand-500 text-slate-950'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {userFilter === 'profiles' ? (
                <AdminProfilesTab />
              ) : (
                <>
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => {
                      setUserSearch(e.target.value);
                      setUserPage(1);
                    }}
                    placeholder={
                      userFilter === 'legacy'
                        ? 'Tìm hồ sơ cũ...'
                        : userFilter === 'new'
                          ? 'Tìm tài khoản...'
                          : 'Tìm người dùng...'
                    }
                    className="w-full pl-9 pr-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
                  />
                </div>
                <button
                  onClick={() => fetchUsers(userPage, userSearch, userFilter)}
                  disabled={usersLoading}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${usersLoading ? 'animate-spin' : ''}`} />
                  <span>Tải lại</span>
                </button>
              </div>

              {usersLoading ? (
                <div className="py-12 text-center text-slate-400 text-xs">Đang tải danh sách người dùng...</div>
              ) : usersList.length === 0 ? (
                <div className="py-12 text-center text-slate-500 text-xs">
                  {userFilter === 'new'
                    ? 'Không tìm thấy tài khoản nào'
                    : userFilter === 'legacy'
                      ? 'Không tìm thấy hồ sơ cũ nào'
                      : 'Không tìm thấy người dùng nào'}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950/60 border-b border-slate-800 text-slate-400 font-semibold uppercase">
                        <tr>
                          <th className="py-3 px-4">Người chơi</th>
                          <th className="py-3 px-4">Tài khoản</th>
                          <th className="py-3 px-4">Điểm / MMR</th>
                          <th className="py-3 px-4">Ngày tạo (Mới nhất)</th>
                          <th className="py-3 px-4 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {usersList.map((u) => {
                          const isEditing = editingUserId === u.externalId;
                          const isDeleting = deletingUserId === u.externalId;
                          const isResetting = resettingUserId === u.externalId;
                          return (
                            <tr key={u.externalId} className="hover:bg-slate-950/40">
                              <td className="py-3 px-4 flex items-center gap-2.5">
                                <PlayerAvatar
                                  displayName={u.displayName}
                                  avatarUrl={u.avatarUrl}
                                  className="w-7 h-7 rounded-lg"
                                />
                                <span className="font-bold text-white text-sm">{u.displayName}</span>
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex flex-col items-start gap-1">
                                  {u.username ? (
                                    <span className="font-mono text-[11px] text-slate-400">
                                      @{u.username}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-400">
                                      Hồ sơ cũ
                                    </span>
                                  )}
                                  {userFilter === 'all' && u.username && (
                                    <span className="inline-flex items-center gap-1 rounded border border-brand-500/30 bg-brand-500/10 px-1.5 py-0.5 text-[10px] font-bold text-brand-300">
                                      Tài khoản mới
                                    </span>
                                  )}
                                  {u.legacyLinked && (
                                    <span
                                      className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300"
                                      title={
                                        u.legacyLinkedAt
                                          ? `Liên kết lúc ${new Date(u.legacyLinkedAt).toLocaleString('vi-VN')}`
                                          : undefined
                                      }
                                    >
                                      <Check className="h-3 w-3" />
                                      Đã liên kết
                                      {u.legacyProfileName ? `: ${u.legacyProfileName}` : ''}
                                    </span>
                                  )}
                                </div>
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
                                      onClick={() => handleSaveUserScore(u.externalId)}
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
                                        setEditingUserId(u.externalId);
                                        setEditingScore(String(u.score));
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
                                    {u.username && !u.legacyLinked && (
                                      <button
                                        onClick={() => setLegacyLinkUser(u)}
                                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-brand-500/20 text-slate-400 hover:text-brand-300 transition-colors cursor-pointer"
                                        title="Liên kết hồ sơ cũ"
                                      >
                                        <Link2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {u.username && u.legacyLinked && (
                                      <button
                                        onClick={() => handleResetLegacyLink(u.externalId, u.displayName)}
                                        disabled={isResetting}
                                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-500/20 text-slate-400 hover:text-amber-300 transition-colors cursor-pointer disabled:opacity-50"
                                        title="Mở khóa lượt liên kết hồ sơ cũ"
                                      >
                                        {isResetting ? (
                                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                          <Unlock className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    )}
                                    <button
                                      onClick={() => handleDeleteUser(u.externalId, u.displayName)}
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

                  {/* Users Pagination */}
                  <Pagination
                    currentPage={userPage}
                    totalItems={totalUsers}
                    pageSize={userPageSize}
                    onPageChange={setUserPage}
                  />
                </div>
              )}
                </>
              )}
            </div>
          )}

          {/* TAB: HISTORY MANAGEMENT */}
          {activeTab === 'HISTORY' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-white">Quản lý các trận đấu đã lưu</h3>
                  <p className="text-xs text-slate-400">Xem lại chi tiết hoặc xóa các phòng đấu (Sắp xếp mới nhất)</p>
                </div>
                <button
                  onClick={() => fetchHistory(historyPage)}
                  disabled={historyLoading}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
                  <span>Tải lại</span>
                </button>
              </div>

              {historyLoading ? (
                <div className="py-12 text-center text-slate-400 text-xs">Đang tải lịch sử trận đấu...</div>
              ) : historyList.length === 0 ? (
                <div className="py-12 text-center text-slate-500 text-xs">Chưa có trận đấu nào được lưu</div>
              ) : (
                <div className="space-y-4">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950/60 border-b border-slate-800 text-slate-400 font-semibold uppercase">
                        <tr>
                          <th className="py-3 px-4">Mã phòng</th>
                          <th className="py-3 px-4">Chủ phòng</th>
                          <th className="py-3 px-4">Kèo đấu</th>
                          <th className="py-3 px-4">Kết quả trận</th>
                          <th className="py-3 px-4">Diff MMR</th>
                          <th className="py-3 px-4">Tộc / Hệ</th>
                          <th className="py-3 px-4">Xếp hạng</th>
                          <th className="py-3 px-4">Thời gian kết thúc (Mới nhất)</th>
                          <th className="py-3 px-4 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {historyList.map((room) => {
                          const isDeleting = deletingRoomId === room.id;
                          return (
                            <tr key={room.id} className="hover:bg-slate-950/40">
                              <td className="py-3 px-4 font-mono font-bold text-amber-400 text-sm">
                                {room.code}
                              </td>
                              <td className="py-3 px-4 text-white font-medium">
                                {room.hostDisplayName}
                              </td>
                              <td className="py-3 px-4">
                                <span className="text-blue-400 font-semibold">{room.team1Name}</span>
                                <span className="text-slate-500 font-bold px-1.5">vs</span>
                                <span className="text-rose-400 font-semibold">{room.team2Name}</span>
                              </td>
                              <td className="py-3 px-4">
                                <select
                                  value={room.winningTeamId || ''}
                                  onChange={(e) =>
                                    handleUpdateWinningTeam(room.id, e.target.value || null)
                                  }
                                  className={`px-2 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer outline-none ${
                                    room.winningTeamId === 'team_1'
                                      ? 'bg-blue-950/80 text-blue-300 border-blue-500/40'
                                      : room.winningTeamId === 'team_2'
                                      ? 'bg-rose-950/80 text-rose-300 border-rose-500/40'
                                      : room.winningTeamId === 'DRAW'
                                      ? 'bg-amber-950/80 text-amber-300 border-amber-500/40'
                                      : 'bg-slate-900 text-slate-400 border-slate-700'
                                  }`}
                                >
                                  <option value="">Chưa cập nhật</option>
                                  <option value="team_1">{room.team1Name} thắng 🏆</option>
                                  <option value="team_2">{room.team2Name} thắng 🏆</option>
                                  <option value="DRAW">Hòa 🤝</option>
                                </select>
                              </td>
                              <td className="py-3 px-4 font-mono font-bold text-slate-200">
                                {room.scoreDiff}
                              </td>
                              <td className="py-3 px-4">
                                {room.clanResults?.length > 0 ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-purple-400 bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 rounded-full font-semibold">
                                    <Sparkles className="w-3 h-3" />
                                    <span>{room.clanResults.length} lần roll</span>
                                  </span>
                                ) : (
                                  <span className="text-slate-500">—</span>
                                )}
                              </td>
                              <td className="py-3 px-4">
                                {room.ranking ? (
                                  <span
                                    className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-semibold border ${
                                      room.ranking.finalized
                                        ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20'
                                        : 'text-indigo-300 bg-indigo-500/10 border-indigo-500/20'
                                    }`}
                                  >
                                    <Trophy className="w-3 h-3" />
                                    {room.ranking.lockedMatches}/3
                                    {room.ranking.finalized ? ' · chốt' : ''}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">Chưa có</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-slate-400 font-mono">
                                {room.finishedAt ? new Date(room.finishedAt).toLocaleString('vi-VN') : '—'}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    onClick={() => handleViewHistoryDetail(room.id)}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
                                    title="Xem chi tiết"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-sky-400" />
                                  </button>
                                  <button
                                    onClick={() => handleEditRanking(room.id)}
                                    disabled={loadingRankingRoomId === room.id}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-500/20 text-slate-400 hover:text-amber-300 transition-colors cursor-pointer disabled:opacity-50"
                                    title="Thêm/sửa xếp hạng"
                                  >
                                    {loadingRankingRoomId === room.id ? (
                                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Trophy className="w-3.5 h-3.5 text-amber-400" />
                                    )}
                                  </button>
                                  <button
                                    onClick={() => handleDeleteHistory(room.id)}
                                    disabled={isDeleting}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50"
                                    title="Xóa trận đấu"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* History Pagination */}
                  <Pagination
                    currentPage={historyPage}
                    totalItems={totalHistory}
                    pageSize={historyPageSize}
                    onPageChange={setHistoryPage}
                  />
                </div>
              )}
            </div>
          )}

          {/* TAB: CLANS */}
          {activeTab === 'CLANS' && (
            <AdminClansTab
              clans={clans}
              loading={clansLoading}
              onReload={() => { invalidateClansCache(); reloadClans(); }}
            />
          )}
        </div>

      </main>

      {/* Room Detail Modal for viewing finished matches */}
      {selectedHistoryRoom && (
        <RoomDetailModal
          room={selectedHistoryRoom}
          onClose={() => setSelectedHistoryRoom(null)}
          onEditRanking={() => {
            setRankingEditorRoom(selectedHistoryRoom);
            setSelectedHistoryRoom(null);
          }}
        />
      )}

      {rankingEditorRoom && (
        <AdminRankingEditorModal
          room={rankingEditorRoom}
          onClose={() => setRankingEditorRoom(null)}
          onSaved={handleRankingSaved}
        />
      )}

      {legacyLinkUser && (
        <AdminLegacyLinkModal
          user={legacyLinkUser}
          onClose={() => setLegacyLinkUser(null)}
          onLinked={handleLegacyLinked}
        />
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
    </>
  );
};