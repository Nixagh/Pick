import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import {
  DEFAULT_SPIN_EVENT_PROBABILITIES,
  PickEventType,
  SPIN_EVENT_TYPES,
  SpinEventProbabilities,
  normalizeEventProbabilities,
} from '@banpick/shared';
import { notify } from '../../store/useToastStore';
import { adminFetch } from '../../lib/adminApi';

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

export const AdminSpinTab: React.FC = () => {
  const [spinProbs, setSpinProbs] = useState<SpinEventProbabilities>({
    ...DEFAULT_SPIN_EVENT_PROBABILITIES,
  });
  const [defaultSpinMode, setDefaultSpinMode] = useState<SpinMode>('TRADITIONAL');
  const [defaultSpinTheme, setDefaultSpinTheme] = useState<SpinTheme>('GLOOMY');
  const [selectionHistoryWindow, setSelectionHistoryWindow] = useState(5);
  const [selectionFullWindowPolicy, setSelectionFullWindowPolicy] =
    useState<FullWindowParticipationPolicy>('ALLOW');
  const [saving, setSaving] = useState(false);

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
        }
        if (data.config.selectionFullWindowPolicy === 'ALLOW' || data.config.selectionFullWindowPolicy === 'REST') {
          setSelectionFullWindowPolicy(data.config.selectionFullWindowPolicy);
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
        }),
      });
      if (res.ok) {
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
            Áp dụng cho phòng tạo mới. Host trong lobby chỉ chọn bật/tắt chế độ, không đổi N hay policy.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
          <label className="block text-xs font-semibold text-slate-300">
            Số trận FINISHED gần nhất
            <input
              type="number"
              min={1}
              max={20}
              step={1}
              value={selectionHistoryWindow}
              onChange={(e) => setSelectionHistoryWindow(Number(e.target.value))}
              className="mt-1.5 w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-300">
            Khi đã vào Top đủ N/N
            <select
              value={selectionFullWindowPolicy}
              onChange={(e) => setSelectionFullWindowPolicy(e.target.value as FullWindowParticipationPolicy)}
              className="mt-1.5 w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500"
            >
              <option value="ALLOW">Vẫn cho phép, chỉ giảm trọng số</option>
              <option value="REST">Bắt buộc nghỉ lượt tiếp theo</option>
            </select>
          </label>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-500">
          Trọng số giảm theo cấp số nhân với mỗi lần vào Top trong cửa sổ; khi một trận cũ rời cửa sổ,
          người nghỉ sẽ dần phục hồi cơ hội. Policy <code className="text-slate-300">REST</code> không cho sure-pick ghi đè.
        </p>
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
