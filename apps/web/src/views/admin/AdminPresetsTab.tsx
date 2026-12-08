import React, { useEffect, useState } from 'react';
import {
  CloudDownload,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_ROOM_CONFIG,
  RoomPreset,
  RoomPresetConfig,
  TEAM_COLOR_PALETTE,
  TEAM_FORMAT_OPTIONS,
  TEAM_FORMAT_SPECS,
  TeamFormat,
} from '@banpick/shared';
import { notify } from '../../store/useToastStore';
import { confirmAction } from '../../store/useConfirmStore';
import { adminFetch } from '../../lib/adminApi';
import { invalidatePresetCache } from '../../components/lobby/LobbyPresetPicker';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

const CAPTAIN_METHODS = ['HOST_SELECT', 'RANDOM', 'RANDOM_SAME_TIER'] as const;
const CAPTAIN_TIER_MODES = ['RANDOM', 'TIER_1', 'TIER_2'] as const;
const TEAM_ASSIGNMENT = ['CAPTAIN_DRAFT', 'AUTO_TIER'] as const;
const SPIN_MODES = ['TRADITIONAL', 'NEW_V2'] as const;
const SPIN_THEMES = ['DAY', 'NIGHT', 'GLOOMY'] as const;
const SELECTION_MODES = ['UNIFORM', 'RECENT_WINDOW'] as const;
const SELECTION_POLICY = ['ALLOW', 'REST'] as const;
const MINIGAME_MODES = ['FIRST_PICK', 'EACH_PICK'] as const;
const CLAN_MODES = ['HOST_REROLL', 'CAPTAIN_PICK'] as const;
const EVENT_KEYS = ['ufo', 'lightning', 'sunbeam', 'police', 'tornado', 'skibidi', 'hunter'] as const;
const EVENT_LABELS: Record<(typeof EVENT_KEYS)[number], string> = {
  ufo: 'UFO',
  lightning: 'Sét',
  sunbeam: 'Hào quang',
  police: 'Cảnh sát',
  tornado: 'Lốc xoáy',
  skibidi: 'Skibidi',
  hunter: 'Xạ thủ',
};

const LABELS = {
  captainSelectionMethod: {
    HOST_SELECT: 'Host chỉ định',
    RANDOM: 'Ngẫu nhiên',
    RANDOM_SAME_TIER: 'Ngẫu nhiên cùng Tier',
  },
  captainTierPickMode: { RANDOM: 'Ngẫu nhiên', TIER_1: 'Ưu tiên Tier 1', TIER_2: 'Ưu tiên Tier 2' },
  teamAssignmentMode: {
    CAPTAIN_DRAFT: 'Đội trưởng chọn người',
    AUTO_TIER: 'Tự động theo Tier',
  },
  spinMode: { TRADITIONAL: 'Truyền thống', NEW_V2: 'UFO & events V2' },
  spinTheme: { DAY: 'Ngày', NIGHT: 'Đêm', GLOOMY: 'Âm u' },
  playerSelectionMode: { UNIFORM: 'Ngẫu nhiên đều', RECENT_WINDOW: 'Ưu tiên người ít chơi' },
  playerSelectionFullWindowPolicy: { ALLOW: 'Vẫn cho chơi', REST: 'Bắt buộc nghỉ' },
  minigameMode: { FIRST_PICK: 'Một trò đầu draft', EACH_PICK: 'Mỗi lượt một trò' },
  clanPickMode: { HOST_REROLL: 'Host quay 3 đợt', CAPTAIN_PICK: 'Đội trưởng chọn' },
} as const;

