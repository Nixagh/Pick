import React, { useEffect, useState } from 'react';
import { KeyRound, Loader2, LogOut, Trophy, UserRound } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { notify } from '../store/useToastStore';
import { AvatarPicker, PlayerAvatar } from '../components/PlayerAvatar';
import { AuthPanel } from '../components/AuthPanel';
import { ProfileDetailModal } from '../components/ProfileDetailModal';
import { changePasswordRequest, fetchMyProfile, ProfileDetail } from '../lib/authApi';

export const AccountView: React.FC = () => {
  const { user, initialized, fetchMe, logout, updateProfile } = useAuthStore();

  const [myProfile, setMyProfile] = useState<ProfileDetail | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);

  const [displayNameInput, setDisplayNameInput] = useState('');
  const [scoreInput, setScoreInput] = useState('');
  const [avatarInput, setAvatarInput] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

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
  }, [user?.id, user?.displayName, user?.score, user?.avatarUrl]);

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
  }, [user?.id, user?.profile?.id, user?.displayName, user?.avatarUrl]);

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
              <h2 className="truncate text-lg font-bold text-white">{user.displayName}</h2>
              <p className="text-xs text-slate-400">@{user.username}</p>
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
            Chưa có hồ sơ xếp hạng. Hồ sơ được tạo khi tên của bạn xuất hiện trong các trận đã khóa.
          </p>
        )}
      </div>

      {selectedProfileId && (
        <ProfileDetailModal profileId={selectedProfileId} onClose={() => setSelectedProfileId(null)} />
      )}
    </div>
  );
};
