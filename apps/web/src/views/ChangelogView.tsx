import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Info, Loader2, RefreshCw, ScrollText, TriangleAlert } from 'lucide-react';
import {
  CHANGELOG_TRACK_LABELS,
  countChangelogPoints,
  formatAppVersion,
  formatChangelogDate,
  invalidateQueryCache,
  parseChangelogMarkdown,
  queryCache,
  sortChangelogEntries,
  type ChangelogBlock,
  type ChangelogEntryMeta,
  type ChangelogIndex,
  type ChangelogSegment,
  type ChangelogTrack,
} from '@banpick/shared';
import { useCachedQuery } from '../hooks/useCachedQuery';
import { CACHE_TTL, queryKeys } from '../lib/queryKeys';

const CHANGELOG_BASE = '/changelog';
/** Ngưỡng `lg:` của Tailwind: trên ngưỡng này là cột tab dọc, dưới là dải tab ngang. */
const WIDE_QUERY = '(min-width: 1024px)';

const isSafeFile = (file: string): boolean => /^[\w.-]+\.md$/.test(file);

const isEntry = (value: unknown): value is ChangelogEntryMeta => {
  const entry = value as Partial<ChangelogEntryMeta> | null;
  return !!entry && typeof entry.id === 'string' && typeof entry.title === 'string'
    && typeof entry.date === 'string' && typeof entry.file === 'string' && isSafeFile(entry.file);
};

/** Route dùng version khi mốc có version, dùng id cho dữ liệu cũ chưa được gán số. */
const slugOf = (entry: ChangelogEntryMeta): string => (entry.version ?? entry.id).toLowerCase();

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

/** `aria-orientation` phải khớp layout thật nên đo từ bề rộng cửa sổ, không suy từ CSS. */
const useIsWide = (): boolean => {
  const read = (): boolean => window.matchMedia(WIDE_QUERY).matches;
  const [wide, setWide] = useState(read);
  useEffect(() => {
    const onChange = (): void => setWide(read());
    window.addEventListener('resize', onChange);
    // Trang có thể được dựng lúc chưa có viewport thật (tab ẩn), nên đo lại sau khi mount.
    onChange();
    return () => window.removeEventListener('resize', onChange);
  }, []);
  return wide;
};

type GroupBlock = Extract<ChangelogBlock, { kind: 'group' }>;

/**
 * Một tiêu đề nhóm kèm các khối nội dung thuộc nó. Bộ lọc phải ẩn theo cụm, nếu không
 * phần chữ rơi lại vào nhóm phía trên và đọc thành sai nội dung.
 */
interface Section {
  track: ChangelogTrack | null;
  heading: GroupBlock | null;
  blocks: ChangelogBlock[];
}

const buildSections = (blocks: ChangelogBlock[]): Section[] => {
  const sections: Section[] = [];
  for (const block of blocks) {
    if (block.kind === 'group') {
      sections.push({ track: block.track, heading: block, blocks: [] });
    } else if (sections.length > 0) {
      sections[sections.length - 1].blocks.push(block);
    } else {
      // Chữ đứng trước tiêu đề đầu tiên không thuộc trục nào, luôn hiển thị.
      sections.push({ track: null, heading: null, blocks: [block] });
    }
  }
  return sections;
};

