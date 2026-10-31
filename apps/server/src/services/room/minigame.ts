import crypto from 'crypto';
import {
  gamesForContext,
  stopBarError,
  type MiniGameDefinition,
} from '@banpick/shared';
import type {
  MiniGameContext,
  MiniGameSelection,
  MiniGameState,
  MiniGameSubmission,
} from '@banpick/shared';

export const pickMiniGameDefinition = (
  context: MiniGameContext,
  selection?: MiniGameSelection
): MiniGameDefinition => {
  const supported = gamesForContext(context);
  if (supported.length === 0) {
    throw new Error('Chưa có minigame phù hợp cho chế độ này');
  }
  const chosen =
    selection && selection !== 'RANDOM'
      ? supported.find((definition) => definition.id === selection)
      : undefined;
  return chosen ?? supported[crypto.randomInt(0, supported.length)];
};

export const createMiniGameState = (
  definition: MiniGameDefinition,
  context: MiniGameContext = 'FIRST_PICK'
): MiniGameState => {
  const seed = crypto.randomInt(1, 2_147_483_647);
  return {
    id: crypto.randomUUID(),
    game: definition.id,
    participants: 'CAPTAINS',
    context,
    seed,
    startAtMs: Date.now() + 1_500,
    durationMs: definition.durationMs,
    status: 'RUNNING',
    ...(definition.id === 'REACTION'
      ? { greenDelayMs: 1_200 + (seed % 1_800) }
      : {}),
    submissions: [],
    progress: [],
  };
};

/** REACTION không có tiến độ trực tiếp; trả null để socket bỏ qua. */
export const clampMiniGameProgress = (
  definition: MiniGameDefinition,
  value: number
): number | null => {
  if (definition.id === 'REACTION') return null;
  const max =
    definition.id === 'TYPING'
      ? 1
      : definition.id === 'TUG'
        ? definition.maxScore
        : definition.id === 'STOP_BAR'
          ? 100
          : definition.questionCount ?? definition.maxScore;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const clamped = Math.max(0, Math.min(numeric, max));
  return definition.id === 'TUG' || definition.id === 'MATH'
    ? Math.round(clamped)
    : Math.round(clamped * 1000) / 1000;
};

export const compareMiniGameSubmissions = (
  ranking: MiniGameDefinition['ranking'],
  a: MiniGameSubmission,
  b: MiniGameSubmission
): number => {
  if (ranking === 'ELAPSED_ASC') return a.elapsedMs - b.elapsedMs;
  if (ranking === 'SCORE_ASC') {
    return a.score - b.score || a.elapsedMs - b.elapsedMs;
  }
  return b.score - a.score || a.elapsedMs - b.elapsedMs;
};

export const computeAutoScore = (
  definition: MiniGameDefinition,
  seed: number,
  value: number,
  hasProgress: boolean
): number => {
  if (definition.id === 'TUG') return Math.max(0, Math.round(value));
  if (definition.id === 'STOP_BAR') {
    return hasProgress ? Math.round(stopBarError(seed, value)) : 100;
  }
  return 0;
};
