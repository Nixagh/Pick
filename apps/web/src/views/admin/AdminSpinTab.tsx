import React, { useEffect, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import {
  buildDefaultSelectionWeights,
  DEFAULT_SPIN_EVENT_PROBABILITIES,
  LOSS_STREAK_REST_DEFAULT,
  LOSS_STREAK_REST_MAX,
  LOSS_STREAK_REST_MIN,
  PickEventType,
  PLAYER_SELECTION_WEIGHT_MIN_PERCENT,
  resizeSelectionWeights,
  ResolvedTeamFormat,
  RANDOM_FORMAT_TYPES,
  RANDOM_FORMAT_WEIGHT_DEFAULTS,
  RANDOM_SQUAD_CAPTAIN_DRAFT_DEFAULT,
  SPIN_EVENT_TYPES,
  SpinEventProbabilities,
  TEAM_FORMAT_OPTIONS,
  normalizeEventProbabilities,
} from '@banpick/shared';
import { notify } from '../../store/useToastStore';
import { confirmAction } from '../../store/useConfirmStore';
import { adminFetch } from '../../lib/adminApi';
import { playSfx } from '../../lib/sfx';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

type SpinMode = 'TRADITIONAL' | 'NEW_V2';
type SpinTheme = 'DAY' | 'NIGHT' | 'GLOOMY';
type FullWindowParticipationPolicy = 'ALLOW' | 'REST';

const EVENT_LABELS: Record<PickEventType, string> = {
  ufo: 'UFO',
  lightning: 'Sét',
  sunbeam: 'Hào quang',
  police: 'Cảnh sát',
  tornado: 'Lốc xoáy',
  skibidi: 'Bồn cầu Skibidi',
  hunter: 'Xạ thủ',
};

const EVENT_KEYS = SPIN_EVENT_TYPES;

const FORMAT_LABELS = Object.fromEntries(
  TEAM_FORMAT_OPTIONS.filter((option) => option.value !== 'RANDOM').map((option) => [
    option.value,
    option.label,
  ])
) as Record<ResolvedTeamFormat, string>;

const SelectionToggle: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint: string;
}> = ({ checked, onChange, label, hint }) => (
  <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
    <div className="min-w-0">
      <p className="text-xs font-semibold text-slate-200">{label}</p>
      <p className="text-[11px] leading-relaxed text-slate-500 mt-0.5">{hint}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => {
        onChange(!checked);
        playSfx('ui.click');
      }}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${
        checked ? 'bg-brand-500' : 'bg-slate-700'
      }`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
          checked ? 'left-[18px]' : 'left-0.5'
        }`}
      />
    </button>
  </div>
);

