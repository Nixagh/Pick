import React, { useEffect, useMemo, useState } from 'react';
import { Save, Trophy } from 'lucide-react';
import {
  BET_HANDICAP_FACTOR_DEFAULT,
  BET_TEAM_COUNT_BY_FORMAT,
  BET_TIE_POLICIES,
  BET_TIE_POLICY_LABELS,
  BetFormatRules,
  BetRulesByFormat,
  BetTiePolicy,
  ResolvedTeamFormat,
  TEAM_FORMAT_SPECS,
  cloneBetRulesByFormat,
  defaultBetRulesByFormat,
  normalizeBetRulesByFormat,
} from '@banpick/shared';
import { notify } from '../../store/useToastStore';
import { adminFetch } from '../../lib/adminApi';
import { playSfx } from '../../lib/sfx';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

const FORMATS: ResolvedTeamFormat[] = ['SOLO', 'DUO', 'SQUAD'];

const FORMAT_TAB_LABELS: Record<ResolvedTeamFormat, string> = {
  SOLO: 'Đơn',
  DUO: 'Đôi',
  SQUAD: 'Đội',
};

const TIE_HINTS: Record<BetTiePolicy, string> = {
  MERGE_SPLIT: 'Đồng điểm kèo → chung một hạng; cả nhóm cùng thắng nếu hạng đó nằm trong danh sách.',
  STRICT_ORDER: 'Đồng điểm kèo → tách hạng phụ theo MMR cao hơn; chỉ đúng hạng thắng được tính.',
  VOID_GROUP: 'Nhóm đồng điểm chạm hạng thắng → hòa kèo, hoàn cược cho cả nhóm.',
};

const clampFactor = (value: number): number =>
  Math.max(0, Math.min(5, Math.round(value * 1000) / 1000));