interface FormState {
  name: string;
  teamFormat: TeamFormat | '';
  description: string;
  maxPlayers: string;
  numCaptains: string;
  turnTimeout: string;
  firstPickCaptainIndex: string;
  draftPattern: string;
  teamNames: string[];
  teamColors: string[];
  captainSelectionMethod: (typeof CAPTAIN_METHODS)[number];
  captainTierPickMode: (typeof CAPTAIN_TIER_MODES)[number];
  teamAssignmentMode: (typeof TEAM_ASSIGNMENT)[number];
  spinMode: (typeof SPIN_MODES)[number];
  spinTheme: (typeof SPIN_THEMES)[number];
  eventPercents: Record<(typeof EVENT_KEYS)[number], string>;
  playerSelectionMode: (typeof SELECTION_MODES)[number];
  playerSelectionWindowSize: string;
  playerSelectionFullWindowPolicy: (typeof SELECTION_POLICY)[number];
  playerSelectionWeights: string;
  playerSelectionZeroGuarantee: boolean;
  minigameEnabled: boolean;
  minigameMode: (typeof MINIGAME_MODES)[number];
  clanPickMode: (typeof CLAN_MODES)[number];
  clanPickAllowDuplicates: boolean;
}

const percentOf = (value: number | undefined): string =>
  value === undefined || Number.isNaN(value) ? '' : String(Math.round(value * 10000) / 100);

const emptyForm = (): FormState => ({
  name: '',
  teamFormat: DEFAULT_ROOM_CONFIG.teamFormat ?? '',
  description: '',
  maxPlayers: String(DEFAULT_ROOM_CONFIG.maxPlayers),
  numCaptains: String(DEFAULT_ROOM_CONFIG.numCaptains),
  turnTimeout: String(DEFAULT_ROOM_CONFIG.turnTimeout),
  firstPickCaptainIndex: String(DEFAULT_ROOM_CONFIG.firstPickCaptainIndex),
  draftPattern: DEFAULT_ROOM_CONFIG.draftPattern.join(', '),
  teamNames: [DEFAULT_ROOM_CONFIG.team1Name, DEFAULT_ROOM_CONFIG.team2Name],
  teamColors: [...DEFAULT_ROOM_CONFIG.teamColors],
  captainSelectionMethod: 'RANDOM',
  captainTierPickMode: 'RANDOM',
  teamAssignmentMode: 'CAPTAIN_DRAFT',
  spinMode: 'TRADITIONAL',
  spinTheme: 'GLOOMY',
  eventPercents: Object.fromEntries(
    EVENT_KEYS.map((key) => [key, percentOf(DEFAULT_ROOM_CONFIG.eventProbabilities?.[key])])
  ) as FormState['eventPercents'],
  playerSelectionMode: 'RECENT_WINDOW',
  playerSelectionWindowSize: String(DEFAULT_ROOM_CONFIG.playerSelectionWindowSize ?? 5),
  playerSelectionFullWindowPolicy: 'ALLOW',
  playerSelectionWeights: (DEFAULT_ROOM_CONFIG.playerSelectionWeights ?? []).join(', '),
  playerSelectionZeroGuarantee: false,
  minigameEnabled: false,
  minigameMode: 'FIRST_PICK',
  clanPickMode: 'HOST_REROLL',
  clanPickAllowDuplicates: false,
});

const configToForm = (config: RoomPresetConfig, base: FormState): FormState => {
  const count = Math.max(1, Math.min(10, Number(config.numCaptains) || 2));
  const names = Array.from(
    { length: count },
    (_, index) =>
      config.teamNames?.[index] ??
      (index === 0 ? config.team1Name : index === 1 ? config.team2Name : undefined) ??
      `Team ${index + 1}`
  );
  const colors = Array.from(
    { length: count },
    (_, index) => config.teamColors?.[index] ?? TEAM_COLOR_PALETTE[index % TEAM_COLOR_PALETTE.length]
  );
  return {
    ...base,
    teamFormat: config.teamFormat ?? '',
    maxPlayers: String(config.maxPlayers ?? base.maxPlayers),
    numCaptains: String(count),
    turnTimeout: String(config.turnTimeout ?? base.turnTimeout),
    firstPickCaptainIndex: String(config.firstPickCaptainIndex ?? base.firstPickCaptainIndex),
    draftPattern: (config.draftPattern ?? DEFAULT_ROOM_CONFIG.draftPattern).join(', '),
    teamNames: names,
    teamColors: colors,
    captainSelectionMethod: config.captainSelectionMethod ?? base.captainSelectionMethod,
    captainTierPickMode: config.captainTierPickMode ?? base.captainTierPickMode,
    teamAssignmentMode: config.teamAssignmentMode ?? base.teamAssignmentMode,
    spinMode: config.spinMode ?? base.spinMode,
    spinTheme: config.spinTheme ?? base.spinTheme,
    eventPercents: Object.fromEntries(
      EVENT_KEYS.map((key) => [key, percentOf(config.eventProbabilities?.[key])])
    ) as FormState['eventPercents'],
    playerSelectionMode: config.playerSelectionMode ?? base.playerSelectionMode,
    playerSelectionWindowSize: String(
      config.playerSelectionWindowSize ?? base.playerSelectionWindowSize
    ),
    playerSelectionFullWindowPolicy:
      config.playerSelectionFullWindowPolicy ?? base.playerSelectionFullWindowPolicy,
    playerSelectionWeights: (config.playerSelectionWeights ?? []).join(', '),
    playerSelectionZeroGuarantee: config.playerSelectionZeroGuarantee === true,
    minigameEnabled: config.minigameEnabled === true,
    minigameMode: config.minigameMode ?? base.minigameMode,
    clanPickMode: config.clanPickMode ?? base.clanPickMode,
    clanPickAllowDuplicates: config.clanPickAllowDuplicates === true,
  };
};