export const AdminSpinTab: React.FC = () => {
  const [spinProbs, setSpinProbs] = useState<SpinEventProbabilities>({
    ...DEFAULT_SPIN_EVENT_PROBABILITIES,
  });
  const [defaultSpinMode, setDefaultSpinMode] = useState<SpinMode>('TRADITIONAL');
  const [defaultSpinTheme, setDefaultSpinTheme] = useState<SpinTheme>('GLOOMY');
  const [selectionHistoryWindow, setSelectionHistoryWindow] = useState(5);
  const [selectionFullWindowPolicy, setSelectionFullWindowPolicy] =
    useState<FullWindowParticipationPolicy>('ALLOW');
  const [selectionWeights, setSelectionWeights] = useState<number[]>(() =>
    buildDefaultSelectionWeights(5)
  );
  const [selectionZeroGuarantee, setSelectionZeroGuarantee] = useState(false);
  const [selectionLossStreakRest, setSelectionLossStreakRest] = useState(true);
  const [selectionLossStreakCount, setSelectionLossStreakCount] = useState(LOSS_STREAK_REST_DEFAULT);
  const [randomFormatWeights, setRandomFormatWeights] = useState<Record<ResolvedTeamFormat, number>>(
    () => ({ ...RANDOM_FORMAT_WEIGHT_DEFAULTS })
  );
  const [randomSquadCaptainDraft, setRandomSquadCaptainDraft] = useState(
    RANDOM_SQUAD_CAPTAIN_DRAFT_DEFAULT
  );
  const [tierWindowSize, setTierWindowSize] = useState(5);
  const [tierWindowAll, setTierWindowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const randomFormatTotal = RANDOM_FORMAT_TYPES.reduce(
    (sum, format) => sum + (Number(randomFormatWeights[format]) || 0),
    0
  );

  useEffect(() => {
    let cancelled = false;
    adminFetch(`${serverUrl}/api/admin/spin-config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.config) return;
        if (data.config.eventProbabilities) setSpinProbs(normalizeEventProbabilities(data.config.eventProbabilities));
        if (data.config.defaultSpinMode) setDefaultSpinMode(data.config.defaultSpinMode);
        if (data.config.defaultTheme) setDefaultSpinTheme(data.config.defaultTheme);
        if (Number.isInteger(data.config.selectionHistoryWindow)) {
          setSelectionHistoryWindow(data.config.selectionHistoryWindow);
          setSelectionWeights(
            resizeSelectionWeights(data.config.selectionWeights, data.config.selectionHistoryWindow)
          );
        } else if (Array.isArray(data.config.selectionWeights)) {
          setSelectionWeights(resizeSelectionWeights(data.config.selectionWeights, 5));
        }
        if (data.config.selectionFullWindowPolicy === 'ALLOW' || data.config.selectionFullWindowPolicy === 'REST') {
          setSelectionFullWindowPolicy(data.config.selectionFullWindowPolicy);
        }
        setSelectionZeroGuarantee(data.config.selectionZeroGuarantee === true);
        setRandomSquadCaptainDraft(data.config.randomSquadCaptainDraft === true);
        if (data.config.tierWindowSize === 'ALL') {
          setTierWindowAll(true);
        } else if (
          Number.isSafeInteger(data.config.tierWindowSize) &&
          data.config.tierWindowSize >= 1
        ) {
          setTierWindowSize(data.config.tierWindowSize);
          setTierWindowAll(false);
        }
        setSelectionLossStreakRest(data.config.selectionLossStreakRest !== false);
        if (Number.isInteger(data.config.selectionLossStreakCount)) {
          setSelectionLossStreakCount(data.config.selectionLossStreakCount);
        }
        if (data.config.randomFormatWeights) {
          setRandomFormatWeights(
            Object.fromEntries(
              RANDOM_FORMAT_TYPES.map((format) => [
                format,
                Number(data.config.randomFormatWeights[format]) || 0,
              ])
            ) as Record<ResolvedTeamFormat, number>
          );
        }
      })
      .catch((err) => console.error('Failed to load spin config:', err));
    return () => {
      cancelled = true;
    };
  }, []);

  const totalPercent = Object.values(spinProbs).reduce((a, b) => a + b, 0) * 100;

  const handleSave = async () => {
    if (Math.abs(totalPercent - 100) > 1) {
      notify.warning(`Tổng xác suất các sự kiện phải bằng 1.0 (100%). Hiện tại: ${totalPercent.toFixed(1)}%`);
      return;
    }
    if (!Number.isInteger(selectionHistoryWindow) || selectionHistoryWindow < 1 || selectionHistoryWindow > 20) {
      notify.warning('Số trận gần nhất phải là số nguyên từ 1 đến 20');
      return;
    }
    if (selectionWeights.length !== selectionHistoryWindow) {
      notify.warning(`Dãy trọng số phải có đúng ${selectionHistoryWindow} ô (k=1..${selectionHistoryWindow})`);
      return;
    }
    const badIndex = selectionWeights.findIndex(
      (value) =>
        !Number.isFinite(value) ||
        value < PLAYER_SELECTION_WEIGHT_MIN_PERCENT ||
        value > 100
    );
    if (badIndex >= 0) {
      notify.warning(
        `Trọng số k=${badIndex + 1} phải từ ${PLAYER_SELECTION_WEIGHT_MIN_PERCENT} đến 100%`
      );
      return;
    }

    if (
      selectionLossStreakRest &&
      (!Number.isInteger(selectionLossStreakCount) ||
        selectionLossStreakCount < LOSS_STREAK_REST_MIN ||
        selectionLossStreakCount > LOSS_STREAK_REST_MAX)
    ) {
      notify.warning(
        `Số chuỗi thua liên tiếp phải là số nguyên từ ${LOSS_STREAK_REST_MIN} đến ${LOSS_STREAK_REST_MAX}`
      );
      return;
    }
    if (randomFormatTotal !== 100) {
      notify.warning(
        `Tổng tỉ lệ thể thức ngẫu nhiên phải bằng 100%. Hiện tại: ${randomFormatTotal}%`
      );
      return;
    }
    if (!tierWindowAll && (!Number.isSafeInteger(tierWindowSize) || tierWindowSize < 1)) {
      notify.warning('Số trận tính tier phải là số nguyên từ 1 trở lên, hoặc chọn "Toàn bộ trận"');
      return;
    }

    setSaving(true);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/spin-config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventProbabilities: spinProbs,
          defaultSpinMode,
          defaultTheme: defaultSpinTheme,
          selectionHistoryWindow,
          selectionFullWindowPolicy,
          selectionWeights,
          selectionZeroGuarantee,
          selectionLossStreakRest,
          selectionLossStreakCount,
          randomFormatWeights,
          randomSquadCaptainDraft,
          tierWindowSize: tierWindowAll ? 'ALL' : tierWindowSize,
        }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        // Server co giãn dãy theo N; đọc lại để ô nhập khớp giá trị thật đã lưu.
        if (Array.isArray(data?.config?.selectionWeights)) {
          setSelectionWeights(data.config.selectionWeights);
        }
        notify.success('Đã lưu cấu hình Spin thành công!');
      } else {
        const data = await res.json().catch(() => ({}));
        notify.error(data.error || 'Lưu cấu hình thất bại');
      }
    } catch (err: any) {
      notify.error('Lỗi: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleWindowChange = (next: number) => {
    setSelectionHistoryWindow(next);
    // Giữ ô admin đã sửa: tăng N thì lấy ô cuối, giảm N thì cắt bớt.
    if (Number.isInteger(next) && next >= 1 && next <= 20) {
      setSelectionWeights((prev) => resizeSelectionWeights(prev, next));
    }
  };

  const handleWeightChange = (index: number, raw: string) => {
    const percent = Number(raw);
    setSelectionWeights((prev) =>
      prev.map((value, i) => (i === index ? (Number.isFinite(percent) ? percent : 0) : value))
    );
  };

  const handleRegenerateWeights = async () => {
    const confirmed = await confirmAction({
      title: 'Sinh lại dãy trọng số?',
      message: `Toàn bộ ${selectionHistoryWindow} ô sẽ trở về mặc định cấp số nhân 0.65 (sàn 15%). Giá trị bạn đã sửa sẽ mất.`,
      confirmLabel: 'Sinh lại',
      tone: 'warning',
    });
    if (!confirmed) return;
    setSelectionWeights(buildDefaultSelectionWeights(selectionHistoryWindow));
    notify.success('Đã sinh lại dãy mặc định. Bấm Lưu cấu hình để áp dụng.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-white">Mặc định Spin Method V2</h2>
        <p className="text-xs text-slate-500 mt-1">
          Áp dụng cho phòng tạo mới. Host vẫn có thể đổi lại trong phòng chờ.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
        <label className="block text-xs font-semibold text-slate-300">
          Chế độ quay mặc định
          <select
            value={defaultSpinMode}
            onChange={(e) => setDefaultSpinMode(e.target.value as SpinMode)}
            className="mt-1.5 w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500"
          >
            <option value="TRADITIONAL">Truyền thống</option>
            <option value="NEW_V2">Spin V2</option>
          </select>
        </label>
        <label className="block text-xs font-semibold text-slate-300">
          Theme mặc định
          <select
            value={defaultSpinTheme}
            onChange={(e) => setDefaultSpinTheme(e.target.value as SpinTheme)}
            className="mt-1.5 w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500"
          >
            <option value="DAY">Ban ngày</option>
            <option value="NIGHT">Ban đêm</option>
            <option value="GLOOMY">U ám</option>
          </select>
        </label>
      </div>

      <div>
        <p className="text-xs font-semibold text-slate-300 mb-2">Xác suất sự kiện (%)</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl">
          {EVENT_KEYS.map((key) => (
            <label key={key} className="block text-[11px] font-semibold text-slate-400">
              {EVENT_LABELS[key]}
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                value={Math.round(spinProbs[key] * 100)}
                onChange={(e) => {
                  const percent = Number(e.target.value);
                  setSpinProbs((prev) => ({
                    ...prev,
                    [key]: Number.isFinite(percent) ? percent / 100 : 0,
                  }));
                }}
                className="mt-1 w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-brand-500"
              />
            </label>
          ))}
        </div>
        <p
          className={`text-xs mt-2 font-mono ${
            Math.abs(totalPercent - 100) > 1 ? 'text-rose-400' : 'text-emerald-400'
          }`}
        >
          Tổng: {totalPercent.toFixed(1)}%
        </p>
      </div>

      <div className="space-y-3 border-t border-slate-800 pt-4">
        <div>
          <h3 className="text-sm font-bold text-white">Cân bằng lượt chơi toàn hệ thống</h3>
          <p className="text-xs text-slate-500 mt-1">
            Áp dụng cho phòng tạo mới. Host trong lobby chỉ bật/tắt chế độ, không đổi N, dãy trọng số hay hai toggle này.
          </p>
        </div>

        <label className="block text-xs font-semibold text-slate-300 max-w-xs">
          Số trận FINISHED gần nhất (N)
          <input
            type="number"
            min={1}
            max={20}
            step={1}
            value={selectionHistoryWindow}
            onChange={(e) => handleWindowChange(Number(e.target.value))}
            className="mt-1.5 w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500"
          />
        </label>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <p className="text-xs font-semibold text-slate-300">
              Trọng số theo số lần vào Top (%)
            </p>
            <button
              type="button"
              onClick={handleRegenerateWeights}
              className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-brand-500 text-[11px] font-semibold text-slate-300 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Sinh lại theo cấp số nhân 0.65</span>
            </button>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 max-w-3xl">
            {selectionWeights.map((percent, index) => {
              const invalid =
                !Number.isFinite(percent) ||
                percent < PLAYER_SELECTION_WEIGHT_MIN_PERCENT ||
                percent > 100;
              return (
                <label key={index} className="block text-[11px] font-semibold text-slate-400">
                  k={index + 1}
                  <div className="relative mt-1">
                    <input
                      type="number"
                      min={PLAYER_SELECTION_WEIGHT_MIN_PERCENT}
                      max={100}
                      step={0.01}
                      value={Number.isFinite(percent) ? percent : ''}
                      onChange={(e) => handleWeightChange(index, e.target.value)}
                      className={`w-full pl-2.5 pr-7 py-1.5 bg-slate-950 border rounded-lg text-sm text-white font-mono focus:outline-none ${
                        invalid
                          ? 'border-rose-500/60 focus:border-rose-500'
                          : 'border-slate-800 focus:border-brand-500'
                      }`}
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-500 pointer-events-none">
                      %
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500 mt-2">
            <code className="text-slate-300">k</code> = số trận đã vào Top trong N trận gần nhất. Người chưa vào Top
            trận nào (k=0) luôn 100% và không chỉnh được. Mỗi ô từ {PLAYER_SELECTION_WEIGHT_MIN_PERCENT} đến 100%,
            tổng không cần bằng 100. Đổi N thì ô mới lấy giá trị ô cuối, bớt N thì cắt từ cuối.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl">
          <SelectionToggle
            checked={selectionFullWindowPolicy === 'REST'}
            onChange={(next) => setSelectionFullWindowPolicy(next ? 'REST' : 'ALLOW')}
            label="Chắc chắn nghỉ khi đủ N/N"
            hint="Người đã vào Top cả N trận bị loại khỏi lượt quay kế tiếp. Ràng buộc cứng — sure-pick của host cũng không ghi đè được."
          />
          <SelectionToggle
            checked={selectionZeroGuarantee}
            onChange={setSelectionZeroGuarantee}
            label="Chắc chắn vào khi 0/N"
            hint="Người chưa vào Top trận nào trong cửa sổ được ưu tiên cứng vào Top, ngang hàng sure-pick. Chỉ áp dụng ở chế độ giảm trọng số."
          />
        </div>
        <p className="text-[11px] leading-relaxed text-slate-500">
          Hai toggle độc lập, bật cả hai là hợp lệ (hai đầu của cửa sổ). Khi bật &quot;chắc chắn vào&quot;, nếu số
          người 0/N đông hơn số slot Top thì họ chiếm hết slot — người chơi dày chỉ trở lại khi trận cũ rời cửa sổ.
          Phòng ít người vẫn đọc lịch sử để tính guarantee; chế độ quay đồng đều chỉ bỏ trọng số, còn các luật nghỉ
          vẫn áp dụng.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl">
          <SelectionToggle
            checked={selectionLossStreakRest}
            onChange={setSelectionLossStreakRest}
            label="Chắc chắn nghỉ khi thua liên tục"
            hint="Xét N series đã chốt gần nhất toàn hệ thống: thua cả N thì nghỉ lượt quay kế. Vắng mặt hoặc hòa một series là đứt chuỗi, nên không ai kẹt diện nghỉ vĩnh viễn. Ưu tiên cao nhất — thắng sure-pick và chắc chắn vào 0/N, áp dụng cả khi quay đồng đều."
          />
          <label className="block text-[11px] font-semibold text-slate-400">
            Số series thua liên tiếp (N)
            <input
              type="number"
              min={LOSS_STREAK_REST_MIN}
              max={LOSS_STREAK_REST_MAX}
              step={1}
              disabled={!selectionLossStreakRest}
              value={selectionLossStreakCount}
              onChange={(e) => setSelectionLossStreakCount(Number(e.target.value))}
              className="mt-1.5 w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500 disabled:opacity-50"
            />
          </label>
        </div>

        <div className="border-t border-slate-800 pt-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-white">Tính điểm xếp hạng &amp; Tier</h3>
            <p className="text-xs text-slate-500 mt-1">
              Cửa sổ trận gần nhất dùng cho Điểm TB, cột Tier ở bảng xếp hạng, Cheat Sheet và
              tier hiển thị trong phòng. Mặc định 5 trận. Đổi cửa sổ sẽ tính lại tier toàn hệ
              thống, kể cả phòng đang chạy.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <label className="block text-xs font-semibold text-slate-300 max-w-xs">
              Số trận gần nhất dùng tính điểm &amp; tier
              <input
                type="number"
                min={1}
                step={1}
                disabled={tierWindowAll}
                value={tierWindowAll ? '' : tierWindowSize}
                onChange={(e) => setTierWindowSize(Number(e.target.value))}
                className="mt-1.5 w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500 disabled:opacity-50"
              />
            </label>
            <label className="inline-flex items-center gap-2 pb-2.5 text-xs font-semibold text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={tierWindowAll}
                onChange={(e) => setTierWindowAll(e.target.checked)}
                className="accent-brand-500"
              />
              Toàn bộ trận
            </label>
          </div>
          <p className="text-[11px] text-slate-500">
            Hiện tại: tính trung bình {tierWindowAll ? 'toàn bộ trận' : `${tierWindowSize || '?'} trận gần nhất`}.
            Chọn "Toàn bộ trận" thì không còn nhãn tạm thời và cột số trận hiển thị /tất cả.
          </p>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-300 mb-2">
            Tỉ lệ xuất hiện thể thức khi host chọn Ngẫu nhiên (%)
          </p>
          <div className="grid grid-cols-3 gap-2 max-w-md">
            {RANDOM_FORMAT_TYPES.map((format) => {
              const value = Number(randomFormatWeights[format]);
              const invalid = !Number.isInteger(value) || value < 0 || value > 100;
              return (
                <label key={format} className="block text-[11px] font-semibold text-slate-400">
                  {FORMAT_LABELS[format]}
                  <div className="relative mt-1">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      value={Number.isFinite(value) ? value : ''}
                      onChange={(e) =>
                        setRandomFormatWeights((prev) => ({
                          ...prev,
                          [format]: Number(e.target.value),
                        }))
                      }
                      className={`w-full pl-2.5 pr-7 py-1.5 bg-slate-950 border rounded-lg text-sm text-white font-mono focus:outline-none ${
                        invalid ? 'border-rose-500/60 focus:border-rose-500' : 'border-slate-800 focus:border-brand-500'
                      }`}
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-500 pointer-events-none">
                      %
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
          <p
            className={`text-[11px] leading-relaxed mt-2 ${
              randomFormatTotal === 100 ? 'text-slate-500' : 'text-rose-300'
            }`}
          >
            Tổng ba ô phải đúng 100% (đang là {randomFormatTotal}%). Số 0 nghĩa là thể thức đó không bao giờ ra.
            Tỉ lệ chỉ dùng cho thể thức Ngẫu nhiên và được snapshot vào phòng lúc tạo.
          </p>
          <div className="mt-3">
            <SelectionToggle
              checked={randomSquadCaptainDraft}
              onChange={setRandomSquadCaptainDraft}
              label={'Ra "Đội" thì đội trưởng pick người'}
              hint='Mặc định bật: bốc ngẫu nhiên 2 đội trưởng cùng Tier để pick người, giống chọn thẳng thể thức Đội. Tắt thì chia đội tự động theo bậc. Cờ chỉ có nghĩa khi ra "Đội" — "Đơn" và "Đôi" luôn chia theo bậc. Chỉ áp dụng cho phòng tạo sau.'
            />
          </div>
        </div>
      </div>

      <button
        onClick={handleSave}
        disabled={saving}
        className="px-6 py-2.5 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-slate-950 font-bold rounded-xl text-xs transition-colors flex items-center gap-2 cursor-pointer"
      >
        <Save className="w-4 h-4" />
        <span>{saving ? 'Đang lưu...' : 'Lưu cấu hình'}</span>
      </button>
    </div>
  );
};
