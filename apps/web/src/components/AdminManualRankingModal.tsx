import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, ListOrdered, Loader2, Save, Trash2, X } from 'lucide-react';
import { adminFetch, ManualRankingView } from '../lib/adminApi';
import { notify } from '../store/useToastStore';
import { confirmAction } from '../store/useConfirmStore';
import { useModalA11y } from '../hooks/useModalA11y';

interface AdminManualRankingModalProps {
  userId: string;
  displayName: string;
  username?: string;
  initial?: ManualRankingView | null;
  onClose: () => void;
  onSaved: (userId: string, manualRanking: ManualRankingView | null) => void;
}

const toPointsState = (points?: number[]): string[] => {
  const state = Array(5).fill('');
  (points || []).slice(0, 5).forEach((point, index) => {
    state[index] = String(point);
  });
  return state;
};

const readCount = (raw: string, label: string): number => {
  const value = raw.trim() === '' ? 0 : Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > 100000) {
    throw new Error(`${label} phải là số nguyên từ 0 đến 100000`);
  }
  return value;
};

export const AdminManualRankingModal: React.FC<AdminManualRankingModalProps> = ({
  userId,
  displayName,
  username,
  initial,
  onClose,
  onSaved,
}) => {
  const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
  const containerRef = useModalA11y<HTMLDivElement>(onClose);

  const [wins, setWins] = useState(initial ? String(initial.wins) : '0');
  const [losses, setLosses] = useState(initial ? String(initial.losses) : '0');
  const [draws, setDraws] = useState(initial ? String(initial.draws) : '0');
  const [points, setPoints] = useState<string[]>(() => toPointsState(initial?.points));
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');

  const hasExisting =
    !!initial &&
    (initial.wins > 0 || initial.losses > 0 || initial.draws > 0 || initial.points.length > 0);

  const handleSave = async () => {
    if (saving || clearing) return;
    setError('');

    let payload: { wins: number; losses: number; draws: number; points: number[] };
    try {
      const pointValues = points
        .map((point) => point.trim())
        .filter(Boolean)
        .map((point, index) => {
          const value = Number(point);
          if (!Number.isInteger(value) || value < 0 || value > 1000) {
            throw new Error(`Điểm trận ${index + 1} phải là số nguyên từ 0 đến 1000`);
          }
          return value;
        });

      payload = {
        wins: readCount(wins, 'Số trận thắng'),
        losses: readCount(losses, 'Số trận thua'),
        draws: readCount(draws, 'Số trận hòa'),
        points: pointValues,
      };

      if (
        payload.wins + payload.losses + payload.draws === 0 &&
        payload.points.length === 0
      ) {
        throw new Error('Nhập ít nhất một trận thắng/thua/hòa hoặc điểm trận');
      }
    } catch (err: any) {
      setError(err.message || 'Dữ liệu không hợp lệ');
      return;
    }

    setSaving(true);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/users/${userId}/manual-ranking`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không thể lưu điểm thủ công');
      onSaved(userId, data.user?.manualRanking || { ...payload });
      notify.success(`Đã lưu điểm xếp hạng thủ công cho ${displayName}`);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Không thể lưu điểm thủ công');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (saving || clearing) return;
    const confirmed = await confirmAction({
      title: 'Xóa điểm thủ công',
      message:
        `Xóa toàn bộ W/L/D và điểm trận nhập tay của "${displayName}"?\n\n` +
        'Bảng xếp hạng sẽ chỉ còn các trận thật đã hoàn tất.',
      confirmLabel: 'Xóa điểm thủ công',
      tone: 'danger',
    });
    if (!confirmed) return;

    setClearing(true);
    setError('');
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/users/${userId}/manual-ranking`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không thể xóa điểm thủ công');
      onSaved(userId, null);
      notify.success(`Đã xóa điểm thủ công của ${displayName}`);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Không thể xóa điểm thủ công');
    } finally {
      setClearing(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Nhập điểm xếp hạng thủ công cho ${displayName}`}
        className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-5 py-4 backdrop-blur sm:px-6">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 font-black text-white">
              <ListOrdered className="h-5 w-5 shrink-0 text-brand-400" />
              Điểm xếp hạng thủ công
            </h3>
            <p className="mt-1 truncate text-xs text-slate-400">
              {displayName}
              {username ? <span className="ml-1 font-mono text-slate-500">@{username}</span> : null}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng nhập điểm thủ công"
            className="shrink-0 rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5 pb-0 sm:p-6 sm:pb-0">
          <p className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
            Mỗi trận = tổng điểm của 3 đợt trong một phòng. Điểm nhập tay được xem là trận cũ nhất, nên khi người chơi
            có thêm trận thật, các điểm này sẽ dần rời khỏi cửa sổ 5 trận. Mục này chỉ dùng tạo dữ liệu xếp hạng ban
            đầu, không thay đổi MMR (0-30).
          </p>

          <div>
            <p className="mb-2 text-xs font-bold text-slate-300">Tổng số trận thắng / thua / hòa</p>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[11px] font-semibold text-slate-400">
                Thắng
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={wins}
                  onChange={(event) => setWins(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white focus:border-brand-500 focus:outline-none"
                />
              </label>
              <label className="text-[11px] font-semibold text-slate-400">
                Thua
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={losses}
                  onChange={(event) => setLosses(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white focus:border-brand-500 focus:outline-none"
                />
              </label>
              <label className="text-[11px] font-semibold text-slate-400">
                Hòa
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={draws}
                  onChange={(event) => setDraws(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white focus:border-brand-500 focus:outline-none"
                />
              </label>
            </div>
          </div>

          <div>
            <p className="mb-1 text-xs font-bold text-slate-300">Điểm 5 trận gần nhất</p>
            <p className="mb-2 text-[10px] text-slate-500">
              Trận 1 là mới nhất. Bỏ trống nếu chưa có; có thể nhập ít hơn 5 trận.
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {points.map((point, index) => (
                <label key={index} className="text-[10px] font-semibold text-slate-500">
                  Trận {index + 1}
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={point}
                    onChange={(event) =>
                      setPoints((previous) =>
                        previous.map((value, pointIndex) =>
                          pointIndex === index ? event.target.value : value
                        )
                      )
                    }
                    placeholder="—"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-sm text-white placeholder-slate-600 focus:border-brand-500 focus:outline-none"
                  />
                </label>
              ))}
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="sticky bottom-0 z-10 -mx-5 flex flex-col gap-2 rounded-b-2xl border-t border-slate-800 bg-slate-900/95 px-5 py-4 backdrop-blur sm:-mx-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            {hasExisting ? (
              <button
                type="button"
                onClick={handleClear}
                disabled={saving || clearing}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {clearing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Xóa điểm thủ công
              </button>
            ) : (
              <span className="text-[10px] text-slate-500">Chưa có dữ liệu nhập tay</span>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-300 transition-colors hover:bg-slate-700"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || clearing}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-500 to-emerald-400 px-4 py-2 text-xs font-black text-slate-950 transition-all hover:from-brand-600 hover:to-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {saving ? 'Đang lưu...' : 'Lưu điểm'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
