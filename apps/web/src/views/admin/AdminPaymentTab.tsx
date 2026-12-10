import React, { useEffect, useMemo, useState } from 'react';
import { Coins, Save } from 'lucide-react';
import {
  BET_SHORTFALL_LABELS,
  BET_SHORTFALL_POLICIES,
  BET_TEAM_COUNT_BY_FORMAT,
  CalcStep,
  PAYMENT_ORDERS,
  PAYMENT_ORDER_HINTS,
  PAYMENT_ORDER_LABELS,
  PAYMENT_RANK_SHARE_DEFAULTS,
  PaymentFormatRules,
  PaymentOrder,
  PaymentRulesByFormat,
  ResolvedTeamFormat,
  TEAM_FORMAT_SPECS,
  clonePaymentRulesByFormat,
  defaultPaymentRulesByFormat,
  normalizePaymentRulesByFormat,
  paymentOrderFromPlan,
  resolveCalcPlan,
  validateRankShares,
  withPaymentOrder,
} from '@banpick/shared';
import { notify } from '../../store/useToastStore';
import { adminFetch } from '../../lib/adminApi';
import { CalcStepChips } from '../../components/CalcStepChips';
import { SheetsLibrary } from '../../components/SheetsLibrary';
import { playSfx } from '../../lib/sfx';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

const FORMATS: ResolvedTeamFormat[] = ['SOLO', 'DUO', 'SQUAD'];

const FORMAT_TAB_LABELS: Record<ResolvedTeamFormat, string> = {
  SOLO: 'Đơn',
  DUO: 'Đôi',
  SQUAD: 'Đội',
};

const SHORTFALL_HINTS: Record<'TO_LOSER_TEAMS' | 'LEAVE_EMPTY', string> = {
  TO_LOSER_TEAMS: 'Phần tiền còn thiếu sau khi chia được cộng thêm cho các đội đang phải nộp.',
  LEAVE_EMPTY: 'Phần tiền chưa phân bổ để trống và hiển thị riêng trong bản tính.',
};

const roundPercent = (value: number): number => Math.round(value * 100) / 100;

/** Chia % đều cho các hạng, phần dư dồn vào hạng cuối để tổng luôn bằng 100. */
const evenShares = (teamCount: number): number[] => {
  const base = Math.floor(100 / teamCount);
  const shares = Array.from({ length: teamCount }, () => base);
  shares[teamCount - 1] += 100 - base * teamCount;
  return shares;
};

