import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildTypingPhrase, normalizeTypingText } from '@banpick/shared';
import { typingProgressPercent } from './helpers';
import type { MiniGameControlProps } from './types';

export const TypingGame: React.FC<MiniGameControlProps> = ({
  game,
  canPlay,
  submitted,
  onProgress,
  onSubmit,
}) => {
  const target = useMemo(() => buildTypingPhrase(game.seed), [game.seed]);
  const [input, setInput] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (canPlay) inputRef.current?.focus();
  }, [canPlay]);

  const normalizedInput = input.toUpperCase();
  const completed = normalizeTypingText(input) === target;

  let correctChars = 0;
  while (
    correctChars < normalizedInput.length &&
    normalizedInput[correctChars] === target[correctChars]
  ) {
    correctChars += 1;
  }
  const progress = correctChars / target.length;

  useEffect(() => {
    onProgress(progress);
  }, [progress, onProgress]);

  useEffect(() => {
    if (!canPlay || submitted || !completed) return;
    onSubmit({ score: 1, answer: input });
  }, [canPlay, submitted, completed, input, onSubmit]);

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-3 font-mono text-base leading-relaxed tracking-wide">
        {target.split('').map((character, index) => {
          const isCorrect = index < correctChars;
          const isCurrent = index === correctChars && !completed;
          const isWrong = index < normalizedInput.length && !isCorrect;
          return (
            <span
              key={`${character}-${index}`}
              className={
                isWrong
                  ? 'text-rose-400'
                  : isCorrect
                    ? 'text-emerald-400'
                    : isCurrent
                      ? 'rounded bg-purple-500/20 px-0.5 text-white'
                      : 'text-slate-500'
              }
            >
              {character}
            </span>
          );
        })}
      </div>
      <input
        ref={inputRef}
        value={input}
        onChange={(event) => setInput(event.target.value.toUpperCase())}
        onPaste={(event) => event.preventDefault()}
        disabled={!canPlay || submitted}
        autoFocus
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder="Gõ cụm từ ở trên..."
        className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 font-mono text-base uppercase text-white placeholder:normal-case placeholder:text-slate-500 focus:border-purple-500 focus:outline-none disabled:opacity-60"
      />
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-emerald-500 transition-[width] duration-150"
          style={{ width: `${typingProgressPercent(progress)}%` }}
        />
      </div>
      <p className="text-center text-[11px] text-slate-500">
        {submitted
          ? 'Đã gửi kết quả'
          : completed
            ? 'Hoàn thành!'
            : 'Gõ đúng từng ký tự; gõ xong sẽ tự gửi.'}
      </p>
    </div>
  );
};