const parseNumber = (raw: string): number => {
  const value = Number(raw);
  return Number.isFinite(value) ? value : NaN;
};

const formToConfig = (form: FormState): RoomPresetConfig => {
  const count = Math.max(1, Math.min(10, parseNumber(form.numCaptains) || 2));
  const names = Array.from(
    { length: count },
    (_, index) => (form.teamNames[index] || '').trim() || `Team ${index + 1}`
  );
  const colors = Array.from(
    { length: count },
    (_, index) => form.teamColors[index] || TEAM_COLOR_PALETTE[index % TEAM_COLOR_PALETTE.length]
  );
  const draftPattern = form.draftPattern
    .split(',')
    .map((part) => parseInt(part.trim(), 10))
    .filter((value) => Number.isInteger(value) && value > 0);
  const weights = form.playerSelectionWeights
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isFinite(value));
  const windowSize = parseNumber(form.playerSelectionWindowSize);
  const eventProbabilities = Object.fromEntries(
    EVENT_KEYS.map((key) => [
      key,
      Math.round((parseNumber(form.eventPercents[key]) || 0) * 100) / 10000,
    ])
  ) as RoomPresetConfig['eventProbabilities'];

  return {
    ...(form.teamFormat ? { teamFormat: form.teamFormat } : {}),
    maxPlayers: parseNumber(form.maxPlayers),
    numCaptains: count,
    captainSelectionMethod: form.captainSelectionMethod,
    captainTierPickMode: form.captainTierPickMode,
    teamAssignmentMode: form.teamAssignmentMode,
    draftPattern: draftPattern.length ? draftPattern : [...DEFAULT_ROOM_CONFIG.draftPattern],
    turnTimeout: parseNumber(form.turnTimeout),
    firstPickCaptainIndex: parseNumber(form.firstPickCaptainIndex),
    team1Name: names[0],
    team2Name: names[1] || names[0],
    teamNames: names,
    teamColors: colors,
    spinMode: form.spinMode,
    spinTheme: form.spinTheme,
    eventProbabilities,
    playerSelectionMode: form.playerSelectionMode,
    playerSelectionWindowSize: windowSize,
    playerSelectionFullWindowPolicy: form.playerSelectionFullWindowPolicy,
    playerSelectionWeights: weights.length
      ? Array.from(
          { length: Number.isFinite(windowSize) ? windowSize : weights.length },
          (_, index) => weights[index] ?? weights[weights.length - 1]
        )
      : undefined,
    playerSelectionZeroGuarantee: form.playerSelectionZeroGuarantee,
    minigameEnabled: form.minigameEnabled,
    minigameMode: form.minigameMode,
    clanPickMode: form.clanPickMode,
    clanPickAllowDuplicates: form.clanPickAllowDuplicates,
  };
};

const inputClass =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white focus:outline-none focus:border-brand-500';

