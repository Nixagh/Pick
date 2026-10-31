import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRoomStore } from '../store/useRoomStore';
import { socket } from '../socket';
import { notify } from '../store/useToastStore';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerName } from './PlayerName';
import { playSfx } from '../lib/sfx';

const buildMathQuestions = (seed: number, count: number) => {
  let state = seed >>> 0;
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  return Array.from({ length: count }, () => {
    const a = 2 + Math.floor(next() * 18);
    const b = 2 + Math.floor(next() * 18);
    return { a, b, answer: a + b };
  });
};

const formatSeconds = (ms: number) => `${Math.ceil(Math.max(0, ms) / 1000)}s`;

export const MinigameView: React.FC = () => {
  const { roomState, currentRole, myPlayerId } = useRoomStore();
  const game = roomState?.minigame;
  const [now, setNow] = useState(() => Date.now());
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const offsetRef = React.useRef(0);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof roomState?.serverTimeMs === 'number') {
      offsetRef.current = roomState.serverTimeMs - Date.now();
    }
  }, [roomState?.serverTimeMs]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, []);

  const captain = useMemo(() => {
    if (!roomState || !myPlayerId) return null;
    return roomState.captains.find((entry) => entry.playerId === myPlayerId) || null;
  }, [roomState, myPlayerId]);

  useEffect(() => {
    if (game && game.status !== 'FINISHED') cardRef.current?.focus();
  }, [game?.id, game?.status]);

  if (!roomState || !game) return null;

  const serverNow = now + offsetRef.current;
  const remaining = game.startAtMs - serverNow;
  const elapsed = serverNow - game.startAtMs;
  const isFinished = game.status === 'FINISHED';
  const mySubmission = myPlayerId
    ? game.submissions.find((entry) => entry.playerId === myPlayerId)
    : undefined;
  const hasSubmitted = submitted || !!mySubmission;

  const submit = (score: number) => {
    if (submitting || hasSubmitted || !captain || game.status !== 'RUNNING') return;
    if (elapsed < 0 || elapsed > game.durationMs + 2_000) return;
    setSubmitting(true);
    playSfx('ui.click');
    socket.emit(
      'MINIGAME_SUBMIT',
      {
        roomCode: roomState.code,
        sessionId: game.id,
        elapsedMs: Math.max(0, elapsed),
        score,
      },
      (res) => {
        setSubmitting(false);
        if (res?.success) {
          setSubmitted(true);
          playSfx('ui.success');
        } else {
          notify.error(res?.error || 'Không gửi được kết quả minigame');
        }
      }
    );
  };

  const mathQuestions = game.game === 'MATH'
    ? buildMathQuestions(game.seed, 3)
    : [];
  const canPlay =
    !!captain &&
    game.status === 'RUNNING' &&
    !hasSubmitted &&
    elapsed >= 0 &&
    elapsed <= game.durationMs;
  const greenAt = game.startAtMs + (game.greenDelayMs || 0);

  const winnerTeamIndex = game.winnerTeamIndex;

  const mathScore = () =>
    mathQuestions.reduce(
      (total, question, index) =>
        total + (Number(answers[index]) === question.answer ? 1 : 0),
      0
    );

  const handleEnterKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' || isFinished || !canPlay || submitting) return;
    if ((event.target as HTMLElement).tagName === 'BUTTON') return;
    event.preventDefault();
    if (game.game === 'REACTION') {
      if (serverNow < greenAt) return;
      submit(Math.max(0, game.durationMs - elapsed));
    } else {
      submit(mathScore());
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <div
        ref={cardRef}
        tabIndex={-1}
        onKeyDown={handleEnterKey}
        className="rounded-3xl border border-purple-500/30 bg-slate-900 p-6 sm:p-8 shadow-2xl space-y-6 outline-none"
      >
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-purple-500/30 bg-purple-500/10 px-4 py-1.5 text-xs font-bold text-purple-300">
            MINIGAME · {game.game === 'REACTION' ? 'PHẢN XẠ' : 'TOÁN NHANH'}
          </div>
          <h2 className="text-2xl font-black text-white">
            {isFinished ? 'Kết quả Minigame' : 'Đấu trí giành quyền Pick trước'}
          </h2>
          <p className="text-sm text-slate-400">
            {isFinished
              ? game.context === 'PICK'
                ? 'Đội thắng sẽ được chọn 1 người ở lượt này.'
                : 'Đội thắng sẽ được chọn người trước trong Ban/Pick.'
              : `Chỉ đội trưởng tham gia · còn ${formatSeconds(game.startAtMs + game.durationMs - serverNow)}`}
          </p>
        </div>

        {!isFinished && remaining > 0 && (
          <div className="rounded-2xl border border-slate-700 bg-slate-950/70 p-6 text-center">
            <p className="text-4xl font-black text-white">{Math.ceil(remaining / 1000)}</p>
            <p className="text-xs text-slate-400 mt-1">Chuẩn bị...</p>
          </div>
        )}

        {!isFinished && remaining <= 0 && game.game === 'REACTION' && (
          <div className="rounded-2xl border border-slate-700 bg-slate-950/70 p-6 text-center space-y-4">
            <p className="text-sm text-slate-300">
              {serverNow < greenAt ? 'Chờ đèn xanh rồi bấm thật nhanh...' : 'ĐÈN XANH! BẤM NGAY!'}
            </p>
            <button
              type="button"
              disabled={!canPlay || serverNow < greenAt}
              onClick={() => submit(Math.max(0, game.durationMs - elapsed))}
              className={`mx-auto flex h-40 w-40 items-center justify-center rounded-full border-4 text-lg font-black transition-all ${
                serverNow < greenAt
                  ? 'border-slate-700 bg-slate-800 text-slate-500'
                  : 'border-emerald-400 bg-emerald-500 text-slate-950 shadow-xl shadow-emerald-500/30 active:scale-95'
              } disabled:opacity-60`}
            >
              {hasSubmitted ? 'ĐÃ GỬI' : serverNow < greenAt ? 'CHỜ...' : 'BẤM!'}
            </button>
            {!captain && <p className="text-xs text-slate-500">Bạn là khán giả.</p>}
          </div>
        )}

        {!isFinished && remaining <= 0 && game.game === 'MATH' && (
          <div className="rounded-2xl border border-slate-700 bg-slate-950/70 p-5 space-y-4">
            {mathQuestions.map((question, index) => (
              <div key={index} className="flex items-center gap-3">
                <span className="w-8 text-sm font-black text-slate-400">{index + 1}.</span>
                <span className="flex-1 font-mono text-lg text-white">
                  {question.a} + {question.b} =
                </span>
                <input
                  value={answers[index] || ''}
                  onChange={(event) =>
                    setAnswers((prev) => ({ ...prev, [index]: event.target.value }))
                  }
                  disabled={!canPlay}
                  inputMode="numeric"
                  className="w-24 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-center font-mono text-lg text-white focus:border-brand-500 focus:outline-none"
                />
              </div>
            ))}
            <button
              type="button"
              disabled={!canPlay || submitting}
              onClick={() => submit(mathScore())}
              className="w-full rounded-xl bg-brand-500 px-4 py-3 text-sm font-black text-slate-950 transition hover:bg-brand-400 disabled:opacity-50"
            >
              {hasSubmitted ? 'ĐÃ GỬI KẾT QUẢ' : 'GỬI ĐÁP ÁN'}
            </button>
            {!captain && <p className="text-xs text-center text-slate-500">Bạn là khán giả.</p>}
          </div>
        )}

        {isFinished && (
          <div className="space-y-3">
            {roomState.captains.map((entry) => {
              const submission = game.submissions.find((item) => item.playerId === entry.playerId);
              const isWinner = entry.teamIndex - 1 === winnerTeamIndex;
              return (
                <div
                  key={entry.playerId}
                  className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
                    isWinner
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-slate-800 bg-slate-950/50'
                  }`}
                >
                  <PlayerAvatar
                    displayName={entry.displayName}
                    avatarUrl={entry.avatarUrl}
                    cosmetics={entry.cosmetics}
                    className="h-9 w-9 rounded-full border border-slate-700"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-white"><PlayerName displayName={entry.displayName} cosmetics={entry.cosmetics} className="text-sm font-bold" /></div>
                    <p className="text-[11px] text-slate-500">
                      {submission
                        ? game.game === 'REACTION'
                          ? `${(submission.elapsedMs / 1000).toFixed(2)}s`
                          : `${submission.score}/3 câu đúng`
                        : 'Không hoàn thành'}
                    </p>
                  </div>
                  {isWinner && (
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      THẮNG · PICK TRƯỚC
                    </span>
                  )}
                </div>
              );
            })}
            {currentRole === 'HOST' && (
              <button
                type="button"
                onClick={() => {
                  const event = game.context === 'PICK' ? 'CONTINUE_MINIGAME' : 'START_DRAFT';
                  socket.emit(event, { roomCode: roomState.code }, (res) => {
                    if (res?.error) notify.error(res.error);
                  });
                }}
                className="w-full rounded-xl bg-brand-500 px-4 py-3 text-sm font-black text-slate-950 transition hover:bg-brand-400"
              >
                {game.context === 'PICK' ? 'Vào chọn người' : 'Vào Ban/Pick'}
              </button>
            )}
          </div>
        )}

        {!isFinished && (
          <div className="text-center text-xs text-slate-500">
            {game.submissions.length}/{roomState.captains.length} đội trưởng đã hoàn thành
          </div>
        )}
      </div>
    </div>
  );
};
