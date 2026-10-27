import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Link2,
  Loader2,
  Lock,
  Music2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { adminFetch } from '../../lib/adminApi';
import { setMusicSuspended } from '../../lib/bgm';
import { syncBgmConfig } from '../../lib/bgmLibrary';
import { confirmAction } from '../../store/useConfirmStore';
import { notify } from '../../store/useToastStore';

const SERVER_URL = import.meta.env.VITE_BACKEND_URL || '';

const absoluteTrackUrl = (url: string | null): string | null => {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/')) return `${SERVER_URL.replace(/\/+$/, '')}${url}`;
  return null;
};

type BgmPlaybackMode = 'single' | 'sequence' | 'shuffle';
type BgmSlot = 'lobby' | 'draft' | 'summary';

interface AdminTrack {
  id: string;
  name: string;
  kind: 'url' | 'file';
  url: string | null;
  originalName?: string;
  mimeType?: string;
  size?: number;
  createdAt?: string;
}

interface SlotSelection {
  mode: BgmPlaybackMode;
  trackIds: string[];
}

interface AdminBgmState {
  tracks: AdminTrack[];
  slots: Record<BgmSlot, SlotSelection>;
  maxFileBytes: number;
}

const SLOTS: { slot: BgmSlot; title: string; hint: string; locked?: boolean }[] = [
  {
    slot: 'lobby',
    title: 'Nhạc Lobby',
    hint: 'Phát ở sảnh, các trang ngoài phòng và Admin — người chơi tự chọn bài và chế độ phát.',
  },
  {
    slot: 'draft',
    title: 'Nhạc Ban/Pick',
    hint: 'Cố định cho mọi người chơi. Để trống để dùng nhạc tổng hợp.',
    locked: true,
  },
  {
    slot: 'summary',
    title: 'Nhạc tổng kết',
    hint: 'Danh sách cho phép — người chơi tự chọn bài và chế độ phát.',
  },
];

const MODE_LABEL: Record<BgmPlaybackMode, string> = {
  single: 'Lặp một bài (bài đầu tiên)',
  sequence: 'Theo thứ tự (lặp danh sách)',
  shuffle: 'Ngẫu nhiên',
};