export const AdminPaymentTab: React.FC = () => {
  const [rules, setRules] = useState<PaymentRulesByFormat>(() => defaultPaymentRulesByFormat());
  const [format, setFormat] = useState<ResolvedTeamFormat>('SQUAD');
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminFetch(`${serverUrl}/api/admin/spin-config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.config) return;
        setRules(normalizePaymentRulesByFormat(data.config.paymentRules));
        setLoaded(true);
      })
      .catch((err) => console.error('Không đọc được cấu hình chia tiền:', err));
    return () => {
      cancelled = true;
    };
  }, []);

  const current = rules[format];
  const plan = resolveCalcPlan(current);
  const teamCount = BET_TEAM_COUNT_BY_FORMAT[format];
  const total = roundPercent(current.rankShares.reduce((sum, value) => sum + value, 0));
  const shareError = useMemo(() => validateRankShares(current.rankShares, teamCount), [current.rankShares, teamCount]);

  const patch = (next: Partial<PaymentFormatRules>) => {
    setRules((prev) => ({ ...prev, [format]: { ...prev[format], ...next } }));
  };

  const patchShare = (index: number, value: number) => {
    const shares = [...current.rankShares];
    shares[index] = Number.isFinite(value) ? Math.max(0, Math.min(100, roundPercent(value))) : 0;
    patch({ rankShares: shares });
  };

  /** Kéo chip ngay tại đây là đổi mặc định cho trận tạo sau; trận đã chốt giữ snapshot của nó. */
  const applyPlan = (steps: CalcStep[], betInPot: boolean) => {
    patch({ calcSteps: steps, betInPot, paymentOrder: paymentOrderFromPlan(steps, betInPot) });
  };

  /** Ba chế độ cũ chỉ là lối tắt: chọn chế độ phải ghi luôn bộ ba order + chip + cờ bet. */
  const applyOrder = (order: PaymentOrder) => {
    setRules((prev) => ({ ...prev, [format]: withPaymentOrder(prev[format], order) }));
  };

  const handleSave = async () => {
    for (const item of FORMATS) {
      const issue = validateRankShares(rules[item].rankShares, BET_TEAM_COUNT_BY_FORMAT[item]);
      if (issue) {
        notify.warning(`${FORMAT_TAB_LABELS[item]}: ${issue}`);
        setFormat(item);
        return;
      }
    }
    setSaving(true);
    try {
      const res = await adminFetch(`${serverUrl}/api/admin/spin-config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Chỉ gửi paymentRules: các phần cấu hình spin khác giữ nguyên.
        body: JSON.stringify({ paymentRules: clonePaymentRulesByFormat(rules) }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.config?.paymentRules) setRules(normalizePaymentRulesByFormat(data.config.paymentRules));
        notify.success('Đã lưu cấu hình chia tiền!');
      } else {
        const data = await res.json().catch(() => ({}));
        notify.error(data.error || 'Lưu cấu hình chia tiền thất bại');
      }
    } catch (err: any) {
      notify.error('Lỗi: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setRules(defaultPaymentRulesByFormat());
    notify.info('Đã khôi phục mẫu mặc định — bấm Lưu để ghi xuống DB');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-500/20 bg-slate-950/60 p-4">
        <h3 className="flex items-center gap-2 text-sm font-bold text-amber-300">
          <Coins className="h-4 w-4" /> Mẫu chia tiền theo thể thức
        </h3>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
          % ghi là phần tổng tiền mà hạng đó phải chịu, hạng 1 là đội thắng nhất. Tổng mỗi thể thức phải
          đúng 100. Trận đã chốt giữ nguyên mẫu của nó; đổi ở đây chỉ ảnh hưởng trận tạo sau.
        </p>
        {!loaded && <p className="mt-1 text-[11px] text-slate-500">Đang tải cấu hình hiện tại…</p>}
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
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-200">% theo hạng — {FORMAT_TAB_LABELS[format]}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Mặc định: {PAYMENT_RANK_SHARE_DEFAULTS[format].join(' · ')}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-bold ${
              shareError
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                : 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            Tổng {total}%
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Array.from({ length: teamCount }, (_, index) => index + 1).map((rank) => (
            <label key={rank} className="rounded-lg border border-slate-800 bg-slate-950 p-2">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Hạng {rank}
              </span>
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                value={current.rankShares[rank - 1] ?? 0}
                onChange={(event) => patchShare(rank - 1, Number(event.target.value))}
                className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-white focus:border-brand-500 focus:outline-none"
              />
            </label>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              patch({ rankShares: evenShares(teamCount) });
              playSfx('ui.click');
            }}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
          >
            Chia đều {teamCount} hạng
          </button>
          <button
            type="button"
            onClick={() => {
              patch({ rankShares: [...PAYMENT_RANK_SHARE_DEFAULTS[format]] });
              playSfx('ui.click');
            }}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
          >
            Về % mặc định
          </button>
        </div>

        {shareError && (
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
            {shareError}
          </p>
        )}

        <div>
          <label className="block w-44 rounded-lg border border-slate-800 bg-slate-950 p-2">
            <span className="block text-xs font-semibold text-slate-200">Bet đầu người mặc định</span>
            <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">
              % của T mà mỗi người bet thua phải nộp, nạp sẵn khi mở bản tính chia tiền.
            </span>
            <div className="mt-1 flex items-center gap-1">
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={current.betUnitPercent}
                onChange={(event) =>
                  patch({
                    betUnitPercent: Math.min(100, Math.max(0, Math.round(Number(event.target.value) * 10) / 10)),
                  })
                }
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-white focus:border-brand-500 focus:outline-none"
              />
              <span className="text-sm font-semibold text-slate-400">%</span>
            </div>
          </label>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-200">Thứ tự tính tiền</p>
          <div className="mt-2 space-y-2">
            {PAYMENT_ORDERS.map((order) => (
              <button
                key={order}
                type="button"
                onClick={() => {
                  applyOrder(order);
                  playSfx('ui.click');
                }}
                className={`flex w-full items-start gap-2 rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                  current.paymentOrder === order
                    ? 'border-brand-500 bg-brand-500/10'
                    : 'border-slate-800 bg-slate-950 hover:border-slate-600'
                }`}
              >
                <span
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                    current.paymentOrder === order ? 'border-brand-500 bg-brand-500' : 'border-slate-600'
                  }`}
                />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-100">{PAYMENT_ORDER_LABELS[order]}</span>
                  <span className="block text-[11px] leading-relaxed text-slate-500">
                    {PAYMENT_ORDER_HINTS[order]}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto text-xs font-semibold text-slate-200">Thứ tự bước tính mặc định</p>
            <button
              type="button"
              onClick={() => {
                applyOrder(current.paymentOrder);
                playSfx('ui.click');
              }}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-slate-400 hover:text-white cursor-pointer"
            >
              Về thứ tự của chế độ đang chọn
            </button>
          </div>
          <CalcStepChips steps={plan.steps} betInPot={plan.betInPot} onChange={applyPlan} />
          <p className="text-[11px] leading-relaxed text-slate-500">
            Kéo chip để đổi thứ tự trích tiền, bấm chip Bet để chọn giữ bet trong T hay cộng ngoài T. Trận tạo
            sau nạp sẵn thứ tự này cho bảng chia tiền; trận đã chốt vẫn giữ mẫu của chính nó.
          </p>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-200">Khi không còn ai bet thua</p>
          <div className="mt-2 space-y-2">
            {BET_SHORTFALL_POLICIES.map((policy) => (
              <button
                key={policy}
                type="button"
                onClick={() => {
                  patch({ betLossFallback: policy });
                  playSfx('ui.click');
                }}
                className={`flex w-full items-start gap-2 rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                  current.betLossFallback === policy
                    ? 'border-brand-500 bg-brand-500/10'
                    : 'border-slate-800 bg-slate-950 hover:border-slate-600'
                }`}
              >
                <span
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                    current.betLossFallback === policy ? 'border-brand-500 bg-brand-500' : 'border-slate-600'
                  }`}
                />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-100">
                    {BET_SHORTFALL_LABELS[policy]}
                  </span>
                  <span className="block text-[11px] leading-relaxed text-slate-500">
                    {SHORTFALL_HINTS[policy]}
                  </span>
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
          {saving ? 'Đang lưu…' : 'Lưu cấu hình chia tiền'}
        </button>
        <button
          type="button"
          onClick={handleResetDefaults}
          className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          Về mặc định
        </button>
      </div>

      {/* Khối 2: admin xem/đổi tên/đổi link/xóa hộ mọi bảng, vì luật "mỗi trận một link" có thể
          khiến người lưu trước giữ link của trận nhưng không còn nhớ mã. */}
      <SheetsLibrary
        title="Kho link chia sẻ"
        baseUrl={`${serverUrl}/api/admin/payment-sheets`}
        request={adminFetch}
        emptyText="Chưa có bảng chia sẻ nào được người chơi lưu."
        showOwner
        onOpen={(code) => window.open(`${window.location.origin}/payment/${code}`, '_blank', 'noopener')}
      />
    </div>
  );
};