export const AdminBetTab: React.FC = () => {
  const [rules, setRules] = useState<BetRulesByFormat>(() => defaultBetRulesByFormat());
  const [format, setFormat] = useState<ResolvedTeamFormat>('SQUAD');
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminFetch(`${serverUrl}/api/admin/spin-config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.config) return;
        setRules(normalizeBetRulesByFormat(data.config.betRules));
        setLoaded(true);
      })
      .catch((err) => console.error('Không đọc được cấu hình kèo:', err));
    return () => {
      cancelled = true;
    };
  }, []);

  const current = rules[format];
  const teamCount = BET_TEAM_COUNT_BY_FORMAT[format];

  const patch = (next: Partial<BetFormatRules>) => {
    setRules((prev) => ({ ...prev, [format]: { ...prev[format], ...next } }));
  };

  const toggleRank = (rank: number) => {
    const selected = new Set(current.betWinRanks);
    if (selected.has(rank)) {
      // Bỏ ô cuối cùng sẽ khiến luật vô nghĩa nên giữ lại ít nhất một hạng.
      if (selected.size === 1) {
        notify.warning('Kèo cần ít nhất một hạng thắng');
        return;
      }
      selected.delete(rank);
    } else {
      selected.add(rank);
    }
    patch({ betWinRanks: [...selected].sort((a, b) => a - b) });
    playSfx('ui.click');
  };

  const formula = useMemo(() => {
    if (!current.handicapFactor) {
      return 'Không chấp điểm — điểm kèo chính là điểm series, nên đội thắng series thắng kèo.';
    }
    return `Điểm kèo = điểm series + ${current.handicapFactor.toLocaleString('vi-VN')} × chênh lệch MMR so với đội MMR cao nhất — điểm kèo thấp hơn thắng.`;
  }, [current.handicapFactor]);

  /** Hệ số 0 là giá trị hợp lệ nên đặt trực tiếp cho cả ba thể thức, không qua clamp. */
  const clearHandicap = () => {
    setRules((prev) => {
      const next = { ...prev };
      for (const item of FORMATS) next[item] = { ...next[item], handicapFactor: 0 };
      return next;
    });
    notify.info('Đã tắt chấp điểm cho cả 3 thể thức — bấm Lưu để ghi xuống DB');
    playSfx('ui.click');
  };

  const handleSave = async () => {
    for (const item of FORMATS) {
      const entry = rules[item];
      if (entry.betWinRanks.length === 0) {
        notify.warning(`${FORMAT_TAB_LABELS[item]} cần ít nhất một hạng thắng kèo`);
        return;
      }
      const bad = entry.betWinRanks.find((rank) => rank < 1 || rank > BET_TEAM_COUNT_BY_FORMAT[item]);
      if (bad) {
        notify.warning(`${FORMAT_TAB_LABELS[item]} có ${BET_TEAM_COUNT_BY_FORMAT[item]} đội, hạng thắng kèo tối đa là ${BET_TEAM_COUNT_BY_FORMAT[item]}`);
        return;
      }
    }
    setSaving(true);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/spin-config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Chỉ gửi betRules: server giữ nguyên các phần cấu hình spin khác.
        body: JSON.stringify({ betRules: cloneBetRulesByFormat(rules) }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.config?.betRules) setRules(normalizeBetRulesByFormat(data.config.betRules));
        notify.success('Đã lưu cấu hình kèo!');
      } else {
        const data = await res.json().catch(() => ({}));
        notify.error(data.error || 'Lưu cấu hình kèo thất bại');
      }
    } catch (err: any) {
      notify.error('Lỗi: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setRules(defaultBetRulesByFormat());
    notify.info('Đã khôi phục luật mặc định — bấm Lưu để ghi xuống DB');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-500/20 bg-slate-950/60 p-4">
        <h3 className="flex items-center gap-2 text-sm font-bold text-amber-300">
          <Trophy className="h-4 w-4" /> Luật kèo cho người không tham gia
        </h3>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
          Mỗi thể thức có luật riêng. Trận đang chạy giữ nguyên luật của nó; đổi cấu hình chỉ ảnh hưởng
          trận tạo sau.
        </p>
        {!loaded && (
          <p className="mt-1 text-[11px] text-slate-500">Đang tải cấu hình hiện tại…</p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {FORMATS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => {
              setFormat(item);
              playSfx('ui.click');
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              format === item
                ? 'border-brand-500 bg-brand-500/15 text-white'
                : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
            }`}
          >
            {FORMAT_TAB_LABELS[item]}
            <span className="ml-1 text-[10px] text-slate-500">
              {TEAM_FORMAT_SPECS[item].numCaptains} đội × {TEAM_FORMAT_SPECS[item].teamSize}
            </span>
          </button>
        ))}
      </div>

      <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-200">Mở kèo cho {FORMAT_TAB_LABELS[format]}</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
              Tắt thì người ngoài phòng không đặt kèo ở thể thức này, nút đặt kèo biến mất.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={current.betEnabled}
            aria-label={`Mở kèo ${FORMAT_TAB_LABELS[format]}`}
            onClick={() => {
              patch({ betEnabled: !current.betEnabled });
              playSfx('ui.click');
            }}
            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${
              current.betEnabled ? 'bg-brand-500' : 'bg-slate-700'
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
                current.betEnabled ? 'left-[18px]' : 'left-0.5'
              }`}
            />
          </button>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-200">Hạng nào thắng kèo</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Xếp hạng theo điểm kèo từ thấp đến cao; chọn tối đa {teamCount} hạng.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {Array.from({ length: teamCount }, (_, index) => index + 1).map((rank) => {
              const active = current.betWinRanks.includes(rank);
              return (
                <button
                  key={rank}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleRank(rank)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  Hạng {rank}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-200" htmlFor="bet-handicap-factor">
            Hệ số chấp điểm
          </label>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{formula}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              id="bet-handicap-factor"
              type="number"
              min={0}
              max={5}
              step={0.1}
              value={current.handicapFactor}
              onChange={(event) => {
                const value = Number(event.target.value);
                patch({ handicapFactor: Number.isFinite(value) ? clampFactor(value) : BET_HANDICAP_FACTOR_DEFAULT });
              }}
              className="w-32 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white focus:border-brand-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={clearHandicap}
              disabled={FORMATS.every((item) => rules[item].handicapFactor === 0)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white hover:border-slate-500 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              Không chấp điểm
            </button>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-200">Cách xử lý đồng điểm kèo</p>
          <div className="mt-2 space-y-2">
            {BET_TIE_POLICIES.map((policy) => (
              <button
                key={policy}
                type="button"
                onClick={() => {
                  patch({ betTiePolicy: policy });
                  playSfx('ui.click');
                }}
                className={`flex w-full items-start gap-2 rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                  current.betTiePolicy === policy
                    ? 'border-brand-500 bg-brand-500/10'
                    : 'border-slate-800 bg-slate-950 hover:border-slate-600'
                }`}
              >
                <span
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                    current.betTiePolicy === policy ? 'border-brand-500 bg-brand-500' : 'border-slate-600'
                  }`}
                />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-100">
                    {BET_TIE_POLICY_LABELS[policy]}
                  </span>
                  <span className="block text-[11px] leading-relaxed text-slate-500">{TIE_HINTS[policy]}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-bold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Đang lưu…' : 'Lưu cấu hình kèo'}
        </button>
        <button
          type="button"
          onClick={handleResetDefaults}
          className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          Về mặc định
        </button>
      </div>
    </div>
  );
};
