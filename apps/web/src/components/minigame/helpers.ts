import {
  getMiniGameDefinition,
  type MiniGameState,
  type MiniGameSubmission,
} from '@banpick/shared';

export const formatSeconds = (ms: number) => `${Math.ceil(Math.max(0, ms) / 1000)}s`;

export const describeMiniGameSubmission = (
  game: MiniGameState,
  submission: MiniGameSubmission
): string => {
  switch (game.game) {
    case 'REACTION':
    case 'TYPING':
      return `${(submission.elapsedMs / 1000).toFixed(2)}s`;
    case 'MATH': {
      const total = getMiniGameDefinition('MATH').questionCount ?? 3;
      return `${submission.score}/${total} câu đúng`;
    }
    case 'TUG':
      return `${submission.score} lần bấm`;
    case 'STOP_BAR':
      return `Lệch ${submission.score}%`;
    default:
      return '';
  }
};

export const typingProgressPercent = (value: number) =>
  Math.max(0, Math.min(100, Math.round(value * 100)));
