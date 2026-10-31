import type {
  MiniGameContext,
  MiniGameId,
  MiniGameSelection,
} from './types';

export type MiniGameDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type MiniGameRanking = 'ELAPSED_ASC' | 'SCORE_DESC' | 'SCORE_ASC';

export interface MiniGameDefinition {
  id: MiniGameId;
  name: string;
  description: string;
  durationMs: number;
  difficulty: MiniGameDifficulty;
  contexts: MiniGameContext[];
  ranking: MiniGameRanking;
  maxScore: number;
  questionCount?: number;
}

export const MINIGAME_DEFINITIONS: MiniGameDefinition[] = [
  {
    id: 'REACTION',
    name: 'Phản xạ',
    description: 'Chờ đèn xanh rồi bấm thật nhanh, ai phản xạ nhanh hơn thắng.',
    durationMs: 8_000,
    difficulty: 'EASY',
    contexts: ['FIRST_PICK', 'PICK'],
    ranking: 'ELAPSED_ASC',
    maxScore: 1,
  },
  {
    id: 'MATH',
    name: 'Toán nhanh',
    description: 'Giải 3 phép tính đúng và nhanh nhất có thể.',
    durationMs: 15_000,
    difficulty: 'MEDIUM',
    contexts: ['FIRST_PICK', 'PICK'],
    ranking: 'SCORE_DESC',
    maxScore: 20,
    questionCount: 3,
  },
  {
    id: 'TYPING',
    name: 'Đua gõ',
    description: 'Gõ đúng cụm từ hiện ra, ai xong sớm nhất thắng.',
    durationMs: 20_000,
    difficulty: 'MEDIUM',
    contexts: ['FIRST_PICK'],
    ranking: 'ELAPSED_ASC',
    maxScore: 1,
  },
  {
    id: 'TUG',
    name: 'Kéo co',
    description: 'Bấm thật nhiều để kéo sợi dây về phía đội mình trong 12 giây.',
    durationMs: 12_000,
    difficulty: 'EASY',
    contexts: ['FIRST_PICK', 'PICK'],
    ranking: 'SCORE_DESC',
    maxScore: 500,
  },
  {
    id: 'STOP_BAR',
    name: 'Giữ thả',
    description: 'Giữ để nạp lực, thả đúng vạch mục tiêu; ai lệch ít nhất thắng.',
    durationMs: 10_000,
    difficulty: 'MEDIUM',
    contexts: ['FIRST_PICK', 'PICK'],
    ranking: 'SCORE_ASC',
    maxScore: 100,
  },
];

export const MINIGAME_IDS: MiniGameId[] = MINIGAME_DEFINITIONS.map(
  (definition) => definition.id
);

const MINIGAME_BY_ID = new Map<MiniGameId, MiniGameDefinition>(
  MINIGAME_DEFINITIONS.map((definition) => [definition.id, definition])
);

export const MINIGAME_DIFFICULTY_LABELS: Record<MiniGameDifficulty, string> = {
  EASY: 'Dễ',
  MEDIUM: 'Trung bình',
  HARD: 'Khó',
};

export const isMiniGameId = (value: unknown): value is MiniGameId =>
  typeof value === 'string' && MINIGAME_BY_ID.has(value as MiniGameId);

export const isMiniGameSelection = (value: unknown): value is MiniGameSelection =>
  value === 'RANDOM' || isMiniGameId(value);

export const getMiniGameDefinition = (id: MiniGameId): MiniGameDefinition => {
  const definition = MINIGAME_BY_ID.get(id);
  if (!definition) throw new Error(`Minigame không hợp lệ: ${String(id)}`);
  return definition;
};

export const gamesForContext = (context: MiniGameContext): MiniGameDefinition[] =>
  MINIGAME_DEFINITIONS.filter((definition) => definition.contexts.includes(context));

export const formatMiniGameDuration = (durationMs: number): string =>
  `${Math.round(durationMs / 1000)}s`;

const createSeededRandom = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
};

export interface MathQuestion {
  a: number;
  b: number;
  answer: number;
}

export const buildMathQuestions = (seed: number, count = 3): MathQuestion[] => {
  const next = createSeededRandom(seed);
  return Array.from({ length: count }, () => {
    const a = 2 + Math.floor(next() * 18);
    const b = 2 + Math.floor(next() * 18);
    return { a, b, answer: a + b };
  });
};

const TYPING_WORDS = [
  'PILTOVER',
  'ZAUN',
  'NOXUS',
  'IONIA',
  'DEMACIA',
  'SHURIMA',
  'TARGON',
  'BILGEWATER',
  'FRELJORD',
  'NEXUS',
  'BARON',
  'DRAKE',
  'GUARDIAN',
  'TACTICIAN',
  'ECON',
  'REROLL',
  'STREAK',
  'AUGMENT',
  'CAROUSEL',
  'RAPTOR',
];

export const buildTypingPhrase = (seed: number): string => {
  const next = createSeededRandom(seed ^ 0x9e3779b9);
  const pool = [...TYPING_WORDS];
  const words: string[] = [];
  for (let index = 0; index < 3; index += 1) {
    words.push(pool.splice(Math.floor(next() * pool.length), 1)[0]);
  }
  return words.join(' ');
};

export const normalizeTypingText = (value: string): string =>
  value.trim().replace(/\s+/g, ' ').toUpperCase();

export const checkTypingAnswer = (seed: number, answer: string): boolean =>
  normalizeTypingText(answer) === buildTypingPhrase(seed);

export const buildStopTarget = (seed: number): number => {
  const next = createSeededRandom(seed ^ 0x85ebca6b);
  return 55 + Math.floor(next() * 31);
};

export const stopBarError = (seed: number, value: number): number =>
  Math.min(100, Math.abs(value - buildStopTarget(seed)));
