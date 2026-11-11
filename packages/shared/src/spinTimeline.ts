import type { PickEventType } from './types';

export const SPIN_V2_TIMELINE = {
  intro: 2800,
  panic: 1600,
  freeze: 600,
  feintTease: 650,
  feintGap: 150,
  winnerLock: 550,
  winnerCapture: 1500,
  winnerRevealLock: 300,
  winnerRevealCapture: 950,
  winnerGap: 150,
  celebrateDelay: 450,
  resultHold: 2500,
} as const;

export type SpinTimelineKey = keyof typeof SPIN_V2_TIMELINE;
export type SpinTimeline = { [K in SpinTimelineKey]: number };

/**
 * Vài sự kiện cần nhịp riêng: skibidi phải có lúc xoáy nước và cuốn cả đám rồi
 * phóng người trúng lên; hunter cần ống nhắm sweep chậm hơn nhưng nổ nhanh hơn.
 */
export const SPIN_V2_TIMELINE_OVERRIDES: Partial<Record<PickEventType, Partial<SpinTimeline>>> = {
  skibidi: { freeze: 750, winnerCapture: 2200, winnerRevealCapture: 1450 },
  hunter: { winnerLock: 700, winnerRevealLock: 450, winnerCapture: 1250, winnerRevealCapture: 900 },
};

export const spinTimelineFor = (event?: PickEventType | null): SpinTimeline => ({
  ...SPIN_V2_TIMELINE,
  ...(event ? SPIN_V2_TIMELINE_OVERRIDES[event] || {} : {}),
});

/**
 * Tổng thời lượng server chờ trước khi tự chốt. Client và server cùng đọc hàm
 * này nên thêm sự kiện không làm lệch nhau giữa animation và timer.
 */
export function getSpinV2DurationMs(
  feintCount: number,
  winnerCount: number,
  event?: PickEventType | null
): number {
  const timeline = spinTimelineFor(event);

  const base = timeline.intro + timeline.panic + timeline.freeze;

  const feints = feintCount * (timeline.feintTease + timeline.feintGap);

  let winners = 0;
  for (let index = 0; index < winnerCount; index++) {
    winners +=
      (index === 0 ? timeline.winnerLock + timeline.winnerCapture
        : timeline.winnerRevealLock + timeline.winnerRevealCapture) +
      timeline.winnerGap;
  }

  return base + feints + winners + timeline.celebrateDelay + timeline.resultHold;
}
