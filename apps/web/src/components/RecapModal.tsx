import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toBlob, toPng } from 'html-to-image';
import type { BadgeView } from '@banpick/shared';
import { Download, Loader2, Share2, Sparkles, X } from 'lucide-react';
import { RecapCard } from './RecapCard';
import { useClans } from '../hooks/useClans';
import { useModalA11y } from '../hooks/useModalA11y';
import { fetchBadgesForUsers } from '../lib/authApi';
import { buildRecapModel } from '../lib/recapModel';
import { notify } from '../store/useToastStore';

interface Props {
  room: any;
  onClose: () => void;
}

const fileNameFor = (roomCode: string): string => {
  const date = new Date().toISOString().slice(0, 10);
  return `recap-${roomCode || 'match'}-${date}.png`;
};

export const RecapModal: React.FC<Props> = ({ room, onClose }) => {
  const model = useMemo(() => buildRecapModel(room), [room]);
  const { clans } = useClans();
  const [badgesByUser, setBadgesByUser] = useState<Record<string, BadgeView[]>>({});
  const [loadingBadges, setLoadingBadges] = useState(false);
  const [exporting, setExporting] = useState<'png' | 'share' | null>(null);
  const [scale, setScale] = useState(0.5);
  const [previewHeight, setPreviewHeight] = useState(675);
  const cardRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const containerRef = useModalA11y<HTMLDivElement>(onClose);

  const userIds = useMemo(
    () =>
      [
        ...new Set(
          (model?.teams || [])
            .flatMap((team) => team.players)
            .map((player) => player.userId)
            .filter((userId): userId is string => !!userId)
        ),
      ],
    [model]
  );

  useEffect(() => {
    let cancelled = false;
    if (userIds.length === 0) {
      setBadgesByUser({});
      return;
    }
    setLoadingBadges(true);
    fetchBadgesForUsers(userIds)
      .then((data) => {
        if (!cancelled) setBadgesByUser(data);
      })
      .catch(() => {
        if (!cancelled) setBadgesByUser({});
      })
      .finally(() => {
        if (!cancelled) setLoadingBadges(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userIds]);

  useEffect(() => {
    const updateScale = () => {
      const width = previewRef.current?.clientWidth || 540;
      setScale(Math.min(1, width / 1080));
      const height = cardRef.current?.scrollHeight || 1350;
      setPreviewHeight(height * Math.min(1, width / 1080));
    };
    updateScale();
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(updateScale)
        : null;
    if (observer && previewRef.current) observer.observe(previewRef.current);
    if (observer && cardRef.current) observer.observe(cardRef.current);
    window.addEventListener('resize', updateScale);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, [badgesByUser, clans, model]);

  if (!model) {
    return createPortal(
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/80 p-4" onClick={onClose}>
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-300">
          Không đủ dữ liệu để tạo recap trận này.
        </div>
      </div>,
      document.body
    );
  }

  const getImage = async (kind: 'png' | 'blob') => {
    if (!cardRef.current) throw new Error('Chưa sẵn sàng để tạo ảnh');
    const options = {
      cacheBust: true,
      pixelRatio: 1,
      backgroundColor: '#020617',
      width: 1080,
      height: cardRef.current.scrollHeight,
      // Tránh fetch Google Fonts bị CSP chặn; card dùng font hệ thống dự phòng.
      skipFonts: true,
    };
    return kind === 'png' ? toPng(cardRef.current, options) : toBlob(cardRef.current, options);
  };

  const handleDownload = async () => {
    if (exporting) return;
    setExporting('png');
    try {
      const dataUrl = await getImage('png');
      if (typeof dataUrl !== 'string') throw new Error('Không tạo được ảnh');
      const anchor = document.createElement('a');
      anchor.href = dataUrl;
      anchor.download = fileNameFor(model.roomCode);
      anchor.click();
      notify.success('Đã tạo ảnh recap');
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Không tạo được ảnh recap');
    } finally {
      setExporting(null);
    }
  };

  const handleShare = async () => {
    if (exporting) return;
    setExporting('share');
    try {
      const blob = await getImage('blob');
      if (!(blob instanceof Blob)) throw new Error('Không tạo được ảnh');
      const file = new File([blob], fileNameFor(model.roomCode), { type: 'image/png' });
      const shareData = {
        title: `Recap trận ${model.roomCode}`,
        text: 'Recap trận đấu AutoChess BanPick',
        files: [file],
      };
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
        share?: (data: ShareData) => Promise<void>;
      };
      if (nav.share && (!nav.canShare || nav.canShare(shareData))) {
        await nav.share(shareData);
      } else {
        await handleDownload();
      }
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') {
        notify.error(error instanceof Error ? error.message : 'Không chia sẻ được ảnh recap');
      }
    } finally {
      setExporting(null);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 p-3 sm:p-6 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Recap trận ${model.roomCode}`}
        className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-purple-300">
              <Sparkles className="h-3.5 w-3.5" />
              Recap trận
            </p>
            <h2 className="truncate font-mono text-lg font-black text-white">Phòng {model.roomCode}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng recap"
            className="rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-slate-950/40 p-3 sm:p-5">
          <div ref={previewRef} className="mx-auto w-full max-w-[540px]">
            <div style={{ height: previewHeight }} className="overflow-hidden rounded-xl border border-slate-800 shadow-2xl">
              <div
                style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: 1080 }}
              >
                <div ref={cardRef}>
                  <RecapCard model={model} clans={clans} badgesByUser={badgesByUser} />
                </div>
              </div>
            </div>
          </div>
          <p className="mt-2 text-center text-[10px] text-slate-500">
            Ảnh xuất ở kích thước 1080px · {loadingBadges ? 'Đang tải huy hiệu...' : 'Sẵn sàng tải xuống'}
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-800 p-3 sm:flex-row sm:justify-end sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            disabled={exporting !== null}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-purple-500/30 bg-purple-500/10 px-4 py-2.5 text-xs font-bold text-purple-200 transition-colors hover:bg-purple-500/20 disabled:opacity-50"
          >
            {exporting === 'share' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
            Chia sẻ
          </button>
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={exporting !== null}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-xs font-black text-slate-950 transition-colors hover:bg-brand-400 disabled:opacity-50"
          >
            {exporting === 'png' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Tải ảnh PNG
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
