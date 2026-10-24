import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Search,
  Trophy,
  UserRound,
} from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { notify } from '../store/useToastStore';
import { confirmAction } from '../store/useConfirmStore';
import { AvatarPicker, PlayerAvatar } from '../components/PlayerAvatar';
import { AuthPanel } from '../components/AuthPanel';
import { ProfileDetailModal } from '../components/ProfileDetailModal';
import { Pagination } from '../components/Pagination';
import {
  changePasswordRequest,
  fetchMyProfile,
  LegacyProfileView,
  ProfileDetail,
  searchLegacyProfilesRequest,
} from '../lib/authApi';

const formatDate = (value?: string): string => {
  if (!value) return '—';
  const date = new Date(value);
  if (isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const LEGACY_PAGE_SIZE = 10;

export const AccountView: React.FC = () => {
  const { user, initialized, fetchMe, logout, updateProfile, linkLegacy } = useAuthStore();

  const [myProfile, setMyProfile] = useState<ProfileDetail | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);

  const [displayNameInput, setDisplayNameInput] = useState('');
  const [scoreInput, setScoreInput] = useState('');
  const [avatarInput, setAvatarInput] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [search, setSearch] = useState('');
  const [results, setResults] = useState<LegacyProfileView[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [legacyPage, setLegacyPage] = useState(1);
  const [totalLegacy, setTotalLegacy] = useState(0);
  const [selectedLegacy, setSelectedLegacy] = useState<LegacyProfileView[]>([]);
  const [linking, setLinking] = useState(false);

  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  useEffect(() => {
    if (!initialized) fetchMe();
  }, [initialized, fetchMe]);

  useEffect(() => {
    if (!user) {
      setDisplayNameInput('');
      setScoreInput('');
      setAvatarInput('');
      return;
    }
    setDisplayNameInput(user.displayName);
    setScoreInput(String(user.score));
    setAvatarInput(user.avatarUrl || '');
  }, [user?.id, user?.displayName, user?.score, user?.avatarUrl, user?.legacyLinked]);

  useEffect(() => {
    if (!user) {
      setMyProfile(null);
      return;
    }
    let cancelled = false;
    setProfileLoading(true);
    fetchMyProfile()
      .then((profile) => {
        if (!cancelled) setMyProfile(profile);
      })
      .catch((err: any) => {
        if (!cancelled) notify.error(err.message || 'Không thể tải hồ sơ của bạn');
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.profile?.id, user?.legacyLinked, user?.displayName, user?.avatarUrl]);

  const loadLegacyProfiles = async (term: string, page = 1) => {
    setSearchLoading(true);
    try {
      const data = await searchLegacyProfilesRequest(term, page, LEGACY_PAGE_SIZE);
      setResults(data.profiles);
      setTotalLegacy(data.total);
      setLegacyPage(data.page);
    } catch (err: any) {
      notify.error(err.message || 'Không thể tìm hồ sơ cũ');
    } finally {
      setSearchLoading(false);
    }
  };

  useEffect(() => {
    if (!user || user.legacyLinked) {
      setResults([]);
      setTotalLegacy(0);
      setLegacyPage(1);
      return;
    }
    loadLegacyProfiles('');
  }, [user?.id, user?.legacyLinked]);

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
          subtitle="Đăng nhập để quản lý hồ sơ, liên kết dữ liệu cũ và nhận bảng xếp hạng cá nhân."
        />
      </div>
    );
  }

  const parsedScore = scoreInput.trim() === '' ? NaN : Number(scoreInput);
  const scoreValid = Number.isFinite(parsedScore) && parsedScore >= 0 && parsedScore <= 30;
  const profileDirty =
    displayNameInput.trim() !== user.displayName ||
    avatarInput !== (user.avatarUrl || '') ||
    parsedScore !== user.score;

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingProfile) return;

    const displayName = displayNameInput.trim();
    if (!displayName) {
      notify.error('Tên hiển thị không được để trống');
      return;
    }
    if (!scoreValid) {
      notify.error('Điểm phải nằm trong khoảng từ 0 đến 30');
      return;
    }

    setSavingProfile(true);
    try {
      await updateProfile({
        displayName,
        avatarUrl: avatarInput,
        score: parsedScore,
      });
      notify.success('Đã cập nhật hồ sơ');
    } catch (err: any) {
      notify.error(err.message || 'Không thể cập nhật hồ sơ');
    } finally {
      setSavingProfile(false);
    }
  };

  const toggleLegacy = (profile: LegacyProfileView) => {
    setSelectedLegacy((previous) =>
      previous.some((item) => item.id === profile.id)
        ? previous.filter((item) => item.id !== profile.id)
        : [...previous, profile]
    );
  };

  const handleLinkLegacy = async () => {
    if (user.legacyLinked || linking || selectedLegacy.length === 0) return;

    const primary = selectedLegacy.reduce((latest, item) =>
      new Date(item.createdAt || 0).getTime() > new Date(latest.createdAt || 0).getTime()
        ? item
        : latest
    );
    const names = selectedLegacy.map((profile) => `“${profile.displayName}”`).join(', ');
    const confirmed = await confirmAction({
      title: 'Liên kết hồ sơ cũ',
      message:
        `Liên kết ${selectedLegacy.length} hồ sơ cũ: ${names}?\n\n` +
        `Tên và điểm chính sẽ lấy theo hồ sơ mới nhất “${primary.displayName}”. ` +
        'Các trận xếp hạng cũ sẽ được cập nhật sang tài khoản này (điểm hạng giữ nguyên), ' +
        'sau đó tất cả hồ sơ cũ bị xóa. Mỗi tài khoản chỉ được liên kết 1 lần.',
      confirmLabel: 'Liên kết',
      tone: 'warning',
    });
    if (!confirmed) return;

    setLinking(true);
    try {
      await linkLegacy(selectedLegacy.map((profile) => profile.id));
      setSearch('');
      setResults([]);
      setTotalLegacy(0);
      setLegacyPage(1);
      setSelectedLegacy([]);
      notify.success(`Đã liên kết ${selectedLegacy.length} hồ sơ cũ`);
    } catch (err: any) {
      notify.error(err.message || 'Không thể liên kết hồ sơ cũ');
    } finally {
      setLinking(false);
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

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <PlayerAvatar
              displayName={myProfile?.displayName || user.displayName}
              avatarUrl={myProfile?.avatarUrl || user.avatarUrl}
              className="h-14 w-14 border-2 border-slate-700"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-lg font-bold text-white">{user.displayName}</h2>
                {user.legacyLinked ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    <BadgeCheck className="h-3 w-3" />
                    Đã liên kết
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                    <Link2 className="h-3 w-3" />
                    Chưa liên kết
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                @{user.username}
                {user.legacyLinked && user.legacyProfileName
                  ? ` · hồ sơ cũ: ${user.legacyProfileName}`
                  : ''}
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

      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
        <div className="flex items-center gap-2">
          <UserRound className="h-4 w-4 text-brand-400" />
          <h3 className="text-base font-bold text-white">Thông tin hiển thị</h3>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Tên, ảnh đại diện và điểm dùng khi vào phòng và hiển thị trên bảng xếp hạng.
        </p>

        <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">Ảnh đại diện</p>
            <AvatarPicker displayName={displayNameInput || user.displayName} avatarUrl={avatarInput} onAvatarChange={setAvatarInput} />
            <p className="mt-1 text-[11px] text-slate-500">Ảnh chỉ được lưu khi bấm “Lưu thay đổi”.</p>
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
                Tên mới sẽ được thêm làm tên phụ trong hồ sơ xếp hạng để giữ lịch sử thi đấu.
              </p>
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Điểm / MMR
              </label>
              <input
                type="number"
                min="0"
                max="30"
                step="0.1"
                value={scoreInput}
                onChange={(event) => setScoreInput(event.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
                required
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Điểm dùng khi xếp phòng, trong khoảng 0-30.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] text-slate-500">
              {profileDirty ? 'Có thay đổi chưa lưu.' : 'Thông tin đang dùng trong tài khoản.'}
            </p>
            <button
              type="submit"
              disabled={savingProfile || !profileDirty || !displayNameInput.trim() || !scoreValid}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-emerald-400 px-4 py-2.5 text-xs font-black text-slate-950 transition-all hover:from-brand-600 hover:to-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {savingProfile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserRound className="h-3.5 w-3.5" />}
              Lưu thay đổi
            </button>
          </div>
        </form>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-white">
              <Trophy className="h-4 w-4 text-amber-400" />
              Hồ sơ xếp hạng
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Hồ sơ gộp tên chính và các tên phụ để tính bảng xếp hạng chung.
            </p>
          </div>
          {myProfile && (
            <button
              onClick={() => setSelectedProfileId(myProfile.id)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700 cursor-pointer"
            >
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              Xem chi tiết
            </button>
          )}
        </div>

        {profileLoading ? (
          <div className="flex items-center gap-2 py-6 justify-center text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải hồ sơ...
          </div>
        ) : myProfile ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
              <PlayerAvatar
                displayName={myProfile.displayName}
                avatarUrl={myProfile.avatarUrl}
                className="h-11 w-11 border border-slate-700"
              />
              <div className="min-w-0">
                <p className="font-semibold text-white">{myProfile.displayName}</p>
                <p className="text-[11px] text-slate-500">
                  {myProfile.aliases.length
                    ? `Tên khác: ${myProfile.aliases.join(', ')}`
                    : 'Chưa có tên phụ'}
                </p>
              </div>
            </div>

            {myProfile.stats && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Điểm TB</p>
                  <p className="mt-1 font-mono text-lg font-black text-amber-300">
                    {myProfile.stats.avgPoints.toFixed(2)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Số trận</p>
                  <p className="mt-1 font-mono text-lg font-black text-white">
                    {myProfile.stats.windowMatches}
                    <span className="text-xs font-semibold text-slate-500">/5</span>
                  </p>
                </div>
                <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Tổng trận</p>
                  <p className="mt-1 font-mono text-lg font-black text-white">
                    {myProfile.stats.totalMatches}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">W - L - D tổng</p>
                  <p className="mt-1 font-mono text-xs font-bold">
                    <span className="text-emerald-300">{myProfile.stats.wins}</span>
                    <span className="text-slate-500"> - </span>
                    <span className="text-rose-300">{myProfile.stats.losses}</span>
                    <span className="text-slate-500"> - </span>
                    <span className="text-amber-300">{myProfile.stats.draws}</span>
                  </p>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-slate-700 p-4 text-xs text-slate-500">
            Chưa có hồ sơ xếp hạng. Hồ sơ được tạo khi tên của bạn xuất hiện trong các trận đã khóa, hoặc ngay khi
            liên kết hồ sơ cũ.
          </p>
        )}
      </div>

      <div
        className={`rounded-2xl border p-5 space-y-4 ${
          user.legacyLinked
            ? 'border-emerald-500/25 bg-slate-900/90'
            : 'border-amber-500/25 bg-slate-900/90'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            <Link2 className="h-4 w-4 text-brand-400" />
            Liên kết hồ sơ khách cũ
          </h3>
          {user.legacyLinked ? (
            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              <BadgeCheck className="h-3 w-3" />
              Đã liên kết
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
              <AlertTriangle className="h-3 w-3" />
              Còn 1 lượt
            </span>
          )}
        </div>

        {user.legacyLinked ? (
          <div className="space-y-2">
            <p className="text-sm text-slate-300">
              Đã liên kết hồ sơ cũ
              {user.legacyProfileName ? (
                <span className="font-semibold text-white"> “{user.legacyProfileName}”</span>
              ) : null}{' '}
              {user.legacyLinkedAt ? (
                <span className="text-xs text-slate-500">· {formatDate(user.legacyLinkedAt)}</span>
              ) : null}
            </p>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Hồ sơ cũ đã được đồng bộ và xóa khỏi hệ thống, mỗi tài khoản chỉ liên kết một lần. Nếu cần liên kết hồ sơ
              khác, hãy nhờ quản trị viên mở khóa.
            </p>
          </div>
        ) : (
          <>
            <p className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
              Bạn có thể chọn nhiều hồ sơ cũ trong cùng 1 lần. Tên và điểm chính lấy theo hồ sơ mới nhất; các trận xếp
              hạng cũ sẽ được cập nhật sang tài khoản này (điểm hạng giữ nguyên), sau đó các hồ sơ cũ bị xóa. Mỗi tài
              khoản chỉ được liên kết 1 lần.
            </p>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                setSelectedLegacy([]);
                loadLegacyProfiles(search, 1);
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

            {searchLoading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tìm hồ sơ cũ...
              </div>
            ) : results.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-700 p-5 text-center text-xs text-slate-500">
                Không tìm thấy hồ sơ khách cũ nào. Hồ sơ khách được tạo khi bạn vào phòng bằng tên hiển thị trước đây.
              </div>
            ) : (
              <div className="space-y-1.5">
                {results.map((profile) => {
                  const selected = selectedLegacy.some((item) => item.id === profile.id);
                  return (
                    <button
                      type="button"
                      key={profile.id}
                      onClick={() => toggleLegacy(profile)}
                      disabled={linking}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer ${
                        selected
                          ? 'border-brand-500/50 bg-brand-500/10'
                          : 'border-slate-800 bg-slate-950/50 hover:bg-slate-900'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                            selected
                              ? 'border-brand-400 bg-brand-500 text-slate-950'
                              : 'border-slate-600 bg-slate-950'
                          }`}
                        >
                          {selected && <Check className="h-3 w-3" />}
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
                      {selected && (
                        <span className="shrink-0 text-[10px] font-bold text-brand-300">Đã chọn</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {!searchLoading && results.length > 0 && (
              <Pagination
                currentPage={legacyPage}
                totalItems={totalLegacy}
                pageSize={LEGACY_PAGE_SIZE}
                onPageChange={(page) => loadLegacyProfiles(search, page)}
              />
            )}

            {selectedLegacy.length > 0 && (
              <div className="flex flex-col gap-2 rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="min-w-0 text-[11px] leading-relaxed text-slate-300">
                  Đã chọn <span className="font-bold text-white">{selectedLegacy.length}</span> hồ sơ:{' '}
                  <span className="text-slate-400">
                    {selectedLegacy.map((profile) => profile.displayName).join(', ')}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={handleLinkLegacy}
                  disabled={linking}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-500 to-emerald-400 px-3 py-2 text-xs font-black text-slate-950 transition-all hover:from-brand-600 hover:to-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  {linking ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                  {linking ? 'Đang liên kết...' : `Liên kết ${selectedLegacy.length} hồ sơ`}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {selectedProfileId && (
        <ProfileDetailModal profileId={selectedProfileId} onClose={() => setSelectedProfileId(null)} />
      )}
    </div>
  );
};