const Field: React.FC<{ label: string; children: React.ReactNode; hint?: string }> = ({
  label,
  children,
  hint,
}) => (
  <label className="text-xs text-slate-300 space-y-1 block">
    <span className="font-semibold">{label}</span>
    {children}
    {hint && <span className="block text-[10px] text-slate-500">{hint}</span>}
  </label>
);

export const AdminPresetsTab: React.FC = () => {
  const [presets, setPresets] = useState<RoomPreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [sourceCode, setSourceCode] = useState('');
  const [loadingRoom, setLoadingRoom] = useState(false);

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

  const setTeamCount = (raw: string) => {
    const count = Math.max(1, Math.min(10, parseInt(raw, 10) || 2));
    setForm((prev) => ({
      ...prev,
      numCaptains: raw,
      teamNames: Array.from(
        { length: count },
        (_, index) => prev.teamNames[index] ?? `Team ${index + 1}`
      ),
      teamColors: Array.from(
        { length: count },
        (_, index) => prev.teamColors[index] ?? TEAM_COLOR_PALETTE[index % TEAM_COLOR_PALETTE.length]
      ),
    }));
  };

  const startEdit = (preset: RoomPreset) => {
    setEditingId(preset.id);
    setSourceCode('');
    setForm(
      configToForm(preset.config, {
        ...emptyForm(),
        name: preset.name,
        description: preset.description || '',
      })
    );
  };

  const resetForm = () => {
    setEditingId(null);
    setSourceCode('');
    setForm(emptyForm());
  };

  const loadFromRoom = async () => {
    const code = sourceCode.trim().toUpperCase();
    if (!code) {
      notify.warning('Nhập mã phòng đang cấu hình');
      return;
    }
    setLoadingRoom(true);
    try {
      const res = await adminFetch(
        `${serverUrl}/api/admin/room-presets/config-from-room/${code}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Không lấy được cấu hình phòng');
      setEditingId(null);
      setForm((prev) =>
        configToForm(data.config, {
          ...prev,
          name: prev.name || `Phòng ${code}`,
          description: prev.description || `Chụp từ phòng ${code}`,
        })
      );
      notify.success(`Đã nạp cấu hình phòng ${code}`);
    } catch (err: any) {
      notify.error(err?.message || 'Không lấy được cấu hình phòng');
    } finally {
      setLoadingRoom(false);
    }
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

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <Layers className="w-5 h-5 text-purple-300" />
          Preset cấu hình phòng
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Preset lưu <strong>toàn bộ</strong> cấu hình phòng: đội, đội trưởng, spin, sự kiện,
          minigame, tộc/hệ và cân bằng lượt chơi. Tạo nhanh bằng cách chụp cấu hình một phòng
          đang chờ trong Lobby.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
        <Field label="Lấy cấu hình từ phòng (mã phòng)">
          <div className="flex gap-2">
            <input
              className={inputClass}
              placeholder="VD: AB3K9P"
              value={sourceCode}
              onChange={(e) => setSourceCode(e.target.value.toUpperCase())}
              maxLength={8}
            />
            <button
              type="button"
              onClick={loadFromRoom}
              disabled={loadingRoom}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
            >
              {loadingRoom ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudDownload className="w-3.5 h-3.5" />
              )}
              Nạp cấu hình
            </button>
          </div>
        </Field>

        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-white">
            {editingId ? 'Sửa preset' : 'Tạo preset'}
          </span>
          {(editingId || sourceCode) && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" /> Đặt lại form
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <Field label="Tên preset">
            <input
              className={inputClass}
              value={form.name}
              maxLength={40}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Mô tả (tooltip ở Lobby)">
              <input
                className={inputClass}
                value={form.description}
                maxLength={120}
                onChange={(e) => patch({ description: e.target.value })}
              />
            </Field>
          </div>

          <Field label="Thể thức 8 người" hint="Đặt thì server ép số đội/Top N theo thể thức">
            <select
              className={inputClass}
              value={form.teamFormat}
              onChange={(e) => {
                const value = e.target.value as TeamFormat | '';
                const spec = value && value !== 'RANDOM' ? TEAM_FORMAT_SPECS[value] : null;
                patch({
                  teamFormat: value,
                  ...(spec
                    ? { numCaptains: String(spec.numCaptains), maxPlayers: String(spec.maxPlayers) }
                    : {}),
                });
              }}
            >
              <option value="">Không đặt (legacy 2/3/4 đội)</option>
              {TEAM_FORMAT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Top N (2-20)">
            <input
              type="number"
              min={2}
              max={20}
              className={inputClass}
              value={form.maxPlayers}
              onChange={(e) => patch({ maxPlayers: e.target.value })}
            />
          </Field>
          <Field label="Số đội (1-10)">
            <input
              type="number"
              min={1}
              max={10}
              className={inputClass}
              value={form.numCaptains}
              onChange={(e) => setTeamCount(e.target.value)}
            />
          </Field>
          <Field label="Cách chia đội">
            <select
              className={inputClass}
              value={form.teamAssignmentMode}
              onChange={(e) =>
                patch({ teamAssignmentMode: e.target.value as FormState['teamAssignmentMode'] })
              }
            >
              {TEAM_ASSIGNMENT.map((value) => (
                <option key={value} value={value}>{LABELS.teamAssignmentMode[value]}</option>
              ))}
            </select>
          </Field>
          <Field label="Hình thức chọn đội trưởng">
            <select
              className={inputClass}
              value={form.captainSelectionMethod}
              onChange={(e) =>
                patch({
                  captainSelectionMethod: e.target.value as FormState['captainSelectionMethod'],
                })
              }
            >
              {CAPTAIN_METHODS.map((value) => (
                <option key={value} value={value}>{LABELS.captainSelectionMethod[value]}</option>
              ))}
            </select>
          </Field>
          <Field label="Chọn Captain cùng Tier">
            <select
              className={inputClass}
              value={form.captainTierPickMode}
              onChange={(e) =>
                patch({ captainTierPickMode: e.target.value as FormState['captainTierPickMode'] })
              }
            >
              {CAPTAIN_TIER_MODES.map((value) => (
                <option key={value} value={value}>{LABELS.captainTierPickMode[value]}</option>
              ))}
            </select>
          </Field>
          <Field label="Đếm ngược mỗi lượt (giây)">
            <input
              type="number"
              min={0}
              max={600}
              className={inputClass}
              value={form.turnTimeout}
              onChange={(e) => patch({ turnTimeout: e.target.value })}
            />
          </Field>
          <Field label="Đội pick trước (0/1)">
            <input
              type="number"
              min={0}
              max={9}
              className={inputClass}
              value={form.firstPickCaptainIndex}
              onChange={(e) => patch({ firstPickCaptainIndex: e.target.value })}
            />
          </Field>
          <Field label="Snake pattern" hint="Ví dụ: 1, 2, 1, 1, 1">
            <input
              className={inputClass}
              value={form.draftPattern}
              onChange={(e) => patch({ draftPattern: e.target.value })}
            />
          </Field>

          {form.teamNames.map((name, index) => (
            <React.Fragment key={index}>
              <Field label={`Tên đội ${index + 1}`}>
                <input
                  className={inputClass}
                  value={name}
                  maxLength={50}
                  onChange={(e) => {
                    const next = [...form.teamNames];
                    next[index] = e.target.value;
                    patch({ teamNames: next });
                  }}
                />
              </Field>
              <Field label={`Màu đội ${index + 1}`}>
                <select
                  className={inputClass}
                  value={
                    form.teamColors[index] ||
                    TEAM_COLOR_PALETTE[index % TEAM_COLOR_PALETTE.length]
                  }
                  onChange={(e) => {
                    const next = [...form.teamColors];
                    next[index] = e.target.value;
                    patch({ teamColors: next });
                  }}
                >
                  {TEAM_COLOR_PALETTE.map((color) => (
                    <option key={color} value={color}>{color}</option>
                  ))}
                </select>
              </Field>
            </React.Fragment>
          ))}

          <Field label="Chế độ quay">
            <select
              className={inputClass}
              value={form.spinMode}
              onChange={(e) => patch({ spinMode: e.target.value as FormState['spinMode'] })}
            >
              {SPIN_MODES.map((value) => (
                <option key={value} value={value}>{LABELS.spinMode[value]}</option>
              ))}
            </select>
          </Field>
          <Field label="Theme quay">
            <select
              className={inputClass}
              value={form.spinTheme}
              onChange={(e) => patch({ spinTheme: e.target.value as FormState['spinTheme'] })}
            >
              {SPIN_THEMES.map((value) => (
                <option key={value} value={value}>{LABELS.spinTheme[value]}</option>
              ))}
            </select>
          </Field>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-semibold text-slate-300">
            Xác suất sự kiện khi quay (%, tổng không bắt buộc 100)
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {EVENT_KEYS.map((key) => (
              <label key={key} className="text-[11px] text-slate-400 space-y-1">
                <span className="font-semibold text-slate-300">{EVENT_LABELS[key]}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.1}
                  className={inputClass}
                  value={form.eventPercents[key]}
                  onChange={(e) =>
                    patch({ eventPercents: { ...form.eventPercents, [key]: e.target.value } })
                  }
                />
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Field label="Chọn Top">
            <select
              className={inputClass}
              value={form.playerSelectionMode}
              onChange={(e) =>
                patch({
                  playerSelectionMode: e.target.value as FormState['playerSelectionMode'],
                })
              }
            >
              {SELECTION_MODES.map((value) => (
                <option key={value} value={value}>{LABELS.playerSelectionMode[value]}</option>
              ))}
            </select>
          </Field>
          <Field label="Cửa sổ N trận (1-20)">
            <input
              type="number"
              min={1}
              max={20}
              className={inputClass}
              value={form.playerSelectionWindowSize}
              onChange={(e) => patch({ playerSelectionWindowSize: e.target.value })}
            />
          </Field>
          <Field label="Đủ N/N">
            <select
              className={inputClass}
              value={form.playerSelectionFullWindowPolicy}
              onChange={(e) =>
                patch({
                  playerSelectionFullWindowPolicy: e.target
                    .value as FormState['playerSelectionFullWindowPolicy'],
                })
              }
            >
              {SELECTION_POLICY.map((value) => (
                <option key={value} value={value}>
                  {LABELS.playerSelectionFullWindowPolicy[value]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Dãy trọng số (%)" hint="Đúng N phần tử, k=1..N">
            <input
              className={inputClass}
              value={form.playerSelectionWeights}
              onChange={(e) => patch({ playerSelectionWeights: e.target.value })}
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.playerSelectionZeroGuarantee}
              onChange={(e) => patch({ playerSelectionZeroGuarantee: e.target.checked })}
            />
            Chắc chắn vào khi 0/N
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.minigameEnabled}
              onChange={(e) => patch({ minigameEnabled: e.target.checked })}
            />
            Bật minigame
          </label>
          <select
            className={`${inputClass} w-auto`}
            value={form.minigameMode}
            onChange={(e) => patch({ minigameMode: e.target.value as FormState['minigameMode'] })}
          >
            {MINIGAME_MODES.map((value) => (
              <option key={value} value={value}>{LABELS.minigameMode[value]}</option>
            ))}
          </select>
          <select
            className={`${inputClass} w-auto`}
            value={form.clanPickMode}
            onChange={(e) => patch({ clanPickMode: e.target.value as FormState['clanPickMode'] })}
          >
            {CLAN_MODES.map((value) => (
              <option key={value} value={value}>{LABELS.clanPickMode[value]}</option>
            ))}
          </select>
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
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : editingId ? (
              <Save className="w-3.5 h-3.5" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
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
          <div className="p-6 text-sm text-slate-400">
            Chưa có preset nào — tạo mới hoặc nạp cấu hình từ một phòng đang chờ trong Lobby.
          </div>
        ) : (
          presets.map((preset) => (
            <div key={preset.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <span className="text-sm font-bold text-white truncate block">{preset.name}</span>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  {preset.description || 'Không có mô tả'} · Top {preset.config.maxPlayers ?? '?'} ·{' '}
                  {preset.config.numCaptains ?? '?'} đội · {preset.config.spinMode ?? 'TRADITIONAL'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => startEdit(preset)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                  title="Sửa preset"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(preset)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                  title="Xóa preset"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
