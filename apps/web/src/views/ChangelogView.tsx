import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  Info,
  Loader2,
  RefreshCw,
  ScrollText,
  TriangleAlert,
} from 'lucide-react';
import {
  countChangelogPoints,
  formatChangelogDate,
  invalidateQueryCache,
  parseChangelogMarkdown,
  queryCache,
  sortChangelogEntries,
  type ChangelogBlock,
  type ChangelogEntryMeta,
  type ChangelogIndex,
  type ChangelogSegment,
} from '@banpick/shared';
import { useCachedQuery } from '../hooks/useCachedQuery';
import { CACHE_TTL, queryKeys } from '../lib/queryKeys';

const CHANGELOG_BASE = '/changelog';
/** Chỉ hiện tối đa bấy nhiêu mốc gần nhất; mốc cũ hơn nằm sau nút "Xem tất cả". */
const PREVIEW_COUNT = 2;

const isSafeFile = (file: string): boolean => /^[\w.-]+\.md$/.test(file);

const isEntry = (value: unknown): value is ChangelogEntryMeta => {
  const entry = value as Partial<ChangelogEntryMeta> | null;
  return !!entry && typeof entry.id === 'string' && typeof entry.title === 'string'
    && typeof entry.date === 'string' && typeof entry.file === 'string' && isSafeFile(entry.file);
};

const fetchChangelogIndex = async (): Promise<ChangelogIndex> => {
  const res = await fetch(`${CHANGELOG_BASE}/index.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Không đọc được danh sách mốc (${res.status})`);
  const data = (await res.json()) as Partial<ChangelogIndex>;
  return { entries: sortChangelogEntries(Array.isArray(data.entries) ? data.entries.filter(isEntry) : []) };
};

const fetchChangelogFile = (file: string): Promise<string> =>
  fetch(`${CHANGELOG_BASE}/${file}`, { cache: 'no-cache' }).then((res) => {
    if (!res.ok) throw new Error(`Không đọc được nội dung ${file} (${res.status})`);
    return res.text();
  });

const Segments: React.FC<{ segments: ChangelogSegment[] }> = ({ segments }) => (
  <>
    {segments.map((segment, index) => {
      if (segment.code) {
        return (
          <code key={index} className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[11px] text-brand-300">
            {segment.text}
          </code>
        );
      }
      if (segment.bold) {
        return <strong key={index} className="font-semibold text-white">{segment.text}</strong>;
      }
      return <React.Fragment key={index}>{segment.text}</React.Fragment>;
    })}
  </>
);

const Block: React.FC<{ block: ChangelogBlock }> = ({ block }) => {
  switch (block.kind) {
    case 'group':
      return (
        <h3 className="pt-1 text-[11px] font-bold uppercase tracking-wider text-brand-400">{block.title}</h3>
      );
    case 'bullets':
      return (
        <ul className="space-y-1.5">
          {block.items.map((item, index) => (
            <li key={index} className="flex gap-2 text-xs leading-relaxed text-slate-300">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-600" />
              <span>
                <Segments segments={item} />
              </span>
            </li>
          ))}
        </ul>
      );
    case 'steps':
      return (
        <ol className="space-y-1.5">
          {block.items.map((item, index) => (
            <li key={index} className="flex gap-2 text-xs leading-relaxed text-slate-300">
              <span className="mt-px w-4 shrink-0 text-right text-[11px] font-bold text-slate-500">{index + 1}.</span>
              <span>
                <Segments segments={item} />
              </span>
            </li>
          ))}
        </ol>
      );
    case 'note':
      return (
        <p className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-200">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <Segments segments={block.segments} />
          </span>
        </p>
      );
    default:
      return <p className="text-xs leading-relaxed text-slate-300"><Segments segments={block.segments} /></p>;
  }
};

