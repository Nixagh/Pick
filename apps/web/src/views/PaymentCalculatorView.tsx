import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toBlob } from 'html-to-image';
import {
  Calculator,
  Check,
  ChevronDown,
  Coins,
  Copy,
  Download,
  GripVertical,
  Image as ImageIcon,
  ImagePlus,
  Info,
  Link2,
  Loader2,
  Maximize2,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Share2,
  Trash2,
  TriangleAlert,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BET_SHORTFALL_LABELS,
  CalcStep,
  EXCEPTION_DIRECTIONS,
  EXCEPTION_DIRECTION_LABELS,
  EXCEPTION_MODE_LABELS,
  EXCEPTION_SUGGEST_PERCENT,
  ExceptionDirection,
  PaymentExceptionInput,
  PaymentOutsiderSuggestion,
  PaymentSheetPayload,
  ResolvedTeamFormat,
  SHEET_EXCEPTION_LIMIT,
  betUnitFromPercent,
  betUnitPercentOf,
  collectPaymentOutsiders,
  describeBetRules,
  exceptionAmountOf,
  foldSheetName as foldText,
  normalizePaymentRulesByFormat,
  paymentOrderFromPlan,
  paymentSheetToBreakdown,
  paymentSheetToText,
  percentFromPotAmount,
  potChangeOf,
  resolveCalcPlan,
  resolveSeriesFormat,
  sanitizePaymentSheetPayload,
  settlementFromSeries,
  validateRankShares,
} from '@banpick/shared';
import { notify } from '../store/useToastStore';
import { useAuthStore } from '../store/useAuthStore';
import { useConfirmStore } from '../store/useConfirmStore';
import { SheetsLibrary } from '../components/SheetsLibrary';
import { CalcStepChips } from '../components/CalcStepChips';
import { QrCropEditor } from '../components/payment/QrCropEditor';
import { QrZoomViewer } from '../components/payment/QrZoomViewer';
import { padImage, padImageBlob } from '../lib/qrImage';
import { copyImageBlob, copyText as copyPlainText } from '../lib/browser';
import { useCachedQuery } from '../hooks/useCachedQuery';
import { authFetch, readApiError } from '../lib/authApi';
import { useSeasons } from '../lib/seasonApi';
import { playSfx } from '../lib/sfx';
import { CACHE_TTL } from '../lib/queryKeys';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

const money = (value: number): string => Math.round(value).toLocaleString('vi-VN');

const BETTOR_OUTCOME_LABELS: Record<string, string> = {
  WIN: 'thắng kèo',
  LOSS: 'thua kèo',
  DRAW: 'hòa kèo',
  NONE: 'chưa có kèo',
};

interface SheetStub {
  shareCode: string;
  title: string;
  payload: PaymentSheetPayload;
  updatedAt: number;
  expiresAt: number | null;
}

interface HistoryListItem {
  id: string;
  code: string;
  finishedAt: number;
  teams: { id: string; name: string }[];
}

/** Dựng bảng chia tiền từ một trận đã chốt: hạng trận, kết quả kèo và thành viên lấy từ snapshot. */
const buildSheetFromRoom = (
  room: any
): { payload: PaymentSheetPayload; betRulesText: string; members: PaymentOutsiderSuggestion[] } => {
  const ranking = room?.matchSummary?.ranking;
  if (!ranking?.finalizedAt || !Array.isArray(ranking.teamResults)) {
    throw new Error('Trận này chưa chốt xếp hạng nên không có dữ liệu để tính');
  }
  const format = resolveSeriesFormat(room.config) as ResolvedTeamFormat | undefined;
  const teamViews = Object.values(room.teams || {}).map((team: any) => ({
    id: team.id,
    name: team.name,
    totalScore: team.totalScore ?? 0,
  }));
  const settlement = settlementFromSeries({ ranking, teams: teamViews, config: room.config });
  const membersByTeam = new Map<string, string[]>();
  for (const entry of ranking.playerResults || []) {
    const list = membersByTeam.get(entry.teamId) || [];
    list.push(entry.displayName);
    membersByTeam.set(entry.teamId, list);
  }

  const rules =
    ranking.paymentRules ??
    (format ? normalizePaymentRulesByFormat(room.config?.paymentRules)[format] : undefined);
  if (!rules) throw new Error('Trận này chưa có mẫu chia tiền — hãy điền % thủ công');

  const teamIndexById = new Map(settlement.teams.map((line, index) => [line.teamId, index]));
  const seenBettor = new Set<string>();
  const bettors: { displayName: string; teamIndex: number }[] = [];
  for (const bet of Array.isArray(room.bets) ? room.bets : []) {
    const teamIndex = teamIndexById.get(String(bet?.teamId ?? ''));
    const displayName = String(bet?.displayName ?? '').trim();
    const dedupeKey = String(bet?.userId || bet?.playerId || displayName);
    if (teamIndex === undefined || !displayName || seenBettor.has(dedupeKey)) continue;
    seenBettor.add(dedupeKey);
    bettors.push({ displayName, teamIndex });
  }

  return {
    members: (Array.isArray(room.allPlayers) ? room.allPlayers : [])
      .map((player: any) => ({
        displayName: String(player?.displayName ?? '').trim(),
        ...(player?.userId ? { userId: String(player.userId) } : {}),
      }))
      .filter((player: PaymentOutsiderSuggestion) => player.displayName),
    payload: sanitizePaymentSheetPayload({
      ...(format ? { format } : {}),
      roomCode: room.code,
      // Tổng tiền để trống: người tính tự nhập theo khoản cược thực tế của bàn.
      pot: 0,
      betUnit: 0,
      // Dải hạng ở đây đến từ đồng điểm thật của trận nên luôn gộp theo MERGE_SPLIT;
      // tiePolicy của kèo chỉ còn ảnh hưởng kết luận thắng/thua ở dòng betOutcome.
      tiePolicy: 'MERGE_SPLIT',
      rules,
      teams: settlement.teams.map((line) => ({
        teamName: line.teamName,
        // % theo hạng nộp áp dụng cho thành viên đội ⇒ dùng hạng chung cuộc, không dùng hạng kèo có chấp.
        rank: line.seriesRank,
        rankFrom: line.seriesRankFrom ?? line.seriesRank,
        rankTo: line.seriesRankTo ?? line.seriesRank,
        betOutcome: line.betOutcome,
        members: membersByTeam.get(line.teamId) || [],
      })),
      bettors,
    }),
    betRulesText: describeBetRules(settlement),
  };
};

const dateTime = (stamp: number): string =>
  new Date(stamp).toLocaleString('vi-VN', { hour12: false });

const QR_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * Trần ảnh gốc được mở trong trình cắt. Ảnh điện thoại chụp thường vài MB nên chỉ chặn ở mức
 * này; trần `SHEET_QR_LIMIT` của payload áp dụng cho ảnh vuông sau khi cắt lại.
 */
const QR_INTAKE_LIMIT = 4 * 1024 * 1024;

/** Đọc ảnh dán/chọn thành data URL; ảnh lạ định dạng hoặc quá nặng thì báo lỗi rõ ràng. */
const readQrFile = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    if (!QR_TYPES.includes(file.type)) {
      reject(new Error('Ảnh QR phải là PNG, JPG hoặc WEBP'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      if (!dataUrl.startsWith('data:image/')) {
        reject(new Error('Không đọc được ảnh QR'));
      } else if (dataUrl.length > QR_INTAKE_LIMIT) {
        reject(new Error(`Ảnh gốc vượt ${Math.round(QR_INTAKE_LIMIT / (1024 * 1024))}MB — nén nhỏ lại rồi dán lại`));
      } else {
        resolve(dataUrl);
      }
    };
    reader.onerror = () => reject(new Error('Không đọc được tệp ảnh'));
    reader.readAsDataURL(file);
  });

/** Tên người xem đã bỏ dấu để so với tên hiển thị trong bảng; trùng tên thì cả hai dòng cùng sáng. */
const viewerKeysOf = (user: { displayName?: string; username?: string } | null): Set<string> =>
  new Set(
    [user?.displayName, user?.username]
      .map((value) => foldText(String(value ?? '')))
      .filter((value) => value.length > 0)
  );

