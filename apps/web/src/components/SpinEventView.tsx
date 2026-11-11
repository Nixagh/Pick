import React, { useCallback, useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import { PickEventType, spinTimelineFor, SpinTheme, dialogueSeedFor, speakDialogue } from '@banpick/shared';
import { useRoomStore } from '../store/useRoomStore';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerName } from './PlayerName';
import { ParkFigure, ParkMood, ParkNameTag } from './spin/ParkCharacter';
import { ParkScene, SCENE_PALETTES } from './spin/ParkScene';
import { EventEffects, StagePoint } from './spin/EventEffects';
import { SkibidiScene, SKIBIDI_WATER } from './spin/SkibidiScene';
import { useParkWander } from '../hooks/useParkWander';
import { playSfx, SfxName } from '../lib/sfx';
import { Crosshair, Disc, ShieldAlert, Sparkles, Sun, Toilet, Trophy, Users, Wind, Zap } from 'lucide-react';

type Phase = 'intro' | 'panic' | 'freeze' | 'feint' | 'lock' | 'capture' | 'done';

const CAPTURE_SFX: Record<PickEventType, SfxName> = {
  ufo: 'capture.ufo',
  lightning: 'capture.lightning',
  sunbeam: 'capture.sunbeam',
  police: 'capture.police',
  tornado: 'capture.tornado',
  skibidi: 'capture.skibidi',
  hunter: 'capture.hunter',
};

/** Hướng phóng lên của từng winner — xoay vòng theo chỉ số để 4 lượt xả không giống nhau. */
const LAUNCH_VARIANTS = [
  { dx: -78, dy: -250, spin: 1 },
  { dx: 64, dy: -306, spin: -1 },
  { dx: -24, dy: -214, spin: 2 },
  { dx: 96, dy: -268, spin: -2 },
] as const;

const EVENT_META = {
  ufo: {
    name: 'ĐĨA BAY UFO',
    badge: 'UFO ĐÓN LÊN',
    icon: Disc,
    text: 'text-emerald-300',
    soft: 'bg-emerald-500/15 border-emerald-400/40',
    captureTitle: 'UFO ĐANG HÚT',
  },
  lightning: {
    name: 'THIÊN LÔI GIÁNG SẤM',
    badge: 'SÉT ĐÁNH TRÚNG',
    icon: Zap,
    text: 'text-amber-300',
    soft: 'bg-amber-500/15 border-amber-400/40',
    captureTitle: 'SÉT ĐANG GIÁNG XUỐNG',
  },
  sunbeam: {
    name: 'HÀO QUANG THIÊN ĐÀNG',
    badge: 'HÀO QUANG CHIẾU',
    icon: Sun,
    text: 'text-yellow-200',
    soft: 'bg-yellow-400/15 border-yellow-300/40',
    captureTitle: 'HÀO QUANG ĐANG NÂNG',
  },
  police: {
    name: 'CẢNH SÁT ĐỘT KÍCH',
    badge: 'CẢNH SÁT BẮT',
    icon: ShieldAlert,
    text: 'text-sky-300',
    soft: 'bg-sky-500/15 border-sky-400/40',
    captureTitle: 'CẢNH SÁT ĐANG ÁP GIẢI',
  },
  tornado: {
    name: 'CƠN LỐC XOÁY CUỐN',
    badge: 'CƠN LỐC CUỐN',
    icon: Wind,
    text: 'text-teal-300',
    soft: 'bg-teal-500/15 border-teal-400/40',
    captureTitle: 'LỐC XOÁY ĐANG CUỐN',
  },
  skibidi: {
    name: 'BỒN CẦU SKIBIDI',
    badge: 'XẢ NƯỚC CUỐN ĐI',
    icon: Toilet,
    text: 'text-cyan-200',
    soft: 'bg-cyan-500/15 border-cyan-300/40',
    captureTitle: 'BỒN CẦU ĐANG XẢ',
  },
  hunter: {
    name: 'XẠ THỦ NGẮM BẮN',
    badge: 'TRÚNG PHÁT ĐẠN ĐẦU',
    icon: Crosshair,
    text: 'text-rose-300',
    soft: 'bg-rose-500/15 border-rose-400/40',
    captureTitle: 'XẠ THỦ ĐANG NGẮM',
  },
} as const satisfies Record<PickEventType, {
  name: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
  text: string;
  soft: string;
  captureTitle: string;
}>;

