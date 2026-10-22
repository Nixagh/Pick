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

export function getSpinV2DurationMs(feintCount: number, winnerCount: number): number {
  const base =
    SPIN_V2_TIMELINE.intro + SPIN_V2_TIMELINE.panic + SPIN_V2_TIMELINE.freeze;

  const feints = feintCount * (SPIN_V2_TIMELINE.feintTease + SPIN_V2_TIMELINE.feintGap);

  let winners = 0;
  for (let index = 0; index < winnerCount; index++) {
    winners +=
      (index === 0
        ? SPIN_V2_TIMELINE.winnerLock + SPIN_V2_TIMELINE.winnerCapture
        : SPIN_V2_TIMELINE.winnerRevealLock + SPIN_V2_TIMELINE.winnerRevealCapture) +
      SPIN_V2_TIMELINE.winnerGap;
  }

  return base + feints + winners + SPIN_V2_TIMELINE.celebrateDelay + SPIN_V2_TIMELINE.resultHold;
}
