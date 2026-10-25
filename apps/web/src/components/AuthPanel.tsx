import React, { useState } from 'react';
import { Loader2, LogIn, UserPlus } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { notify } from '../store/useToastStore';

interface AuthPanelProps {
  title?: string;
  subtitle?: string;
  onSuccess?: () => void;
}

export const AuthPanel: React.FC<AuthPanelProps> = ({ title, subtitle, onSuccess }) => {
  const { login, register } = useAuthStore();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [gameId, setGameId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setFormError('');

    if (mode === 'register' && password.length < 8) {
      setFormError('Mật khẩu phải có ít nhất 8 ký tự');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(username.trim(), password);
        notify.success('Đăng nhập thành công');
      } else {
        await register(username.trim(), password, displayName.trim(), gameId.trim());
        notify.success('Tạo tài khoản thành công');
      }
      setPassword('');
      onSuccess?.();
    } catch (err: any) {
      setFormError(err.message || 'Đã xảy ra lỗi');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl space-y-5">
      <div className="text-center space-y-2">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-tr from-brand-600 to-emerald-400">
          {mode === 'login' ? (
            <LogIn className="h-6 w-6 text-slate-950" />
          ) : (
            <UserPlus className="h-6 w-6 text-slate-950" />
          )}
        </div>
        <h2 className="text-xl font-bold text-white">
          {title || (mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản')}
        </h2>
        <p className="text-xs text-slate-400">
          {subtitle || 'Cần đăng nhập để tạo phòng, tham gia phòng và nhận bảng xếp hạng cá nhân.'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setFormError('');
          }}
          className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
            mode === 'login' ? 'bg-brand-500 text-slate-950' : 'text-slate-400 hover:text-white'
          }`}
        >
          Đăng nhập
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setFormError('');
          }}
          className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
            mode === 'register' ? 'bg-brand-500 text-slate-950' : 'text-slate-400 hover:text-white'
          }`}
        >
          Đăng ký
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        {formError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {formError}
          </div>
        )}
        <div>
          <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-300">
            Tên đăng nhập
          </label>
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="3-24 ký tự: chữ, số, . _ -"
            autoComplete="username"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
            required
          />
        </div>
        {mode === 'register' && (
          <div>
            <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Tên hiển thị (không bắt buộc)
            </label>
            <input
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Tên thi đấu của bạn"
              maxLength={40}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
            />
          </div>
        )}
        {mode === 'register' && (
          <div>
            <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Game ID (không bắt buộc)
            </label>
            <input
              value={gameId}
              onChange={(event) => setGameId(event.target.value.toUpperCase())}
              placeholder="Ví dụ: GXVKZH"
              maxLength={16}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm uppercase text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Dùng để đồng bộ điểm xếp hạng từ game. Có thể bổ sung sau trong tab Tài khoản.
            </p>
          </div>
        )}
        <div>
          <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-300">
            Mật khẩu
          </label>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={mode === 'register' ? 'Ít nhất 8 ký tự' : 'Nhập mật khẩu'}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
            required
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-emerald-400 py-3 text-sm font-black text-slate-950 transition-all hover:from-brand-600 hover:to-emerald-500 disabled:opacity-50 cursor-pointer"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : mode === 'login' ? (
            <LogIn className="h-4 w-4" />
          ) : (
            <UserPlus className="h-4 w-4" />
          )}
          {mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
        </button>
      </form>
    </div>
  );
};
