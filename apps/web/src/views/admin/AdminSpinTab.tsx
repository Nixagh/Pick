import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { notify } from '../../store/useToastStore';
import { adminFetch } from '../../lib/adminApi';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

type SpinMode = 'TRADITIONAL' | 'NEW_V2';
type SpinTheme = 'DAY' | 'NIGHT' | 'GLOOMY';

const EVENT_LABELS = {
  ufo: 'UFO',
  lightning: 'Sét',
  sunbeam: 'Hào quang',
  police: 'Cảnh sát',
  tornado: 'Lốc xoáy',
} as const;

type EventKey = keyof typeof EVENT_LABELS;

const DEFAULT_PROBABILITIES: Record<EventKey, number> = {
  ufo: 0.72,
  lightning: 0.07,
  sunbeam: 0.07,
  police: 0.07,
  tornado: 0.07,
};

export const AdminSpinTab: React.FC = () => {
  const [spinProbs, setSpinProbs] = useState<Record<EventKey, number>>(DEFAULT_PROBABILITIES);
  const [defaultSpinMode, setDefaultSpinMode] = useState<SpinMode>('TRADITIONAL');
  const [defaultSpinTheme, setDefaultSpinTheme] = useState<SpinTheme>('GLOOMY');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminFetch(`${serverUrl}/api/admin/spin-config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.config) return;
        if (data.config.eventProbabilities) setSpinProbs(data.config.eventProbabilities);
        if (data.config.defaultSpinMode) setDefaultSpinMode(data.config.defaultSpinMode);
        if (data.config.defaultTheme) setDefaultSpinTheme(data.config.defaultTheme);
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

    setSaving(true);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/spin-config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventProbabilities: spinProbs,
          defaultSpinMode,
          defaultTheme: defaultSpinTheme,
        }),
      });
      if (res.ok) {
        notify.success('Đã lưu cấu hình Spin V2 thành công!');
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
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 max-w-3xl">
          {(Object.keys(EVENT_LABELS) as EventKey[]).map((key) => (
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
