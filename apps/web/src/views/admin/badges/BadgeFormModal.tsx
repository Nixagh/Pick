import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, ImagePlus, Loader2, Save, X } from 'lucide-react';
import {
  BADGE_GLYPH_KEYS,
  BADGE_METRIC_LABELS,
  BADGE_RARITY_LABELS,
  BADGE_TRACKING_LABELS,
  MINIGAME_DEFINITIONS,
  milestoneFromRule,
  type BadgeAwardMode,
  type BadgeDefinitionView,
  type BadgeGlyphKey,
  type BadgeIconType,
  type BadgeMetric,
  type BadgeMetricFilters,
  type BadgeRarity,
  type BadgeRule,
  type BadgeTieBreak,
  type BadgeTiePolicy,
  type BadgeTracking,
  type BadgeWindow,
} from '@banpick/shared';
import { BadgeIcon } from '../../../components/BadgeIcon';
import { BadgePreview } from '../../../components/preview/BadgePreview';
import { IdentityPreview } from '../../../components/preview/IdentityPreview';
import { adminFetch } from '../../../lib/adminApi';
import { describeBadgeRule } from '../../../lib/badgeUi';
import { useAuthStore } from '../../../store/useAuthStore';
import { notify } from '../../../store/useToastStore';
import { useModalA11y } from '../../../hooks/useModalA11y';
import {
  SERVER_URL,
  type BadgeWritePayload,
} from './badgeAdminUtils';

interface BadgeFormModalProps {
  initial: BadgeDefinitionView | null;
  onClose: () => void;
  onSaved: (badge: BadgeDefinitionView) => void;
}

const inputClass =
  'w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none';
const labelClass = 'mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400';
const sectionClass = 'rounded-xl border border-slate-800 bg-slate-950/40 p-3 space-y-3';

const parseOptionalInt = (value: string): number | undefined => {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : undefined;
};

