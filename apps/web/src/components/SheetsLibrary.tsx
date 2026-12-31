import React, { useEffect, useState } from 'react';
import { Archive, Check, Copy, ExternalLink, Loader2, Pencil, Search, ShieldCheck, Trash2, X } from 'lucide-react';
import { Pagination } from './Pagination';
import { notify } from '../store/useToastStore';
import { useConfirmStore } from '../store/useConfirmStore';
import { readApiError } from '../lib/authApi';
import { copyText as copyPlainText } from '../lib/browser';
import { useSeasons } from '../lib/seasonApi';

export interface SavedSheetRow {
  shareCode: string;
  title: string;
  roomCode: string | null;
  createdAt: number;
  updatedAt: number;
  viewCount: number;
  teams: number;
  exceptions: number;
  hasQr: boolean;
  isMine: boolean;
  canEdit: boolean;
  ownerName?: string;
}

interface SheetsLibraryProps {
  title: string;
  /** Đường dẫn tuyệt đối tương đối với gốc trang, chưa kèm query. */
  baseUrl: string;
  request: (url: string, init?: RequestInit) => Promise<Response>;
  emptyText: string;
  showOwner?: boolean;
  /** Kho của người chơi mặc định là link của mọi người, cần chip lọc lại về bảng của mình. */
  scopeToggle?: boolean;
  /** Đổi mã là thu hồi link cũ nên admin cần biết link mới. */
  onRotated?: (shareCode: string) => void;
  onOpen?: (shareCode: string) => void;
  /** Tăng lên để nạp lại sau khi tạo/xóa bảng ở nơi khác trên trang. */
  refreshToken?: number;
}

const PAGE_SIZE = 10;

