import React, { useEffect, useState } from 'react';
import { Layers, Loader2, Pencil, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { RoomPreset, RoomPresetConfig } from '@banpick/shared';
import { notify } from '../../store/useToastStore';
import { confirmAction } from '../../store/useConfirmStore';
import { adminFetch } from '../../lib/adminApi';
import { invalidatePresetCache } from '../../components/lobby/LobbyPresetPicker';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

const CAPTAIN_METHODS = ['HOST_SELECT', 'RANDOM', 'RANDOM_SAME_TIER'] as const;
const TEAM_ASSIGNMENT = ['CAPTAIN_DRAFT', 'AUTO_TIER'] as const;
const SPIN_MODES = ['TRADITIONAL', 'NEW_V2'] as const;
const SPIN_THEMES = ['DAY', 'NIGHT', 'GLOOMY'] as const;
const SELECTION_MODES = ['UNIFORM', 'RECENT_WINDOW'] as const;
const CLAN_MODES = ['HOST_REROLL', 'CAPTAIN_PICK'] as const;
const TEAM_COLORS = ['blue', 'red', 'emerald', 'amber'] as const;

const LABELS = {
  captainSelectionMethod: {
    HOST_SELECT: 'Host chỉ định',
    RANDOM: 'Ngẫu nhiên',
    RANDOM_SAME_TIER: 'Ngẫu nhiên cùng Tier',
  },
  teamAssignmentMode: {
    CAPTAIN_DRAFT: 'Đội trưởng chọn người',
    AUTO_TIER: 'Tự động theo Tier',
  },
  spinMode: {
    TRADITIONAL: 'Truyền thống',
    NEW_V2: 'UFO & events V2',
  },
  spinTheme: { DAY: 'Ngày', NIGHT: 'Đêm', GLOOMY: 'Âm u' },
  playerSelectionMode: {
    UNIFORM: 'Ngẫu nhiên đều',
    RECENT_WINDOW: 'Ưu tiên người ít chơi',
  },
  clanPickMode: {
    HOST_REROLL: 'Host quay 3 đợt',
    CAPTAIN_PICK: 'Đội trưởng chọn',
  },
} as const;

interface FormState {
  name: string;
  description: string;
  maxPlayers: string;
  numCaptains: string;
  turnTimeout: string;
  firstPickCaptainIndex: string;
  draftPattern: string;
  team1Name: string;
  team2Name: string;
  captainSelectionMethod: (typeof CAPTAIN_METHODS)[number];
  teamAssignmentMode: (typeof TEAM_ASSIGNMENT)[number];
  spinMode: (typeof SPIN_MODES)[number];
  spinTheme: (typeof SPIN_THEMES)[number];
  playerSelectionMode: (typeof SELECTION_MODES)[number];
  clanPickMode: (typeof CLAN_MODES)[number];
  minigameEnabled: boolean;
  clanPickAllowDuplicates: boolean;
}

const emptyForm = (): FormState => ({
  name: '',
  description: '',
  maxPlayers: '8',
  numCaptains: '2',
  turnTimeout: '30',
  firstPickCaptainIndex: '0',
  draftPattern: '1, 2, 1, 1, 1',
  team1Name: 'Team Xanh',
  team2Name: 'Team Đỏ',
  captainSelectionMethod: 'RANDOM',
  teamAssignmentMode: 'CAPTAIN_DRAFT',
  spinMode: 'TRADITIONAL',
  spinTheme: 'GLOOMY',
  playerSelectionMode: 'RECENT_WINDOW',
  clanPickMode: 'HOST_REROLL',
  minigameEnabled: false,
  clanPickAllowDuplicates: false,
});

const presetToForm = (preset: RoomPreset): FormState => {
  const config = preset.config || {};
  return {
    name: preset.name,
    description: preset.description || '',
    maxPlayers: String(config.maxPlayers ?? 8),
    numCaptains: String(config.numCaptains ?? 2),
    turnTimeout: String(config.turnTimeout ?? 30),
    firstPickCaptainIndex: String(config.firstPickCaptainIndex ?? 0),
    draftPattern: (config.draftPattern || [1, 2, 1, 1, 1]).join(', '),
    team1Name: config.team1Name || 'Team Xanh',
    team2Name: config.team2Name || 'Team Đỏ',
    captainSelectionMethod:
      (CAPTAIN_METHODS as readonly string[]).includes(config.captainSelectionMethod as string)
        ? (config.captainSelectionMethod as FormState['captainSelectionMethod'])
        : 'RANDOM',
    teamAssignmentMode:
      (TEAM_ASSIGNMENT as readonly string[]).includes(config.teamAssignmentMode as string)
        ? (config.teamAssignmentMode as FormState['teamAssignmentMode'])
        : 'CAPTAIN_DRAFT',
    spinMode:
      (SPIN_MODES as readonly string[]).includes(config.spinMode as string)
        ? (config.spinMode as FormState['spinMode'])
        : 'TRADITIONAL',
    spinTheme:
      (SPIN_THEMES as readonly string[]).includes(config.spinTheme as string)
        ? (config.spinTheme as FormState['spinTheme'])
        : 'GLOOMY',
    playerSelectionMode:
      (SELECTION_MODES as readonly string[]).includes(config.playerSelectionMode as string)
        ? (config.playerSelectionMode as FormState['playerSelectionMode'])
        : 'RECENT_WINDOW',
    clanPickMode:
      (CLAN_MODES as readonly string[]).includes(config.clanPickMode as string)
        ? (config.clanPickMode as FormState['clanPickMode'])
        : 'HOST_REROLL',
    minigameEnabled: config.minigameEnabled === true,
    clanPickAllowDuplicates: config.clanPickAllowDuplicates === true,
  };
};

const formToConfig = (form: FormState): RoomPresetConfig => {
  const numCaptains = parseInt(form.numCaptains, 10);
  const draftPattern = form.draftPattern
    .split(',')
    .map((part) => parseInt(part.trim(), 10))
    .filter((value) => Number.isInteger(value) && value > 0);
  const colors = Array.from(
    { length: numCaptains },
    (_, index) => TEAM_COLORS[index % TEAM_COLORS.length]
  );
  return {
    maxPlayers: parseInt(form.maxPlayers, 10),
    numCaptains,
    captainSelectionMethod: form.captainSelectionMethod,
    teamAssignmentMode: form.teamAssignmentMode,
    draftPattern,
    turnTimeout: parseInt(form.turnTimeout, 10),
    firstPickCaptainIndex: parseInt(form.firstPickCaptainIndex, 10),
    team1Name: form.team1Name.trim(),
    team2Name: form.team2Name.trim(),
    teamColors: colors,
    spinMode: form.spinMode,
    spinTheme: form.spinTheme,
    playerSelectionMode: form.playerSelectionMode,
    clanPickMode: form.clanPickMode,
    minigameEnabled: form.minigameEnabled,
    clanPickAllowDuplicates: form.clanPickAllowDuplicates,
  };
};

const inputClass =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white focus:outline-none focus:border-brand-500';

export const AdminPresetsTab: React.FC = () => {
  const [presets, setPresets] = useState<RoomPreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());

  const load = async () => {
    try {
      const res = await fetch(`${serverUrl}/api/room-presets`);
      const data = await res.json();
      setPresets(Array.isArray(data?.presets) ? data.presets : []);
    } catch {
      notify.error('Không tải được danh sách preset');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const patch = (partial: Partial<FormState>) => setForm((prev) => ({ ...prev, ...partial }));

  const startEdit = (preset: RoomPreset) => {
    if (preset.id.startsWith('default:')) {
      notify.info('Preset mặc định chỉ đọc — tạo preset mới nếu muốn tuỳ biến');
      return;
    }
    setEditingId(preset.id);
    setForm(presetToForm(preset));
  };

  const resetForm = () => {
    setEditingId(null);
    setForm(emptyForm());
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      notify.warning('Vui lòng nhập tên preset');
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        config: formToConfig(form),
      };
      const res = await adminFetch(
        editingId
          ? `${serverUrl}/api/admin/room-presets/${editingId}`
          : `${serverUrl}/api/admin/room-presets`,
        {
          method: editingId ? 'PUT' : 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Không lưu được preset');
      notify.success(editingId ? 'Đã cập nhật preset' : 'Đã tạo preset');
      invalidatePresetCache();
      resetForm();
      await load();
    } catch (err: any) {
      notify.error(err?.message || 'Không lưu được preset');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (preset: RoomPreset) => {
    if (preset.id.startsWith('default:')) return;
    const confirmed = await confirmAction({
      title: 'Xóa preset',
      message: `Bạn có chắc muốn xóa preset "${preset.name}"?`,
      confirmLabel: 'Xóa',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/room-presets/${preset.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data?.error || 'Không xóa được preset');
      }
      notify.success('Đã xóa preset');
      invalidatePresetCache();
      if (editingId === preset.id) resetForm();
      await load();
    } catch (err: any) {
      notify.error(err?.message || 'Không xóa được preset');
    }
  };

  const handleRestoreDefaults = async () => {
    const confirmed = await confirmAction({
      title: 'Khôi phục preset mặc định',
      message: 'Toàn bộ preset tạo trong Admin sẽ bị xóa; danh sách quay về 3 preset mặc định của hệ thống.',
      confirmLabel: 'Khôi phục',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/room-presets`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data?.error || 'Không khôi phục được');
      }
      notify.success('Đã quay về preset mặc định');
      invalidatePresetCache();
      resetForm();
      await load();
    } catch (err: any) {
      notify.error(err?.message || 'Không khôi phục được');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Layers className="w-5 h-5 text-purple-300" />
            Preset cấu hình phòng
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Host áp một chạm trong Lobby; preset chỉ chứa các field host được phép chỉnh (không gồm
            xác suất sự kiện hay trọng số chọn Top).
          </p>
        </div>
        <button
          type="button"
          onClick={handleRestoreDefaults}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Khôi phục mặc định
        </button>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-white">
            {editingId ? 'Sửa preset' : 'Tạo preset mới'}
          </span>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" /> Hủy sửa
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Tên preset</span>
            <input
              className={inputClass}
              value={form.name}
              maxLength={40}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </label>
          <label className="text-xs text-slate-300 space-y-1 sm:col-span-2">
            <span className="font-semibold">Mô tả (tooltip ở Lobby)</span>
            <input
              className={inputClass}
              value={form.description}
              maxLength={120}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </label>
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Top N (2-20)</span>
            <input
              type="number"
              min={2}
              max={20}
              className={inputClass}
              value={form.maxPlayers}
              onChange={(e) => patch({ maxPlayers: e.target.value })}
            />
          </label>
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Số đội (1-10)</span>
            <input
              type="number"
              min={1}
              max={10}
              className={inputClass}
              value={form.numCaptains}
              onChange={(e) => patch({ numCaptains: e.target.value })}
            />
          </label>
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Đếm ngược mỗi lượt (giây)</span>
            <input
              type="number"
              min={0}
              max={600}
              className={inputClass}
              value={form.turnTimeout}
              onChange={(e) => patch({ turnTimeout: e.target.value })}
            />
          </label>
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Đội pick trước (0/1)</span>
            <input
              type="number"
              min={0}
              max={9}
              className={inputClass}
              value={form.firstPickCaptainIndex}
              onChange={(e) => patch({ firstPickCaptainIndex: e.target.value })}
            />
          </label>
          <label className="text-xs text-slate-300 space-y-1 sm:col-span-2">
            <span className="font-semibold">Snake pattern (ví dụ 1, 2, 1, 1, 1)</span>
            <input
              className={inputClass}
              value={form.draftPattern}
              onChange={(e) => patch({ draftPattern: e.target.value })}
            />
          </label>
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Tên đội 1</span>
            <input
              className={inputClass}
              value={form.team1Name}
              maxLength={50}
              onChange={(e) => patch({ team1Name: e.target.value })}
            />
          </label>
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Tên đội 2</span>
            <input
              className={inputClass}
              value={form.team2Name}
              maxLength={50}
              onChange={(e) => patch({ team2Name: e.target.value })}
            />
          </label>
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Cách chia đội</span>
            <select
              className={inputClass}
              value={form.teamAssignmentMode}
              onChange={(e) => patch({ teamAssignmentMode: e.target.value as FormState['teamAssignmentMode'] })}
            >
              {TEAM_ASSIGNMENT.map((value) => (
                <option key={value} value={value}>{LABELS.teamAssignmentMode[value]}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Chọn đội trưởng</span>
            <select
              className={inputClass}
              value={form.captainSelectionMethod}
              onChange={(e) =>
                patch({ captainSelectionMethod: e.target.value as FormState['captainSelectionMethod'] })
              }
            >
              {CAPTAIN_METHODS.map((value) => (
                <option key={value} value={value}>{LABELS.captainSelectionMethod[value]}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Chế độ quay</span>
            <select
              className={inputClass}
              value={form.spinMode}
              onChange={(e) => patch({ spinMode: e.target.value as FormState['spinMode'] })}
            >
              {SPIN_MODES.map((value) => (
                <option key={value} value={value}>{LABELS.spinMode[value]}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Theme quay</span>
            <select
              className={inputClass}
              value={form.spinTheme}
              onChange={(e) => patch({ spinTheme: e.target.value as FormState['spinTheme'] })}
            >
              {SPIN_THEMES.map((value) => (
                <option key={value} value={value}>{LABELS.spinTheme[value]}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Chọn Top</span>
            <select
              className={inputClass}
              value={form.playerSelectionMode}
              onChange={(e) =>
                patch({ playerSelectionMode: e.target.value as FormState['playerSelectionMode'] })
              }
            >
              {SELECTION_MODES.map((value) => (
                <option key={value} value={value}>{LABELS.playerSelectionMode[value]}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-300 space-y-1">
            <span className="font-semibold">Quay tộc/hệ</span>
            <select
              className={inputClass}
              value={form.clanPickMode}
              onChange={(e) => patch({ clanPickMode: e.target.value as FormState['clanPickMode'] })}
            >
              {CLAN_MODES.map((value) => (
                <option key={value} value={value}>{LABELS.clanPickMode[value]}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.minigameEnabled}
              onChange={(e) => patch({ minigameEnabled: e.target.checked })}
            />
            Bật minigame
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.clanPickAllowDuplicates}
              onChange={(e) => patch({ clanPickAllowDuplicates: e.target.checked })}
            />
            Cho phép trùng tộc/hệ giữa các đợt
          </label>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-brand-400 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : editingId ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {editingId ? 'Lưu thay đổi' : 'Tạo preset'}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 divide-y divide-slate-800">
        {loading ? (
          <div className="p-6 text-sm text-slate-400 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Đang tải preset...
          </div>
        ) : presets.length === 0 ? (
          <div className="p-6 text-sm text-slate-400">Chưa có preset nào.</div>
        ) : (
          presets.map((preset) => {
            const builtin = preset.id.startsWith('default:');
            return (
              <div key={preset.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-white truncate">{preset.name}</span>
                    {builtin && (
                      <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                        mặc định
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">
                    {preset.description || 'Không có mô tả'} · Top {preset.config.maxPlayers ?? '?'} ·{' '}
                    {preset.config.numCaptains ?? '?'} đội
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEdit(preset)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                    title={builtin ? 'Preset mặc định chỉ đọc' : 'Sửa preset'}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {!builtin && (
                    <button
                      type="button"
                      onClick={() => handleDelete(preset)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      title="Xóa preset"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
