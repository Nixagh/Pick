import React, { useEffect, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { ArrowLeft, Download, Loader2, Sparkles } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { notify } from '../store/useToastStore';
import { YearRecapGroupCard } from '../components/recap/YearRecapGroupCard';
import { YearRecapPersonalCard } from '../components/recap/YearRecapPersonalCard';
import {
  fetchUserYearRecap,
  fetchYearGroupRecap,
  type YearGroupRecap,
  type YearPersonalRecap,
} from '../lib/yearRecapApi';

const CARD_WIDTH = 1080;

const readYearFromPath = (): number => {
  const match = window.location.pathname.match(/\/recap\/(\d{4})/i);
  const year = match ? Number(match[1]) : new Date().getFullYear();
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : new Date().getFullYear();
};

/** Khung xem thẻ 1080px co vừa cột và nút tải PNG đúng kích thước gốc. */
const ScaledCard: React.FC<{
  title: string;
  fileName: string;
  children: React.ReactNode;
}> = ({ title, fileName, children }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.6);
  const [height, setHeight] = useState(700);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const measure = (): void => {
      const width = wrapRef.current?.clientWidth || 860;
      const nextScale = Math.min(1, width / CARD_WIDTH);
      setScale(nextScale);
      const cardHeight = cardRef.current?.scrollHeight || 1350;
      setHeight(Math.ceil(cardHeight * nextScale));
    };
    measure();
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (observer && wrapRef.current) observer.observe(wrapRef.current);
    if (observer && cardRef.current) observer.observe(cardRef.current);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [children]);

  const handleDownload = async (): Promise<void> => {
    if (!cardRef.current || exporting) return;
    setExporting(true);
    try {
      const dataUrl = await toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 1,
        backgroundColor: '#020617',
        width: CARD_WIDTH,
        height: cardRef.current.scrollHeight,
        skipFonts: true,
      });
      const anchor = document.createElement('a');
      anchor.href = dataUrl;
      anchor.download = fileName;
      anchor.click();
      notify.success('Đã tạo ảnh recap');
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Không tạo được ảnh recap');
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-cyan-300">
          <Sparkles className="h-3.5 w-3.5" />
          {title}
        </p>
        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-3 py-2 text-xs font-black text-slate-950 transition-colors hover:bg-brand-400 disabled:opacity-50 cursor-pointer"
        >
          {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          Tải ảnh PNG
        </button>
      </div>
      <div ref={wrapRef} className="mx-auto w-full max-w-[860px]">
        <div style={{ height }} className="overflow-hidden rounded-xl border border-slate-800 shadow-2xl">
          <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: CARD_WIDTH }}>
            <div ref={cardRef}>{children}</div>
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-[10px] text-slate-500">Ảnh xuất ở kích thước 1080px.</p>
    </section>
  );
};

export const RecapView: React.FC = () => {
  const { user, initialized, fetchMe } = useAuthStore();
  const [year, setYear] = useState<number>(readYearFromPath);
  const [group, setGroup] = useState<YearGroupRecap | null>(null);
  const [personal, setPersonal] = useState<YearPersonalRecap | null>(null);
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!initialized) void fetchMe();
  }, [initialized, fetchMe]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    setPersonal(null);
    const userId = user?.id;
    (async () => {
      try {
        const data = await fetchYearGroupRecap(year);
        if (!alive) return;
        setGroup(data.group);
        setAvailableYears(data.availableYears);
        if (userId) {
          const personalData = await fetchUserYearRecap(year, userId).catch(() => null);
          if (alive) setPersonal(personalData?.user || null);
        }
      } catch (err: any) {
        if (alive) {
          setGroup(null);
          setError(err?.message || 'Không tải được recap năm');
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [year, user?.id]);

  const changeYear = (nextYear: number): void => {
    setYear(nextYear);
    window.history.pushState({}, '', `/recap/${nextYear}`);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-cyan-500/20 bg-cyan-500/10 px-3 py-1 text-xs font-bold text-cyan-300">
            <Sparkles className="h-3.5 w-3.5" /> THÀNH TÍCH CẢ NĂM
          </p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-black text-white">Recap năm {year}</h2>
          <p className="mt-1 text-xs sm:text-sm text-slate-400">
            Tổng kết năm dương lịch từ các trận đã chốt đủ 3 đợt xếp hạng — không phụ thuộc mùa
            admin cắt thủ công.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/leaderboard"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Bảng xếp hạng
          </a>
          {availableYears.length > 1 && (
            <label className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Năm
              <select
                value={year}
                onChange={(event) => changeYear(Number(event.target.value))}
                aria-label="Chọn năm xem recap"
                className="rounded-xl border border-slate-700 bg-slate-950/70 px-2.5 py-2 text-xs font-bold normal-case tracking-normal text-slate-200 focus:border-brand-500 focus:outline-none"
              >
                {availableYears.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-20 text-slate-400">
          <Loader2 className="h-8 w-8 animate-spin text-cyan-400" />
          <span className="text-sm">Đang tổng hợp thành tích năm {year}...</span>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/60 p-8 text-center space-y-3">
          <p className="text-sm text-slate-300">{error}</p>
          {availableYears.length > 0 && (
            <p className="text-xs text-slate-500">
              Các năm đã có dữ liệu:{' '}
              {availableYears.map((item, index) => (
                <React.Fragment key={item}>
                  {index > 0 && ', '}
                  <button
                    type="button"
                    onClick={() => changeYear(item)}
                    className="font-bold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                  >
                    {item}
                  </button>
                </React.Fragment>
              ))}
            </p>
          )}
        </div>
      ) : group ? (
        <>
          <ScaledCard title={`Thành tích của hội · ${year}`} fileName={`recap-${year}-group.png`}>
            <YearRecapGroupCard group={group} year={year} />
          </ScaledCard>

          {personal ? (
            <ScaledCard
              title={`Thẻ cá nhân · ${personal.displayName} · ${year}`}
              fileName={`recap-${year}-${personal.displayName.replace(/\s+/g, '-')}.png`}
            >
              <YearRecapPersonalCard user={personal} year={year} />
            </ScaledCard>
          ) : (
            <p className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/60 p-5 text-center text-xs text-slate-400">
              {user
                ? `Bạn không có trận nào đã chốt trong năm ${year}.`
                : 'Đăng nhập để xem thẻ recap cá nhân của bạn trong năm này.'}
            </p>
          )}
        </>
      ) : null}
    </div>
  );
};