/** Dropdown chọn trận: mới nhất trước, tìm theo mã/tên đội/ngày, điều hướng bằng phím. */
const MatchDropdown: React.FC<{
  rooms: HistoryListItem[];
  listLoading: boolean;
  listError: string;
  onRetry: () => void;
  onPick: (roomId: string) => void;
  emptyText?: string;
}> = ({ rooms, listLoading, listError, onRetry, onPick, emptyText = 'Chưa có trận nào đã kết thúc' }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const sorted = useMemo(
    () => [...rooms].sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0)),
    [rooms]
  );
  const filtered = useMemo(() => {
    const needle = foldText(query.trim());
    if (!needle) return sorted;
    return sorted.filter((room) =>
      foldText([room.code, (room.teams || []).map((team) => team.name).join(' '), dateTime(room.finishedAt)].join(' ')).includes(needle)
    );
  }, [query, sorted]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    searchRef.current?.focus();
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  useEffect(() => setCursor(0), [query]);

  const pick = (room: HistoryListItem): void => {
    setOpen(false);
    setQuery('');
    onPick(room.code || room.id);
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        disabled={listLoading || (!listError && sorted.length === 0)}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-left text-xs font-semibold text-slate-200 hover:border-brand-500 disabled:opacity-50 cursor-pointer"
      >
        <span className="flex min-w-0 items-center gap-2">
          {listLoading && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand-400" />}
          <span className="truncate">
            {listLoading
              ? 'Đang tải danh sách trận đã kết thúc…'
              : listError
                ? listError
                : sorted.length
                  ? `${sorted.length} trận đã kết thúc — chọn để nạp bảng`
                  : emptyText}
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {listError && sorted.length === 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-rose-300">
          <span>{listError}</span>
          <button type="button" onClick={onRetry} className={EXPORT_BTN_CLASS}>
            <RefreshCw className="h-3.5 w-3.5" /> Thử lại
          </button>
        </div>
      )}

      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-xl border border-slate-700 bg-slate-950 shadow-xl shadow-black/40">
          <div className="flex items-center gap-2 border-b border-slate-800 px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setOpen(false);
                else if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setCursor((prev) => Math.min(prev + 1, Math.max(0, filtered.length - 1)));
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setCursor((prev) => Math.max(0, prev - 1));
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  const room = filtered[cursor];
                  if (room) pick(room);
                }
              }}
              placeholder="Tìm theo mã trận, tên đội hoặc ngày…"
              className="w-full bg-transparent text-xs text-white placeholder-slate-600 focus:outline-none"
            />
          </div>
          <ul className="max-h-72 overflow-y-auto py-1">
            {listLoading && (
              <li className="flex items-center gap-2 px-3 py-3 text-[11px] text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-400" /> Đang tải…
              </li>
            )}
            {filtered.map((room, index) => (
              <li key={room.id}>
                <button
                  type="button"
                  ref={index === cursor ? (node) => node?.scrollIntoView({ block: 'nearest' }) : undefined}
                  onClick={() => pick(room)}
                  onMouseEnter={() => setCursor(index)}
                  className={`flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-[11px] cursor-pointer ${
                    index === cursor ? 'bg-slate-800' : ''
                  }`}
                >
                  <span className="shrink-0 font-mono font-bold text-amber-300">{room.code}</span>
                  <span className="shrink-0 text-slate-500">{dateTime(room.finishedAt)}</span>
                  <span className="truncate text-slate-400">
                    {(room.teams || []).map((team) => team.name).join(' · ')}
                  </span>
                </button>
              </li>
            ))}
            {!listLoading && filtered.length === 0 && (
              <li className="px-3 py-3 text-[11px] text-slate-500">
                {listError || `Không có trận khớp “${query}”.`}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
};

/** Hàng của chính người xem: nền brand mờ + vạch trái. Màu khai tường minh vì Tailwind chỉ định nghĩa brand-50/500. */
const ME_ROW_CLASS = 'bg-brand-500/10 shadow-[inset_3px_0_0_0_rgba(34,197,94,0.75)]';
const ME_BADGE_CLASS = 'rounded bg-brand-500/20 px-1 text-[10px] font-bold text-brand-50';

interface SheetSection {
  id: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}

/** Dòng chọn khối đang đọc: cố định 110px để luôn lớn hơn `scroll-mt-24` (96px). */
const RAIL_LINE = 110;

/**
 * Dải chip cuộn nổi bên trái. Portal ra `document.body` nên trang không nhận thêm
 * padding: layout đứng nguyên so với lúc chưa có dải.
 */
const SheetSectionRail: React.FC<{ sections: SheetSection[] }> = ({ sections }) => {
  const [active, setActive] = useState('');
  const ids = sections.map((section) => section.id);
  const idKey = ids.join('|');

  useEffect(() => {
    const list = idKey.split('|');
    const pick = () => {
      let current = list[0];
      for (const id of list) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= RAIL_LINE) current = id;
      }
      // Khối cuối không bao giờ chạm tới dòng dò vì trang hết chỗ cuộn → chốt theo đáy trang.
      const last = [...list].reverse().find((id) => document.getElementById(id));
      if (last && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        current = last;
      }
      setActive((prev) => (prev === current ? prev : current));
    };
    pick();
    // Đổi kích thước khối (thêm dòng ngoại lệ, nạp QR) không sinh ra scroll event.
    const observer = new IntersectionObserver(pick, {
      rootMargin: `-${RAIL_LINE}px 0px -${RAIL_LINE}px 0px`,
    });
    for (const id of list) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    let queued = false;
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        pick();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [idKey]);

  if (sections.length < 3) return null;

  return createPortal(
    <nav
      aria-label="Cuộn nhanh tới các phần"
      className="fixed left-3 top-1/2 z-40 hidden -translate-y-1/2 xl:block"
    >
      <div className="flex flex-col gap-1 rounded-xl border border-slate-800 bg-slate-900/85 p-1.5 shadow-xl backdrop-blur-md">
        {sections.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            title={label}
            onClick={() => {
              document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              setActive(id);
            }}
            className={`flex select-none items-center gap-2 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              active === id
                ? 'border-brand-500/50 bg-brand-500/10 text-brand-200'
                : 'border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            {/* 1440px là mức hẹp nhất mà dải có nhãn vẫn còn khe hở với cột nội dung. */}
            <span className="hidden whitespace-nowrap min-[1440px]:inline">{label}</span>
          </button>
        ))}
      </div>
    </nav>,
    document.body
  );
};

interface UserSuggestItem {
  userId: string;
  displayName: string;
}

const fetchUserSuggest = async (query: string): Promise<UserSuggestItem[]> => {
  const res = await authFetch(`/api/users/suggest?q=${encodeURIComponent(query)}`);
  if (!res.ok) throw new Error(await readApiError(res, 'Không tìm được người dùng'));
  const data = await res.json().catch(() => ({}));
  return Array.isArray(data.users) ? data.users : [];
};

/** Ô số có đơn vị: ô vừa gõ thì sáng, ô suy ra từ ô kia thì mờ. */
const UnitCell: React.FC<{
  unit: string;
  title: string;
  value: number;
  width: string;
  step: number;
  active: boolean;
  disabled?: boolean;
  onChange: (value: number) => void;
}> = ({ unit, title, value, width, step, active, disabled, onChange }) => (
  <label
    title={title}
    className={`flex items-center gap-1 rounded-lg border bg-slate-950 pl-2 transition-colors ${
      active ? 'border-brand-500/60' : 'border-slate-700'
    } ${disabled ? 'opacity-45' : 'focus-within:border-brand-500'}`}
  >
    <span className="text-[10px] font-semibold text-slate-500">{unit}</span>
    <input
      type="number"
      min={0}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(Math.max(0, Number(event.target.value) || 0))}
      className={`${width} no-spin min-w-0 bg-transparent py-1.5 pr-2 text-right text-[11px] font-bold text-white focus:outline-none`}
    />
  </label>
);

/**
 * Ô tên ngoại lệ kèm gợi ý tài khoản hệ thống. Chọn từ danh sách gắn thêm userId để server
 * nhận đúng người khi xem link; gõ tay thì dòng chỉ khớp theo tên hiển thị.
 */
const ExceptionNameInput: React.FC<{
  value: string;
  linked: boolean;
  onInput: (name: string) => void;
  onPick: (item: UserSuggestItem) => void;
}> = ({ value, linked, onInput, onPick }) => {
  const [items, setItems] = useState<UserSuggestItem[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // Số thứ tự lượt tìm: kết quả cũ quay về sau bị bỏ để danh sách không nhảy ngược.
  const seq = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const focusedRef = useRef(false);
  // Người dùng đã đóng rồi (chọn xong, bấm ra ngoài) thì kết quả về sau không được mở lại.
  const dismissedRef = useRef(false);

  useEffect(() => {
    const query = value.trim();
    if (query.length < 2) {
      seq.current += 1;
      setItems([]);
      setOpen(false);
      return;
    }
    const token = ++seq.current;
    const timer = window.setTimeout(() => {
      fetchUserSuggest(query)
        .then((list) => {
          if (seq.current !== token) return;
          setItems(list);
          setActive(0);
          // Chọn xong là value đổi nên effect chạy lại: mở tiếp khi ô còn focus và chưa bị đóng.
          setOpen(list.length > 0 && focusedRef.current && !dismissedRef.current);
        })
        .catch(() => {
          if (seq.current === token) setItems([]);
        });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    // Bấm ra ngoài thường không làm mất focus (nút tắt, vùng chữ), nên phải dò pointerdown.
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      dismissedRef.current = true;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const pick = (item: UserSuggestItem): void => {
    onPick(item);
    dismissedRef.current = true;
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <div
        title={
          linked
            ? 'Đã gắn tài khoản — người này mở link sẽ thấy đúng dòng của mình'
            : 'Tên gõ tay, hệ thống chỉ khớp theo tên hiển thị'
        }
        className={`flex items-center gap-1 rounded-lg border bg-slate-950 pl-2 focus-within:border-brand-500 ${
          linked ? 'border-emerald-500/45' : 'border-slate-700'
        }`}
      >
        {linked && <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
        <input
          value={value}
          onChange={(event) => {
            // Gõ lại là người dùng muốn tìm tiếp nên bỏ trạng thái đã đóng.
            dismissedRef.current = false;
            onInput(event.target.value);
          }}
          onFocus={() => {
            focusedRef.current = true;
            dismissedRef.current = false;
            if (items.length > 0) setOpen(true);
          }}
          onBlur={() => {
            focusedRef.current = false;
            // trễ nhẹ để blur trước khi bấm kịp đóng trước mousedown của một số trình duyệt.
            window.setTimeout(() => setOpen(false), 120);
          }}
          onKeyDown={(event) => {
            if (!open || items.length === 0) return;
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActive((index) => (index + 1) % items.length);
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActive((index) => (index - 1 + items.length) % items.length);
            } else if (event.key === 'Enter') {
              event.preventDefault();
              pick(items[active]);
            } else if (event.key === 'Escape') {
              dismissedRef.current = true;
              setOpen(false);
            }
          }}
          placeholder="Tên người ngoài cuộc"
          maxLength={40}
          autoComplete="off"
          className="w-36 min-w-0 bg-transparent py-1.5 text-[11px] text-white placeholder-slate-600 focus:outline-none"
        />
      </div>
      {open && items.length > 0 && (
        <ul className="absolute left-0 top-full z-30 mt-1 max-h-44 w-56 overflow-auto rounded-xl border border-slate-700 bg-slate-900 py-1 shadow-2xl">
          {items.map((item, index) => (
            <li key={item.userId}>
              <button
                type="button"
                // preventDefault giữ focus cho ô tên, nếu không onBlur đóng danh sách trước khi kịp bấm.
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(item);
                }}
                onMouseEnter={() => setActive(index)}
                className={`flex w-full cursor-pointer items-center gap-1.5 px-2.5 py-1.5 text-left text-[11px] ${
                  index === active ? 'bg-brand-500/20 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <UserCheck className="h-3 w-3 shrink-0 text-emerald-400" />
                <span className="truncate">{item.displayName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** Khối ngoại lệ: mỗi dòng là một người ngoài cuộc nộp thêm hoặc nhận ra, nhập % hoặc tiền đều được. */
const ExceptionsEditor: React.FC<{
  rows: PaymentExceptionInput[];
  pot: number;
  suggestions: PaymentOutsiderSuggestion[];
  onChange: (rows: PaymentExceptionInput[]) => void;
}> = ({ rows, pot, suggestions, onChange }) => {
  const patchRow = (index: number, patch: Partial<PaymentExceptionInput>): void =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const usedNames = new Set(rows.map((row) => foldText(row.displayName)).filter(Boolean));
  const pending = suggestions.filter((item) => !usedNames.has(foldText(item.displayName)));

  /** Bấm chip là thêm dòng thật, % và hướng sửa/xóa y như dòng nhập tay. */
  const addSuggestion = (item: PaymentOutsiderSuggestion): void => {
    if (rows.length >= SHEET_EXCEPTION_LIMIT) return;
    onChange([
      ...rows,
      {
        displayName: item.displayName,
        ...(item.userId ? { userId: item.userId } : {}),
        mode: 'PERCENT',
        value: EXCEPTION_SUGGEST_PERCENT,
        direction: 'IN',
      },
    ]);
  };

  return (
    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Ngoại lệ · người ngoài cuộc
        </p>
        <button
          type="button"
          disabled={rows.length >= SHEET_EXCEPTION_LIMIT}
          onClick={() =>
            onChange([...rows, { displayName: '', mode: 'AMOUNT', value: 0, direction: 'IN' }])
          }
          className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Thêm dòng
        </button>
      </div>

      {pending.length > 0 && (
        <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-2">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Gợi ý · {pending.length} người không có mặt trong phòng
          </p>
          <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
            {pending.map((item) => (
              <button
                key={item.userId || item.displayName}
                type="button"
                onClick={() => addSuggestion(item)}
                disabled={rows.length >= SHEET_EXCEPTION_LIMIT}
                title={`Thêm dòng cho ${item.displayName} · có tài khoản trong hệ thống nhưng không đứng trong phòng trận này · nộp ${EXCEPTION_SUGGEST_PERCENT}% tổng tiền — đổi hướng, sửa % hoặc xóa như dòng thường`}
                className="flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-slate-300 hover:border-brand-500/60 hover:text-brand-200 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                {item.displayName}
                <span className="font-mono text-slate-500">{EXCEPTION_SUGGEST_PERCENT}%</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {rows.length === 0 && (
        <p className="text-[11px] text-slate-500">
          Chưa có dòng nào. Thêm nếu có người nộp hộ, nhận bù hoặc trừ bớt ngoài kèo — gõ tên để chọn tài khoản có sẵn.
        </p>
      )}

      {rows.map((row, index) => (
        <div key={`exception-${index}`} className="flex flex-wrap items-center gap-1.5">
          <ExceptionNameInput
            value={row.displayName}
            linked={!!row.userId}
            // Gõ lại là bỏ gắn kết: id chỉ đi kèm khi chọn đúng người từ danh sách.
            onInput={(name) => patchRow(index, { displayName: name, userId: undefined })}
            onPick={(item) => patchRow(index, { displayName: item.displayName, userId: item.userId })}
          />
          <UnitCell
            unit="%"
            title="Tỷ lệ % của tổng tiền T"
            value={row.mode === 'PERCENT' ? row.value : percentFromPotAmount(pot, row.value)}
            width="w-14"
            step={0.01}
            active={row.mode === 'PERCENT'}
            disabled={pot <= 0}
            onChange={(value) =>
              patchRow(index, { mode: 'PERCENT', value: Math.min(100, Math.round(value * 100) / 100) })
            }
          />
          <UnitCell
            unit="₫"
            title="Số tiền thật; ô % suy ra từ tổng tiền T"
            value={exceptionAmountOf(row, pot)}
            width="w-24"
            step={1000}
            active={row.mode === 'AMOUNT'}
            onChange={(value) => patchRow(index, { mode: 'AMOUNT', value: Math.round(value) })}
          />
          <select
            value={row.direction}
            onChange={(event) => patchRow(index, { direction: event.target.value as ExceptionDirection })}
            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold focus:outline-none ${
              row.direction === 'IN'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            {EXCEPTION_DIRECTIONS.map((direction) => (
              <option key={direction} value={direction}>
                {EXCEPTION_DIRECTION_LABELS[direction]}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
            className="ml-auto rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-400 hover:text-rose-300 cursor-pointer"
            title="Xóa dòng ngoại lệ"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      {pot <= 0 && rows.some((row) => row.mode === 'PERCENT') && (
        <p className="text-[11px] text-amber-300/90">
          Chưa nhập tổng tiền T nên ô % chưa ra tiền — nhập T hoặc dùng ô ₫.
        </p>
      )}
      {rows.length >= SHEET_EXCEPTION_LIMIT && (
        <p className="text-[11px] text-amber-300/90">Đã trần {SHEET_EXCEPTION_LIMIT} dòng ngoại lệ.</p>
      )}
    </div>
  );
};

/** Ô QR: dán (Ctrl+V), kéo thả tệp hoặc bấm chọn ảnh → mở trình cắt vuông, xem lại bằng cách phóng to. */
const QrUploader: React.FC<{ qr?: string; hint: string; onChange: (qr?: string) => void }> = ({
  qr,
  hint,
  onChange,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [editingSrc, setEditingSrc] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);

  /** Ảnh vừa chọn chưa phải ảnh cuối: đưa vào trình cắt để người soạn lấy đúng vùng mã. */
  const ingest = (file: File | undefined | null): void => {
    if (!file) return;
    readQrFile(file)
      .then(setEditingSrc)
      .catch((err: Error) => notify.error(err.message));
  };

  return (
    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/40 p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Ảnh QR chuyển khoản</p>
      <div
        tabIndex={0}
        onPaste={(event) => ingest(event.clipboardData.files[0])}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          ingest(event.dataTransfer.files[0]);
        }}
        className={`flex min-h-24 flex-1 flex-col items-center justify-center gap-1 rounded-lg border border-dashed p-3 text-center text-[11px] focus:outline-none focus-visible:ring-1 focus-visible:ring-brand-400 ${
          dragging ? 'border-brand-500 bg-brand-500/5' : 'border-slate-700'
        }`}
      >
        <ImagePlus className="h-5 w-5 text-slate-600" />
        <p className="text-slate-400">
          Bấm vào đây rồi dán (Ctrl+V), hoặc kéo ảnh PNG/JPG/WEBP vào — ảnh sẽ mở ra trình cắt vuông.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-semibold text-slate-200 hover:text-white cursor-pointer"
          >
            Chọn tệp ảnh
          </button>
          {qr && (
            <button
              type="button"
              onClick={() => onChange(undefined)}
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-semibold text-rose-300 hover:text-rose-200 cursor-pointer"
            >
              Bỏ ảnh
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept={QR_TYPES.join(',')}
          className="hidden"
          onChange={(event) => {
            ingest(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </div>
      {qr ? (
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => setPreviewing(true)}
            title="Phóng to ảnh QR"
            className="shrink-0 cursor-zoom-in rounded-lg border border-slate-700 bg-white p-1 transition-colors hover:border-brand-500"
          >
            <img
              src={qr}
              alt="Mã QR chuyển khoản"
              className="h-28 w-28 rounded object-contain"
            />
          </button>
          <div className="min-w-0 space-y-1.5">
            <p className="text-[11px] text-slate-400">{hint}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setEditingSrc(qr)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:text-white cursor-pointer"
              >
                Chỉnh cắt vuông
              </button>
              <button
                type="button"
                onClick={() => setPreviewing(true)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:text-white cursor-pointer"
              >
                Phóng to
              </button>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-slate-500">{hint}</p>
      )}

      {editingSrc && (
        <QrCropEditor
          src={editingSrc}
          onCancel={() => setEditingSrc(null)}
          onApply={(dataUrl) => {
            onChange(dataUrl);
            setEditingSrc(null);
            notify.success('Đã cắt ảnh QR thành hình vuông');
          }}
        />
      )}
      {previewing && qr && (
        <QrZoomViewer src={qr} alt="Mã QR chuyển khoản" onClose={() => setPreviewing(false)} />
      )}
    </div>
  );
};

const EXPORT_BTN_CLASS =
  'flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:text-white disabled:opacity-50 cursor-pointer';

const EXPORT_BG = '#020617';
/** Ảnh chụp theo pixelRatio 2 nên lề 56 px thiết bị ≈ 28 px trên màn hình. */
const EXPORT_PAD_PX = 56;
/** Mép dưới rộng hơn để dòng cuối không dính sát biên khi dán ảnh vào nhóm chat. */
const EXPORT_PAD_BOTTOM_PX = 104;

/**
 * Bảng chỉ có giá trị khi cả bàn đọc được, nên xuất ra chữ để dán vào chat hoặc ra ảnh để gửi.
 * Ảnh chụp đúng khối `#sheet-result-body`, không gồm hàng nút này.
 */
const SheetExportBar: React.FC<{ payload: PaymentSheetPayload }> = ({ payload }) => {
  const [busy, setBusy] = useState<'png' | null>(null);
  const fileName = payload.roomCode ? `chia-${payload.roomCode}` : 'chia-tien';

  /** html-to-image cắt đúng khung nên chữ áp sát mép ảnh — chèn lề tối quanh toàn bộ nội dung. */
  const capturePng = async (): Promise<Blob | null> => {
    const node = document.getElementById('sheet-result-body');
    if (!node) return null;
    setBusy('png');
    try {
      // skipFonts vì CSP chặn tải Google Fonts, còn nền phải lấy màu của trang để chữ không mất nét.
      // Nút chỉ hiện ở màn soạn nhưng nằm trong khối chụp, nên loại các phần tử đánh dấu khỏi ảnh.
      const raw = await toBlob(node, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: EXPORT_BG,
        skipFonts: true,
        filter: (el) => !(el instanceof HTMLElement && el.dataset.exportSkip !== undefined),
      });
      return raw
        ? await padImageBlob(raw, {
            background: EXPORT_BG,
            padPx: EXPORT_PAD_PX,
            padBottomPx: EXPORT_PAD_BOTTOM_PX,
          })
        : null;
    } catch {
      return null;
    } finally {
      setBusy(null);
    }
  };

  const downloadPng = (): void => {
    void capturePng().then((blob) => {
      if (!blob) {
        notify.warning('Không chụp được ảnh bảng, thử lại lần nữa');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${fileName}.png`;
      link.click();
      URL.revokeObjectURL(url);
      notify.success('Đã tải ảnh bảng chia tiền');
    });
  };

  const copyImage = (): void => {
    void capturePng().then(async (blob) => {
      if (!blob) {
        notify.warning('Không chụp được ảnh bảng, thử lại lần nữa');
        return;
      }
      // PROD chạy HTTP nên Clipboard API có thể không tồn tại — helper đã lo đường dự phòng.
      if (await copyImageBlob(blob)) notify.success('Đã copy ảnh bảng');
      else notify.warning('Trang đang chạy HTTP nên trình duyệt chặn copy ảnh — dùng Tải ảnh PNG, hoặc chuột phải vào ảnh xem trước');
    });
  };

  const copyText = (): void => {
    void copyPlainText(paymentSheetToText(payload)).then((ok) => {
      if (ok) notify.success('Đã copy bảng dạng chữ');
      else notify.warning('Không copy được, hãy bôi đen bảng rồi Ctrl+C');
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Xuất bản tính</span>
      <button type="button" onClick={copyText} className={EXPORT_BTN_CLASS}>
        <Copy className="h-3.5 w-3.5" /> Copy bảng chữ
      </button>
      <button type="button" disabled={busy === 'png'} onClick={downloadPng} className={EXPORT_BTN_CLASS}>
        {busy === 'png' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
        Tải ảnh PNG
      </button>
      <button type="button" disabled={busy === 'png'} onClick={copyImage} className={EXPORT_BTN_CLASS}>
        <ImageIcon className="h-3.5 w-3.5" /> Copy ảnh
      </button>
    </div>
  );
};

/** Ô QR trên bản chia sẻ: bấm vào ảnh để phóng to, copy/tải ra ảnh đã chèn lề trắng quanh mã. */
const QrTransferBlock: React.FC<{ qr: string; roomCode?: string }> = ({ qr, roomCode }) => {
  const [zoom, setZoom] = useState(false);
  const [busy, setBusy] = useState<'copy' | 'download' | null>(null);

  /** App quét QR cần vùng đệm trắng; ảnh dán thẳng vào thường cắt sát mép nên chèn lề khi xuất. */
  const padded = (): Promise<Blob> => padImage(qr, { background: '#ffffff', padRatio: 0.05, maxSide: 1024 });

  const copyImage = (): void => {
    setBusy('copy');
    padded()
      .then(copyImageBlob)
      .then((ok) => {
        if (ok) notify.success('Đã copy ảnh QR có lề trắng');
        else notify.warning('Trang đang chạy HTTP nên trình duyệt chặn copy ảnh — chuột phải vào ảnh QR rồi chọn Copy image');
      })
      .catch(() => notify.warning('Không tạo được tệp ảnh QR'))
      .finally(() => setBusy(null));
  };

  const downloadImage = (): void => {
    setBusy('download');
    padded()
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `qr-${roomCode || 'chia-tien'}.png`;
        link.click();
        URL.revokeObjectURL(url);
        notify.success('Đã tải ảnh QR có lề trắng');
      })
      .catch(() => notify.warning('Không tạo được tệp ảnh QR'))
      .finally(() => setBusy(null));
  };

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
      <button
        type="button"
        onClick={() => setZoom(true)}
        title="Phóng to ảnh QR"
        className="group relative shrink-0 cursor-zoom-in rounded-lg border border-slate-700 bg-white p-1.5 transition-colors hover:border-brand-500"
      >
        <img src={qr} alt="Mã QR chuyển khoản" className="h-36 w-36 rounded object-contain" />
        <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-slate-950/0 text-white opacity-0 transition group-hover:bg-slate-950/35 group-hover:opacity-100">
          <Maximize2 className="h-5 w-5" />
        </span>
      </button>
      <div className="min-w-0 space-y-1.5">
        <p className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
          <QrCode className="h-4 w-4 text-brand-400" /> Chuyển khoản theo mã này
        </p>
        <p className="text-[11px] text-slate-400">
          Nội dung chuyển khoản:{' '}
          <span className="font-mono font-bold text-amber-300">
            {roomCode ? `Chia ${roomCode}` : 'Chia tiền'}
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy === 'copy'}
            onClick={copyImage}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:text-white disabled:opacity-50 cursor-pointer"
          >
            {busy === 'copy' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}
            Copy ảnh
          </button>
          <button
            type="button"
            disabled={busy === 'download'}
            onClick={downloadImage}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:text-white disabled:opacity-50 cursor-pointer"
          >
            {busy === 'download' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Tải ảnh
          </button>
        </div>
      </div>
      {zoom && <QrZoomViewer src={qr} alt="Mã QR chuyển khoản" onClose={() => setZoom(false)} />}
    </div>
  );
};

const BreakdownPanel: React.FC<{
  payload: PaymentSheetPayload;
  betRulesText?: string;
  viewerKeys?: Set<string>;
  showQr?: boolean;
  /** Màn soạn cho phép miễn nộp từng người bet thua; bản chia sẻ chỉ hiển thị trạng thái. */
  canEdit?: boolean;
  onToggleExempt?: (displayName: string) => void;
}> = ({ payload, betRulesText, viewerKeys, showQr, canEdit, onToggleExempt }) => {
  const breakdown = useMemo(() => paymentSheetToBreakdown(payload), [payload]);
  const plan = resolveCalcPlan(payload.rules);
  const exceptionBeforeRank = plan.indexOf('EXCEPTION') < plan.indexOf('RANK');
  const isMe = (name: string): boolean => !!viewerKeys && viewerKeys.size > 0 && viewerKeys.has(foldText(name));
  /** Các dòng tiền của chính người xem: đội phải nộp, bet thua, ngoại lệ (âm khi được nhận). */
  const myLines = breakdown.ok
    ? [
        ...breakdown.teamShares.flatMap((share) =>
          share.members
            .filter((member) => isMe(member.displayName))
            .map((member) => ({ where: `Theo hạng · ${share.teamName}`, amount: member.amount }))
        ),
        ...breakdown.bettorRows
          .filter((bettor) => bettor.amount > 0 && isMe(bettor.displayName))
          .map((bettor) => ({ where: `Bet thua ở đội ${bettor.teamName}`, amount: bettor.amount })),
        ...breakdown.exceptionRows
          .filter((row) => isMe(row.displayName))
          .map((row) => ({
            where: row.direction === 'IN' ? 'Ngoại lệ nộp thêm' : 'Ngoại lệ nhận ra',
            amount: row.signed,
          })),
      ]
    : [];
  const myPay = myLines.filter((line) => line.amount > 0).reduce((sum, line) => sum + line.amount, 0);
  const myReceive = -myLines.filter((line) => line.amount < 0).reduce((sum, line) => sum + line.amount, 0);

  if (!breakdown.ok) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{breakdown.error}</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Số ở đây do người soạn chỉnh tay, nên phải nói rõ đây là bản so số chứ không phải lệnh chuyển tiền. */}
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
        <Info className="h-3.5 w-3.5 shrink-0 text-amber-400" />
        Bản tính tham khảo — không phải giao dịch, chỉ để cả bàn đối chiếu số.
      </p>
      <div className={`grid gap-3 ${breakdown.exceptionNet !== 0 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
        {[
          { label: 'Tổng tiền (T)', value: money(breakdown.pot) },
          { label: 'Phần bet thua', value: money(breakdown.betPool) },
          { label: 'Phần chia theo hạng', value: money(breakdown.rankPool) },
          ...(breakdown.exceptionNet !== 0
            ? [{ label: 'Ngoại lệ ròng', value: `${breakdown.exceptionNet > 0 ? '+' : '−'}${money(Math.abs(breakdown.exceptionNet))}` }]
            : []),
        ].map((item) => (
          <div key={item.label} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{item.label}</p>
            <p className="mt-1 text-lg font-bold text-white">{item.value}</p>
          </div>
        ))}
      </div>

      {showQr && payload.qr && (
        <QrTransferBlock qr={payload.qr} roomCode={payload.roomCode} />
      )}

      <div className="overflow-hidden rounded-xl border border-slate-800">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-900 text-[10px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-3 py-2 font-semibold">Đội</th>
              <th className="px-3 py-2 font-semibold" title="Hạng chung cuộc của trận theo điểm series; điểm chấp không ảnh hưởng cột này.">
                Hạng trận
              </th>
              <th className="px-3 py-2 font-semibold" title="Thắng/thua/hòa kèo của đội, tính sau điểm chấp — chỉ áp dụng cho người đặt kèo.">
                Kèo
              </th>
              <th className="px-3 py-2 text-right font-semibold">%</th>
              <th className="px-3 py-2 text-right font-semibold">Đội nộp</th>
              <th className="px-3 py-2 text-right font-semibold">Mỗi người</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 bg-slate-950/50">
            {breakdown.teamShares.map((share) => {
              const mine = share.members.some((member) => isMe(member.displayName));
              return (
                <tr key={share.teamId} className={mine ? ME_ROW_CLASS : ''}>
                  <td className="px-3 py-2 font-semibold text-slate-100">
                    {share.teamName}
                    {share.members.length > 1 && (
                      <span className="ml-1 text-[10px] text-slate-500">({share.members.length} người)</span>
                    )}
                    {mine && <span className={`ml-1.5 ${ME_BADGE_CLASS}`}>bạn</span>}
                  </td>
                  <td className="px-3 py-2 text-slate-300">
                    {share.mergedRanks.length > 1 ? share.mergedRanks.join('+') : share.rank}
                  </td>
                  <td className="px-3 py-2 text-slate-400">
                    {share.betOutcome === 'WIN' ? 'thắng kèo' : share.betOutcome === 'LOSS' ? 'thua kèo' : share.betOutcome === 'DRAW' ? 'hòa kèo' : '—'}
                  </td>
                  <td className="px-3 py-2 text-right text-slate-300">{share.percent.toLocaleString('vi-VN')}%</td>
                  <td className="px-3 py-2 text-right font-bold text-white">{money(share.amount)}</td>
                  <td className="px-3 py-2 text-right text-brand-300">
                    {share.members.length ? money(share.perPerson) : '—'}
                  </td>
                </tr>
              );
            })}
            {breakdown.betPool > 0 && (
              <tr className="bg-amber-500/5">
                <td className="px-3 py-2 font-semibold text-amber-200" colSpan={3}>
                  {breakdown.betLosers} người bet thua
                  {breakdown.betExempted > 0 && (
                    <span className="ml-1 font-normal text-amber-200/60">
                      · miễn {breakdown.betExempted} → {breakdown.betPayers} người nộp
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-right text-amber-200/70">—</td>
                <td className="px-3 py-2 text-right font-bold text-amber-200">{money(breakdown.betPool)}</td>
                <td className="px-3 py-2 text-right font-bold text-amber-200">
                  {money(breakdown.betSharePerPerson)}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {breakdown.teamShares.some((share) => share.members.length > 0) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {breakdown.teamShares
            .filter((share) => share.amount > 0 && share.members.length > 0)
            .map((share) => (
              <div key={`detail-${share.teamId}`} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <p className="text-xs font-bold text-slate-100">{share.teamName}</p>
                <ul className="mt-1.5 space-y-1">
                  {share.members.map((member, index) => (
                    <li
                      key={`${share.teamId}-${member.displayName}-${index}`}
                      className={`flex justify-between text-[11px] ${isMe(member.displayName) ? 'font-bold text-brand-50' : ''}`}
                    >
                      <span className={isMe(member.displayName) ? '' : 'text-slate-400'}>
                        {member.displayName}
                        {isMe(member.displayName) && <span className={`ml-1 ${ME_BADGE_CLASS}`}>bạn</span>}
                      </span>
                      <span className={isMe(member.displayName) ? '' : 'font-semibold text-slate-200'}>
                        {money(member.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </div>
      )}

      {breakdown.bettorRows.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-800">
          <div className="flex items-center justify-between gap-2 bg-slate-900 px-3 py-2">
            <p className="text-xs font-bold text-slate-200">
              {breakdown.bettorRows.length} người đặt kèo · {breakdown.betLosers} người bet thua
              {breakdown.betExempted > 0 && (
                <span className="text-slate-500"> · {breakdown.betExempted} đã miễn</span>
              )}
            </p>
            <p className="text-[11px] text-slate-500">
              B = {betUnitPercentOf(payload).toLocaleString('vi-VN')}% × T = {money(payload.betUnit)}
              {breakdown.betExempted > 0 && ` · ${breakdown.betPayers} người nộp = ${money(breakdown.betPool)}`}
            </p>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/60 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-1.5 font-semibold">Người bet</th>
                <th className="px-3 py-1.5 font-semibold">Đặt vào</th>
                <th className="px-3 py-1.5 font-semibold">Kèo</th>
                <th className="px-3 py-1.5 text-right font-semibold">%</th>
                <th className="px-3 py-1.5 text-right font-semibold">Nộp</th>
                {canEdit && <th className="px-2 py-1.5 text-right font-semibold">Miễn</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-950/50">
              {breakdown.bettorRows.map((bettor, index) => {
                const pays = bettor.amount > 0;
                const mine = isMe(bettor.displayName);
                return (
                  <tr
                    key={`${bettor.displayName}-${index}`}
                    className={mine ? ME_ROW_CLASS : pays ? 'bg-amber-500/5' : bettor.exempt ? 'bg-slate-900/50' : ''}
                  >
                    <td className={`px-3 py-1.5 font-semibold ${pays ? 'text-amber-100' : 'text-slate-300'}`}>
                      {bettor.displayName}
                      {mine && <span className={`ml-1 ${ME_BADGE_CLASS}`}>bạn</span>}
                      {bettor.exempt && (
                        <span className="ml-1 rounded border border-slate-700 bg-slate-800 px-1 text-[10px] font-normal text-slate-400">
                          đã miễn
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-slate-400">
                      {bettor.teamName}
                      <span className="ml-1 text-[10px] text-slate-600">hạng {bettor.rank}</span>
                    </td>
                    <td className="px-3 py-1.5 text-slate-400">{BETTOR_OUTCOME_LABELS[bettor.betOutcome ?? 'NONE']}</td>
                    <td
                      className={`px-3 py-1.5 text-right ${pays ? 'font-bold text-amber-200' : 'text-slate-600'}`}
                    >
                      {bettor.percent.toLocaleString('vi-VN')}%
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right font-bold ${pays ? 'text-amber-200' : 'text-slate-600'}`}
                    >
                      {bettor.exempt ? (
                        <s title={`Đáng lẽ nộp ${money(payload.betUnit)} nhưng đã được miễn`}>{money(payload.betUnit)}</s>
                      ) : (
                        money(bettor.amount)
                      )}
                    </td>
                    {canEdit && bettor.betOutcome === 'LOSS' && (
                      <td className="px-2 py-1 text-right">
                        <button
                          type="button"
                          data-export-skip=""
                          onClick={() => onToggleExempt?.(bettor.displayName)}
                          title={
                            bettor.exempt
                              ? 'Cho người này nộp lại'
                              : `Miễn nộp cho ${bettor.displayName}: bảng bớt thu ${money(payload.betUnit)}, những người còn lại vẫn nộp đúng ${money(payload.betUnit)}`
                          }
                          className={`cursor-pointer rounded-md border px-1.5 py-0.5 text-[11px] transition-colors ${
                            bettor.exempt
                              ? 'border-slate-600 bg-slate-800 text-slate-200 hover:text-white'
                              : 'border-slate-700 bg-slate-900 hover:text-slate-200'
                          }`}
                        >
                          {bettor.exempt ? 'Bỏ miễn' : 'Miễn'}
                        </button>
                      </td>
                    )}
                    {canEdit && bettor.betOutcome !== 'LOSS' && <td />}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {breakdown.exceptionRows.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-800">
          <div className="flex items-center justify-between gap-2 bg-slate-900 px-3 py-2">
            <p className="text-xs font-bold text-slate-200">
              {breakdown.exceptionRows.length} dòng ngoại lệ · ròng{' '}
              {breakdown.exceptionNet > 0 ? '+' : '−'}
              {money(Math.abs(breakdown.exceptionNet))}
            </p>
            <p className="text-[11px] text-slate-500">
              {exceptionBeforeRank
                ? 'Đang trừ thẳng vào phần chia theo hạng'
                : 'Đứng sau bước chia hạng nên thành tiền dư/thiếu ngoài T'}
            </p>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/60 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-1.5 font-semibold">Người</th>
                <th className="px-3 py-1.5 font-semibold">Hướng</th>
                <th className="px-3 py-1.5 font-semibold">Mức</th>
                <th className="px-3 py-1.5 text-right font-semibold">Tiền</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-950/50">
              {breakdown.exceptionRows.map((row, index) => {
                const mine = isMe(row.displayName);
                return (
                  <tr key={`${row.displayName}-${index}`} className={mine ? ME_ROW_CLASS : ''}>
                    <td className="px-3 py-1.5 font-semibold text-slate-100">
                      {row.displayName}
                      {mine && <span className={`ml-1 ${ME_BADGE_CLASS}`}>bạn</span>}
                    </td>
                    <td className="px-3 py-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          row.direction === 'IN'
                            ? 'bg-emerald-500/15 text-emerald-200'
                            : 'bg-rose-500/15 text-rose-200'
                        }`}
                      >
                        {EXCEPTION_DIRECTION_LABELS[row.direction]}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-slate-400">
                      {row.mode === 'PERCENT'
                        ? `${row.value.toLocaleString('vi-VN')}% × T`
                        : EXCEPTION_MODE_LABELS.AMOUNT}
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right font-bold ${
                        row.direction === 'IN' ? 'text-emerald-200' : 'text-rose-200'
                      }`}
                    >
                      {row.direction === 'IN' ? '+' : '−'}
                      {money(row.amount)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
        <p className="flex items-center gap-2 text-xs font-bold text-slate-200">
          <Calculator className="h-4 w-4 text-brand-400" /> Cách tính chi tiết
        </p>
        <ol className="mt-2 space-y-1.5">
          {breakdown.steps.map((step, index) => (
            <li key={`${step.label}-${index}`} className="text-[11px] leading-relaxed">
              <span className="font-semibold text-slate-300">{index + 1}. {step.label}</span>
              <span className="ml-1 font-mono text-slate-400">{step.formula}</span>
            </li>
          ))}
        </ol>
        {betRulesText && (
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            % và tiền theo cột <span className="text-slate-400">Hạng trận</span>; điểm chấp chỉ quyết định
            người bet thắng hay thua ở cột <span className="text-slate-400">Kèo</span>.
            <br />
            Kèo: {betRulesText}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
          <span>Đội nhận {money(breakdown.checks.teamTotal)}</span>
          <span>Bet thua nộp {money(breakdown.checks.betTotal)}</span>
          {breakdown.exceptionRows.length > 0 && (
            <span>Ngoại lệ {money(breakdown.exceptionNet)}</span>
          )}
          <span>
            Tổng thu thực tế {money(breakdown.checks.collected)}
            {breakdown.undistributed !== 0 && (
              <span className="ml-1 text-amber-300">
                · {breakdown.undistributed > 0 ? 'chưa phân bổ' : 'dư ngoài T'}{' '}
                {money(Math.abs(breakdown.undistributed))}
              </span>
            )}
          </span>
          <span>
            Người bet thua: {breakdown.betLosers}
            {breakdown.betExempted > 0 && <span className="text-slate-500"> · miễn {breakdown.betExempted}</span>}
          </span>
        </div>
        {myLines.length > 0 && (
          <div className="mt-2 rounded-lg border border-brand-500/30 bg-brand-500/10 px-3 py-2 text-[11px] text-brand-50">
            <p className="font-bold">Bạn trong bảng này</p>
            <ul className="mt-1 space-y-0.5">
              {myLines.map((line, index) => (
                <li key={`${line.where}-${index}`} className="flex justify-between gap-3">
                  <span>{line.where}</span>
                  <span className="font-bold">
                    {line.amount >= 0 ? `nộp ${money(line.amount)}` : `nhận ${money(-line.amount)}`}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-1 font-semibold">
              Chênh lệch: {myPay >= myReceive ? `nộp ${money(myPay - myReceive)}` : `nhận ${money(myReceive - myPay)}`}
            </p>
            <p className="mt-0.5 text-[10px] text-brand-50/70">
              Nhận theo tài khoản đã gắn hoặc tên hiển thị, nên trùng tên sẽ sáng cả hai dòng.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

const PercentField: React.FC<{
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  hint?: string;
}> = ({ id, label, value, onChange, hint }) => (
  <label className="rounded-xl border border-slate-800 bg-slate-950/60 p-3" htmlFor={id}>
    <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</span>
    <div className="mt-1 flex items-center gap-1">
      <input
        id={id}
        type="number"
        min={0}
        max={100}
        step={0.5}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full min-w-0 bg-transparent text-lg font-bold text-white focus:outline-none"
      />
      <span className="text-lg font-bold text-slate-500">%</span>
    </div>
    {hint && <span className="mt-0.5 block text-[10px] text-slate-500">{hint}</span>}
  </label>
);

const NumberField: React.FC<{
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  hint?: string;
}> = ({ id, label, value, onChange, hint }) => (
  <label className="rounded-xl border border-slate-800 bg-slate-950/60 p-3" htmlFor={id}>
    <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</span>
    <input
      id={id}
      type="number"
      min={0}
      step={1000}
      value={value}
      onChange={(event) => onChange(Math.max(0, Math.round(Number(event.target.value) || 0)))}
      className="mt-1 w-full bg-transparent text-lg font-bold text-white focus:outline-none"
    />
    {hint && <span className="mt-0.5 block text-[10px] text-slate-500">{hint}</span>}
  </label>
);

export type PaymentScreenMode = 'list' | 'edit' | 'share';

/**
 * App gỡ view mỗi lần đổi tab nên bảng đang soạn được giữ ở module scope:
 * người dùng quay lại danh sách link rồi mở lại edit vẫn còn nguyên số liệu.
 */
let editorDraft: {
  payload: PaymentSheetPayload;
  betRulesText: string;
  members: PaymentOutsiderSuggestion[];
} | null = null;

export const PaymentCalculatorView: React.FC<{
  /** Màn hình đang mở, suy từ đường dẫn: /payment | /payment/new | /payment/<mã>. */
  mode?: PaymentScreenMode;
  shareCode?: string;
  /** Mở một bảng đã lưu mà không tải lại trang. */
  onOpenShare?: (code: string) => void;
  /** Sang màn hình edit (/payment/new). */
  onOpenEditor?: () => void;
  /** Về danh sách link (/payment). */
  onCloseEditor?: () => void;
}> = ({ mode = 'list', shareCode, onOpenShare, onOpenEditor, onCloseEditor }) => {
  const user = useAuthStore((state) => state.user);
  const editing = mode === 'edit';
  const sharing = mode === 'share' || Boolean(shareCode);
  const [payload, setPayload] = useState<PaymentSheetPayload | null>(
    () => (shareCode ? null : editorDraft?.payload ?? null)
  );
  const [betRulesText, setBetRulesText] = useState(() => (shareCode ? '' : editorDraft?.betRulesText ?? ''));
  const [roomMembers, setRoomMembers] = useState<PaymentOutsiderSuggestion[]>(() =>
    shareCode ? [] : editorDraft?.members ?? []
  );
  const [codeInput, setCodeInput] = useState('');
  const [matchSeason, setMatchSeason] = useState('current');
  const { seasons, activeKey } = useSeasons();
  const [loading, setLoading] = useState(false);
  const [loadingCode, setLoadingCode] = useState('');
  const [busy, setBusy] = useState<'save' | 'rotate' | 'sheet' | null>(null);
  const [sheet, setSheet] = useState<SheetStub | null>(null);
  // Trận chỉ có một link vĩnh viễn, nên bấm lưu khi người khác đã lưu là lấy lại link của họ.
  const [sheetOwned, setSheetOwned] = useState(true);
  const [libraryRefresh, setLibraryRefresh] = useState(0);
  const [confirmedNames, setConfirmedNames] = useState<string[]>([]);

  useEffect(() => {
    if (shareCode) return;
    editorDraft = payload ? { payload, betRulesText, members: roomMembers } : null;
  }, [payload, betRulesText, roomMembers, shareCode]);

  /** Rời link chia sẻ thì trả bảng về nháp của chính mình, không để bản của người khác thành bảng đang soạn. */
  useEffect(() => {
    if (shareCode) return;
    setSheet(null);
    setPayload(editorDraft?.payload ?? null);
    setBetRulesText(editorDraft?.betRulesText ?? '');
    setRoomMembers(editorDraft?.members ?? []);
  }, [shareCode]);

  /**
   * Link chia sẻ không chứa id người nào, nên nhờ server đối chiếu: trận thật và dòng ngoại lệ
   * đã gắn tài khoản cho biết chính xác tên nào là của người đang xem.
   */
  useEffect(() => {
    if (!shareCode || !user) {
      setConfirmedNames([]);
      return;
    }
    let cancelled = false;
    authFetch(`/api/payment-sheets/${encodeURIComponent(shareCode)}/whoami`, { method: 'POST' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) setConfirmedNames(Array.isArray(data?.names) ? data.names : []);
      })
      .catch(() => {
        /* Không xác minh được thì vẫn ghép theo tên như trước. */
      });
    return () => {
      cancelled = true;
    };
  }, [shareCode, user?.id]);

  const viewerKeys = useMemo(
    () => new Set([...viewerKeysOf(user), ...confirmedNames]),
    [user, confirmedNames]
  );

  /**
   * Kho link chia sẻ chỉ ở màn hình danh sách: đang soạn bảng mà vẫn liệt kê link thì
   * người dùng cuộn mãi không tới khối kết quả.
   */
  const libraryBlock =
    mode === 'list' && !shareCode && user ? (
      <div id="sheet-library" className="scroll-mt-24">
        <SheetsLibrary
          title="Kho link chia sẻ"
          baseUrl="/api/payment-sheets"
          request={authFetch}
          refreshToken={libraryRefresh}
          scopeToggle
          emptyText="Chưa có bảng chia sẻ nào. So xong thì bấm “Lưu & lấy link chia sẻ”."
          onOpen={(code) =>
            onOpenShare
              ? onOpenShare(code)
              : window.location.assign(`${window.location.origin}/payment/${code}`)
          }
        />
      </div>
    ) : null;

  // Dải cuộn chỉ có nghĩa khi đang soạn bảng: bản chia sẻ chỉ còn một khối kết quả.
  const sheetSections = useMemo<SheetSection[]>(() => {
    if (!payload || shareCode || mode !== 'edit') return [];
    return [
      { id: 'sheet-match', label: 'Chọn trận', Icon: Search },
      { id: 'sheet-pot', label: 'Tổng tiền & bet', Icon: Coins },
      { id: 'sheet-steps', label: 'Thứ tự bước tính', Icon: GripVertical },
      { id: 'sheet-exceptions', label: 'Ngoại lệ', Icon: UserCheck },
      { id: 'sheet-qr', label: 'Ảnh QR', Icon: QrCode },
      { id: 'sheet-result', label: 'Kết quả & cách tính', Icon: Calculator },
      ...(user ? [{ id: 'sheet-share', label: 'Link chia sẻ', Icon: Share2 }] : []),
    ];
  }, [payload, shareCode, user, mode]);

  // Link chia sẻ: đọc bảng từ API public, hiển thị read-only.
  useEffect(() => {
    if (!shareCode) return;
    let cancelled = false;
    setBusy('sheet');
    fetch(`${serverUrl}/api/payment-sheets/${encodeURIComponent(shareCode)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Không đọc được bảng chia sẻ');
        return data.sheet as SheetStub;
      })
      .then((data) => {
        if (cancelled) return;
        setSheet(data);
        setPayload(data.payload);
        setBetRulesText('');
      })
      .catch((err) => {
        if (!cancelled) notify.error(err.message);
      })
      .finally(() => {
        if (!cancelled) setBusy(null);
      });
    return () => {
      cancelled = true;
    };
  }, [shareCode]);

  /** Bản nhẹ `/history/summary`: dropdown chỉ cần mã, ngày chốt và tên đội nên không tải cả kèo/hạng. */
  const historyQuery = useCachedQuery<{
    rooms: HistoryListItem[];
    season: { key: string; name: string } | null;
    seasonAll: boolean;
  }>({
    key: `payment:recent-matches:${matchSeason}`,
    ttlMs: CACHE_TTL.history,
    enabled: mode === 'edit' && !shareCode,
    fetcher: async () => {
      const res = await fetch(
        `${serverUrl}/api/rooms/history/summary?limit=100&season=${encodeURIComponent(matchSeason)}`
      );
      if (!res.ok) throw new Error('Không tải được danh sách trận đã kết thúc');
      const data = await res.json().catch(() => ({}));
      return {
        rooms: Array.isArray(data.rooms) ? data.rooms : [],
        season: data.season || null,
        seasonAll: data.seasonAll === true,
      };
    },
  });
  const rooms = historyQuery.data?.rooms ?? [];
  const matchSeasonInfo = historyQuery.data?.season || null;
  const matchSeasonAll = historyQuery.data?.seasonAll === true;

  /** Danh tính toàn hệ thống: gợi ý ngoại lệ là người **không có mặt trong phòng**, không phải người vắng Top. */
  const rosterQuery = useCachedQuery<{ users: PaymentOutsiderSuggestion[] }>({
    key: 'payment:user-roster',
    ttlMs: CACHE_TTL.userRoster,
    enabled: editing && !shareCode && Boolean(user),
    fetcher: async () => {
      const res = await authFetch('/api/users/roster');
      if (!res.ok) throw new Error('Không tải được danh sách tài khoản');
      const data = await res.json().catch(() => ({}));
      return { users: Array.isArray(data.users) ? data.users : [] };
    },
  });
  const outsiderSuggestions = useMemo(
    () => collectPaymentOutsiders(rosterQuery.data?.users, roomMembers),
    [rosterQuery.data, roomMembers]
  );

  const loadRoom = async (roomId: string): Promise<void> => {
    setLoading(true);
    setLoadingCode(String(roomId).toUpperCase());
    try {
      const res = await fetch(`${serverUrl}/api/rooms/history/${encodeURIComponent(roomId)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không đọc được trận đấu');
      const built = buildSheetFromRoom(data.room);
      setPayload(built.payload);
      setRoomMembers(built.members);
      setSheet(null);
      setSheetOwned(true);
      setBetRulesText(built.betRulesText);
      notify.success(`Đã nạp dữ liệu ${String(data.room.code).toUpperCase()} — kiểm tra lại T và B`);
      playSfx('ui.click');
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setLoading(false);
      setLoadingCode('');
    }
  };

  const patch = (next: Partial<PaymentSheetPayload>) =>
    setPayload((prev) => (prev ? { ...prev, ...next } : prev));

  /** Miễn theo tên đã fold — cùng tên là cùng người, khớp cách bảng gộp người bet lúc dựng. */
  const toggleBetExempt = (displayName: string): void => {
    const key = foldText(displayName);
    if (!key) return;
    setPayload((prev) => {
      if (!prev) return prev;
      const current = prev.betExemptions ?? [];
      return {
        ...prev,
        betExemptions: current.includes(key) ? current.filter((name) => name !== key) : [...current, key],
      };
    });
  };

  /** % là ý định của người soạn: đổi T chỉ tính lại tiền B, không suy ngược % từ B. */
  const patchPot = (value: number): void => setPayload((prev) => (prev ? { ...prev, ...potChangeOf(prev, value) } : prev));

  const patchBetPercent = (value: number): void =>
    setPayload((prev) => {
      if (!prev) return prev;
      const percent = Math.min(100, Math.max(0, Math.round((Number(value) || 0) * 10) / 10));
      return {
        ...prev,
        rules: { ...prev.rules, betUnitPercent: percent },
        betUnit: betUnitFromPercent(prev.pot, percent),
      };
    });

  const patchShare = (index: number, value: number) =>
    setPayload((prev) => {
      if (!prev) return prev;
      const rankShares = [...prev.rules.rankShares];
      rankShares[index] = Math.max(0, Math.min(100, Math.round(value * 100) / 100));
      return { ...prev, rules: { ...prev.rules, rankShares } };
    });

  const saveSheet = async (): Promise<void> => {
    if (!payload || !user) return;
    setBusy('save');
    try {
      const res = await fetch(`${serverUrl}/api/payment-sheets`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: payload.roomCode ? `Chia tiền ${payload.roomCode}` : 'Bảng chia tiền',
          payload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không lưu được bảng chia sẻ');
      setSheet(data.sheet);
      setSheetOwned(data.canEdit !== false);
      setLibraryRefresh((prev) => prev + 1);
      if (!data.reused) notify.success('Đã tạo link chia sẻ');
      else if (data.canEdit === false) notify.warning('Trận này đã có link chung của người khác nên chỉ xem được');
      else notify.success('Trận này đã có link từ trước nên nội dung mới được ghi đè lên link đó');
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const rotateSheet = async (): Promise<void> => {
    if (!sheet || !user) return;
    setBusy('rotate');
    try {
      const res = await fetch(`${serverUrl}/api/payment-sheets/${sheet.shareCode}/rotate`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không đổi được mã chia sẻ');
      setSheet(data.sheet);
      setLibraryRefresh((prev) => prev + 1);
      notify.success('Đã thu hồi link cũ và tạo link mới');
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const removeSheet = async (): Promise<void> => {
    if (!sheet || !user) return;
    const ok = await useConfirmStore
      .getState()
      .open({ tone: 'danger', message: 'Thu hồi link này? Mọi người đang giữ link sẽ mất quyền xem.' });
    if (!ok) return;
    setBusy('save');
    try {
      const res = await fetch(`${serverUrl}/api/payment-sheets/${sheet.shareCode}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không xóa được bảng chia sẻ');
      setSheet(null);
      setSheetOwned(true);
      setLibraryRefresh((prev) => prev + 1);
      notify.success('Đã thu hồi link chia sẻ');
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const shareUrl = sheet ? `${window.location.origin}/payment/${sheet.shareCode}` : '';

  /** Luật cũ không lưu chip thì hiển thị theo thứ tự suy từ paymentOrder, đúng như engine đang tính. */
  const planSteps: CalcStep[] = payload
    ? resolveCalcPlan(payload.rules).steps
    : ['BET', 'EXCEPTION', 'RANK'];

  /** Khối kết quả đi chung màn edit và bản chia sẻ nên tách ra để không nhân bản JSX. */
  const resultBlock = payload ? (
    /* Khối chụp ảnh là body riêng để hàng nút không bị dính vào ảnh xuất ra. */
    <div id="sheet-result" className="scroll-mt-24 space-y-3">
      <SheetExportBar payload={payload} />
      <div id="sheet-result-body">
        <BreakdownPanel
          payload={payload}
          betRulesText={betRulesText}
          viewerKeys={viewerKeys}
          showQr={sharing}
          canEdit={editing && !shareCode}
          onToggleExempt={toggleBetExempt}
        />
      </div>
    </div>
  ) : null;

  if (busy === 'sheet') {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin text-brand-400" /> Đang mở bảng chia sẻ…
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 py-8">
      <SheetSectionRail sections={sheetSections} />
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-xl font-bold text-white">
          <Coins className="h-5 w-5 text-brand-400" /> Bảng chia tiền tham khảo
        </h1>
        <p className="text-xs text-slate-400">
          {mode === 'list'
            ? 'Kho link chia tiền của mọi người — mở link cũ hoặc lập bảng mới cho trận đã chốt.'
            : sharing
              ? 'Bảng mà chủ bảng đã lưu; số liệu bên dưới chỉ xem.'
              : 'Chọn trận đã chốt để nạp mẫu chia tiền và kết quả kèo, chỉnh số liệu nếu cần rồi xem cách tính.'}
        </p>
        {sharing && (
          <p className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
            <Share2 className="h-3.5 w-3.5" /> Bảng chia sẻ chỉ xem — {sheet?.title}
          </p>
        )}
      </header>

      {mode === 'list' && (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <p className="mr-auto max-w-lg text-[11px] leading-relaxed text-slate-400">
              Chọn một trận đã chốt để lập bảng chia tiền, hoặc mở link cũ ở kho bên dưới. Mỗi trận chỉ có
              một link: chủ bảng cập nhật thì nội dung mới ghi đè lên link cũ.
            </p>
            {payload ? (
              <button
                type="button"
                onClick={onOpenEditor}
                className="rounded-lg border border-brand-500/50 bg-brand-500/10 px-3 py-2 text-xs font-bold text-brand-200 hover:bg-brand-500/20 cursor-pointer"
              >
                Tiếp tục bảng {String(payload.roomCode || 'đang soạn').toUpperCase()}
              </button>
            ) : null}
            <button
              type="button"
              onClick={onOpenEditor}
              className="flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-2 text-xs font-bold text-slate-950 transition-opacity hover:opacity-90 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Lập bảng chia tiền
            </button>
          </div>
          {libraryBlock}
        </>
      )}

      {editing && (
        <>
          {/* Khối chọn trận luôn ở đầu: đang tính trận nào thì thấy ngay trên cùng. */}
          <div id="sheet-match" className="scroll-mt-24 space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto text-xs font-semibold text-slate-200">
                {payload
                  ? `Đang tính: ${String(payload.roomCode || 'bảng tự nhập').toUpperCase()}`
                  : 'Chọn trận đã kết thúc'}
              </p>
              {payload && (
                <button
                  type="button"
                  onClick={() => {
                    setPayload(null);
                    setRoomMembers([]);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  Chọn trận khác
                </button>
              )}
              <button
                type="button"
                onClick={onCloseEditor}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                ← Danh sách link
              </button>
            </div>
            {loading ? (
              <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-10 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-brand-400" />
                <p className="text-xs font-semibold text-slate-300">
                  Đang nạp dữ liệu trận {loadingCode || '…'}
                </p>
                <p className="text-[11px] text-slate-500">
                  Đọc xếp hạng, kết quả kèo và danh sách người chơi của trận đã chốt.
                </p>
              </div>
            ) : !payload ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <input
                    value={codeInput}
                    onChange={(event) => setCodeInput(event.target.value.toUpperCase())}
                    placeholder="Mã trận, ví dụ AB3K9P"
                    maxLength={8}
                    className="w-48 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm uppercase tracking-widest text-amber-300 placeholder-slate-600 focus:border-brand-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!codeInput.trim()}
                    onClick={() => loadRoom(codeInput.trim())}
                    className="rounded-lg bg-brand-500 px-4 py-2 text-xs font-bold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    Nạp từ mã trận
                  </button>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Mùa
                    <select
                      value={matchSeason}
                      onChange={(event) => setMatchSeason(event.target.value)}
                      aria-label="Chọn mùa xem danh sách trận"
                      className="rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-2 text-[11px] font-bold normal-case tracking-normal text-slate-200 focus:border-brand-500 focus:outline-none"
                    >
                      <option value="current">
                        Mùa hiện tại{activeKey ? ` · ${activeKey}` : ''}
                      </option>
                      {seasons
                        .filter((item) => item.endedAt !== undefined || item.key !== activeKey)
                        .map((item) => (
                          <option key={item.key} value={item.key}>
                            {item.name}
                          </option>
                        ))}
                      <option value="all">Toàn thời gian</option>
                    </select>
                  </label>
                  <div className="min-w-[220px] flex-1">
                    <MatchDropdown
                      rooms={rooms}
                      listLoading={historyQuery.loading}
                      listError={historyQuery.error}
                      onRetry={() => void historyQuery.refresh(true)}
                      onPick={(roomId) => void loadRoom(roomId)}
                      emptyText={
                        matchSeasonAll || !matchSeasonInfo
                          ? 'Chưa có trận nào đã kết thúc'
                          : `Chưa có trận nào trong ${matchSeasonInfo.name}`
                      }
                    />
                  </div>
                </div>
              </>
            ) : null}
          </div>

          {payload && (
            <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div id="sheet-pot" className="scroll-mt-24 grid gap-3 sm:grid-cols-2">
                <NumberField
                  id="payment-pot"
                  label="Tổng tiền cần thu (T)"
                  value={payload.pot}
                  onChange={patchPot}
                  hint="Khoản cả bàn thống nhất nộp."
                />
                <PercentField
                  id="payment-bet"
                  label="Bet đầu người (B)"
                  value={betUnitPercentOf(payload)}
                  onChange={patchBetPercent}
                  hint={
                    'Mỗi người bet thua nộp số này. Mặc định lấy từ cấu hình Chia tiền; bấm "Miễn" ở danh sách bet ' +
                    'để bỏ người không nộp — phần đó không cộng thêm cho ai khác.'
                  }
                />
              </div>

              {payload.betUnit > 0 && (payload.bettors?.length ?? 0) === 0 && (
                <p className="text-[11px] text-amber-300/90">
                  Bảng này không có ai đặt kèo nên phần bet thua vẫn bằng 0 dù B ={' '}
                  {money(payload.betUnit)}; chọn trận để nạp kèo từ lịch sử.
                </p>
              )}

              {(payload.bettors?.length ?? 0) > 0 && payload.pot === 0 && (
                <p className="text-[11px] text-slate-500">
                  Nhập T để tính số tiền {payload.bettors.length} người bet phải nộp theo{' '}
                  {betUnitPercentOf(payload).toLocaleString('vi-VN')}%.
                </p>
              )}

              <div className="grid gap-2 sm:grid-cols-4">
                {payload.rules.rankShares.map((share, index) => (
                  <label key={`share-${index}`} className="rounded-lg border border-slate-800 bg-slate-950 p-2">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Hạng {index + 1}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={share}
                      onChange={(event) => patchShare(index, Number(event.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-white focus:border-brand-500 focus:outline-none"
                    />
                  </label>
                ))}
              </div>

              <div id="sheet-steps" className="scroll-mt-24 space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Thứ tự bước tính
                </p>
                <CalcStepChips
                  steps={planSteps}
                  betInPot={payload.rules.betInPot !== false}
                  onChange={(steps, betInPot) =>
                    patch({
                      rules: {
                        ...payload.rules,
                        calcSteps: steps,
                        betInPot,
                        paymentOrder: paymentOrderFromPlan(steps, betInPot),
                      },
                    })
                  }
                />
                <p className="text-[11px] text-slate-500">
                  Kéo chip để đổi thứ tự trích tiền; bấm chip Bet để chuyển giữ bet trong T hay cộng ngoài T.
                </p>
              </div>

              <div id="sheet-exceptions" className="scroll-mt-24">
                <ExceptionsEditor
                  rows={payload.exceptions ?? []}
                  pot={payload.pot}
                  suggestions={outsiderSuggestions}
                  onChange={(rows) => patch({ exceptions: rows })}
                />
              </div>

              <div id="sheet-qr" className="scroll-mt-24">
                <QrUploader
                  qr={payload.qr}
                  hint={
                    payload.roomCode
                      ? `Ảnh này đi kèm link chia sẻ; nhắc mọi người ghi nội dung “Chia ${payload.roomCode}”.`
                      : 'Ảnh này đi kèm link chia sẻ để mọi người chuyển khoản đúng.'
                  }
                  onChange={(qr) => patch(qr ? { qr } : { qr: undefined })}
                />
              </div>

              <p className="text-[11px] text-slate-500">
                Không có ai bet thua → {BET_SHORTFALL_LABELS[payload.rules.betLossFallback]}
              </p>

              {validateRankShares(payload.rules.rankShares, payload.teams.length) && (
                <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
                  {validateRankShares(payload.rules.rankShares, payload.teams.length)}
                </p>
              )}
            </div>
          )}

          {resultBlock}

          {payload && user && (
            <div id="sheet-share" className="scroll-mt-24 flex flex-wrap items-center gap-2">
              {sheet ? (
                <>
                  <input
                    readOnly
                    value={shareUrl}
                    onFocus={(event) => event.target.select()}
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-[11px] text-brand-300 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      // HTTP thì navigator.clipboard là undefined, gọi thẳng sẽ ném TypeError chứ không reject.
                      void copyPlainText(shareUrl).then((ok) => {
                        if (ok) notify.success('Đã copy link chia sẻ');
                        else notify.warning('Trình duyệt không cho copy, hãy bôi đen link');
                      });
                    }}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:text-white cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" /> Copy
                  </button>
                  {sheetOwned ? (
                    <>
                      <button
                        type="button"
                        disabled={busy === 'save'}
                        onClick={saveSheet}
                        title="Ghi nội dung đang hiện lên đúng link đã lưu"
                        className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-50 cursor-pointer"
                      >
                        {busy === 'save' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        {busy === 'save' ? 'Đang lưu…' : 'Cập nhật link'}
                      </button>
                      <button
                        type="button"
                        disabled={busy === 'rotate'}
                        onClick={rotateSheet}
                        className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Đổi link
                      </button>
                      <button
                        type="button"
                        disabled={busy === 'save'}
                        onClick={removeSheet}
                        className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 hover:text-rose-200 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Thu hồi
                      </button>
                    </>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      Link chung của trận này do người khác tạo nên bạn chỉ copy được.
                    </span>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy === 'save'}
                  onClick={saveSheet}
                  className="flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-xs font-bold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <Link2 className="h-4 w-4" /> Lưu & lấy link chia sẻ
                </button>
              )}
            </div>
          )}

          {payload && !user && (
            <p className="rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-[11px] text-slate-400">
              Đăng nhập để lưu bảng và lấy link chia sẻ cho mọi người cùng xem.
              <button
                type="button"
                onClick={() => window.history.pushState({}, '', '/account')}
                className="ml-2 font-bold text-brand-300 hover:text-brand-200 cursor-pointer"
              >
                Tới trang Tài khoản
              </button>
            </p>
          )}
        </>
      )}

      {/* Bản chia sẻ chỉ xem: mở từ danh sách link thì hiện đúng khối kết quả, không có ô soạn. */}
      {sharing && resultBlock}
    </div>
  );
};