/** Lời dẫn chuyện ba pha đầu, riêng cho từng sự kiện. */
const EVENT_STORY = {
  ufo: {
    intro: 'Một luồng khí lạ đang tràn qua công viên.',
    panic: 'Có thứ gì đó vừa lượn qua bầu trời công viên...',
    freeze: 'Mục tiêu đang bị quét từ trên cao.',
  },
  lightning: {
    intro: 'Mây đen kéo tới, không khí đứng lại.',
    panic: 'Trời gầm một tiếng, mọi người tá hỏa!',
    freeze: 'Tia sét đang chọn chỗ giáng xuống.',
  },
  sunbeam: {
    intro: 'Một vệt sáng kỳ lạ chạm xuống đám đông.',
    panic: 'Ánh sáng chói lòa, không ai đứng yên được!',
    freeze: 'Hào quang đang soi tìm người xứng đáng.',
  },
  police: {
    intro: 'Đèn xanh đỏ hắt lên hàng cây cuối công viên.',
    panic: 'Còi báo động rú lên, mọi người chạy tứ tán!',
    freeze: 'Xe đang cập bờ, mục tiêu bị soi.',
  },
  tornado: {
    intro: 'Trời quay vòng vòng, lá cuốn thành từng dải.',
    panic: 'Một cột xoáy khổng lồ vừa chạm đất!',
    freeze: 'Cơn lốc đang khoanh vùng từng người.',
  },
  skibidi: {
    intro: 'Một chiếc bồn cầu khổng lồ vừa mọc giữa công viên.',
    panic: 'Nước xiết quá, chân mọi người trượt hết rồi!',
    freeze: 'Cả đám đang xoáy tròn quanh lòng cầu.',
  },
  hunter: {
    intro: 'Có ai đó đang quan sát công viên từ rất xa.',
    panic: 'Một đường ngắm vừa quét ngang qua đầu!',
    freeze: 'Ống nhắm đang dò từng người một.',
  },
} as const satisfies Record<PickEventType, { intro: string; panic: string; freeze: string }>;

