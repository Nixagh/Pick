import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Lock, Music2, Pause, Play, RefreshCw, Volume2, X } from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';
import { setMusicSuspended } from '../lib/bgm';
import { notify } from '../store/useToastStore';
import {
  BgmEditableSlot,
  BgmPlaybackMode,
  BgmServerTrack,
  BgmSlot,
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
  embedded?: boolean;
}

const EDITABLE_SLOTS: { slot: BgmEditableSlot; title: string; hint: string }[] = [
  { slot: 'lobby', title: 'Nhạc Lobby', hint: 'Phát ở sảnh, các trang ngoài phòng và Admin' },
  { slot: 'summary', title: 'Nhạc tổng kết', hint: 'Phát ở màn hình kết quả trận đấu' },
];

const MODE_LABEL: Record<BgmPlaybackMode, string> = {
  single: 'Lặp một bài',
  sequence: 'Theo thứ tự (lặp danh sách)',
  shuffle: 'Ngẫu nhiên',
};

const formatTime = (seconds: number): string => {
  const total = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

interface PreviewState {
  slot: BgmSlot;
  trackId: string;
  name: string;
}

const BgmSettingsModal: React.FC<BgmSettingsModalProps> = ({ isOpen, onClose, embedded = false }) => {
  const [config, setConfig] = useState(getBgmServerConfig());
  const [prefs, setPrefs] = useState(getBgmUserPrefs());
  const [refreshing, setRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const containerRef = useModalA11y<HTMLDivElement>(onClose, { active: isOpen && !embedded });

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

  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewTime, setPreviewTime] = useState(0);
  const [previewDuration, setPreviewDuration] = useState(0);
  const [previewVolume, setPreviewVolume] = useState(0.6);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopPreview = React.useCallback(() => {
    const element = previewAudioRef.current;
    if (element) {
      element.pause();
      element.removeAttribute('src');
      element.load();
    }
    setPreview(null);
    setIsPreviewPlaying(false);
    setPreviewTime(0);
    setPreviewDuration(0);
    setMusicSuspended(false);
  }, []);

  useEffect(() => {
    const element = new Audio();
    element.preload = 'auto';
    element.onplay = () => setIsPreviewPlaying(true);
    element.onpause = () => setIsPreviewPlaying(false);
    element.ontimeupdate = () => setPreviewTime(element.currentTime);
    element.onloadedmetadata = () =>
      setPreviewDuration(Number.isFinite(element.duration) ? element.duration : 0);
    element.onended = () => stopPreview();
    element.onerror = () => {
      notify.error(`Không nghe thử được bài này. Kiểm tra đường dẫn hoặc tệp nhạc.`);
      stopPreview();
    };
    previewAudioRef.current = element;

    return () => {
      element.onplay = null;
      element.onpause = null;
      element.ontimeupdate = null;
      element.onloadedmetadata = null;
      element.onended = null;
      element.onerror = null;
      element.pause();
      previewAudioRef.current = null;
      setMusicSuspended(false);
    };
  }, [stopPreview]);

  useEffect(() => {
    if (previewAudioRef.current) previewAudioRef.current.volume = previewVolume;
  }, [previewVolume]);

  useEffect(() => {
    if (!isOpen) stopPreview();
  }, [isOpen, stopPreview]);

  const handlePreview = (slot: BgmSlot, track: BgmServerTrack) => {
    const element = previewAudioRef.current;
    if (!element) return;
    if (preview?.trackId === track.id) {
      stopPreview();
      return;
    }

    setPreview({ slot, trackId: track.id, name: track.name });
    setPreviewTime(0);
    setPreviewDuration(0);
    // Dừng nhạc nền đang phát để bản nghe thử không bị đè
    setMusicSuspended(true);
    element.volume = previewVolume;
    element.src = track.url;
    void element.play().catch(() => {
      notify.warning('Trình duyệt chặn tự phát. Bấm lại nút nghe thử một lần nữa.');
      stopPreview();
    });
  };

  const handleTogglePlay = () => {
    const element = previewAudioRef.current;
    if (!element || !preview) return;
    if (element.paused) void element.play().catch(() => stopPreview());
    else element.pause();
  };

  const handleSeek = (value: number) => {
    const element = previewAudioRef.current;
    if (!element) return;
    element.currentTime = value;
    setPreviewTime(value);
  };

  const renderPreviewBar = (slot: BgmSlot) => {
    if (!preview || preview.slot !== slot) return null;

    return (
      <div className="space-y-2 rounded-lg border border-brand-500/30 bg-brand-500/5 p-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={isPreviewPlaying ? 'Tạm dừng nghe thử' : 'Tiếp tục nghe thử'}
            className="rounded-md bg-brand-500 p-1.5 text-slate-950 transition-colors hover:bg-brand-400 cursor-pointer"
          >
            {isPreviewPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
          </button>
          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-white">
            {preview.name}
          </span>
          <button
            type="button"
            onClick={stopPreview}
            aria-label="Đóng nghe thử"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-9 shrink-0 font-mono text-[10px] text-slate-400">
            {formatTime(previewTime)}
          </span>
          <input
            type="range"
            min={0}
            max={previewDuration || 0}
            step={0.1}
            value={Math.min(previewTime, previewDuration || 0)}
            disabled={previewDuration === 0}
            onChange={(event) => handleSeek(Number(event.target.value))}
            aria-label="Tua đến vị trí bất kỳ"
            className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-slate-700 accent-brand-400 disabled:cursor-progress disabled:opacity-50"
          />
          <span className="w-9 shrink-0 text-right font-mono text-[10px] text-slate-400">
            {formatTime(previewDuration)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Volume2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(previewVolume * 100)}
            onChange={(event) => setPreviewVolume(Number(event.target.value) / 100)}
            aria-label="Âm lượng bản nghe thử"
            className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-slate-700 accent-brand-400"
          />
          <span className="w-9 shrink-0 text-right font-mono text-[10px] text-brand-300">
            {Math.round(previewVolume * 100)}%
          </span>
        </div>
      </div>
    );
  };

  const previewButton = (slot: BgmSlot, track: BgmServerTrack) => {
    const active = preview?.trackId === track.id;
    return (
      <button
        type="button"
        onClick={() => handlePreview(slot, track)}
        aria-label={active ? `Ngừng nghe thử ${track.name}` : `Nghe thử ${track.name}`}
        title="Nghe thử"
        className={`shrink-0 rounded-md p-1.5 transition-colors cursor-pointer ${
          active
            ? 'bg-brand-500 text-slate-950'
            : 'text-slate-400 hover:bg-slate-800 hover:text-white'
        }`}
      >
        {active && isPreviewPlaying ? (
          <Pause className="h-3.5 w-3.5" />
        ) : (
          <Play className="h-3.5 w-3.5" />
        )}
      </button>
    );
  };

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
              <div className="space-y-2">
                <p className="text-[11px] text-slate-400">
                  Danh sách admin · Chế độ: {MODE_LABEL[pool.mode]}
                </p>
                <div className="space-y-1.5">
                  {pool.tracks.map((track) => (
                    <div
                      key={track.id}
                      className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 py-1 pl-3 pr-1 text-[11px] text-slate-300"
                    >
                      <span className="min-w-0 flex-1 truncate">{track.name}</span>
                      {previewButton(slot, track)}
                    </div>
                  ))}
                </div>
                {renderPreviewBar(slot)}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  {pool.tracks.map((track) => {
                    const checked = selection.trackIds.includes(track.id);
                    return (
                      <div
                        key={track.id}
                        className={`flex items-center gap-1 rounded-lg border pr-1 transition-colors ${
                          checked
                            ? 'border-brand-500/50 bg-brand-500/10 text-white'
                            : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          onClick={() => {
                            const next = checked
                              ? selection.trackIds.filter((id) => id !== track.id)
                              : [...selection.trackIds, track.id];
                            setBgmUserSlot(slot, { trackIds: next });
                          }}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-2 text-left text-[11px]"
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
                        {previewButton(slot, track)}
                      </div>
                    );
                  })}
                </div>

                {renderPreviewBar(slot)}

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

  if (embedded) {
    return (
      <div className="space-y-3">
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
          {draftPool && draftPool.tracks.length > 0 ? (
            <div className="mt-2 space-y-1.5">
              {draftPool.tracks.map((track) => (
                <div
                  key={track.id}
                  className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 pr-1.5"
                >
                  <span className="min-w-0 flex-1 truncate px-3 py-2 text-[11px] text-slate-300">
                    {track.name}
                  </span>
                  {previewButton('draft', track)}
                </div>
              ))}
              {renderPreviewBar('draft')}
            </div>
          ) : (
            <p className="mt-2 text-[11px] text-slate-400">Nhạc tổng hợp mặc định</p>
          )}
        </div>
      </div>
    );
  }

  const modalContent = (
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
            {draftPool && draftPool.tracks.length > 0 ? (
              <div className="mt-2 space-y-1.5">
                {draftPool.tracks.map((track) => (
                  <div
                    key={track.id}
                    className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 pr-1.5"
                  >
                    <span className="min-w-0 flex-1 truncate px-3 py-2 text-[11px] text-slate-300">
                      {track.name}
                    </span>
                    {previewButton('draft', track)}
                  </div>
                ))}
                {renderPreviewBar('draft')}
              </div>
            ) : (
              <p className="mt-2 text-[11px] text-slate-400">Nhạc tổng hợp mặc định</p>
            )}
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
  );

  if (embedded) return modalContent;

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm animate-fade-in"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {modalContent}
    </div>,
    document.body,
  );
};

export default BgmSettingsModal;
export { BgmSettingsModal };
