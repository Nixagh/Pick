import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Lock, Music2, RefreshCw, X } from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';
import {
  BgmEditableSlot,
  BgmPlaybackMode,
  BgmServerTrack,
  BgmSlotPool,
  getBgmServerConfig,
  getBgmUserPrefs,
  refreshBgmConfig,
  resolveBgmSlot,
  setBgmUserSlot,
  subscribeBgmConfig,
  subscribeBgmUserPrefs,
} from '../lib/bgmLibrary';

interface BgmSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const EDITABLE_SLOTS: { slot: BgmEditableSlot; title: string; hint: string }[] = [
  { slot: 'lobby', title: 'Nhạc Lobby', hint: 'Phát khi phòng đang chờ người chơi' },
  { slot: 'summary', title: 'Nhạc tổng kết', hint: 'Phát ở màn hình kết quả trận đấu' },
];

const MODE_LABEL: Record<BgmPlaybackMode, string> = {
  single: 'Lặp một bài',
  sequence: 'Theo thứ tự (lặp danh sách)',
  shuffle: 'Ngẫu nhiên',
};

const trackNames = (tracks: BgmServerTrack[]): string =>
  tracks.length > 0 ? tracks.map((track) => track.name).join(', ') : 'Nhạc tổng hợp mặc định';

const BgmSettingsModal: React.FC<BgmSettingsModalProps> = ({ isOpen, onClose }) => {
  const [config, setConfig] = useState(getBgmServerConfig());
  const [prefs, setPrefs] = useState(getBgmUserPrefs());
  const [refreshing, setRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const containerRef = useModalA11y<HTMLDivElement>(onClose, { active: isOpen });

  useEffect(() => subscribeBgmConfig(() => setConfig(getBgmServerConfig())), []);
  useEffect(() => subscribeBgmUserPrefs(() => setPrefs(getBgmUserPrefs())), []);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setRefreshing(true);
    setLoadFailed(false);
    void refreshBgmConfig(true)
      .then((ok) => {
        if (!cancelled && !ok && !getBgmServerConfig()) setLoadFailed(true);
      })
      .finally(() => {
        if (!cancelled) setRefreshing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const renderSlot = ({ slot, title, hint }: (typeof EDITABLE_SLOTS)[number]) => {
    const pool: BgmSlotPool | undefined = config?.slots[slot];
    const selection = prefs[slot];
    const resolved = resolveBgmSlot(slot);

    return (
      <div key={slot} className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-white">{title}</p>
            <p className="text-[11px] text-slate-500">{hint}</p>
          </div>
          <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
            {resolved ? MODE_LABEL[resolved.mode] : 'Tổng hợp'}
          </span>
        </div>

        {!pool || pool.tracks.length === 0 ? (
          <p className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-[11px] text-slate-400">
            Admin chưa bật danh sách nhạc cho chặng này. Hệ thống đang dùng nhạc tổng hợp.
          </p>
        ) : (
          <>
            <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => setBgmUserSlot(slot, { source: 'admin' })}
                className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                  selection.source === 'admin'
                    ? 'bg-brand-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Theo admin
              </button>
              <button
                type="button"
                onClick={() => {
                  const existingIds = selection.trackIds.filter((id) =>
                    pool.tracks.some((track) => track.id === id),
                  );
                  const trackIds =
                    existingIds.length > 0
                      ? existingIds
                      : pool.tracks.map((track) => track.id);
                  setBgmUserSlot(slot, { source: 'custom', trackIds });
                }}
                className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                  selection.source === 'custom'
                    ? 'bg-brand-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Tự chọn
              </button>
            </div>

            {selection.source === 'admin' ? (
              <div className="space-y-1 text-[11px] text-slate-400">
                <p>
                  Danh sách admin: <span className="text-slate-300">{trackNames(pool.tracks)}</span>
                </p>
                <p>Chế độ: {MODE_LABEL[pool.mode]}</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  {pool.tracks.map((track) => {
                    const checked = selection.trackIds.includes(track.id);
                    return (
                      <button
                        key={track.id}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() => {
                          const next = checked
                            ? selection.trackIds.filter((id) => id !== track.id)
                            : [...selection.trackIds, track.id];
                          setBgmUserSlot(slot, { trackIds: next });
                        }}
                        className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-[11px] transition-colors cursor-pointer ${
                          checked
                            ? 'border-brand-500/50 bg-brand-500/10 text-white'
                            : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            checked
                              ? 'border-brand-400 bg-brand-500 text-slate-950'
                              : 'border-slate-600'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                        <span className="truncate">{track.name}</span>
                      </button>
                    );
                  })}
                </div>

                <label className="block text-[11px] font-semibold text-slate-400">
                  Chế độ phát
                  <select
                    value={selection.mode}
                    onChange={(event) =>
                      setBgmUserSlot(slot, { mode: event.target.value as BgmPlaybackMode })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
                  >
                    <option value="single">Lặp một bài (bài đầu tiên)</option>
                    <option value="sequence">Theo thứ tự (lặp danh sách)</option>
                    <option value="shuffle">Ngẫu nhiên</option>
                  </select>
                </label>

                {selection.trackIds.length === 0 && (
                  <p className="text-[10px] text-amber-300/80">
                    Chưa chọn bài nào — sẽ tạm dùng danh sách của admin.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const draftPool = config?.slots.draft;

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm animate-fade-in"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Tùy chọn nhạc nền"
        className="relative flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Music2 className="h-4 w-4 text-purple-400" />
            <div>
              <p className="text-sm font-bold text-white">Tùy chọn nhạc nền</p>
              <p className="text-[10px] text-slate-500">
                Lobby và tổng kết do bạn chọn trong danh sách admin duyệt
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setRefreshing(true);
                void refreshBgmConfig(true)
                  .then((ok) => setLoadFailed(!ok && !getBgmServerConfig()))
                  .finally(() => setRefreshing(false));
              }}
              title="Tải lại danh sách từ server"
              aria-label="Tải lại danh sách nhạc"
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              {refreshing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-3 overflow-y-auto px-5 py-4">
          {loadFailed && (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              Không tải được danh sách nhạc từ server. Đang dùng nhạc tổng hợp.
            </p>
          )}

          {EDITABLE_SLOTS.map(renderSlot)}

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-sm font-bold text-white">
                  <Lock className="h-3.5 w-3.5 text-slate-500" />
                  Nhạc Ban/Pick
                </p>
                <p className="text-[11px] text-slate-500">
                  Cố định theo cấu hình admin cho tất cả người chơi
                </p>
              </div>
              <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                {draftPool && draftPool.tracks.length > 0 ? MODE_LABEL[draftPool.mode] : 'Tổng hợp'}
              </span>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              {draftPool && draftPool.tracks.length > 0
                ? trackNames(draftPool.tracks)
                : 'Nhạc tổng hợp mặc định'}
            </p>
          </div>
        </div>

        <div className="border-t border-slate-800 px-5 py-3 text-right">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-brand-500 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-brand-600 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default BgmSettingsModal;
export { BgmSettingsModal };
