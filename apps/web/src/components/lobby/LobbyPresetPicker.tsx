import React, { useEffect, useState } from 'react';
import { Layers, Loader2 } from 'lucide-react';
import { RoomPreset } from '@banpick/shared';
import { socket } from '../../socket';
import { notify } from '../../store/useToastStore';
import { playSfx } from '../../lib/sfx';

let presetCache: RoomPreset[] | null = null;
let presetRequest: Promise<RoomPreset[]> | null = null;

/** Admin sửa preset xong thì lobby phải tải lại danh sách mới. */
export const invalidatePresetCache = (): void => {
  presetCache = null;
};

const loadPresets = async (): Promise<RoomPreset[]> => {
  if (presetCache) return presetCache;
  if (!presetRequest) {
    const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
    presetRequest = fetch(`${serverUrl}/api/room-presets`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Không tải được preset'))))
      .then((data) => {
        presetCache = Array.isArray(data?.presets) ? data.presets : [];
        return presetCache as RoomPreset[];
      })
      .finally(() => {
        presetRequest = null;
      });
  }
  return presetRequest;
};

/** Dải chip preset cấu hình nhanh cho host (chỉ hiện khi phòng đang chờ). */
export const LobbyPresetPicker: React.FC<{ roomCode: string }> = ({ roomCode }) => {
  const [presets, setPresets] = useState<RoomPreset[]>(presetCache || []);
  const [loading, setLoading] = useState(!presetCache);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadPresets()
      .then((list) => {
        if (!cancelled) setPresets(list);
      })
      .catch(() => {
        if (!cancelled) notify.error('Không tải được danh sách preset');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const applyPreset = (preset: RoomPreset) => {
    setApplyingId(preset.id);
    socket.emit('APPLY_ROOM_PRESET', { roomCode, presetId: preset.id }, (res) => {
      setApplyingId(null);
      if (res?.success) {
        notify.success(`Đã áp preset ${res.name || preset.name}`);
        playSfx('ui.click');
      } else {
        notify.error(res?.error || 'Không áp được preset');
      }
    });
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2 text-xs text-slate-400">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Đang tải preset...
      </div>
    );
  }

  if (!presets.length) return null;

  return (
    <div className="glass-card rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2.5 space-y-2">
      <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
        <Layers className="w-3.5 h-3.5 text-purple-300" />
        Preset nhanh
      </span>
      <div className="flex flex-wrap gap-1.5">
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={applyingId !== null}
            onClick={() => applyPreset(preset)}
            title={
              preset.description
                ? `${preset.description} — áp dụng sẽ ghi đè các field cấu hình tương ứng`
                : 'Áp dụng preset này cho phòng'
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 transition-colors hover:border-purple-500/50 hover:bg-purple-500/10 hover:text-purple-200 disabled:opacity-50"
          >
            {applyingId === preset.id && <Loader2 className="w-3 h-3 animate-spin" />}
            {preset.name}
          </button>
        ))}
      </div>
    </div>
  );
};