export const BadgeFormModal: React.FC<BadgeFormModalProps> = ({
  initial,
  onClose,
  onSaved,
}) => {
  const containerRef = useModalA11y<HTMLDivElement>(onClose);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const initialRule = initial?.rule ?? null;
  const initialFilters =
    initialRule && 'filters' in initialRule ? initialRule.filters : undefined;
  const initialRuleType: BadgeRule['type'] =
    initialRule?.type === 'THRESHOLD' ||
    initialRule?.type === 'STREAK' ||
    initialRule?.type === 'TOP1_COUNT'
      ? initialRule.type
      : 'TOP_METRIC';
  const initialWindow =
    initialRule && 'window' in initialRule ? initialRule.window : undefined;

  const [code, setCode] = useState(initial?.code || '');
  const [name, setName] = useState(initial?.name || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [color, setColor] = useState(initial?.color || '#f59e0b');
  const [rarity, setRarity] = useState<BadgeRarity>(initial?.rarity || 'COMMON');
  const [iconType, setIconType] = useState<BadgeIconType>(initial?.iconType || 'GLYPH');
  const [iconValue, setIconValue] = useState(initial?.iconValue || 'trophy');
  const [awardMode, setAwardMode] = useState<BadgeAwardMode>(initial?.awardMode || 'AUTO');
  const [tracking, setTracking] = useState<BadgeTracking>(
    initial?.tracking || 'PERMANENT',
  );
  const [ruleType, setRuleType] = useState<BadgeRule['type']>(initialRuleType);
  const [metric, setMetric] = useState<BadgeMetric>(
    initialRule && 'metric' in initialRule ? initialRule.metric : 'wins',
  );
  const [order, setOrder] = useState<'ASC' | 'DESC'>(
    initialRule?.type === 'TOP_METRIC' ? initialRule.order : 'DESC',
  );
  const [windowKind, setWindowKind] = useState<'ALL_TIME' | 'LAST_N'>(
    initialWindow?.kind === 'LAST_N' ? 'LAST_N' : 'ALL_TIME',
  );
  const [windowSize, setWindowSize] = useState(
    initialWindow?.kind === 'LAST_N' ? initialWindow.size : 5,
  );
  const [comparator, setComparator] = useState<'GTE' | 'LTE' | 'EQ'>(
    initialRule?.type === 'THRESHOLD' ? initialRule.comparator : 'GTE',
  );
  const [thresholdValue, setThresholdValue] = useState(
    initialRule?.type === 'THRESHOLD' ? initialRule.value : 10,
  );
  const [streakResult, setStreakResult] = useState<'WIN' | 'LOSS' | 'DRAW'>(
    initialRule?.type === 'STREAK' ? initialRule.result : 'WIN',
  );
  const [streakCount, setStreakCount] = useState(
    initialRule?.type === 'STREAK' ? initialRule.count : 5,
  );
  const [top1Count, setTop1Count] = useState(
    initialRule?.type === 'TOP1_COUNT' ? initialRule.count : 10,
  );
  const [minSample, setMinSample] = useState(
    initialRule && 'minSample' in initialRule && typeof initialRule.minSample === 'number'
      ? String(initialRule.minSample)
      : '',
  );
  const [excludeProvisional, setExcludeProvisional] = useState(
    Boolean(initialRule && 'excludeProvisional' in initialRule && initialRule.excludeProvisional),
  );
  const [includeManualMatches, setIncludeManualMatches] = useState(
    !(initialRule && 'includeManualMatches' in initialRule && initialRule.includeManualMatches === false),
  );
  const [grantLimit, setGrantLimit] = useState(
    initial?.grantLimit == null ? (initial ? '' : '1') : String(initial.grantLimit),
  );
  const [tiePolicy, setTiePolicy] = useState<BadgeTiePolicy>(
    initial?.tiePolicy || 'ALL_TIED',
  );
  const [tieBreak, setTieBreak] = useState<BadgeTieBreak>(
    initial?.tieBreak || 'DISPLAY_NAME',
  );
  const [active, setActive] = useState(initial?.active ?? true);
  const [sortOrder, setSortOrder] = useState(String(initial?.sortOrder ?? 0));

  const [filterRole, setFilterRole] = useState<'' | NonNullable<BadgeMetricFilters['role']>>(
    initialFilters?.role ?? ''
  );
  const [filterMinigame, setFilterMinigame] = useState<
    '' | NonNullable<BadgeMetricFilters['minigame']>
  >(initialFilters?.minigame ?? '');
  const [filterMinigameContext, setFilterMinigameContext] = useState<
    '' | NonNullable<BadgeMetricFilters['minigameContext']>
  >(initialFilters?.minigameContext ?? '');
  const [filterClanId, setFilterClanId] = useState(initialFilters?.clanId ?? '');
  const [filterTeamCount, setFilterTeamCount] = useState(
    initialFilters?.teamCount ? String(initialFilters.teamCount) : ''
  );
  const [filterBetOutcome, setFilterBetOutcome] = useState<
    '' | NonNullable<BadgeMetricFilters['betOutcome']>
  >(initialFilters?.betOutcome ?? '');
  const [showFilters, setShowFilters] = useState(
    Boolean(initialFilters && Object.keys(initialFilters).length > 0)
  );

  const [rulePreview, setRulePreview] = useState<{
    loading: boolean;
    error: string;
    total: number;
    candidates: Array<{ userId: string; displayName: string; metricValue: number }>;
  }>({ loading: false, error: '', total: 0, candidates: [] });

  const me = useAuthStore((state) => state.user);

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const buildWindow = (): BadgeWindow =>
    windowKind === 'ALL_TIME'
      ? { kind: 'ALL_TIME' }
      : { kind: 'LAST_N', size: Math.max(1, Math.round(windowSize) || 1) };

  const buildFilters = (): BadgeMetricFilters | undefined => {
    const filters: BadgeMetricFilters = {};
    if (filterRole) filters.role = filterRole;
    if (filterMinigame) filters.minigame = filterMinigame;
    if (filterMinigameContext) filters.minigameContext = filterMinigameContext;
    if (filterClanId.trim()) filters.clanId = filterClanId.trim();
    const teamCount = parseOptionalInt(filterTeamCount);
    if (teamCount !== undefined) filters.teamCount = teamCount;
    if (filterBetOutcome) filters.betOutcome = filterBetOutcome;
    return Object.keys(filters).length > 0 ? filters : undefined;
  };

  const buildRule = (): BadgeRule => {
    const sample = parseOptionalInt(minSample);
    const filters = buildFilters();
    if (ruleType === 'TOP_METRIC') {
      return {
        type: 'TOP_METRIC',
        metric,
        order,
        window: buildWindow(),
        ...(sample !== undefined ? { minSample: sample } : {}),
        excludeProvisional,
        includeManualMatches,
        ...(filters ? { filters } : {}),
      };
    }
    if (ruleType === 'THRESHOLD') {
      return {
        type: 'THRESHOLD',
        metric,
        comparator,
        value: Math.max(0, thresholdValue),
        window: buildWindow(),
        ...(sample !== undefined ? { minSample: sample } : {}),
        excludeProvisional,
        includeManualMatches,
        ...(filters ? { filters } : {}),
      };
    }
    if (ruleType === 'STREAK') {
      return {
        type: 'STREAK',
        result: streakResult,
        count: Math.max(1, Math.round(streakCount) || 1),
        window: buildWindow(),
        includeManualMatches,
      };
    }
    return {
      type: 'TOP1_COUNT',
      count: Math.max(1, Math.round(top1Count) || 1),
      window: buildWindow(),
      includeManualMatches,
    };
  };

  const ruleSignature = JSON.stringify({
    ruleType, metric, order, windowKind, windowSize, comparator, thresholdValue,
    streakResult, streakCount, top1Count, minSample, excludeProvisional, includeManualMatches,
    filterRole, filterMinigame, filterMinigameContext, filterClanId, filterTeamCount, filterBetOutcome,
    awardMode, tracking, grantLimit, tiePolicy, tieBreak,
  });

  useEffect(() => {
    if (awardMode === 'MANUAL') {
      setRulePreview({ loading: false, error: '', total: 0, candidates: [] });
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setRulePreview((state) => ({ ...state, loading: true, error: '' }));
      try {
        const res = await adminFetch(`${SERVER_URL}/api/admin/badges/preview-rule`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rule: buildRule(),
            awardMode,
            tracking,
            grantLimit: parseOptionalInt(grantLimit) ?? null,
            tiePolicy,
            tieBreak,
          }),
          signal: controller.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Không xem trước được ứng viên');
        setRulePreview({
          loading: false,
          error: '',
          total: Number(data.total) || 0,
          candidates: Array.isArray(data.candidates) ? data.candidates : [],
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setRulePreview({
          loading: false,
          error: err?.message || 'Không xem trước được ứng viên',
          total: 0,
          candidates: [],
        });
      }
    }, 600);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
    // buildRule đọc đúng bộ state đã gói trong ruleSignature.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruleSignature]);

  const handleIconTypeChange = (next: BadgeIconType) => {
    setIconType(next);
    if (next === 'GLYPH' && !BADGE_GLYPH_KEYS.includes(iconValue as BadgeGlyphKey)) {
      setIconValue('trophy');
    }
    if (next === 'EMOJI' && !Array.from(iconValue).length) setIconValue('🏆');
    if (next === 'IMAGE' && !iconValue.startsWith('/media/badges/')) setIconValue('');
  };

  const uploadIcon = async (file: File) => {
    setUploading(true);
    setError('');
    try {
      const res = await adminFetch(`${SERVER_URL}/api/admin/badges/icon`, {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không tải được ảnh huy hiệu');
      setIconType('IMAGE');
      setIconValue(data.url);
    } catch (err: any) {
      setError(err.message || 'Không tải được ảnh huy hiệu');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (!initial && !/^[A-Z0-9_]{3,40}$/.test(code.trim().toUpperCase())) {
      setError('Mã huy hiệu chỉ gồm A-Z, 0-9, _ và dài 3-40 ký tự');
      return;
    }
    if (name.trim().length < 2) {
      setError('Tên huy hiệu cần ít nhất 2 ký tự');
      return;
    }
    if (!iconValue.trim()) {
      setError('Hãy chọn icon cho huy hiệu');
      return;
    }
    const limit = parseOptionalInt(grantLimit);
    if (awardMode !== 'MANUAL' && ruleType === 'TOP_METRIC' && limit === undefined) {
      setError('Huy hiệu cao nhất/thấp nhất cần giới hạn số người nhận');
      return;
    }
    if (tracking === 'LIVE' && awardMode !== 'AUTO') {
      setError('Huy hiệu đương kim chỉ dùng chế độ trao tự động');
      return;
    }

    const payload: BadgeWritePayload = {
      name: name.trim(),
      description: description.trim(),
      iconType,
      iconValue: iconValue.trim(),
      color,
      rarity,
      awardMode,
      tracking,
      rule: awardMode === 'MANUAL' ? null : buildRule(),
      grantLimit: limit ?? null,
      tiePolicy,
      tieBreak,
      active,
      sortOrder: Math.max(0, Math.round(Number(sortOrder) || 0)),
    };

    setSaving(true);
    try {
      const res = await adminFetch(
        `${SERVER_URL}/api/admin/badges${initial ? `/${initial.id}` : ''}`,
        {
          method: initial ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            initial ? payload : { ...payload, code: code.trim().toUpperCase() },
          ),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không lưu được huy hiệu');
      notify.success(initial ? 'Đã cập nhật huy hiệu' : 'Đã tạo huy hiệu');
      onSaved(data.badge);
    } catch (err: any) {
      setError(err.message || 'Không lưu được huy hiệu');
    } finally {
      setSaving(false);
    }
  };

  const draftRule = awardMode === 'MANUAL' ? null : buildRule();
  const draftMilestone = milestoneFromRule(draftRule);

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={initial ? 'Sửa huy hiệu' : 'Tạo huy hiệu'}
        className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-5 py-4 backdrop-blur">
          <div>
            <h3 className="text-lg font-bold text-white">
              {initial ? `Sửa huy hiệu · ${initial.name}` : 'Tạo huy hiệu'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Thông tin, icon, điều kiện tự động và giới hạn số người nhận.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Mã huy hiệu</label>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                disabled={!!initial}
                placeholder="VD: WIN_STREAK_5"
                maxLength={40}
                className={`${inputClass} font-mono uppercase disabled:opacity-60`}
              />
            </div>
            <div>
              <label className={labelClass}>Tên hiển thị</label>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
                placeholder="VD: Chuỗi bất bại"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Mô tả</label>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={200}
              rows={2}
              placeholder="Điều kiện hoặc ý nghĩa của huy hiệu"
              className={`${inputClass} resize-none`}
            />
          </div>

          <div className={sectionClass}>
            <p className={labelClass}>Icon</p>
            <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-1">
              {(
                [
                  ['GLYPH', 'Glyph'],
                  ['EMOJI', 'Emoji'],
                  ['IMAGE', 'Ảnh'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => handleIconTypeChange(value)}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold ${
                    iconType === value
                      ? 'bg-brand-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {iconType === 'GLYPH' && (
              <div className="grid grid-cols-7 gap-1.5">
                {BADGE_GLYPH_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setIconValue(key)}
                    className={`flex h-9 items-center justify-center rounded-lg border ${
                      iconValue === key
                        ? 'border-brand-500 bg-brand-500/15'
                        : 'border-slate-800 bg-slate-950 hover:border-slate-600'
                    }`}
                    aria-label={`Glyph ${key}`}
                  >
                    <BadgeIcon iconType="GLYPH" iconValue={key} color={color} />
                  </button>
                ))}
              </div>
            )}

            {iconType === 'EMOJI' && (
              <div className="flex items-center gap-2">
                <input
                  value={iconValue}
                  onChange={(event) => setIconValue(event.target.value)}
                  maxLength={4}
                  className={`${inputClass} w-24 text-center text-lg`}
                  placeholder="🏆"
                />
                <span className="text-xs text-slate-500">Tối đa 1 emoji</span>
              </div>
            )}

            {iconType === 'IMAGE' && (
              <div className="flex items-center gap-3">
                <span
                  className="flex h-12 w-12 items-center justify-center rounded-xl border bg-slate-950"
                  style={{ borderColor: `${color}55` }}
                >
                  {iconValue ? (
                    <BadgeIcon
                      iconType="IMAGE"
                      iconValue={iconValue}
                      color={color}
                      className="h-8 w-8"
                    />
                  ) : (
                    <ImagePlus className="h-5 w-5 text-slate-500" />
                  )}
                </span>
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                  >
                    {uploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="h-3.5 w-3.5" />
                    )}
                    Tải ảnh lên
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadIcon(file);
                      event.target.value = '';
                    }}
                  />
                  <p className="text-[10px] text-slate-500">PNG/JPEG/WebP, tối đa 1 MB</p>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <label className="text-[11px] font-bold text-slate-400">Màu:</label>
              <input
                type="color"
                value={color}
                onChange={(event) => setColor(event.target.value)}
                className="h-8 w-12 cursor-pointer rounded border border-slate-700 bg-slate-950"
              />
              <span className="font-mono text-xs text-slate-400">{color}</span>
              <span className="ml-auto max-w-[55%] text-right text-[10px] leading-tight text-slate-500">
                {iconType === 'IMAGE' && iconValue.startsWith('/media/badges/')
                  ? 'Ảnh SVG dựng sẵn giữ màu gốc; đổi màu chỉ ảnh hưởng viền chip'
                  : 'Xem trước chi tiết ở khối bên dưới'}
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className={labelClass}>Độ hiếm</label>
              <select
                value={rarity}
                onChange={(event) => setRarity(event.target.value as BadgeRarity)}
                className={inputClass}
              >
                {Object.entries(BADGE_RARITY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Thứ tự hiển thị</label>
              <input
                type="number"
                min={0}
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
                className={inputClass}
              />
            </div>
            <label className="flex items-end gap-2 pb-2 text-xs font-bold text-slate-300">
              <input
                type="checkbox"
                checked={active}
                onChange={(event) => setActive(event.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-950"
              />
              Đang bật
            </label>
          </div>

          <div className={sectionClass}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Cách hiển thị</label>
                <select
                  value={tracking}
                  onChange={(event) => {
                    const next = event.target.value as BadgeTracking;
                    setTracking(next);
                    if (next === 'LIVE') setAwardMode('AUTO');
                  }}
                  className={inputClass}
                >
                  {Object.entries(BADGE_TRACKING_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] text-slate-500">
                  Đương kim: tự đổi người giữ theo dữ liệu hiện tại.
                </p>
              </div>
              <div>
                <label className={labelClass}>Cách trao</label>
                <select
                  value={awardMode}
                  onChange={(event) => {
                    const next = event.target.value as BadgeAwardMode;
                    setAwardMode(next);
                    if (next !== 'AUTO') setTracking('PERMANENT');
                  }}
                  className={inputClass}
                >
                  <option value="AUTO">Tự động</option>
                  <option value="MANUAL">Trao tay</option>
                  <option value="BOTH">Tự động + trao tay</option>
                </select>
              </div>
            </div>

            {awardMode !== 'MANUAL' && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Loại điều kiện</label>
                    <select
                      value={ruleType}
                      onChange={(event) => setRuleType(event.target.value as BadgeRule['type'])}
                      className={inputClass}
                    >
                      <option value="TOP_METRIC">Cao nhất / thấp nhất</option>
                      <option value="THRESHOLD">Đạt ngưỡng</option>
                      <option value="STREAK">Chuỗi kết quả</option>
                      <option value="TOP1_COUNT">Số lần đứng nhất</option>
                    </select>
                  </div>
                  {(ruleType === 'TOP_METRIC' || ruleType === 'THRESHOLD') && (
                    <div>
                      <label className={labelClass}>Chỉ số</label>
                      <select
                        value={metric}
                        onChange={(event) => {
                          const next = event.target.value as BadgeMetric;
                          setMetric(next);
                          if (next === 'avgPoints' || next === 'mmr') setOrder('ASC');
                          else setOrder('DESC');
                        }}
                        className={inputClass}
                      >
                        {Object.entries(BADGE_METRIC_LABELS).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {ruleType === 'TOP_METRIC' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>Lấy giá trị</label>
                      <select
                        value={order}
                        onChange={(event) => setOrder(event.target.value as 'ASC' | 'DESC')}
                        className={inputClass}
                      >
                        <option value="DESC">Cao nhất</option>
                        <option value="ASC">Thấp nhất</option>
                      </select>
                    </div>
                  </div>
                )}

                {ruleType === 'THRESHOLD' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>So sánh</label>
                      <select
                        value={comparator}
                        onChange={(event) =>
                          setComparator(event.target.value as 'GTE' | 'LTE' | 'EQ')
                        }
                        className={inputClass}
                      >
                        <option value="GTE">≥</option>
                        <option value="LTE">≤</option>
                        <option value="EQ">=</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Ngưỡng</label>
                      <input
                        type="number"
                        min={0}
                        value={thresholdValue}
                        onChange={(event) => setThresholdValue(Number(event.target.value))}
                        className={inputClass}
                      />
                    </div>
                  </div>
                )}

                {ruleType === 'STREAK' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>Loại chuỗi</label>
                      <select
                        value={streakResult}
                        onChange={(event) =>
                          setStreakResult(event.target.value as 'WIN' | 'LOSS' | 'DRAW')
                        }
                        className={inputClass}
                      >
                        <option value="WIN">Thắng</option>
                        <option value="LOSS">Thua</option>
                        <option value="DRAW">Hòa</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Số trận liên tiếp</label>
                      <input
                        type="number"
                        min={1}
                        value={streakCount}
                        onChange={(event) => setStreakCount(Number(event.target.value))}
                        className={inputClass}
                      />
                    </div>
                  </div>
                )}

                {ruleType === 'TOP1_COUNT' && (
                  <div>
                    <label className={labelClass}>Số lần đứng nhất tối thiểu</label>
                    <input
                      type="number"
                      min={1}
                      value={top1Count}
                      onChange={(event) => setTop1Count(Number(event.target.value))}
                      className={inputClass}
                    />
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className={labelClass}>Cửa sổ</label>
                    <select
                      value={windowKind}
                      onChange={(event) =>
                        setWindowKind(event.target.value as 'ALL_TIME' | 'LAST_N')
                      }
                      className={inputClass}
                    >
                      <option value="ALL_TIME">Toàn thời gian</option>
                      <option value="LAST_N">N trận gần nhất</option>
                    </select>
                  </div>
                  {windowKind === 'LAST_N' && (
                    <div>
                      <label className={labelClass}>Số trận (N)</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={windowSize}
                        onChange={(event) => setWindowSize(Number(event.target.value))}
                        className={inputClass}
                      />
                    </div>
                  )}
                  {(ruleType === 'TOP_METRIC' || ruleType === 'THRESHOLD') && (
                    <div>
                      <label className={labelClass}>Mẫu tối thiểu</label>
                      <input
                        type="number"
                        min={0}
                        value={minSample}
                        onChange={(event) => setMinSample(event.target.value)}
                        placeholder="Không bắt buộc"
                        className={inputClass}
                      />
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-900/40">
                  <button
                    type="button"
                    onClick={() => setShowFilters((value) => !value)}
                    className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-bold text-slate-300"
                  >
                    <span>
                      Bộ lọc chiều
                      {buildFilters() && (
                        <span className="ml-1.5 text-brand-400">
                          ({Object.keys(buildFilters()!).length} điều kiện)
                        </span>
                      )}
                    </span>
                    {showFilters ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  {showFilters && (
                    <div className="grid gap-3 px-3 pb-3 sm:grid-cols-3">
                      <div>
                        <label className={labelClass}>Vai trò</label>
                        <select
                          value={filterRole}
                          onChange={(event) =>
                            setFilterRole(
                              event.target.value as '' | NonNullable<BadgeMetricFilters['role']>
                            )
                          }
                          className={inputClass}
                        >
                          <option value="">Không lọc</option>
                          <option value="CAPTAIN">Đội trưởng</option>
                          <option value="MEMBER">Không làm đội trưởng</option>
                          <option value="HOST">Chủ phòng</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Số đội</label>
                        <select
                          value={filterTeamCount}
                          onChange={(event) => setFilterTeamCount(event.target.value)}
                          className={inputClass}
                        >
                          <option value="">Không lọc</option>
                          <option value="2">2 đội</option>
                          <option value="3">3 đội</option>
                          <option value="4">4 đội</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Trò minigame</label>
                        <select
                          value={filterMinigame}
                          onChange={(event) =>
                            setFilterMinigame(
                              event.target.value as
                                | ''
                                | NonNullable<BadgeMetricFilters['minigame']>
                            )
                          }
                          className={inputClass}
                        >
                          <option value="">Không lọc</option>
                          {MINIGAME_DEFINITIONS.map((definition) => (
                            <option key={definition.id} value={definition.id}>
                              {definition.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Bối cảnh minigame</label>
                        <select
                          value={filterMinigameContext}
                          onChange={(event) =>
                            setFilterMinigameContext(
                              event.target.value as
                                | ''
                                | NonNullable<BadgeMetricFilters['minigameContext']>
                            )
                          }
                          className={inputClass}
                        >
                          <option value="">Không lọc</option>
                          <option value="FIRST_PICK">Phiên đầu draft</option>
                          <option value="PICK">Phiên pick đội viên</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Tộc/hệ (mã)</label>
                        <input
                          value={filterClanId}
                          onChange={(event) => setFilterClanId(event.target.value)}
                          placeholder="VD: warlock"
                          maxLength={80}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Kết quả kèo</label>
                        <select
                          value={filterBetOutcome}
                          onChange={(event) =>
                            setFilterBetOutcome(
                              event.target.value as
                                | ''
                                | NonNullable<BadgeMetricFilters['betOutcome']>
                            )
                          }
                          className={inputClass}
                        >
                          <option value="">Không lọc</option>
                          <option value="WIN">Kèo thắng</option>
                          <option value="LOSS">Kèo thua</option>
                          <option value="DRAW">Kèo hòa</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                  {(ruleType === 'TOP_METRIC' || ruleType === 'THRESHOLD') && (
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={excludeProvisional}
                        onChange={(event) => setExcludeProvisional(event.target.checked)}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-950"
                      />
                      Loại người chưa đủ mẫu
                    </label>
                  )}
                  {ruleType !== 'TOP1_COUNT' && (
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={includeManualMatches}
                        onChange={(event) => setIncludeManualMatches(event.target.checked)}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-950"
                      />
                      Tính cả trận nhập tay
                    </label>
                  )}
                </div>
              </>
            )}
          </div>

          <div className={sectionClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Xem trước huy hiệu
              </p>
              <span className="text-[10px] text-slate-500">
                {describeBadgeRule(draftRule)}
              </span>
            </div>

            <div className="flex flex-wrap items-end gap-5">
              {[14, 18, 20, 32].map((size) => (
                <div key={size} className="flex flex-col items-center gap-1">
                  <BadgePreview
                    variant="bare"
                    size={size}
                    name={name}
                    iconType={iconType}
                    iconValue={iconValue}
                    color={color}
                    rarity={rarity}
                  />
                  <span className="text-[9px] text-slate-500">{size}px</span>
                </div>
              ))}
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <BadgePreview
                  name={name || 'Tên huy hiệu'}
                  iconType={iconType}
                  iconValue={iconValue}
                  color={color}
                  rarity={rarity}
                  milestone={draftMilestone}
                />
                <BadgePreview
                  variant="chip-label"
                  name={name || 'Tên huy hiệu'}
                  iconType={iconType}
                  iconValue={iconValue}
                  color={color}
                  rarity={rarity}
                  milestone={draftMilestone}
                />
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <BadgePreview
                variant="collection"
                name={name}
                description={description}
                iconType={iconType}
                iconValue={iconValue}
                color={color}
                rarity={rarity}
                milestone={draftMilestone}
              />
              <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950/60 p-3">
                <IdentityPreview
                  displayName={me?.displayName || 'Người chơi'}
                  avatarUrl={me?.avatarUrl}
                  cosmetics={me?.cosmetics}
                  size="sm"
                  className="min-w-0 flex-1"
                />
                <span className="flex shrink-0 items-center gap-1">
                  <BadgePreview
                    name={name || 'Tên huy hiệu'}
                    iconType={iconType}
                    iconValue={iconValue}
                    color={color}
                    rarity={rarity}
                    milestone={draftMilestone}
                  />
                  <span className="rounded-full border border-slate-600/60 bg-slate-800/60 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                    +2
                  </span>
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-xs text-slate-300">
              {awardMode === 'MANUAL' ? (
                'Huy hiệu trao tay: không có ứng viên tự động.'
              ) : rulePreview.loading ? (
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <Loader2 className="h-3 w-3 animate-spin" /> Đang tính ứng viên…
                </span>
              ) : rulePreview.error ? (
                <span className="text-rose-300">{rulePreview.error}</span>
              ) : (
                <>
                  <span className="font-bold text-white">{rulePreview.total} người</span> sẽ
                  nhận
                  {rulePreview.candidates.length > 0 && (
                    <span className="text-slate-400">
                      {' '}
                      ·{' '}
                      {rulePreview.candidates
                        .slice(0, 5)
                        .map((candidate) => candidate.displayName)
                        .join(', ')}
                      {rulePreview.total > 5 ? '…' : ''}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          <div className={sectionClass}>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className={labelClass}>Số người nhận tối đa</label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={grantLimit}
                  onChange={(event) => setGrantLimit(event.target.value)}
                  placeholder="Không giới hạn"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Khi đồng hạng</label>
                <select
                  value={tiePolicy}
                  onChange={(event) => setTiePolicy(event.target.value as BadgeTiePolicy)}
                  className={inputClass}
                >
                  <option value="ALL_TIED">Lấy tất cả người đồng hạng</option>
                  <option value="CUT_AT_N">Cắt đúng số lượng</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>Ưu tiên khi cắt</label>
                <select
                  value={tieBreak}
                  onChange={(event) => setTieBreak(event.target.value as BadgeTieBreak)}
                  className={inputClass}
                >
                  <option value="DISPLAY_NAME">Tên hiển thị</option>
                  <option value="USER_ID">Mã người dùng</option>
                </select>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Để trống = không giới hạn. Huy hiệu đã trao không tự thu hồi khi đổi giới hạn.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-emerald-400 px-4 py-2 text-xs font-black text-slate-950 hover:from-brand-600 hover:to-emerald-500 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              {initial ? 'Lưu thay đổi' : 'Tạo huy hiệu'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