const formatSize = (bytes?: number): string => {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

const emptySelection = (): SlotSelection => ({ mode: 'sequence', trackIds: [] });

export const AdminBgmTab: React.FC = () => {
  const [state, setState] = useState<AdminBgmState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);

  const [urlName, setUrlName] = useState('');
  const [urlValue, setUrlValue] = useState('');
  const [fileName, setFileName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editUrl, setEditUrl] = useState('');

  const [slotDraft, setSlotDraft] = useState<Record<BgmSlot, SlotSelection>>({
    lobby: emptySelection(),
    draft: emptySelection(),
    summary: emptySelection(),
  });
  const [savingSlots, setSavingSlots] = useState(false);

  const previewRef = useRef<HTMLAudioElement | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await adminFetch(`${SERVER_URL}/api/admin/bgm`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không tải được danh sách nhạc nền');
      setState(data);
      setSlotDraft({
        lobby: data.slots?.lobby ?? emptySelection(),
        draft: data.slots?.draft ?? emptySelection(),
        summary: data.slots?.summary ?? emptySelection(),
      });
      setLoadError('');
      void syncBgmConfig();
    } catch (err: any) {
      setLoadError(err.message || 'Không tải được danh sách nhạc nền');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () => () => {
      previewRef.current?.pause();
      previewRef.current = null;
      setMusicSuspended(false, 'admin-preview');
    },
    [],
  );

  const stopPreview = (restoreMusic = true) => {
    previewRef.current?.pause();
    previewRef.current = null;
    setPreviewId(null);
    if (restoreMusic) setMusicSuspended(false, 'admin-preview');
  };

  const togglePreview = (track: AdminTrack) => {
    const url = absoluteTrackUrl(track.url);
    if (!url) return;
    if (previewId === track.id) {
      stopPreview(true);
      return;
    }
    stopPreview(false);
    setMusicSuspended(true, 'admin-preview');
    const audio = new Audio(url);
    audio.volume = 0.7;
    let reported = false;
    const isCurrentPreview = () => previewRef.current === audio;
    // onerror và play() cùng fail khi tệp hỏng/CORS chặn -> chỉ báo lỗi một lần
    const reportLoadError = () => {
      if (reported || !isCurrentPreview()) return;
      reported = true;
      notify.error(`Không phát được "${track.name}". Kiểm tra tệp nhạc hoặc đường dẫn.`);
      stopPreview(true);
    };
    audio.onended = () => {
      if (isCurrentPreview()) stopPreview(true);
    };
    audio.onerror = reportLoadError;
    previewRef.current = audio;
    setPreviewId(track.id);
    void audio.play().catch((err: unknown) => {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        reported = true;
        notify.warning('Trình duyệt chặn tự phát. Bấm lại nút nghe thử một lần nữa.');
        stopPreview(true);
        return;
      }
      reportLoadError();
    });
  };

  const addUrlTrack = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!urlName.trim() || !urlValue.trim()) {
      notify.warning('Nhập tên và URL bài nhạc');
      return;
    }

    setBusy(true);
    try {
      const res = await adminFetch(`${SERVER_URL}/api/admin/bgm/tracks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: urlName.trim(), url: urlValue.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không thêm được bài nhạc');
      notify.success('Đã thêm bài nhạc từ URL');
      setUrlName('');
      setUrlValue('');
      await load(false);
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const uploadFileTrack = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!file) {
      notify.warning('Chọn tệp nhạc cần tải lên');
      return;
    }
    if (state && file.size > state.maxFileBytes) {
      notify.warning(`Tệp vượt quá giới hạn ${Math.floor(state.maxFileBytes / (1024 * 1024))} MB`);
      return;
    }

    const name = fileName.trim() || file.name.replace(/\.[^.]+$/, '');
    setBusy(true);
    try {
      const query = new URLSearchParams({ name, filename: file.name });
      const res = await adminFetch(
        `${SERVER_URL}/api/admin/bgm/tracks/upload?${query.toString()}`,
        {
          method: 'POST',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không tải được tệp nhạc');
      notify.success('Đã tải tệp nhạc lên server');
      setFileName('');
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await load(false);
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (track: AdminTrack) => {
    stopPreview();
    setEditingId(track.id);
    setEditName(track.name);
    setEditUrl(track.kind === 'url' ? track.url || '' : '');
  };

  const saveEdit = async (track: AdminTrack) => {
    if (busy) return;
    if (!editName.trim()) {
      notify.warning('Tên bài nhạc không được để trống');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, string> = { name: editName.trim() };
      if (track.kind === 'url') payload.url = editUrl.trim();
      const res = await adminFetch(`${SERVER_URL}/api/admin/bgm/tracks/${track.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không cập nhật được bài nhạc');
      notify.success('Đã cập nhật bài nhạc');
      setEditingId(null);
      await load(false);
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const deleteTrack = async (track: AdminTrack) => {
    const confirmed = await confirmAction({
      title: 'Xóa bài nhạc',
      message: `Xóa "${track.name}"? Bài nhạc sẽ bị gỡ khỏi mọi chặng đang sử dụng.`,
      confirmLabel: 'Xóa',
      tone: 'danger',
    });
    if (!confirmed) return;

    setBusy(true);
    try {
      const res = await adminFetch(`${SERVER_URL}/api/admin/bgm/tracks/${track.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không xóa được bài nhạc');
      notify.success('Đã xóa bài nhạc');
      if (previewId === track.id) stopPreview();
      await load(false);
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const tracksById = new Map((state?.tracks ?? []).map((track) => [track.id, track]));

  const updateSlot = (slot: BgmSlot, patch: Partial<SlotSelection>) => {
    setSlotDraft((previous) => ({
      ...previous,
      [slot]: { ...previous[slot], ...patch },
    }));
  };

  const moveTrack = (slot: BgmSlot, index: number, direction: -1 | 1) => {
    const current = slotDraft[slot].trackIds;
    const target = index + direction;
    if (target < 0 || target >= current.length) return;
    const next = [...current];
    [next[index], next[target]] = [next[target], next[index]];
    updateSlot(slot, { trackIds: next });
  };

  const saveSlotConfig = async () => {
    if (savingSlots) return;
    setSavingSlots(true);
    try {
      const res = await adminFetch(`${SERVER_URL}/api/admin/bgm/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slots: slotDraft }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không lưu được cấu hình nhạc');
      notify.success('Đã lưu cấu hình nhạc nền');
      if (data.tracks) {
        setState(data);
        setSlotDraft({
          lobby: data.slots?.lobby ?? emptySelection(),
          draft: data.slots?.draft ?? emptySelection(),
          summary: data.slots?.summary ?? emptySelection(),
        });
      } else {
        await load(false);
      }
      void syncBgmConfig();
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setSavingSlots(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin text-brand-400" />
        Đang tải danh sách nhạc nền...
      </div>
    );
  }

  if (!state) {
    return (
      <div className="space-y-3">
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {loadError || 'Không tải được danh sách nhạc nền'}
        </p>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Thử lại
        </button>
      </div>
    );
  }

  const maxMb = Math.max(1, Math.floor(state.maxFileBytes / (1024 * 1024)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Nhạc nền theo chặng</h2>
          <p className="mt-1 text-xs text-slate-500">
            Thêm nhạc bằng URL hoặc tải tệp lên server, rồi chọn danh sách được phép phát cho từng chặng.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Làm mới
        </button>
      </div>

      {loadError && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          {loadError}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <form
          onSubmit={addUrlTrack}
          className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4"
        >
          <p className="flex items-center gap-2 text-sm font-bold text-white">
            <Link2 className="h-4 w-4 text-brand-400" /> Thêm từ URL
          </p>
          <input
            value={urlName}
            onChange={(event) => setUrlName(event.target.value)}
            maxLength={80}
            placeholder="Tên hiển thị"
            className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
          />
          <input
            value={urlValue}
            onChange={(event) => setUrlValue(event.target.value)}
            placeholder="https://.../bai-nhac.mp3"
            className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-3 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-brand-600 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Thêm bài
          </button>
        </form>

        <form
          onSubmit={uploadFileTrack}
          className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4"
        >
          <p className="flex items-center gap-2 text-sm font-bold text-white">
            <Upload className="h-4 w-4 text-emerald-400" /> Tải tệp lên server ({maxMb} MB tối đa)
          </p>
          <input
            value={fileName}
            onChange={(event) => setFileName(event.target.value)}
            maxLength={80}
            placeholder="Tên hiển thị (bỏ trống = lấy theo tên tệp)"
            className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.m4a,.aac,.ogg,.oga,.opus,.wav,.flac,.weba,.webm"
            onChange={(event) => {
              const selected = event.target.files?.[0] ?? null;
              setFile(selected);
              if (selected && !fileName.trim()) {
                setFileName(selected.name.replace(/\.[^.]+$/, '').slice(0, 80));
              }
            }}
            className="block w-full cursor-pointer rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2 text-[11px] text-slate-400 file:mr-2 file:rounded-md file:border-0 file:bg-slate-800 file:px-2 file:py-1 file:text-[11px] file:font-bold file:text-slate-200"
          />
          <button
            type="submit"
            disabled={busy || !file}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" /> Tải lên
          </button>
        </form>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-800">
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/60 px-4 py-3">
          <p className="text-sm font-bold text-white">Thư viện nhạc ({state.tracks.length})</p>
          {busy && <Loader2 className="h-4 w-4 animate-spin text-brand-400" />}
        </div>
        {state.tracks.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-slate-500">
            Chưa có bài nhạc nào. Thêm bằng URL hoặc tải tệp lên.
          </p>
        ) : (
          <ul className="divide-y divide-slate-800">
            {state.tracks.map((track) => (
              <li key={track.id} className="px-4 py-3">
                {editingId === track.id ? (
                  <div className="space-y-2">
                    <input
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                      maxLength={80}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
                    />
                    {track.kind === 'url' && (
                      <input
                        value={editUrl}
                        onChange={(event) => setEditUrl(event.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
                      />
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void saveEdit(track)}
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-brand-600 disabled:opacity-50 cursor-pointer"
                      >
                        <Save className="h-3 w-3" /> Lưu
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-[11px] font-bold text-slate-300 hover:bg-slate-700 cursor-pointer"
                      >
                        <X className="h-3 w-3" /> Hủy
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-950">
                        <Music2 className="h-4 w-4 text-purple-400" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-white">{track.name}</p>
                        <p className="truncate text-[10px] text-slate-500">
                          {track.kind === 'url' ? 'URL ngoài' : 'Tệp trên server'}
                          {track.size ? ` · ${formatSize(track.size)}` : ''}
                          {track.originalName && track.kind === 'file'
                            ? ` · ${track.originalName}`
                            : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => togglePreview(track)}
                        disabled={!track.url}
                        title={previewId === track.id ? 'Dừng nghe thử' : 'Nghe thử'}
                        className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-300 transition-colors hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                      >
                        {previewId === track.id ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(track)}
                        title="Sửa"
                        className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-300 transition-colors hover:bg-slate-700 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteTrack(track)}
                        title="Xóa"
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-rose-300 transition-colors hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Cấu hình theo chặng</h3>
          <button
            type="button"
            onClick={() => void saveSlotConfig()}
            disabled={savingSlots}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-brand-600 disabled:opacity-50 cursor-pointer"
          >
            {savingSlots ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Lưu cấu hình
          </button>
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          {SLOTS.map(({ slot, title, hint, locked }) => {
            const selection = slotDraft[slot];
            const available = state.tracks.filter((track) => !selection.trackIds.includes(track.id));

            return (
              <div
                key={slot}
                className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4"
              >
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-bold text-white">
                    {locked && <Lock className="h-3.5 w-3.5 text-slate-500" />}
                    {title}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-500">{hint}</p>
                </div>

                <label className="block text-[11px] font-semibold text-slate-400">
                  Chế độ phát
                  <select
                    value={selection.mode}
                    onChange={(event) =>
                      updateSlot(slot, { mode: event.target.value as BgmPlaybackMode })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
                  >
                    {Object.entries(MODE_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-400">
                      Đang chọn ({selection.trackIds.length})
                    </span>
                    {selection.trackIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => updateSlot(slot, { trackIds: [] })}
                        className="text-[10px] font-semibold text-slate-500 hover:text-rose-300 cursor-pointer"
                      >
                        Bỏ chọn tất cả
                      </button>
                    )}
                  </div>
                  {selection.trackIds.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-800 px-3 py-2 text-[10px] text-slate-500">
                      Để trống = dùng nhạc tổng hợp.
                    </p>
                  ) : (
                    <ol className="space-y-1.5">
                      {selection.trackIds.map((id, index) => {
                        const track = tracksById.get(id);
                        if (!track) return null;
                        return (
                          <li
                            key={id}
                            className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5"
                          >
                            <span className="w-4 shrink-0 text-center font-mono text-[10px] text-slate-500">
                              {index + 1}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[11px] text-slate-200">
                              {track.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => moveTrack(slot, index, -1)}
                              disabled={index === 0}
                              title="Lên"
                              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveTrack(slot, index, 1)}
                              disabled={index === selection.trackIds.length - 1}
                              title="Xuống"
                              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSlot(slot, {
                                  trackIds: selection.trackIds.filter((trackId) => trackId !== id),
                                })
                              }
                              title="Gỡ khỏi chặng"
                              className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>

                <div>
                  <p className="mb-1 text-[11px] font-semibold text-slate-400">Thêm bài</p>
                  {available.length === 0 ? (
                    <p className="text-[10px] text-slate-600">
                      {state.tracks.length === 0
                        ? 'Chưa có bài nào trong thư viện.'
                        : 'Tất cả bài đã được chọn.'}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {available.map((track) => (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() =>
                            updateSlot(slot, { trackIds: [...selection.trackIds, track.id] })
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-semibold text-slate-300 transition-colors hover:border-brand-500/50 hover:text-white cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> {track.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
