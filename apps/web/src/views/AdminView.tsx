import React, { useState } from 'react';
import { Award, Coins, Disc, History as HistoryIcon, Layers, Music2, Palette, Scale, Swords, Users } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { notify } from '../store/useToastStore';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { PlayerName } from '../components/PlayerName';
import { AdminClansTab } from '../components/AdminClansTab';
import { useClans, invalidateClansCache } from '../hooks/useClans';
import { getAdminToken, setAdminToken } from '../lib/adminApi';
import { clearAllQueryCache } from '../lib/queryKeys';
import { AdminHistoryTab } from './admin/AdminHistoryTab';
import { AdminSpinTab } from './admin/AdminSpinTab';
import { AdminBetTab } from './admin/AdminBetTab';
import { AdminPaymentTab } from './admin/AdminPaymentTab';
import { AdminUsersTab } from './admin/AdminUsersTab';
import { AdminBgmTab } from './admin/AdminBgmTab';
import { AdminBadgesTab } from './admin/AdminBadgesTab';
import { AdminCosmeticsTab } from './admin/AdminCosmeticsTab';
import { AdminPresetsTab } from './admin/AdminPresetsTab';
import { AdminSeasonsPanel } from './admin/AdminSeasonsPanel';

type AdminTab = 'USERS' | 'HISTORY' | 'CLANS' | 'SPIN' | 'BET' | 'PAYMENT' | 'PRESETS' | 'BGM' | 'BADGES' | 'COSMETICS';

const TAB_LABEL: Record<AdminTab, string> = {
  USERS: 'Người dùng & Hồ sơ',
  HISTORY: 'Lịch sử trận',
  CLANS: 'Tộc / Hệ',
  SPIN: 'Spin Method V2',
  BET: 'Kèo đội',
  PAYMENT: 'Chia tiền',
  PRESETS: 'Preset phòng',
  BGM: 'Nhạc nền',
  BADGES: 'Huy hiệu',
  COSMETICS: 'Ngoại trang',
};

const TAB_ICON: Record<AdminTab, React.ReactNode> = {
  USERS: <Users className="w-4 h-4" />,
  HISTORY: <HistoryIcon className="w-4 h-4" />,
  CLANS: <Swords className="w-4 h-4" />,
  SPIN: <Disc className="w-4 h-4" />,
  BET: <Scale className="w-4 h-4" />,
  PAYMENT: <Coins className="w-4 h-4" />,
  PRESETS: <Layers className="w-4 h-4" />,
  BGM: <Music2 className="w-4 h-4" />,
  BADGES: <Award className="w-4 h-4" />,
  COSMETICS: <Palette className="w-4 h-4" />,
};

const TABS: AdminTab[] = ['USERS', 'HISTORY', 'CLANS', 'SPIN', 'BET', 'PAYMENT', 'PRESETS', 'BGM', 'BADGES', 'COSMETICS'];

export const AdminView: React.FC = () => {
  const { user } = useAuthStore();
  const { clans, loading: clansLoading, reload: reloadClans } = useClans();

  const [activeTab, setActiveTab] = useState<AdminTab>('USERS');
  const [totalHistory, setTotalHistory] = useState(0);
  const [adminTokenInput, setAdminTokenInput] = useState(getAdminToken());

  const tabCount = (tab: AdminTab): number | null => {
    if (tab === 'HISTORY') return totalHistory;
    if (tab === 'CLANS') return clans.length;
    return null;
  };
  return (
    <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-8 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">Admin Dashboard</h1>
        <p className="text-xs text-slate-400">Quản lý tài khoản, lịch sử trận đấu và xếp hạng</p>
      </div>

      <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 flex items-center gap-4">
        <PlayerAvatar
          displayName={user?.displayName || 'Admin'}
          avatarUrl={user?.avatarUrl}
          cosmetics={user?.cosmetics}
          className="h-12 w-12 rounded-full border border-slate-700"
        />
        <div className="flex-1">
          <h2 className="text-sm font-semibold text-white">Thông tin Admin</h2>
          {user ? (
            <>
              <p className="text-sm text-white">
                <PlayerName
                  displayName={user.displayName}
                  cosmetics={user.cosmetics}
                  className="text-sm font-semibold"
                />
                {user.username && <span className="ml-2 text-xs text-slate-400">@{user.username}</span>}
              </p>
              <p className="text-xs text-slate-400">Điểm: {user.score}</p>
            </>
          ) : (
            <p className="text-xs text-slate-500">Chưa đăng nhập</p>
          )}
        </div>
      </div>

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
              clearAllQueryCache();
              notify.success('Đã lưu admin token');
            }}
            className="px-4 py-2.5 bg-brand-500 hover:bg-brand-600 text-slate-950 text-xs font-bold rounded-xl transition-colors cursor-pointer"
          >
            Lưu token
          </button>
        </div>
      </div>

      <AdminSeasonsPanel />

      <div
        className="flex items-center gap-2 p-1 bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto"
      >
        {TABS.map((tab) => {
          const count = tabCount(tab);
          return (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`flex-1 min-w-[130px] py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === tab ? 'bg-brand-500 text-slate-950 shadow-md' : 'text-slate-400 hover:text-white'
            }`}
          >
            {TAB_ICON[tab]}
            <span>
              {TAB_LABEL[tab]}
              {count !== null && ` (${count})`}
            </span>
          </button>
          );
        })}
      </div>

      <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-6">
        {activeTab === 'USERS' && <AdminUsersTab />}
        {activeTab === 'HISTORY' && <AdminHistoryTab onTotalChange={setTotalHistory} />}
        {activeTab === 'CLANS' && (
          <AdminClansTab
            clans={clans}
            loading={clansLoading}
            onReload={() => {
              invalidateClansCache();
              reloadClans();
            }}
          />
        )}
        {activeTab === 'SPIN' && <AdminSpinTab />}
        {activeTab === 'BET' && <AdminBetTab />}
        {activeTab === 'PAYMENT' && <AdminPaymentTab />}
        {activeTab === 'PRESETS' && <AdminPresetsTab />}
        {activeTab === 'BGM' && <AdminBgmTab />}
        {activeTab === 'BADGES' && <AdminBadgesTab />}
        {activeTab === 'COSMETICS' && <AdminCosmeticsTab />}
      </div>
    </main>
  );
};
