import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildMathQuestions, getMiniGameDefinition } from '@banpick/shared';
import type { MiniGameControlProps } from './types';

export const MathGame: React.FC<MiniGameControlProps> = ({
  game,
  canPlay,
  submitted,
  onProgress,
  onSubmit,
}) => {
  const questionCount = getMiniGameDefinition('MATH').questionCount ?? 3;
  const questions = useMemo(
    () => buildMathQuestions(game.seed, questionCount),
    [game.seed, questionCount]
  );
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (canPlay) firstInputRef.current?.focus();
  }, [canPlay]);

  const answeredCount = questions.reduce(
    (total, _question, index) => total + (String(answers[index] || '').trim() ? 1 : 0),
    0
  );

  useEffect(() => {
    onProgress(answeredCount);
  }, [answeredCount, onProgress]);

  const score = () =>
    questions.reduce(
      (total, question, index) =>
        total + (Number(answers[index]) === question.answer ? 1 : 0),
      0
    );

  const submit = () => {
    if (!canPlay || submitted) return;
    onSubmit({ score: score() });
  };

  return (
    <div
      className="space-y-3"
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;
        if ((event.target as HTMLElement).tagName === 'BUTTON') return;
        event.preventDefault();
        submit();
      }}
    >
      {questions.map((question, index) => (
        <div key={index} className="flex items-center gap-2">
          <span className="w-5 text-xs font-black text-slate-500">{index + 1}.</span>
          <span className="flex-1 font-mono text-base text-white">
            {question.a} + {question.b} =
          </span>
          <input
            ref={index === 0 ? firstInputRef : undefined}
            value={answers[index] || ''}
            onChange={(event) =>
              setAnswers((prev) => ({ ...prev, [index]: event.target.value }))
            }
            disabled={!canPlay || submitted}
            inputMode="numeric"
            autoFocus={index === 0}
            className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-center font-mono text-base text-white focus:border-brand-500 focus:outline-none disabled:opacity-60"
          />
        </div>
      ))}
      <button
        type="button"
        disabled={!canPlay || submitted}
        onClick={submit}
        className="w-full rounded-xl bg-brand-500 px-3 py-2.5 text-xs font-black text-slate-950 transition hover:bg-brand-400 disabled:opacity-50"
      >
        {submitted ? 'ĐÃ GỬI KẾT QUẢ' : 'GỬI ĐÁP ÁN'}
      </button>
    </div>
  );
};
