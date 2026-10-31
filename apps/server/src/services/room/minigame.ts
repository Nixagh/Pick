import crypto from 'crypto';
import type { MiniGameId, MiniGameState } from '@banpick/shared';

export interface MiniGameDefinition {
  id: MiniGameId;
  participants: 'CAPTAINS';
  durationMs: number;
  questionCount?: number;
}

export const MINIGAME_DEFINITIONS: MiniGameDefinition[] = [
  { id: 'REACTION', participants: 'CAPTAINS', durationMs: 8_000 },
  { id: 'MATH', participants: 'CAPTAINS', durationMs: 15_000, questionCount: 3 },
];

export const pickRandomMiniGame = (): MiniGameDefinition =>
  MINIGAME_DEFINITIONS[crypto.randomInt(0, MINIGAME_DEFINITIONS.length)];

export const createMiniGameState = (
  definition: MiniGameDefinition,
  context: MiniGameState['context'] = 'FIRST_PICK'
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
  };
};