/** Màu nhãn trục — chỉ dùng token có thật trong theme (`emerald` thuộc palette mặc định). */
const TRACK_TONE: Record<ChangelogTrack, string> = {
  func: 'border-slate-700 bg-slate-800 text-slate-400',
  ui: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
};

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
        <h3 className="flex items-center gap-2 pt-1 text-[11px] font-bold uppercase tracking-wider text-brand-400">
          <span>{block.title}</span>
          <span
            className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-bold normal-case tracking-normal ${TRACK_TONE[block.track]}`}
          >
            {CHANGELOG_TRACK_LABELS[block.track]}
          </span>
        </h3>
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

interface ChangelogViewProps {
  /** Slug trên URL `/changelog/<slug>`; rỗng nghĩa là chưa mốc nào được chọn. */
  slug: string;
  onSelect: (slug: string) => void;
}

export const ChangelogView: React.FC<ChangelogViewProps> = ({ slug, onSelect }) => {
  const wide = useIsWide();
  const [reloadToken, setReloadToken] = useState(0);
  const [blocks, setBlocks] = useState<ChangelogBlock[] | null>(null);
  const [bodyLoading, setBodyLoading] = useState(false);
  const [bodyError, setBodyError] = useState('');
  const [trackFilter, setTrackFilter] = useState<ChangelogTrack | 'all'>('all');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const { data, loading, error, refresh } = useCachedQuery<ChangelogIndex>({
    key: queryKeys.changelogIndex(),
    fetcher: fetchChangelogIndex,
    ttlMs: CACHE_TTL.changelog,
  });

  /** Nội dung tải theo mốc nên làm mới phải xóa cả cache tệp lẫn dựng lại panel. */
  const reloadAll = (): void => {
    invalidateQueryCache('changelog');
    setReloadToken((value) => value + 1);
    void refresh(true);
  };

  // Mảng rỗng phải dựng lại trong useMemo, nếu không `entries` mất tác dụng memo mỗi lần render.
  const entries = useMemo(() => data?.entries ?? [], [data]);
  const routeEntry = useMemo(() => {
    const needle = slug.trim().toLowerCase();
    if (!needle) return null;
    return entries.find((entry) => entry.id.toLowerCase() === needle || slugOf(entry) === needle) ?? null;
  }, [entries, slug]);

  const selected = routeEntry ?? entries[0] ?? null;
  const latest = entries[0] ?? null;
  const selectedIndex = selected ? entries.findIndex((entry) => entry.id === selected.id) : -1;

  useEffect(() => {
    if (!selected) {
      setBlocks(null);
      setBodyError('');
      setBodyLoading(false);
      return;
    }
    const cacheKey = queryKeys.changelogFile(selected.file);
    const cached = queryCache.get<string>(cacheKey);
    if (cached && queryCache.isFresh(cacheKey, CACHE_TTL.changelog)) {
      setBlocks(parseChangelogMarkdown(cached.data));
      setBodyError('');
      setBodyLoading(false);
      return;
    }
    let cancelled = false;
    setBlocks(null);
    setBodyError('');
    setBodyLoading(true);
    queryCache
      .fetch(cacheKey, () => fetchChangelogFile(selected.file))
      .then((result) => {
        if (!cancelled) setBlocks(parseChangelogMarkdown(result.data));
      })
      .catch((err: any) => {
        if (!cancelled) setBodyError(err?.message || 'Không tải được nội dung');
      })
      .finally(() => {
        if (!cancelled) setBodyLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken, selected]);

  // Tab đang chọn phải nằm trong tầm nhìn của dải cuộn, cả dọc lẫn ngang.
  useEffect(() => {
    if (selectedIndex >= 0) tabRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedIndex]);

  const focusTab = (index: number): void => {
    const entry = entries[index];
    if (!entry) return;
    onSelect(slugOf(entry));
    tabRefs.current[index]?.focus();
  };

  const handleRailKeyDown = (event: React.KeyboardEvent): void => {
    if (selectedIndex < 0) return;
    const key = event.key;
    if (key === 'ArrowDown' || key === 'ArrowRight') {
      event.preventDefault();
      focusTab(Math.min(entries.length - 1, selectedIndex + 1));
    } else if (key === 'ArrowUp' || key === 'ArrowLeft') {
      event.preventDefault();
      focusTab(Math.max(0, selectedIndex - 1));
    } else if (key === 'Home') {
      event.preventDefault();
      focusTab(0);
    } else if (key === 'End') {
      event.preventDefault();
      focusTab(entries.length - 1);
    }
  };

  const points = blocks ? countChangelogPoints(blocks) : 0;
  const sections = useMemo(() => buildSections(blocks ?? []), [blocks]);
  const trackPoints = useMemo(() => {
    const acc: Record<ChangelogTrack, number> = { func: 0, ui: 0 };
    for (const section of sections) {
      if (section.track) acc[section.track] += countChangelogPoints(section.blocks);
    }
    return acc;
  }, [sections]);
  // Chọn một trục rồi chuyển mốc có thể rơi vào mốc không có trục đó, nên bộ lọc thật
  // phải suy lại từ dữ liệu của mốc đang xem thay vì giữ nguyên lựa chọn cũ.
  const activeFilter: ChangelogTrack | 'all' =
    trackFilter !== 'all' && trackPoints[trackFilter] > 0 ? trackFilter : 'all';
  const visibleSections =
    activeFilter === 'all' ? sections : sections.filter((section) => !section.track || section.track === activeFilter);
  const shownPoints =
    activeFilter === 'all' ? points : visibleSections.reduce((sum, section) => sum + countChangelogPoints(section.blocks), 0);
  const isStale = !!selected && !!latest && selected.id !== latest.id;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-5">
      <div className="flex items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-brand-500/20 bg-brand-500/10 px-3 py-1 text-xs font-bold text-brand-400">
            <ScrollText className="w-3.5 h-3.5" />
            <span>CẬP NHẬT PHIÊN BẢN</span>
            <span className="font-mono text-[11px] font-semibold text-slate-400">v{__APP_VERSION__}</span>
          </div>
          <h2 className="text-2xl font-black text-white sm:text-3xl">Có gì mới</h2>
          <p className="text-xs text-slate-400 sm:text-sm">
            Chọn một mốc để xem chi tiết. Mỗi mốc có link riêng dạng <code className="font-mono text-[11px] text-brand-300">/changelog/v1.4.0</code>.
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
        <div className="grid gap-4 lg:grid-cols-[15rem,minmax(0,1fr)]">
          <div className="flex gap-2 lg:flex-col">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="h-14 w-40 shrink-0 animate-pulse rounded-xl border border-slate-800 bg-slate-900/60" />
            ))}
          </div>
          <div className="h-64 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60" />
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

      {entries.length > 0 && (
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[15rem,minmax(0,1fr)] lg:items-start lg:gap-4">
          <div
            role="tablist"
            aria-label="Danh sách mốc phát hành"
            aria-orientation={wide ? 'vertical' : 'horizontal'}
            onKeyDown={handleRailKeyDown}
            className="sticky top-[var(--site-header-h,64px)] z-30 -mx-4 flex gap-2 overflow-x-auto bg-slate-950/95 px-4 py-2 backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:top-[calc(var(--site-header-h,64px)_+_0.75rem)] lg:max-h-[calc(100vh_-_var(--site-header-h,64px)_-_2.5rem)] lg:flex-col lg:gap-1.5 lg:overflow-x-hidden lg:overflow-y-auto lg:border-r lg:border-slate-800 lg:px-0 lg:py-0 lg:pr-3 lg:[scrollbar-width:thin] lg:[&::-webkit-scrollbar]:block"
          >
            {entries.map((entry, index) => {
              const isActive = entry.id === selected?.id;
              return (
                <button
                  key={entry.id}
                  ref={(node) => {
                    tabRefs.current[index] = node;
                  }}
                  type="button"
                  role="tab"
                  id={`changelog-tab-${entry.id}`}
                  aria-selected={isActive}
                  aria-controls="changelog-panel"
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => onSelect(slugOf(entry))}
                  className={`w-40 shrink-0 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer lg:w-auto ${
                    isActive
                      ? 'border-brand-500/40 bg-brand-500/10 text-white'
                      : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                  }`}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-brand-300">
                      {formatAppVersion(entry.version ?? entry.id)}
                    </span>
                    <span className="text-[10px] whitespace-nowrap text-slate-500">{formatChangelogDate(entry.date)}</span>
                  </span>
                  <span className="mt-1 block text-xs font-semibold leading-snug line-clamp-2">{entry.title}</span>
                </button>
              );
            })}
          </div>

          <section
            id="changelog-panel"
            role="tabpanel"
            aria-labelledby={selected ? `changelog-tab-${selected.id}` : undefined}
            tabIndex={0}
            className="min-w-0 space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 focus:outline-none focus-visible:ring-1 focus-visible:ring-brand-500/50"
          >
            {slug.trim() && !routeEntry && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-200">
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Không có mốc nào tên “{slug.trim()}” trong danh sách, nên đang mở mốc mới nhất
                  {latest ? ` (${formatAppVersion(latest.version ?? latest.id)}).` : '.'}
                </span>
              </p>
            )}

            {selected && (
              <div className="space-y-1 border-b border-slate-800 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-brand-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-brand-300">
                    {formatAppVersion(selected.version ?? selected.id)}
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                    {formatChangelogDate(selected.date)}
                  </span>
                  {points > 0 && (
                    <span className="text-[10px] text-slate-500">
                      {activeFilter === 'all' ? points : `${shownPoints}/${points}`} điểm cập nhật
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-white sm:text-lg">{selected.title}</h3>
              </div>
            )}

            {!bodyLoading && !bodyError && sections.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo trục thay đổi">
                {([
                  ['all', 'Tất cả'],
                  ['func', CHANGELOG_TRACK_LABELS.func],
                  ['ui', CHANGELOG_TRACK_LABELS.ui],
                ] as const).map(([key, label]) => {
                  const count = key === 'all' ? points : trackPoints[key];
                  const isActive = activeFilter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTrackFilter(key)}
                      disabled={count === 0}
                      aria-pressed={isActive}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        count === 0
                          ? 'cursor-not-allowed opacity-40'
                          : 'cursor-pointer'
                      } ${
                        isActive
                          ? 'border-brand-500/40 bg-brand-500/15 text-emerald-300'
                          : 'border-slate-700 bg-slate-800/60 text-slate-400 hover:bg-slate-700 hover:text-white'
                      }`}
                    >
                      {label}
                      <span className="ml-1 font-mono text-[10px] opacity-70">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {isStale && latest && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2 text-[11px] text-slate-300">
                <Info className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="flex-1">
                  Bạn đang xem {formatAppVersion(selected?.version ?? selected?.id)} — bản hiện tại là{' '}
                  {formatAppVersion(latest.version ?? latest.id)}.
                </span>
                <button
                  type="button"
                  onClick={() => onSelect(slugOf(latest))}
                  className="inline-flex items-center gap-1 rounded-lg border border-brand-500/40 bg-brand-500/10 px-2 py-1 font-bold text-brand-300 transition-colors hover:bg-brand-500/20 cursor-pointer"
                >
                  Về bản mới nhất
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            )}

            {bodyLoading && (
              <p className="flex items-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang tải nội dung…
              </p>
            )}
            {!bodyLoading && bodyError && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                <TriangleAlert className="h-3.5 w-3.5 shrink-0" />
                <span className="flex-1">{bodyError}</span>
                <button
                  type="button"
                  onClick={reloadAll}
                  className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-2.5 py-1 font-bold text-rose-100 transition-colors hover:bg-rose-500/20 cursor-pointer"
                >
                  Thử lại
                </button>
              </div>
            )}
            {!bodyLoading && !bodyError && blocks && blocks.length === 0 && (
              <p className="text-xs text-slate-500">Mốc này chưa có nội dung.</p>
            )}
            {!bodyLoading &&
              !bodyError &&
              visibleSections.map((section, index) => (
                <React.Fragment key={index}>
                  {section.heading && <Block block={section.heading} />}
                  {section.blocks.map((block, inner) => (
                    <Block key={inner} block={block} />
                  ))}
                </React.Fragment>
              ))}
          </section>
        </div>
      )}
    </div>
  );
};