/** Mốc tự dựng chuỗi vì toLocaleString('vi-VN') nối giờ/ngày dính liền, khó đọc trong bảng. */
const sheetStamp = (ms: number): string => {
  const d = new Date(ms);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * Danh sách link chia sẻ dùng chung cho người lưu và admin: tìm theo mã trận / tiêu đề / ngày,
 * phân trang server-side, mỗi dòng chỉ siêu dữ liệu vì payload chứa tên và tiền của cả bàn.
 */
export const SheetsLibrary: React.FC<SheetsLibraryProps> = ({
  title,
  baseUrl,
  request,
  emptyText,
  showOwner,
  scopeToggle,
  onRotated,
  onOpen,
  refreshToken = 0,
}) => {
  const [rows, setRows] = useState<SavedSheetRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [season, setSeason] = useState('current');
  const { seasons, activeKey } = useSeasons();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyCode, setBusyCode] = useState('');
  const [editingCode, setEditingCode] = useState('');
  const [editTitle, setEditTitle] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(draft.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [draft]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setEditingCode('');
    const url = `${baseUrl}?page=${page}&limit=${PAGE_SIZE}&q=${encodeURIComponent(search)}${
      scopeToggle ? `&scope=${scope}` : ''
    }&season=${encodeURIComponent(season)}`;
    request(url)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setRows([]);
          setTotal(0);
          notify.error(String(data?.error || 'Không tải được danh sách bảng chia sẻ'));
          return;
        }
        setRows(Array.isArray(data.sheets) ? data.sheets : []);
        setTotal(Number(data.total) || 0);
      })
      .catch(() => {
        if (!cancelled) notify.error('Không tải được danh sách bảng chia sẻ');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [baseUrl, page, search, scope, scopeToggle, season, request, refreshToken]);

  const copyLink = (shareCode: string): void => {
    const link = `${window.location.origin}/payment/${shareCode}`;
    void copyPlainText(link).then((ok) => {
      if (ok) notify.success('Đã copy link chia sẻ');
      else notify.warning('Trình duyệt không cho copy, hãy bôi đen link');
    });
  };

  /** Chỉ đổi tên: payload nằm trong bảng, sửa số liệu thì chủ bảng thao tác ở màn hình tính. */
  const rename = async (row: SavedSheetRow): Promise<void> => {
    const next = editTitle.trim();
    if (!next) {
      notify.warning('Tên bảng không được để trống');
      return;
    }
    if (next === row.title) {
      setEditingCode('');
      return;
    }
    setBusyCode(row.shareCode);
    try {
      const res = await request(`${baseUrl}/${row.shareCode}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: next }),
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không đổi được tên bảng'));
      const data = await res.json().catch(() => ({}));
      const saved = String(data?.sheet?.title ?? next);
      setRows((prev) => prev.map((item) => (item.shareCode === row.shareCode ? { ...item, title: saved } : item)));
      setEditingCode('');
      notify.success('Đã đổi tên bảng');
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusyCode('');
    }
  };

  const rotate = async (shareCode: string): Promise<void> => {
    const ok = await useConfirmStore.getState().open({
      tone: 'warning',
      title: 'Đổi link chia sẻ?',
      message: 'Link cũ bị thu hồi ngay: ai đang giữ link cũ sẽ không xem được nữa.',
      confirmLabel: 'Đổi link',
    });
    if (!ok) return;
    setBusyCode(shareCode);
    try {
      const res = await request(`${baseUrl}/${shareCode}/rotate`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(String(data?.error || 'Không đổi được mã chia sẻ'));
      notify.success('Đã thu hồi link cũ và tạo link mới');
      onRotated?.(data?.sheet?.shareCode ?? '');
      setRows((prev) => prev.map((row) => (row.shareCode === shareCode ? { ...row, shareCode: data.sheet.shareCode } : row)));
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusyCode('');
    }
  };

  const remove = async (row: SavedSheetRow): Promise<void> => {
    const ok = await useConfirmStore.getState().open({
      tone: 'danger',
      message: `Xóa bảng “${row.title}”? Mọi người đang giữ link sẽ mất quyền xem.`,
      confirmLabel: 'Xóa bảng',
    });
    if (!ok) return;
    setBusyCode(row.shareCode);
    try {
      const res = await request(`${baseUrl}/${row.shareCode}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(await readApiError(res, 'Không xóa được bảng chia sẻ'));
      setRows((prev) => prev.filter((item) => item.shareCode !== row.shareCode));
      setTotal((prev) => Math.max(0, prev - 1));
      notify.success('Đã xóa bảng chia sẻ');
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusyCode('');
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          {showOwner ? (
            <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
          ) : (
            <Archive className="h-3.5 w-3.5 text-brand-400" />
          )}
          {title}
        </p>
        <span className="text-[11px] text-slate-500">{total} bảng</span>
        {scopeToggle && (
          <div className="flex items-center gap-1">
            {(['all', 'mine'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setScope(value);
                  setPage(1);
                }}
                className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  scope === value
                    ? 'border-brand-500/50 bg-brand-500/10 text-brand-200'
                    : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                {value === 'all' ? 'Tất cả' : 'Của tôi'}
              </button>
            ))}
          </div>
        )}
        <label className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Mùa
          <select
            value={season}
            onChange={(event) => {
              setSeason(event.target.value);
              setPage(1);
            }}
            aria-label="Chọn mùa xem kho link chia tiền"
            className="rounded-lg border border-slate-700 bg-slate-950/70 px-2 py-1 text-[11px] font-bold normal-case tracking-normal text-slate-200 focus:border-brand-500 focus:outline-none"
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
        <label className="ml-auto flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2 focus-within:border-brand-500">
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Mã trận, tiêu đề hoặc ngày (12/2026)"
            className="w-60 min-w-0 bg-transparent py-1.5 text-[11px] text-white placeholder-slate-600 focus:outline-none"
          />
          {draft && (
            <button
              type="button"
              onClick={() => setDraft('')}
              title="Xóa từ tìm"
              className="text-slate-500 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
      </div>

      {loading && !rows.length ? (
        <p className="flex items-center gap-2 py-3 text-[11px] text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang tải danh sách…
        </p>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-[11px] text-slate-500">
          {search ? `Không có bảng nào khớp “${search}”.` : emptyText}
        </p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((row) => (
            <li
              key={row.shareCode}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5"
            >
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
                {row.roomCode ?? '—'}
              </span>
              {editingCode === row.shareCode ? (
                <input
                  autoFocus
                  value={editTitle}
                  onFocus={(event) => event.target.select()}
                  onChange={(event) => setEditTitle(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void rename(row);
                    if (event.key === 'Escape') setEditingCode('');
                  }}
                  maxLength={60}
                  className="w-56 min-w-0 rounded-md border border-brand-500/60 bg-slate-900 px-2 py-0.5 text-[11px] text-white focus:outline-none"
                />
              ) : (
                <span className="max-w-[14rem] truncate text-[11px] text-slate-300" title={row.title}>
                  {row.title}
                </span>
              )}
              {/* Admin cần tên trên mọi dòng; kho người chơi chỉ ghi tên khi đó là bảng của người khác. */}
              {(showOwner || (scopeToggle && !row.isMine)) && (
                <span className="text-[10px] text-slate-500">{row.ownerName ?? 'tài khoản đã xóa'}</span>
              )}
              <span className="text-[10px] text-slate-600">
                {row.teams} đội
                {row.exceptions ? ` · ${row.exceptions} ngoại lệ` : ''}
                {row.hasQr ? ' · QR' : ''} · {row.viewCount} lượt xem
              </span>
              <span className="text-[10px] text-slate-600">{sheetStamp(row.updatedAt)}</span>
              <div className="ml-auto flex items-center gap-1">
                {editingCode === row.shareCode ? (
                  <>
                    <button
                      type="button"
                      disabled={busyCode === row.shareCode}
                      onClick={() => void rename(row)}
                      title="Lưu tên mới"
                      className="rounded-lg border border-brand-500/40 bg-brand-500/10 p-1.5 text-brand-200 hover:text-white disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCode('')}
                      title="Không đổi tên"
                      className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <>
                    {onOpen && (
                      <button
                        type="button"
                        onClick={() => onOpen(row.shareCode)}
                        className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:text-white cursor-pointer"
                      >
                        <ExternalLink className="h-3 w-3" /> Mở
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => copyLink(row.shareCode)}
                      title="Copy link chia sẻ"
                      className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {row.canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCode(row.shareCode);
                            setEditTitle(row.title);
                          }}
                          title="Đổi tên bảng"
                          className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:text-white cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busyCode === row.shareCode}
                          onClick={() => void rotate(row.shareCode)}
                          title="Đổi link (thu hồi link cũ)"
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:text-white disabled:opacity-50 cursor-pointer"
                        >
                          Đổi link
                        </button>
                        <button
                          type="button"
                          disabled={busyCode === row.shareCode}
                          onClick={() => void remove(row)}
                          title="Xóa bảng"
                          className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:text-rose-200 disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Pagination currentPage={page} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} />
    </div>
  );
};
