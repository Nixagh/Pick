import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildStopTarget,
  getMiniGameDefinition,
  MINIGAME_DIFFICULTY_LABELS,
  type MiniGameProgressEntry,
} from '@banpick/shared';
import { useRoomStore } from '../store/useRoomStore';
import { socket } from '../socket';
import { notify } from '../store/useToastStore';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerName } from './PlayerName';
import { playSfx } from '../lib/sfx';
import { MiniGameLane } from './minigame/MiniGameLane';
import { GameMirror } from './minigame/GameMirror';
import { ReactionGame } from './minigame/ReactionGame';
import { MathGame } from './minigame/MathGame';
import { TypingGame } from './minigame/TypingGame';
import { TugRope, TugTap } from './minigame/TugGame';
import { StopBarGame } from './minigame/StopBarGame';
import { describeMiniGameSubmission, formatSeconds } from './minigame/helpers';
import type {
  MiniGameLaneStatus,
  MiniGameSubmitPayload,
} from './minigame/types';

export const MinigameView: React.FC = () => {
  const { roomState, currentRole, myPlayerId } = useRoomStore();
  const game = roomState?.minigame;
  const gameId = game?.id;
  const [now, setNow] = useState(() => Date.now());
  const [localValue, setLocalValue] = useState(0);
  const [remoteProgress, setRemoteProgress] = useState<Record<string, MiniGameProgressEntry>>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const offsetRef = useRef(0);
  const localValueRef = useRef(0);
  const lastSentRef = useRef({ at: 0 });
  const submittingRef = useRef(false);
  const autoSubmitRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof roomState?.serverTimeMs === 'number') {
      offsetRef.current = roomState.serverTimeMs - Date.now();
    }
  }, [roomState?.serverTimeMs]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setLocalValue(0);
    localValueRef.current = 0;
    setSubmitted(false);
    setSubmitting(false);
    submittingRef.current = false;
    lastSentRef.current = { at: 0 };
    autoSubmitRef.current = null;
  }, [gameId]);

  useEffect(() => {
    const entries = game?.progress || [];
    setRemoteProgress(
      Object.fromEntries(entries.map((entry) => [entry.playerId, entry]))
    );
  }, [game?.progress]);

  useEffect(() => {
    if (!game?.id) return;
    const sessionId = game.id;
    const handler = (payload: {
      sessionId: string;
      entries: MiniGameProgressEntry[];
    }) => {
      if (payload.sessionId !== sessionId) return;
      setRemoteProgress(
        Object.fromEntries(payload.entries.map((entry) => [entry.playerId, entry]))
      );
    };
    socket.on('MINIGAME_PROGRESS', handler);
    return () => {
      socket.off('MINIGAME_PROGRESS', handler);
    };
  }, [game?.id]);

  const captains = useMemo(
    () =>
      [...(roomState?.captains || [])]
        .sort((a, b) => a.teamIndex - b.teamIndex)
        .slice(0, 2),
    [roomState?.captains]
  );

  const captain = useMemo(
    () => captains.find((entry) => entry.playerId === myPlayerId) || null,
    [captains, myPlayerId]
  );

  const mySubmission =
    game && myPlayerId
      ? game.submissions.find((entry) => entry.playerId === myPlayerId)
      : undefined;
  const hasSubmitted = submitted || !!mySubmission;

  const serverNow = now + offsetRef.current;
  const remaining = game ? game.startAtMs - serverNow : 0;
  const elapsed = game ? serverNow - game.startAtMs : 0;
  const isFinished = game?.status === 'FINISHED';
  const canPlay =
    !!game &&
    !!captain &&
    game.status === 'RUNNING' &&
    !hasSubmitted &&
    remaining <= 0 &&
    elapsed <= game.durationMs;

  const submit = useCallback(
    (payload: MiniGameSubmitPayload) => {
      if (!game || !roomState || !captain || submittingRef.current || hasSubmitted) {
        return;
      }
      const liveElapsed = Date.now() + offsetRef.current - game.startAtMs;
      if (liveElapsed < 0 || liveElapsed > game.durationMs + 2_000) return;
      submittingRef.current = true;
      setSubmitting(true);
      playSfx('ui.click');
      socket.emit(
        'MINIGAME_SUBMIT',
        {
          roomCode: roomState.code,
          sessionId: game.id,
          elapsedMs: Math.max(0, liveElapsed),
          score: payload.score,
          answer: payload.answer,
          value: payload.value,
        },
        (res) => {
          submittingRef.current = false;
          setSubmitting(false);
          if (res?.success) {
            setSubmitted(true);
            playSfx('ui.success');
          } else {
            notify.error(res?.error || 'Không gửi được kết quả minigame');
          }
        }
      );
    },
    [game, roomState, captain, hasSubmitted]
  );

  const handleProgress = useCallback(
    (value: number) => {
      localValueRef.current = value;
      setLocalValue(value);
      if (!game || !roomState || !captain || hasSubmitted) return;
      const nowMs = Date.now();
      if (nowMs - lastSentRef.current.at < 180) return;
      lastSentRef.current = { at: nowMs };
      socket.volatile.emit('MINIGAME_PROGRESS', {
        roomCode: roomState.code,
        sessionId: game.id,
        value,
      });
    },
    [game, roomState, captain, hasSubmitted]
  );

  useEffect(() => {
    if (!game || !captain || game.status !== 'RUNNING') return;
    if (game.game !== 'TUG' && game.game !== 'STOP_BAR') return;
    if (hasSubmitted || submittingRef.current) return;
    if (serverNow < game.startAtMs + game.durationMs) return;
    const key = `${game.id}:${captain.playerId}`;
    if (autoSubmitRef.current === key) return;
    autoSubmitRef.current = key;
    const value = localValueRef.current;
    const score =
      game.game === 'TUG'
        ? Math.max(0, Math.round(value))
        : value <= 0
          ? 100
          : Math.min(100, Math.round(Math.abs(value - buildStopTarget(game.seed))));
    submit({ score, value });
  }, [game, captain, serverNow, hasSubmitted, submit]);

  const choosePickOrder = (winnerPicksFirst: boolean) => {
    const code = roomState?.code;
    if (!code || choosing) return;
    setChoosing(true);
    socket.emit('CHOOSE_PICK_ORDER', { roomCode: code, winnerPicksFirst }, (res) => {
      setChoosing(false);
      if (res?.success) {
        playSfx('ui.success');
        notify.success(winnerPicksFirst ? 'Đã chọn pick trước' : 'Đã nhường pick trước cho đối thủ');
      } else {
        notify.error(res?.error || 'Không đổi được quyền pick');
      }
    });
  };

  if (!roomState || !game) return null;

  const definition = getMiniGameDefinition(game.game);
  const contextLabel = game.context === 'PICK' ? 'Mỗi lượt pick' : 'Lượt đầu draft';
  const winnerTeamIndex = game.winnerTeamIndex;
  const winnerCaptain =
    isFinished && game.context !== 'PICK'
      ? captains.find((entry) => entry.teamIndex - 1 === winnerTeamIndex) || null
      : null;
  const iAmWinnerCaptain = !!captain && captain.playerId === winnerCaptain?.playerId;
  const loserCaptain = winnerCaptain
    ? captains.find((entry) => entry.playerId !== winnerCaptain.playerId) || null
    : null;
  // firstPickCaptainIndex tính theo thứ tự roomState.captains (không phải captains đã sort ở đây).
  const winnerFirstPick =
    !!winnerCaptain &&
    roomState.config.firstPickCaptainIndex ===
      roomState.captains.findIndex((entry) => entry.playerId === winnerCaptain.playerId);
  const teamLabel = (entry?: { displayName: string; teamIndex: number } | null) =>
    entry ? `${entry.displayName} (Đội ${entry.teamIndex})` : 'Đối thủ';
  // Cập nhật ngay khi đội thắng đổi lựa chọn, vì tag gắn theo firstPickCaptainIndex hiện hành.
  const firstPickPlayerId =
    roomState.captains[roomState.config.firstPickCaptainIndex ?? 0]?.playerId;
  const canShowArena = !isFinished && remaining <= 0;

  const getLaneValue = (playerId: string) =>
    playerId === captain?.playerId
      ? localValue
      : remoteProgress[playerId]?.value ?? 0;

  const getLaneStatus = (
    submission?: (typeof game.submissions)[number]
  ): MiniGameLaneStatus => (submission ? 'DONE' : 'PLAYING');

  const renderControl = () => {
    const props = {
      game,
      canPlay,
      submitted: hasSubmitted,
      serverNow,
      onProgress: handleProgress,
      onSubmit: submit,
    };
    switch (game.game) {
      case 'REACTION':
        return <ReactionGame {...props} />;
      case 'MATH':
        return <MathGame {...props} />;
      case 'TYPING':
        return <TypingGame {...props} />;
      case 'TUG':
        return (
          <TugTap
            canPlay={canPlay}
            submitted={hasSubmitted}
            taps={Math.round(localValue)}
            onTap={() => handleProgress(localValueRef.current + 1)}
          />
        );
      case 'STOP_BAR':
        return <StopBarGame {...props} />;
    }
  };

  const tugLeft = captains[0] ? getLaneValue(captains[0].playerId) : 0;
  const tugRight = captains[1] ? getLaneValue(captains[1].playerId) : 0;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="space-y-5 glass-panel rounded-3xl border border-purple-500/30 bg-slate-900 p-5 shadow-2xl sm:p-7">
        <div className="space-y-2 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-purple-500/30 bg-purple-500/10 px-4 py-1.5 text-xs font-bold text-purple-300">
            MINIGAME · {definition.name.toUpperCase()}
          </div>
          <h2 className="text-2xl font-black text-white">
            {isFinished
              ? 'Kết quả Minigame'
              : game.context === 'PICK'
                ? 'Đấu trí giành quyền Pick'
                : 'Đấu trí: đội thắng chọn quyền Pick'}
          </h2>
          <p className="text-sm text-slate-400">
            {isFinished
              ? game.context === 'PICK'
                ? 'Đội thắng sẽ được chọn 1 người ở lượt này.'
                : 'Đội thắng được chọn pick trước hoặc nhường pick trước.'
              : `Chỉ đội trưởng tham gia · còn ${formatSeconds(
                  game.startAtMs + game.durationMs - serverNow
                )}`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-semibold text-slate-400">
            <span className="rounded-full border border-slate-700 bg-slate-800/60 px-2 py-0.5">
              {MINIGAME_DIFFICULTY_LABELS[definition.difficulty]}
            </span>
            <span className="rounded-full border border-slate-700 bg-slate-800/60 px-2 py-0.5">
              {formatSeconds(definition.durationMs)}
            </span>
            <span className="rounded-full border border-slate-700 bg-slate-800/60 px-2 py-0.5">
              {contextLabel}
            </span>
          </div>
        </div>

        {winnerCaptain && (
          <div className="glass-card rounded-2xl border border-purple-500/25 bg-slate-950/60 p-4">
            <p className="text-center text-sm font-bold text-white">
              {teamLabel(winnerCaptain)} thắng — quyền pick thuộc về đội này
            </p>
            <p className="mt-1 text-center text-xs text-slate-400">
              {winnerFirstPick
                ? `${teamLabel(winnerCaptain)} pick trước, ${teamLabel(loserCaptain)} pick sau.`
                : `${teamLabel(loserCaptain)} pick trước, ${teamLabel(winnerCaptain)} pick sau.`}
              {!iAmWinnerCaptain && ' Chỉ đội trưởng đội thắng mới đổi được lựa chọn này.'}
            </p>
            {iAmWinnerCaptain && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={choosing}
                  onClick={() => choosePickOrder(true)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    winnerFirstPick
                      ? 'border-brand-500 bg-brand-500/15 text-brand-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                  } disabled:opacity-60`}
                >
                  Tôi pick trước
                </button>
                <button
                  type="button"
                  disabled={choosing}
                  onClick={() => choosePickOrder(false)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    !winnerFirstPick
                      ? 'border-purple-500 bg-purple-500/15 text-purple-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                  } disabled:opacity-60`}
                >
                  Nhường pick trước
                </button>
              </div>
            )}
          </div>
        )}

        {!isFinished && remaining > 0 && (
          <div className="glass-card rounded-2xl border border-slate-700 bg-slate-950/70 p-6 text-center">
            <p className="text-4xl font-black text-white">{Math.ceil(remaining / 1000)}</p>
            <p className="mt-1 text-xs text-slate-400">Chuẩn bị...</p>
          </div>
        )}

        {canShowArena && (
          <>
            {game.game === 'TUG' && (
              <TugRope
                leftValue={tugLeft}
                rightValue={tugRight}
                leftLabel={`Đội ${captains[0]?.teamIndex ?? 1}`}
                rightLabel={`Đội ${captains[1]?.teamIndex ?? 2}`}
              />
            )}
            <div className="grid gap-3 md:grid-cols-2">
              {captains.map((entry) => {
                const isMe = entry.playerId === myPlayerId;
                const submission = game.submissions.find(
                  (item) => item.playerId === entry.playerId
                );
                const status = getLaneStatus(submission);
                return (
                  <MiniGameLane
                    key={entry.playerId}
                    captain={entry}
                    isMe={isMe}
                    status={status}
                    isWinner={false}
                    finished={false}
                  >
                    {isMe && captain ? (
                      renderControl()
                    ) : (
                      <GameMirror
                        game={game}
                        value={getLaneValue(entry.playerId)}
                        status={status}
                        submission={submission}
                      />
                    )}
                  </MiniGameLane>
                );
              })}
            </div>
            {!captain && (
              <p className="text-center text-xs text-slate-500">
                Bạn là khán giả · theo dõi tiến độ trực tiếp của 2 đội trưởng.
              </p>
            )}
          </>
        )}

        {isFinished && (
          <div className="space-y-3">
            {captains.map((entry) => {
              const submission = game.submissions.find(
                (item) => item.playerId === entry.playerId
              );
              const isWinner = entry.teamIndex - 1 === winnerTeamIndex;
              return (
                <div
                  key={entry.playerId}
                  className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
                    isWinner
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'glass-card border-slate-800 bg-slate-950/50'
                  }`}
                >
                  <PlayerAvatar
                    displayName={entry.displayName}
                    avatarUrl={entry.avatarUrl}
                    cosmetics={entry.cosmetics}
                    className="h-9 w-9 rounded-full border border-slate-700"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-white">
                      <PlayerName
                        displayName={entry.displayName}
                        cosmetics={entry.cosmetics}
                        className="text-sm font-bold"
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {submission
                        ? `${describeMiniGameSubmission(game, submission)}${
                            submission.autoCompleted ? ' · hết giờ' : ''
                          }`
                        : 'Không hoàn thành'}
                    </p>
                  </div>
                  {game.context !== 'PICK' && entry.playerId === firstPickPlayerId && (
                    <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                      PICK TRƯỚC
                    </span>
                  )}
                  {isWinner && (
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      {game.context === 'PICK' ? 'THẮNG · ĐƯỢC PICK' : 'THẮNG · QUYỀN CHỌN PICK'}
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
            {game.submissions.length}/{captains.length} đội trưởng đã hoàn thành
            {submitting ? ' · đang gửi kết quả...' : ''}
          </div>
        )}
      </div>
    </div>
  );
};
