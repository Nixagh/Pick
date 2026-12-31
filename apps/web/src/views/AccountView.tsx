import React, { useEffect, useRef, useState } from 'react';
import { Award, KeyRound, Loader2, LogOut, Sparkles, Trophy, UserRound } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { notify } from '../store/useToastStore';
import { AvatarPicker, PlayerAvatar } from '../components/PlayerAvatar';
import { PlayerName } from '../components/PlayerName';
import { CosmeticCollectionSection } from '../components/cosmetics/CosmeticCollectionSection';
import { AuthPanel } from '../components/AuthPanel';
import { AccountStatsModal } from '../components/AccountStatsModal';
import { BadgeCollection } from '../components/BadgeCollection';
import { IdentityPreview } from '../components/preview/IdentityPreview';
import { ProfilePlacementStats } from '../components/ProfilePlacementStats';
import { ProfileFormHistoryModal } from '../components/ProfileFormHistoryModal';
import { changePasswordRequest, fetchMyStats, AccountStatsView } from '../lib/authApi';
import { useSeasons, formatSeasonDate } from '../lib/seasonApi';
import { queryCache } from '@banpick/shared';
import { queryKeys } from '../lib/queryKeys';

export const AccountView: React.FC = () => {
  const { user, initialized, fetchMe, logout, updateProfile } = useAuthStore();
  const userId = user?.id;
  const userDisplayName = user?.displayName;
  const userScore = user?.score;
  const userAvatarUrl = user?.avatarUrl;
  const userGameId = user?.gameId;

  const [myStats, setMyStats] = useState<AccountStatsView | null>(null);
  const [statsSeason, setStatsSeason] = useState('current');
  const { seasons, activeKey } = useSeasons();
  const [statsLoading, setStatsLoading] = useState(false);
  const [showMyForm, setShowMyForm] = useState(false);
  const [selectedStatsUserId, setSelectedStatsUserId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'PROFILE' | 'OVERVIEW' | 'COLLECTION'>('PROFILE');

  const [displayNameInput, setDisplayNameInput] = useState('');
  const [avatarInput, setAvatarInput] = useState('');
  const syncedAvatarKeyRef = useRef<string | null>(null);
  const [gameIdInput, setGameIdInput] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [previewDraft, setPreviewDraft] = useState(true);

  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  // Mỗi lần mở tab tài khoản đều lấy lại hồ sơ để thấy MMR mới nhất.
  useEffect(() => {
    void fetchMe();
  }, [fetchMe]);

  useEffect(() => {
    if (!userId) {
      setDisplayNameInput('');
      setAvatarInput('');
      setGameIdInput('');
      syncedAvatarKeyRef.current = null;
      return;
    }
    setDisplayNameInput(userDisplayName || '');
    // fetchMe() chạy lại mỗi lần vào trang; chỉ nhận ảnh server khi giá trị server đổi
    // để kết quả vừa chọn/cắt không bị ghi đè trong lúc effect chạy lại.
    const serverAvatarKey = `${userId}:${userAvatarUrl || ''}`;
    if (syncedAvatarKeyRef.current !== serverAvatarKey) {
      syncedAvatarKeyRef.current = serverAvatarKey;
      setAvatarInput(userAvatarUrl || '');
    }
    setGameIdInput(userGameId || '');
  }, [userId, userDisplayName, userAvatarUrl, userGameId]);

  useEffect(() => {
    if (!userId) {
      setMyStats(null);
      return;
    }
    let cancelled = false;
    const load = (force = false) => {
      setStatsLoading(true);
      fetchMyStats(5, { force, season: statsSeason })
        .then((account) => {
          if (!cancelled) setMyStats(account);
        })
        .catch((err: any) => {
          if (!cancelled) notify.error(err.message || 'Không thể tải thống kê của bạn');
        })
        .finally(() => {
          if (!cancelled) setStatsLoading(false);
        });
    };

    load();
    const accountKey = queryKeys.accountStats('me', 5, statsSeason);
    const unsubscribe = queryCache.subscribe((prefix) => {
      if (prefix && accountKey.startsWith(prefix)) load(true);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [userId, userDisplayName, userScore, userAvatarUrl, statsSeason]);

  if (!initialized) {
    return (
      <div className="py-24 flex flex-col items-center gap-3 text-slate-400">
        <Loader2 className="h-8 w-8 animate-spin text-brand-400" />
        <span className="text-sm">Đang kiểm tra đăng nhập...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-10">
        <AuthPanel
          title="Tài khoản người chơi"
          subtitle="Đăng nhập để quản lý hồ sơ và xem bảng xếp hạng cá nhân."
        />
      </div>
    );
  }

  const normalizedGameId = gameIdInput.trim().toUpperCase();
  const gameIdValid = normalizedGameId === '' || /^[A-Za-z0-9_]{4,16}$/.test(normalizedGameId);
  const profileDirty =
    displayNameInput.trim() !== user.displayName ||
    avatarInput !== (user.avatarUrl || '') ||
    normalizedGameId !== (user.gameId || '');

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingProfile) return;

    const displayName = displayNameInput.trim();
    if (!displayName) {
      notify.error('Tên hiển thị không được để trống');
      return;
    }
    if (!gameIdValid) {
      notify.error('Game ID phải dài 4-16 ký tự, chỉ gồm chữ, số và dấu gạch dưới');
      return;
    }

    setSavingProfile(true);
    try {
      await updateProfile({
        displayName,
        avatarUrl: avatarInput,
        gameId: normalizedGameId,
      });
      notify.success('Đã cập nhật hồ sơ');
    } catch (err: any) {
      notify.error(err.message || 'Không thể cập nhật hồ sơ');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      notify.success('Đã đăng xuất');
    } catch (err: any) {
      notify.error(err.message || 'Không thể đăng xuất');
    }
  };

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordError('');
    if (newPassword.length < 8) {
      setPasswordError('Mật khẩu mới phải có ít nhất 8 ký tự');
      return;
    }
    setPasswordSaving(true);
    try {
      await changePasswordRequest(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setShowPasswordForm(false);
      notify.success('Đã đổi mật khẩu');
    } catch (err: any) {
      setPasswordError(err.message || 'Không thể đổi mật khẩu');
    } finally {
      setPasswordSaving(false);
    }
  };

  const accountTabs = [
    { key: 'PROFILE' as const, label: 'Hồ sơ', icon: UserRound },
    { key: 'OVERVIEW' as const, label: 'Tổng quan', icon: Trophy },
    { key: 'COLLECTION' as const, label: 'Bộ sưu tập', icon: Sparkles },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <PlayerAvatar
              displayName={user.displayName}
              avatarUrl={user.avatarUrl}
              cosmetics={user.cosmetics}
              className="h-14 w-14 rounded-full border-2 border-slate-700"
            />
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-white">
                <PlayerName displayName={user.displayName} cosmetics={user.cosmetics} className="text-lg font-bold" />
              </h2>
              <p className="truncate text-xs text-slate-400">
                @{user.username}
                {user.gameId ? ` · Game ID: ${user.gameId}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowPasswordForm((value) => !value)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700 cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Đổi mật khẩu
            </button>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 transition-colors hover:bg-rose-500/20 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Đăng xuất
            </button>
          </div>
        </div>

        {showPasswordForm && (
          <form
            onSubmit={handleChangePassword}
            className="mt-4 space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
          >
            {passwordError && <p className="text-xs text-rose-300">{passwordError}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                placeholder="Mật khẩu hiện tại"
                autoComplete="current-password"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
                required
              />
              <input
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                placeholder="Mật khẩu mới (ít nhất 8 ký tự)"
                autoComplete="new-password"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
                required
              />
            </div>
            <button
              type="submit"
              disabled={passwordSaving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-brand-600 disabled:opacity-50 cursor-pointer"
            >
              {passwordSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
              Lưu mật khẩu mới
            </button>
          </form>
        )}
      </div>

      <div className="flex flex-col gap-5 lg:flex-row">
        <nav
          aria-label="Mục tài khoản"
          className="flex shrink-0 gap-1 overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/90 p-2 lg:w-52 lg:flex-col lg:overflow-visible"
        >
          {accountTabs.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              aria-current={activeTab === key ? 'page' : undefined}
              className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-bold transition-colors ${
                activeTab === key
                  ? 'bg-brand-500/15 text-brand-300'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 whitespace-nowrap text-left">{label}</span>
              {key === 'OVERVIEW' && myStats && (
                <span className="ml-auto shrink-0 rounded-full border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                  {myStats.badges.length}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="min-w-0 flex-1 space-y-6">
      {activeTab === 'PROFILE' && (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
        <div className="flex items-center gap-2">
          <UserRound className="h-4 w-4 text-brand-400" />
          <h3 className="text-base font-bold text-white">Thông tin hiển thị</h3>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Tên, ảnh đại diện và Game ID dùng khi vào phòng và hiển thị trên bảng xếp hạng.
        </p>

        <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">Ảnh đại diện</p>
            <AvatarPicker
              displayName={displayNameInput || user.displayName}
              avatarUrl={avatarInput}
              onAvatarChange={setAvatarInput}
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Ảnh tĩnh mở trình cắt/xoay trước khi tải; GIF giữ nguyên khung gốc. Ảnh chỉ được lưu
              khi bấm “Lưu thay đổi”.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Xem trước nhận diện
              </p>
              <button
                type="button"
                onClick={() => setPreviewDraft((value) => !value)}
                className="text-[11px] font-bold text-brand-300 hover:text-brand-200"
              >
                {previewDraft ? 'Xem bản đang lưu' : 'Xem bản sau khi lưu'}
              </button>
            </div>
            <IdentityPreview
              displayName={
                (previewDraft ? displayNameInput : user.displayName) || user.displayName
              }
              avatarUrl={previewDraft ? avatarInput : user.avatarUrl}
              cosmetics={user.cosmetics}
              size="lg"
              className="mt-2"
            />
            <p className="mt-2 text-[10px] text-slate-500">
              Khung và tên hiển thị theo ngoại trang đang trang bị; ảnh đại diện trong ô phía
              trên cố ý không gắn khung.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Tên hiển thị
              </label>
              <input
                value={displayNameInput}
                onChange={(event) => setDisplayNameInput(event.target.value)}
                placeholder="Tên thi đấu của bạn"
                maxLength={40}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
                required
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Đổi tên không làm mất lịch sử: các trận đã khóa gắn với tài khoản của bạn.
              </p>
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Game ID
              </label>
              <input
                value={gameIdInput}
                onChange={(event) => setGameIdInput(event.target.value.toUpperCase())}
                placeholder="Ví dụ: GXVKZH"
                maxLength={16}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm uppercase text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Dùng để đồng bộ điểm xếp hạng từ game. Để trống để xoá.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] text-slate-500">
              {profileDirty ? 'Có thay đổi chưa lưu.' : 'Thông tin đang dùng trong tài khoản.'}
            </p>
            <button
              type="submit"
              disabled={savingProfile || !profileDirty || !displayNameInput.trim() || !gameIdValid}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-emerald-400 px-4 py-2.5 text-xs font-black text-slate-950 transition-all hover:from-brand-600 hover:to-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {savingProfile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserRound className="h-3.5 w-3.5" />}
              Lưu thay đổi
            </button>
          </div>
        </form>
      </div>
      )}

      {activeTab === 'OVERVIEW' && (
      <>
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-white">
              <Trophy className="h-4 w-4 text-amber-400" />
              Thống kê xếp hạng
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Điểm trung bình 5 trận gần nhất, tính từ các trận đã khóa của tài khoản này.
              {myStats?.seasonAll
                ? ' Đang xem: toàn thời gian.'
                : myStats?.season
                  ? ` Đang xem: ${myStats.season.name}.`
                  : ''}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <select
              aria-label="Chọn mùa thống kê"
              value={statsSeason === 'current' ? 'current' : statsSeason}
              onChange={(event) => setStatsSeason(event.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950/70 px-2.5 py-2 text-[11px] font-bold text-slate-200 focus:border-brand-500 focus:outline-none"
              title="Xem thống kê theo mùa"
            >
              <option value="current">
                Mùa hiện tại{activeKey ? ` · ${activeKey}` : ''}
              </option>
              {seasons
                .filter((season) => season.endedAt !== undefined || season.key !== activeKey)
                .map((season) => (
                  <option key={season.key} value={season.key}>
                    {season.name} ({formatSeasonDate(season.startedAt)})
                  </option>
                ))}
              <option value="all">Toàn thời gian</option>
            </select>
            <a
              href={`/recap/${new Date().getFullYear()}`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700"
            >
              Recap năm
            </a>
            <button
              onClick={() => setSelectedStatsUserId(user.id)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700 cursor-pointer"
            >
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              Xem chi tiết
            </button>
          </div>
        </div>

        {statsLoading ? (
          <div className="flex items-center gap-2 py-6 justify-center text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải thống kê...
          </div>
        ) : myStats ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Điểm TB</p>
              <p className="mt-1 font-mono text-lg font-black text-amber-300">
                {myStats.stats.avgPoints.toFixed(2)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Số trận</p>
              <p className="mt-1 font-mono text-lg font-black text-white">
                {myStats.stats.windowMatches}
                <span className="text-xs font-semibold text-slate-500">/5</span>
              </p>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Tổng trận</p>
              <p className="mt-1 font-mono text-lg font-black text-white">
                {myStats.stats.totalMatches}
              </p>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">W - L - D - S tổng</p>
              <p
                className="mt-1 font-mono text-xs font-bold whitespace-nowrap"
                title="W thắng · L thua · D hòa · S = số series hệ thống đã chốt mà bạn không tham gia."
              >
                <span className="text-emerald-300">{myStats.stats.wins}</span>
                <span className="text-slate-500"> - </span>
                <span className="text-rose-300">{myStats.stats.losses}</span>
                <span className="text-slate-500"> - </span>
                <span className="text-amber-300">{myStats.stats.draws}</span>
                <span className="text-slate-500"> - </span>
                <span className="text-slate-400">{myStats.stats.skipped}</span>
              </p>
            </div>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-slate-700 p-4 text-xs text-slate-500">
            Chưa tải được thống kê. Thống kê xuất hiện khi tên tài khoản của bạn tham gia các trận đã khóa.
          </p>
        )}

        {myStats?.profile && (
          <>
            <ProfilePlacementStats profile={myStats.profile} onOpenForm={() => setShowMyForm(true)} />
            {showMyForm && (
              <ProfileFormHistoryModal
                userId={myStats.userId}
                displayName={myStats.displayName}
                season={statsSeason}
                onClose={() => setShowMyForm(false)}
              />
            )}
          </>
        )}
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4 text-amber-400" />
          <h3 className="text-base font-bold text-white">Huy hiệu của tôi</h3>
          {myStats && (
            <span className="rounded-full border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
              {myStats.badges.length}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-400">
          Toàn bộ huy hiệu tài khoản này đã đạt. Huy hiệu được trao tự động hoặc bởi admin và giữ vĩnh viễn.
        </p>

        {statsLoading ? (
          <div className="flex items-center gap-2 py-6 justify-center text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải huy hiệu...
          </div>
        ) : (
          <BadgeCollection
            badges={myStats?.badges || []}
            emptyText="Chưa có huy hiệu nào. Hãy thi đấu để nhận huy hiệu đầu tiên."
          />
        )}
      </div>
      </>
      )}

      {activeTab === 'COLLECTION' && <CosmeticCollectionSection />}
        </div>
      </div>

      {selectedStatsUserId && (
        <AccountStatsModal
          userId={selectedStatsUserId}
          season={statsSeason}
          onClose={() => setSelectedStatsUserId(null)}
        />
      )}
    </div>
  );
};