export const SpinEventView: React.FC = () => {
  const { roomState } = useRoomStore();
  const [phase, setPhase] = useState<Phase>('intro');
  const [activeTargetId, setActiveTargetId] = useState<string | null>(null);
  const [targetPoint, setTargetPoint] = useState<StagePoint | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [capturedIds, setCapturedIds] = useState<string[]>([]);
  const [feintIndex, setFeintIndex] = useState(-1);
  const [currentWinnerIndex, setCurrentWinnerIndex] = useState(-1);
  const [showCelebration, setShowCelebration] = useState(false);

  const allPlayers = useMemo(() => roomState?.allPlayers || [], [roomState]);
  const playerIds = useMemo(() => allPlayers.map((player) => player.id), [allPlayers]);
  const spinResult = roomState?.spinState?.spinResult;
  const theme: SpinTheme = spinResult?.theme || roomState?.config?.spinTheme || 'GLOOMY';
  const eventType: PickEventType = spinResult?.event || 'ufo';
  const timeline = useMemo(() => spinTimelineFor(eventType), [eventType]);
  const feints = useMemo(() => spinResult?.feints || [], [spinResult]);
  const winnerIds = useMemo(
    () => spinResult?.winnerIds || roomState?.spinResultPlayerIds || [],
    [spinResult, roomState?.spinResultPlayerIds],
  );
  const feintsByWinner = useMemo(() => {
    const grouped: (typeof feints)[] = winnerIds.map(() => []);
    feints.forEach((feint) => {
      const index = Math.min(Math.max(feint.winnerIndex ?? 0, 0), grouped.length - 1);
      if (grouped[index]) grouped[index].push(feint);
    });
    return grouped;
  }, [feints, winnerIds]);

  const motionMode = phase === 'panic' ? 'panic' : phase === 'intro' ? 'wander' : 'frozen';
  const { stageRef, registerAgent, getPosition } = useParkWander(playerIds, motionMode);

  useEffect(() => {
    window.scrollTo(0, 0);
    const frame = requestAnimationFrame(() => window.scrollTo(0, 0));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    playSfx('spin.start');
  }, []);

  const activePlayer = allPlayers.find((player) => player.id === activeTargetId);
  const meta = EVENT_META[eventType];
  const story = EVENT_STORY[eventType];
  const palette = SCENE_PALETTES[theme];
  const EventIcon = meta.icon;
  const dialogueSeed = spinResult?.dialogueSeed ?? 0;

  // Thoại là phụ đề diễn cảm; seed do server phát nên mọi máy cùng một câu.
  const speechByPlayer = useMemo(() => {
    const lines: Record<string, string> = {};
    if (phase === 'intro' || phase === 'panic') {
      for (const player of allPlayers) {
        const seed = dialogueSeedFor(dialogueSeed, `${player.id}:tease`);
        // Chỉ khoảng 1/4 số người lên tiếng để màn hình không loạn chữ.
        if (seed % 4 !== 0) continue;
        const line = speakDialogue(eventType, 'tease', seed);
        if (line) lines[player.id] = line;
      }
      return lines;
    }
    if (!activeTargetId) return lines;
    if (phase === 'feint') {
      const line = speakDialogue(
        eventType,
        'feint',
        dialogueSeedFor(dialogueSeed, activeTargetId)
      );
      if (line) lines[activeTargetId] = line;
      return lines;
    }
    if (phase === 'lock' || phase === 'capture') {
      const line = speakDialogue(
        eventType,
        'picked',
        dialogueSeedFor(dialogueSeed, activeTargetId)
      );
      if (line) lines[activeTargetId] = line;
    }
    return lines;
  }, [phase, activeTargetId, allPlayers, dialogueSeed, eventType]);

  const timelineKey = spinResult
    ? [
        spinResult.event,
        spinResult.theme,
        winnerIds.join(','),
        feints
          .map(
            (feint) =>
              `${feint.winnerIndex}:${feint.targetId}:${feint.isPlotTwist ? 1 : 0}`,
          )
          .join(','),
      ].join('|')
    : 'none';

  const lockTarget = useCallback(
    (id: string) => {
      setActiveTargetId(id);
      setTargetPoint(getPosition(id) || { x: 50, y: 55 });
    },
    [getPosition],
  );

  useEffect(() => {
    if (!spinResult) return;
    let cancelled = false;
    const timeouts: number[] = [];
    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        timeouts.push(window.setTimeout(resolve, ms));
      });

    const run = async () => {
      setPhase('intro');
      setActiveTargetId(null);
      setTargetPoint(null);
      setIsCapturing(false);
      setCapturedIds([]);
      setFeintIndex(-1);
      setCurrentWinnerIndex(-1);
      setShowCelebration(false);

      await sleep(timeline.intro);
      if (cancelled) return;

      setPhase('panic');
      playSfx('spin.panic');
      await sleep(timeline.panic);
      if (cancelled) return;

      setPhase('freeze');
      playSfx('spin.freeze');
      await sleep(timeline.freeze);
      if (cancelled) return;

      if (winnerIds.length === 0) {
        setPhase('done');
        setShowCelebration(true);
        return;
      }

      // Every winner gets their own feint round before the real lock, so the
      // whole Top N lineup goes through the "nhấp nhả" tease.
      let feintCursor = 0;
      for (let i = 0; i < winnerIds.length; i++) {
        if (cancelled) return;
        const winnerId = winnerIds[i];
        const isFirst = i === 0;
        const roundFeints = feintsByWinner[i] || [];
        setCurrentWinnerIndex(i);

        for (let f = 0; f < roundFeints.length; f++) {
          if (cancelled) return;
          setPhase('feint');
          setFeintIndex(feintCursor);
          lockTarget(roundFeints[f].targetId);
          // skibidi không "nhấp nhả" bằng đèn: nước ngập cổ chân mồi rồi rút xuống.
          playSfx(eventType === 'skibidi' ? 'skibidi.gurgle' : 'spin.feint');
          await sleep(timeline.feintTease);
          if (cancelled) return;
          await sleep(timeline.feintGap);
          if (cancelled) return;
          feintCursor += 1;
        }
        setFeintIndex(feintCursor);

        setPhase('lock');
        lockTarget(winnerId);
        playSfx('spin.lock');
        await sleep(isFirst ? timeline.winnerLock : timeline.winnerRevealLock);
        if (cancelled) return;

        const captureDuration = isFirst ? timeline.winnerCapture : timeline.winnerRevealCapture;
        setPhase('capture');
        setIsCapturing(true);
        playSfx(CAPTURE_SFX[eventType]);
        if (eventType === 'skibidi') {
          // Tiếng "SKIBIDI DA" rơi đúng lúc model bay lên (60% cú xả), không phải lúc bắt đầu.
          timeouts.push(
            window.setTimeout(() => {
              if (!cancelled) playSfx('skibidi.launch');
            }, Math.round(captureDuration * 0.6))
          );
        }
        await sleep(captureDuration);
        if (cancelled) return;

        setIsCapturing(false);
        setCapturedIds((previous) => [...previous, winnerId]);
        await sleep(timeline.winnerGap);
        if (cancelled) return;
      }

      setActiveTargetId(null);
      setTargetPoint(null);
      setPhase('done');
      playSfx('spin.winner');
      await sleep(timeline.celebrateDelay);
      if (cancelled) return;
      setShowCelebration(true);
    };

    run();

    return () => {
      cancelled = true;
      timeouts.forEach((timeout) => window.clearTimeout(timeout));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timelineKey]);

  useEffect(() => {
    if (!showCelebration) return;
    playSfx('celebrate');
    const colors = ['#a855f7', '#22d3ee', '#fbbf24', '#f472b6', '#4ade80'];
    confetti({
      particleCount: 130,
      spread: 80,
      origin: { y: 0.62 },
      colors,
      scalar: 0.95,
    });
    const leftBurst = window.setTimeout(() => {
      confetti({ particleCount: 70, angle: 60, spread: 55, origin: { x: 0, y: 0.72 }, colors });
    }, 260);
    const rightBurst = window.setTimeout(() => {
      confetti({ particleCount: 70, angle: 120, spread: 55, origin: { x: 1, y: 0.72 }, colors });
    }, 420);
    return () => {
      window.clearTimeout(leftBurst);
      window.clearTimeout(rightBurst);
    };
  }, [showCelebration]);

  if (!roomState) return null;

  const mood: ParkMood = phase === 'panic' ? 'panic' : phase === 'intro' ? 'calm' : 'frozen';
  const isFrozenPhase = phase === 'freeze' || phase === 'feint' || phase === 'lock';
  const isSkibidi = eventType === 'skibidi';
  // Cú xả đầu tiên khởi động cả chuỗi cuốn; người trúng số được phóng lên lại.
  const flushStarted = isSkibidi && (capturedIds.length > 0 || (phase === 'capture' && currentWinnerIndex === 0));
  // Cuốn theo đợt chứ không cuốn cả đám cùng lúc: sân khấu vẫn còn người đứng
  // trong suốt các lần xả, nếu không nửa sau animation chỉ còn mỗi cái bồn cầu.
  const sinkWaveSize = Math.max(1, Math.ceil(allPlayers.length / Math.max(1, winnerIds.length)));
  const isTideRising = isSkibidi && (phase === 'panic' || phase === 'freeze');
  const isInhaling = isSkibidi && phase === 'lock';
  const stageShake =
    isCapturing &&
    (eventType === 'lightning' || eventType === 'tornado' || isSkibidi || eventType === 'hunter')
      ? 'park-shake'
      : '';

  /**
   * Biến hướng cuốn cho từng model: đích là mặt nước trong lòng cầu, tính bằng %
   * sân khấu nên phải nhân kích thước thật ra px. Vị trí đã đóng băng từ phase
   * freeze nên quỹ đạo không đổi khi đang chạy hoạt ảnh.
   */
  const skibidiVars = (playerId: string, index: number): React.CSSProperties => {
    const vars: Record<string, string> = { '--sink-delay': `${(index % 7) * 110}ms` };
    if (!isSkibidi) return vars as React.CSSProperties;

    const stage = stageRef.current;
    const position = getPosition(playerId);
    if (stage && position) {
      const dx = ((SKIBIDI_WATER.x - position.x) / 100) * stage.clientWidth * 0.86;
      const dy = ((SKIBIDI_WATER.y - position.y) / 100) * stage.clientHeight * 0.86 - 10;
      vars['--sink-dx'] = `${dx.toFixed(1)}px`;
      vars['--sink-dy'] = `${dy.toFixed(1)}px`;
    }
    vars['--sink-spin'] = index % 2 === 0 ? '-1' : '1';
    const launch = LAUNCH_VARIANTS[index % LAUNCH_VARIANTS.length];
    vars['--launch-dx'] = `${launch.dx}px`;
    vars['--launch-dy'] = `${launch.dy}px`;
    vars['--launch-spin'] = String(launch.spin);
    return vars as React.CSSProperties;
  };

  const phaseCopy = (() => {
    switch (phase) {
      case 'panic':
        return {
          kicker: 'HOẢNG SỢ!',
          title: 'Mọi người tá hỏa tháo chạy!',
          subtitle: story.panic,
          tone: 'text-rose-300',
          ring: 'border-rose-400/40 bg-rose-500/10',
        };
      case 'freeze':
        return {
          kicker: 'ĐỨNG YÊN!',
          title: 'Cả công viên nín thở...',
          subtitle: story.freeze,
          tone: 'text-amber-200',
          ring: 'border-amber-300/40 bg-amber-400/10',
        };
      case 'feint':
        return {
          kicker: isSkibidi
            ? `SUÝT BỊ XẢ! · NHẤP NHẢ ${feintIndex + 1}/${feints.length}`
            : `SUÝT TRÚNG! · NHẤP NHẢ ${feintIndex + 1}/${feints.length}`,
          title: isSkibidi
            ? `${activePlayer?.displayName || 'Ai đó'} suýt bị hút xuống!`
            : `${activePlayer?.displayName || 'Ai đó'} suýt bị tóm!`,
          subtitle: isSkibidi
            ? `Lượt ${currentWinnerIndex + 1}/${winnerIds.length} · Nước vừa ngập tới gối rồi rút lại...`
            : `Lượt ${currentWinnerIndex + 1}/${winnerIds.length} · Thiết bị bất ngờ đổi hướng...`,
          tone: 'text-amber-300',
          ring: 'border-amber-300/40 bg-amber-400/10',
        };
      case 'lock':
        return {
          kicker: `ĐÃ KHÓA MỤC TIÊU · ${currentWinnerIndex + 1}/${winnerIds.length}`,
          title: activePlayer?.displayName || 'Mục tiêu',
          subtitle: isSkibidi ? 'Lòng cầu đang hút xuống, bám gì cũng không nổi!' : 'Không thể chạy thoát!',
          tone: 'text-emerald-300',
          ring: 'border-emerald-400/40 bg-emerald-500/10',
        };
      case 'capture':
        return {
          kicker: `${meta.name} · ${currentWinnerIndex + 1}/${winnerIds.length}`,
          title: `${meta.captureTitle} ${activePlayer?.displayName || ''}!`,
          subtitle: isSkibidi
            ? `Xả lần ${currentWinnerIndex + 1}/${winnerIds.length} · người này vừa được phóng lên lại.`
            : `Đã chọn ${currentWinnerIndex + 1}/${winnerIds.length} chiến binh.`,
          tone: meta.text,
          ring: `${meta.soft}`,
        };
      case 'done': {
        const firstCaptured = allPlayers.find((player) => player.id === capturedIds[0]);
        return {
          kicker: 'HOÀN TẤT',
          title: 'Danh sách chiến binh đã lộ diện!',
          subtitle: firstCaptured
            ? speakDialogue(
                eventType,
                'reveal',
                dialogueSeedFor(dialogueSeed, `${firstCaptured.id}:reveal`),
                firstCaptured.displayName
              )
            : 'Chuẩn bị bước sang bổ nhiệm đội trưởng.',
          tone: 'text-emerald-300',
          ring: 'border-emerald-400/40 bg-emerald-500/10',
        };
      }
      case 'intro':
      default:
        return {
          kicker: 'CÔNG VIÊN ÂM U',
          title: 'Mọi người đang dạo chơi...',
          subtitle: story.intro,
          tone: 'text-purple-200',
          ring: 'border-purple-300/30 bg-purple-500/10',
        };
    }
  })();

  return (
    <div className="mx-auto w-full max-w-[1360px] select-none px-2 py-3 sm:px-4 sm:py-4">
      <div
        ref={stageRef}
        className={`relative h-[460px] w-full overflow-hidden rounded-[26px] border-2 shadow-[0_30px_80px_rgba(0,0,0,0.65)] sm:h-[560px] xl:h-[620px] ${stageShake}`}
        style={{ borderColor: `${palette.accent}55` }}
      >
        <ParkScene theme={theme} />
        {isSkibidi && <SkibidiScene flushing={flushStarted} rising={isTideRising} inhale={isInhaling} />}

        {/* Story caption */}
        <div
          key={`${phase}-${activeTargetId || 'none'}`}
          className="park-caption pointer-events-none absolute left-1/2 top-[96px] z-[140] w-[min(92%,620px)] -translate-x-1/2 px-2 text-center xl:top-6"
        >
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[9px] font-black uppercase tracking-[0.22em] backdrop-blur-md sm:text-[10px] ${phaseCopy.ring} ${phaseCopy.tone}`}
          >
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
            </span>
            {phaseCopy.kicker}
          </div>
          <h2 className="mt-1.5 text-lg font-black italic leading-tight tracking-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)] sm:text-2xl xl:text-3xl">
            {phaseCopy.title}
          </h2>
          <p className="mt-0.5 text-[10px] font-medium text-white/70 sm:text-xs">{phaseCopy.subtitle}</p>
        </div>

        {/* Event HUD */}
        <div className="absolute right-3 top-3 z-[140] flex flex-col items-end gap-2 sm:right-5 sm:top-5">
          <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-slate-950/75 px-3 py-2 shadow-xl backdrop-blur-md">
            <span className={`grid h-9 w-9 place-items-center rounded-xl border ${meta.soft} ${meta.text}`}>
              <EventIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[8px] font-black uppercase tracking-[0.22em] text-slate-400">Sự kiện</p>
              <p className="max-w-[150px] truncate text-[11px] font-black text-white sm:text-xs">{meta.name}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-slate-950/70 px-3 py-1.5 text-[10px] font-bold text-slate-200 backdrop-blur-md">
            <Users className="h-3.5 w-3.5 text-slate-400" />
            <span>Top {roomState.config.maxPlayers}</span>
            {winnerIds.length > 0 && (
              <>
                <span className="h-3 w-px bg-white/15" />
                <span className="font-mono text-emerald-300">
                  {capturedIds.length}/{winnerIds.length}
                </span>
              </>
            )}
            <span className="h-3 w-px bg-white/15" />
            {feints.length === 0 ? (
              <span className="text-amber-300">⚡ Đánh úp</span>
            ) : (
              <span className="flex items-center gap-1">
                {feints.map((_, index) => (
                  <span
                    key={index}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      index < feintIndex
                        ? 'w-4 bg-amber-300/70'
                        : index === feintIndex && phase === 'feint'
                          ? 'w-6 animate-pulse bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.9)]'
                          : 'w-1.5 bg-white/20'
                    }`}
                  />
                ))}
                <span
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    feintIndex >= feints.length ? 'w-6 bg-emerald-400' : 'w-1.5 bg-white/20'
                  }`}
                />
              </span>
            )}
          </div>
        </div>

        <EventEffects
          eventType={eventType}
          point={targetPoint}
          capturing={isCapturing}
          variant={Math.max(0, currentWinnerIndex)}
        />

        {isFrozenPhase && (
          <div className="park-scanline pointer-events-none absolute inset-x-0 top-0 z-[110] h-24 bg-gradient-to-b from-transparent via-purple-400/10 to-transparent" />
        )}

        {phase === 'panic' && (
          <div className="pointer-events-none absolute inset-0 z-[110] animate-[parkPanicFlash_1.5s_ease-out] bg-rose-500/10" />
        )}

        {/* Park citizens */}
        {allPlayers.map((player, index) => {
          const isTarget = player.id === activeTargetId;
          const isCaptured = capturedIds.includes(player.id);
          const captureClass = (isCapturing && isTarget) || isCaptured ? `capture-${eventType}` : '';
          // Khớp thời lượng animation CSS với timeline JS (winner đầu và các winner sau khác nhau)
          const capturedIndex = capturedIds.indexOf(player.id);
          const isRevealCapture = isCapturing && isTarget ? currentWinnerIndex > 0 : capturedIndex > 0;
          const captureDuration = isRevealCapture
            ? timeline.winnerRevealCapture
            : timeline.winnerCapture;
          // Người chưa bị chọn thì bị xả xuống cống theo đợt; đích danh mục tiêu đang
          // bay lên phải được loại khỏi đợt xả để hoạt ảnh capture thấy rõ.
          const isSinking =
            flushStarted &&
            !isCaptured &&
            !(isTarget && phase === 'capture') &&
            capturedIds.length >= Math.floor(index / sinkWaveSize);
          return (
            <div
              key={player.id}
              ref={registerAgent(player.id)}
              className="park-agent"
              data-mood={mood}
              data-target={isTarget ? 'true' : 'false'}
              style={skibidiVars(player.id, index)}
            >
              <div className="park-agent-inner">
                <div
                  className={`park-char ${isCaptured ? 'is-captured' : ''} ${
                    phase === 'feint' && isTarget ? 'is-feinting' : ''
                  } ${isSinking ? 'is-sinking' : ''}`}
                >
                  <ParkNameTag
                    name={player.displayName}
                    surePick={player.isSurePick}
                    isTarget={isTarget}
                    mood={mood}
                    speech={speechByPlayer[player.id]}
                  />

                  <div className="relative">
                    {isTarget && (
                      <div
                        className={`park-target-ring pointer-events-none absolute -inset-2 z-0 rounded-2xl border-2 border-dashed border-amber-300/90 ${
                          phase === 'feint' ? 'is-feinting' : ''
                        }`}
                      />
                    )}

                    {isTarget && mood === 'frozen' && !isCapturing && (
                      <span className="pointer-events-none absolute -right-4 top-1 z-20 animate-bounce text-xs">💧</span>
                    )}

                    {/* skibidi: nước dâng ngập cổ chân mồi rồi rút xuống trong lượt nhấp nhả */}
                    {isSkibidi && isTarget && phase === 'feint' && (
                      <div className="skibidi-ripple" aria-hidden="true">
                        <span className="skibidi-ripple-ring" />
                        <span className="skibidi-ripple-water" />
                      </div>
                    )}

                    <div
                      className={`park-capture relative z-10 h-[82px] w-[56px] sm:h-[98px] sm:w-[67px] ${captureClass}${
                        isSkibidi && isRevealCapture ? ' is-deep' : ''
                      }`}
                      style={captureClass ? { animationDuration: `${captureDuration}ms` } : undefined}
                    >
                      <div className="park-facing h-full w-full">
                        <div className="park-bob h-full w-full">
                          <ParkFigure player={player} index={index} mood={mood} />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {/* Bottom target bar */}
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[140] flex flex-col items-center gap-1 px-3">
          {activePlayer ? (
            <div className="flex items-center gap-2 rounded-full border border-amber-300/40 bg-slate-950/80 px-4 py-1.5 text-[11px] font-black text-amber-200 shadow-lg backdrop-blur-md sm:text-xs">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-300 opacity-70" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-300" />
              </span>
              {phase === 'feint'
                ? `NHẤP NHẢ · LƯỢT ${currentWinnerIndex + 1}/${winnerIds.length}`
                : `${phase === 'capture' ? 'ĐANG BẮT' : 'MỤC TIÊU'}${
                    currentWinnerIndex >= 0 ? ` ${currentWinnerIndex + 1}/${winnerIds.length}` : ''
                  }`}
              : {activePlayer.displayName}
            </div>
          ) : phase === 'intro' ? (
            <div className="rounded-full border border-white/10 bg-slate-950/60 px-3 py-1 text-[10px] font-semibold text-slate-300 backdrop-blur-md">
              {allPlayers.length} người chơi đang dạo bước trong công viên
            </div>
          ) : null}
        </div>
      </div>

      {/* Winners celebration */}
      {showCelebration && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
          <div className="park-modal relative w-full max-w-2xl overflow-hidden rounded-[28px] border border-white/10 bg-[#160b26]/95 p-5 shadow-[0_30px_100px_rgba(0,0,0,0.8)] sm:p-8">
            <div
              className={`park-result-glow pointer-events-none absolute -top-24 left-1/2 h-64 w-[130%] -translate-x-1/2 rounded-full blur-3xl ${meta.soft}`}
            />
            <div className="relative space-y-5 text-center">
              <div className="flex justify-center">
                <div className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-[10px] font-black uppercase tracking-[0.18em] ${meta.soft} ${meta.text}`}>
                  <EventIcon className="h-4 w-4" />
                  {meta.badge}
                </div>
              </div>

              <div className="space-y-1">
                <h3 className="flex items-center justify-center gap-2 text-2xl font-black uppercase tracking-tight text-white sm:text-3xl">
                  <Sparkles className="h-5 w-5 text-amber-300" />
                  Danh sách chiến binh
                  <Sparkles className="h-5 w-5 text-amber-300" />
                </h3>
                <p className="text-[11px] text-slate-400 sm:text-xs">
                  {winnerIds.length} người chơi đã được công viên gọi tên và bước vào sàn đấu Ban/Pick.
                </p>
              </div>

              <div className="grid max-h-64 grid-cols-3 gap-2 overflow-y-auto p-1 sm:grid-cols-4 sm:gap-3">
                {winnerIds.map((winnerId, index) => {
                  const winner = allPlayers.find((player) => player.id === winnerId);
                  if (!winner) return null;
                  return (
                    <div
                      key={winnerId}
                      className="park-winner-card relative flex flex-col items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5 shadow-lg"
                      style={{ animationDelay: `${index * 70}ms` }}
                    >
                      <div className="relative">
                        <PlayerAvatar
                          displayName={winner.displayName}
                          avatarUrl={winner.avatarUrl}
                          cosmetics={winner.cosmetics}
                          className="h-11 w-11 rounded-full ring-2 ring-emerald-400/70 sm:h-12 sm:w-12"
                        />
                        <span className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-emerald-400 text-[9px] font-black text-slate-950 shadow">
                          {index + 1}
                        </span>
                      </div>
                      <p className="flex w-full justify-center truncate text-center text-[11px] font-bold text-white">
                        <PlayerName displayName={winner.displayName} cosmetics={winner.cosmetics} />
                      </p>
                      <p className="text-[9px] font-semibold text-slate-400">{winner.score} điểm</p>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-center gap-2 border-t border-white/10 pt-4 text-[10px] font-semibold text-slate-400 sm:text-xs">
                <Trophy className="h-4 w-4 text-amber-300" />
                <span>Đang chuyển hướng sang bước Bổ nhiệm Đội trưởng...</span>
                <span className="flex gap-1">
                  <span className="h-1 w-1 animate-bounce rounded-full bg-slate-400" />
                  <span className="h-1 w-1 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: '0.15s' }} />
                  <span className="h-1 w-1 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: '0.3s' }} />
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