const ReleaseCard: React.FC<{ entry: ChangelogEntryMeta; defaultOpen: boolean }> = ({ entry, defaultOpen }) => {
  const [open, setOpen] = useState(defaultOpen);
  const [blocks, setBlocks] = useState<ChangelogBlock[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Nội dung chỉ tải khi thẻ thực sự mở; thẻ mới nhất mở sẵn nên vẫn có fetch ngay lần đầu.
  // Không đưa `loading` vào deps: đổi state giữa chừng sẽ hủy cờ đang bay và treo bảng "đang tải".
  useEffect(() => {
    if (!open || blocks || error) return;
    const cacheKey = queryKeys.changelogFile(entry.file);
    const cached = queryCache.get<string>(cacheKey);
    if (cached && queryCache.isFresh(cacheKey, CACHE_TTL.changelog)) {
      setBlocks(parseChangelogMarkdown(cached.data));
      return;
    }
    setLoading(true);
    queryCache
      .fetch(cacheKey, () => fetchChangelogFile(entry.file))
      .then((result) => setBlocks(parseChangelogMarkdown(result.data)))
      .catch((err: any) => setError(err?.message || 'Không tải được nội dung'))
      .finally(() => setLoading(false));
  }, [blocks, entry.file, error, open]);

  const points = blocks ? countChangelogPoints(blocks) : 0;
  const summary = entry.summary || (points ? `${points} điểm cập nhật` : '');

  return (
    <article id={entry.id} className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-slate-800/40 cursor-pointer"
      >
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-500/15 text-brand-300">
          <ScrollText className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-bold text-white">{entry.title}</span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
              {formatChangelogDate(entry.date)}
            </span>
          </span>
          {!open && summary && <span className="mt-1 block text-xs text-slate-400">{summary}</span>}
        </span>
        <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="space-y-3 border-t border-slate-800 px-4 py-4">
          {loading && (
            <p className="flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang tải nội dung…
            </p>
          )}
          {!loading && error && (
            <p className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </p>
          )}
          {!loading && !error && blocks && blocks.length === 0 && (
            <p className="text-xs text-slate-500">Mốc này chưa có nội dung.</p>
          )}
          {!loading && !error && blocks?.map((block, index) => <Block key={index} block={block} />)}
        </div>
      )}
    </article>
  );
};

export const ChangelogView: React.FC = () => {
  const [showAll, setShowAll] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const { data, loading, error, refresh } = useCachedQuery<ChangelogIndex>({
    key: queryKeys.changelogIndex(),
    fetcher: fetchChangelogIndex,
    ttlMs: CACHE_TTL.changelog,
  });

  /** Nội dung tải theo từng thẻ nên làm mới phải xóa cả cache tệp và dựng lại thẻ. */
  const reloadAll = (): void => {
    invalidateQueryCache('changelog');
    setReloadToken((value) => value + 1);
    void refresh(true);
  };

  // Mảng rỗng phải dựng lại trong useMemo, nếu không `visible` mất tác dụng memo mỗi lần render.
  const entries = useMemo(() => data?.entries ?? [], [data]);
  const visible = useMemo(
    () => (showAll ? entries : entries.slice(0, PREVIEW_COUNT)),
    [entries, showAll],
  );
  const hidden = entries.length - visible.length;

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-5">
      <div className="flex items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-brand-500/20 bg-brand-500/10 px-3 py-1 text-xs font-bold text-brand-400">
            <ScrollText className="w-3.5 h-3.5" />
            <span>CẬP NHẬT PHIÊN BẢN</span>
          </div>
          <h2 className="text-2xl font-black text-white sm:text-3xl">Có gì mới</h2>
          <p className="text-xs text-slate-400 sm:text-sm">
            Những thay đổi theo từng mốc phát hành. Bấm vào một mốc để mở hoặc gập nội dung.
          </p>
        </div>
        <button
          type="button"
          onClick={reloadAll}
          disabled={loading}
          className="flex shrink-0 items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 p-2.5 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-700 hover:text-white cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Làm mới</span>
        </button>
      </div>

      {loading && !data && (
        <div className="space-y-3">
          {[0, 1, 2].map((index) => (
            <div key={index} className="h-20 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60" />
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          <TriangleAlert className="h-4 w-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={reloadAll}
            className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-1.5 font-bold text-rose-100 transition-colors hover:bg-rose-500/20 cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      )}

      {!loading && !error && data && entries.length === 0 && (
        <p className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-400">
          Chưa có mốc phát hành nào được công bố.
        </p>
      )}

      <div className="space-y-3">
        {visible.map((entry, index) => (
          <ReleaseCard key={`${reloadToken}:${entry.id}`} entry={entry} defaultOpen={index === 0} />
        ))}
      </div>

      {!loading && !error && entries.length > PREVIEW_COUNT && (
        <button
          type="button"
          onClick={() => setShowAll((value) => !value)}
          className="w-full rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-2.5 text-xs font-bold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer"
        >
          {showAll ? 'Thu gọn các mốc cũ' : `Xem tất cả ${hidden} mốc cũ hơn`}
        </button>
      )}
    </div>
  );
};
