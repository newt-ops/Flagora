import { useState, useEffect, useRef } from 'react';
import {
  Timer,
  Zap,
  Check,
  CheckCircle2,
  X,
  WifiOff,
  Loader2,
  Sparkles,
  Trophy,
  Crown,
  Medal,
  Award,
} from '../../components/ui/icons.js';
import {
  calculateComboMultiplier,
  calculateFlagPoints,
  getCountryByIsoCode,
  isTier4Flag,
  type BattleStartPayload,
  type OpponentProgressPayload,
  type SubmitAnswerResponse,
  type GroupRankingItem,
} from '@flagora/core';
import { triggerHaptic } from '../../telegram/haptics.js';
import { ConfirmationModal } from '../../components/ui/ConfirmationModal.js';

interface LiveBattleScreenProps {
  battleStart: BattleStartPayload;
  opponentDisplayName?: string | null;
  opponentProgress: OpponentProgressPayload | null;
  isReconnecting: boolean;
  onSubmitAnswer: (flagIndex: number, selectedIsoCode: string) => Promise<SubmitAnswerResponse>;
  onCheckFinished?: () => void;
  onForfeit?: () => void;
  isGroupBattle?: boolean;
  groupRankings?: GroupRankingItem[];
  currentUserId?: number;
}

export function LiveBattleScreen({
  battleStart,
  opponentDisplayName = 'Opponent',
  opponentProgress,
  isReconnecting,
  onSubmitAnswer,
  onCheckFinished,
  onForfeit,
  isGroupBattle = false,
  groupRankings = [],
  currentUserId,
}: LiveBattleScreenProps) {
  const [currentFlagIndex, setCurrentFlagIndex] = useState(0);
  const [runningScore, setRunningScore] = useState(0);
  const [comboCount, setComboCount] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    correct: boolean;
    pointsThisFlag: number;
    isTier4?: boolean;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [timeLeftMs, setTimeLeftMs] = useState(battleStart.runDurationMs);
  const [timeExpired, setTimeExpired] = useState(false);
  const [isForfeitConfirmOpen, setIsForfeitConfirmOpen] = useState(false);

  const startTimestampRef = useRef<number>(Date.now());
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const advanceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingCountRef = useRef<number>(0);

  useEffect(() => {
    const startedAtTime = new Date(battleStart.startedAt).getTime();
    const initialElapsed = Math.max(0, Date.now() - startedAtTime);
    startTimestampRef.current = Date.now() - initialElapsed;

    timerIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTimestampRef.current;
      const remaining = Math.max(0, battleStart.runDurationMs - elapsed);
      setTimeLeftMs(remaining);

      if (remaining <= 0) {
        if (timerIntervalRef.current) {
          clearInterval(timerIntervalRef.current);
        }
        setTimeExpired(true);
      }
    }, 100);

    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
      if (advanceTimeoutRef.current) {
        clearTimeout(advanceTimeoutRef.current);
      }
    };
  }, [battleStart.runDurationMs, battleStart.startedAt]);

  useEffect(() => {
    if ((timeExpired || currentFlagIndex >= battleStart.flags.length) && onCheckFinished) {
      const timer = setTimeout(() => {
        onCheckFinished();
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [timeExpired, currentFlagIndex, battleStart.flags.length, onCheckFinished]);

  const handleSelectChoice = (choiceText: string) => {
    if (isSubmitting || selectedChoice !== null || timeExpired) {
      return;
    }

    const flagAtSubmit = battleStart.flags[currentFlagIndex];
    const submittedFlagIndex = currentFlagIndex;
    const isLastFlag = submittedFlagIndex >= battleStart.flags.length - 1;
    const correctCountry = flagAtSubmit ? getCountryByIsoCode(flagAtSubmit.isoCode) : undefined;
    const isOptimisticCorrect = Boolean(
      correctCountry && choiceText.trim().toLowerCase() === correctCountry.name.toLowerCase(),
    );
    const nextCombo = isOptimisticCorrect ? comboCount + 1 : 0;
    const pointsThisFlag = isOptimisticCorrect
      ? calculateFlagPoints(correctCountry?.tier ?? 1, nextCombo)
      : 0;
    const nextRunningTotal = runningScore + pointsThisFlag;
    const optimisticTier4 = flagAtSubmit ? isTier4Flag(flagAtSubmit.isoCode) : false;

    setIsSubmitting(true);
    setSelectedChoice(choiceText);
    triggerHaptic(isOptimisticCorrect ? 'success' : 'error');
    setRunningScore(nextRunningTotal);
    setComboCount(nextCombo);
    setFeedback({
      correct: isOptimisticCorrect,
      pointsThisFlag,
      isTier4: optimisticTier4,
    });

    pendingCountRef.current += 1;
    submitQueueRef.current = submitQueueRef.current.then(async () => {
      try {
        const response = await onSubmitAnswer(submittedFlagIndex, choiceText);
        pendingCountRef.current = Math.max(0, pendingCountRef.current - 1);

        if (response.success && response.result && pendingCountRef.current === 0) {
          setRunningScore(response.result.runningTotal);
          setComboCount(response.result.comboCount);
        } else if (response.timeExpired) {
          triggerHaptic('warning');
          setTimeExpired(true);
        }
      } catch {
        pendingCountRef.current = Math.max(0, pendingCountRef.current - 1);
      }
    });

    advanceTimeoutRef.current = setTimeout(() => {
      if (!isLastFlag) {
        setCurrentFlagIndex((prev) => prev + 1);
        setSelectedChoice(null);
        setFeedback(null);
        setIsSubmitting(false);
      }
    }, 360);
  };

  const currentFlag = battleStart.flags[currentFlagIndex];
  const timerSeconds = Math.ceil(timeLeftMs / 1000);
  const timerPercentage = Math.min(
    100,
    Math.max(0, (timeLeftMs / battleStart.runDurationMs) * 100),
  );
  const comboMultiplier = calculateComboMultiplier(comboCount);

  const myRankItem = currentUserId ? groupRankings.find((r) => r.userId === currentUserId) : null;
  const myCurrentRank = myRankItem?.rank ?? 1;
  const opponentHasFinished = Boolean(
    opponentProgress && opponentProgress.flagIndex >= battleStart.flags.length - 1,
  );

  return (
    <div className="relative flex w-full max-w-md mx-auto flex-col items-center gap-4 text-tg-text">
      {isReconnecting && (
        <div className="fixed top-[calc(var(--app-safe-top,0px)+0.75rem)] z-50 flex items-center gap-2 rounded-full bg-tg-button/90 px-4 py-1.5 text-xs font-bold text-tg-button-text shadow-lg backdrop-blur-sm animate-float animate-pulse-glow">
          <WifiOff className="h-3.5 w-3.5 animate-pulse" />
          <span>Reconnecting to battle...</span>
        </div>
      )}

      <div className="flex w-full flex-col gap-2 rounded-2xl bg-tg-section p-3.5 shadow-sm">
        {isGroupBattle ? (
          <div className="flex flex-col gap-2 border-b border-tg-separator/30 pb-2.5">
            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-tg-hint">
                  <span>You</span>
                  <span className="text-tg-text">
                    ({Math.min(currentFlagIndex + 1, battleStart.flags.length)}/
                    {battleStart.flags.length})
                  </span>
                  <span className="rounded-full bg-tg-button/15 px-2 py-0.5 text-[10px] font-bold text-tg-button">
                    Rank #{myCurrentRank}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="text-xl font-black text-tg-text">{runningScore}</span>
                  {comboCount > 0 && (
                    <span
                      key={comboCount}
                      className={`flex items-center gap-1 rounded bg-tg-button/20 px-1.5 py-0.5 text-[10px] font-extrabold text-tg-button animate-scale-pop ${
                        comboMultiplier >= 1.3 ? 'ring-1 ring-tg-button/40 animate-pulse-glow' : ''
                      }`}
                    >
                      <Zap className="h-2.5 w-2.5" />
                      {comboMultiplier}x
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-end">
                <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-tg-hint">
                  <Trophy className="h-3 w-3 text-tg-button animate-float" />
                  Live Leaders
                </span>
                <div className="mt-1 flex items-center gap-2">
                  {groupRankings.slice(0, 3).map((r, i) => {
                    const isMe = r.userId === currentUserId;
                    return (
                      <div
                        key={r.userId}
                        className={`flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] ${
                          isMe
                            ? 'bg-tg-button/15 font-bold text-tg-button'
                            : 'bg-tg-secondary-bg text-tg-hint'
                        }`}
                      >
                        {i === 0 ? (
                          <Crown className="h-3 w-3 text-tg-button shrink-0" />
                        ) : i === 1 ? (
                          <Medal className="h-3 w-3 text-tg-button shrink-0" />
                        ) : (
                          <Award className="h-3 w-3 text-tg-button shrink-0" />
                        )}
                        <span className="max-w-[50px] truncate">{r.displayName}</span>
                        <span className="font-bold text-tg-text">{r.score}</span>
                        {r.completedAt && <Check className="h-2.5 w-2.5 text-tg-button shrink-0" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 border-b border-tg-separator/30 pb-2.5">
            <div className="flex flex-col">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-tg-hint">
                <span>You</span>
                <span className="text-tg-text">
                  ({Math.min(currentFlagIndex + 1, battleStart.flags.length)}/
                  {battleStart.flags.length})
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="text-lg font-black text-tg-text">{runningScore}</span>
                {comboCount > 0 && (
                  <span
                    key={comboCount}
                    className={`flex items-center gap-1 rounded bg-tg-button/20 px-1.5 py-0.5 text-[10px] font-extrabold text-tg-button animate-scale-pop ${
                      comboMultiplier >= 1.3 ? 'ring-1 ring-tg-button/40 animate-pulse-glow' : ''
                    }`}
                  >
                    <Zap className="h-2.5 w-2.5" />
                    {comboMultiplier}x
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col items-end text-right">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-tg-hint">
                <span className="max-w-[90px] truncate">{opponentDisplayName || 'Opponent'}</span>
                <span className="text-tg-text">
                  ({opponentProgress ? opponentProgress.flagIndex + 1 : 0}/
                  {battleStart.flags.length})
                </span>
                {opponentHasFinished && (
                  <span className="flex items-center gap-0.5 rounded-full bg-tg-button/15 px-1.5 py-0.5 text-[9px] font-bold text-tg-button">
                    <Check className="h-2.5 w-2.5" /> Done
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                {opponentProgress && (
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-black ${
                      opponentProgress.correct
                        ? 'bg-tg-button/20 text-tg-button animate-scale-pop'
                        : 'bg-tg-destructive/15 text-tg-destructive animate-shake-subtle'
                    }`}
                  >
                    {opponentProgress.correct ? '+' : 'x'}
                  </span>
                )}
                <span className="text-lg font-black text-tg-text">
                  {opponentProgress?.runningTotal ?? 0}
                </span>
              </div>
            </div>
          </div>
        )}

        <div className={timerSeconds <= 10 ? 'animate-pulse-urgent rounded-xl p-1 -m-1' : ''}>
          <div className="flex items-center justify-between text-[11px] font-medium text-tg-hint">
            <span className="flex items-center gap-1">
              <Timer className="h-3 w-3" />
              <span>Battle Timer</span>
            </span>
            <div className="flex items-center gap-2">
              <span
                className={timerSeconds <= 10 ? 'font-bold text-tg-destructive' : 'text-tg-text'}
              >
                {timerSeconds}s
              </span>
              {onForfeit && (
                <button
                  type="button"
                  onClick={() => setIsForfeitConfirmOpen(true)}
                  className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-tg-hint hover:text-tg-destructive hover:bg-tg-destructive/10 transition-colors"
                >
                  Forfeit
                </button>
              )}
            </div>
          </div>

          <svg className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-tg-secondary-bg">
            <rect
              x="0"
              y="0"
              width={`${timerPercentage}%`}
              height="100%"
              rx="3"
              className={`transition-all duration-100 ease-linear ${
                timerSeconds <= 10 ? 'fill-tg-destructive' : 'fill-tg-button'
              }`}
            />
          </svg>
        </div>
      </div>

      {timeExpired ? (
        <div className="flex w-full flex-col items-center justify-center gap-3 rounded-2xl bg-tg-section p-6 text-center shadow-sm">
          <Loader2 className="h-7 w-7 animate-spin text-tg-button" />
          <p className="text-base font-extrabold text-tg-text">Time is up!</p>
          <p className="text-xs text-tg-hint">Tallying final battle results from the arena...</p>
          {onCheckFinished && (
            <button
              type="button"
              onClick={onCheckFinished}
              className="mt-2 flex items-center gap-1.5 rounded-xl bg-tg-button px-4 py-2 text-xs font-bold text-tg-button-text shadow-sm transition-opacity hover:opacity-90 active:opacity-75"
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>Check Final Results</span>
            </button>
          )}
        </div>
      ) : currentFlagIndex >= battleStart.flags.length ? (
        <div className="flex w-full flex-col items-center gap-4">
          <div className="flex w-full flex-col items-center rounded-2xl bg-tg-section p-5 text-center shadow-sm">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-tg-button/10 text-tg-button">
              <CheckCircle2 className="h-8 w-8" />
            </div>

            <h3 className="mt-3 text-lg font-black text-tg-text">All Flags Completed!</h3>
            <p className="mt-1 text-xs text-tg-hint">
              {isGroupBattle
                ? 'Your answers are in. Watching arena opponents finish in real-time...'
                : 'Your answers are locked in. Watching opponent live progress...'}
            </p>

            <div className="mt-4 grid w-full grid-cols-2 gap-2">
              <div className="flex flex-col items-center rounded-xl bg-tg-secondary-bg p-2.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-tg-hint">
                  Your Final Score
                </span>
                <span className="mt-0.5 text-xl font-black text-tg-button">{runningScore}</span>
              </div>
              <div className="flex flex-col items-center rounded-xl bg-tg-secondary-bg p-2.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-tg-hint">
                  {isGroupBattle ? 'Current Standing' : 'Match Status'}
                </span>
                <span className="mt-0.5 flex items-center gap-1 text-sm font-bold text-tg-text">
                  {isGroupBattle ? (
                    <>
                      {myCurrentRank === 1 && <Crown className="h-3.5 w-3.5 text-tg-button" />}
                      {myCurrentRank === 2 && <Medal className="h-3.5 w-3.5 text-tg-button" />}
                      {myCurrentRank === 3 && <Award className="h-3.5 w-3.5 text-tg-button" />}
                      <span>Rank #{myCurrentRank}</span>
                    </>
                  ) : (
                    <span>Flags Complete</span>
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="flex w-full flex-col gap-2 rounded-2xl bg-tg-section p-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-tg-separator/30 pb-2">
              <div className="flex items-center gap-1.5">
                <Trophy className="h-4 w-4 text-tg-button" />
                <span className="text-xs font-bold uppercase tracking-wider text-tg-text">
                  {isGroupBattle ? 'Live Arena Leaderboard' : 'Head-to-Head Progress'}
                </span>
              </div>
              <div className="flex items-center gap-1 text-[11px] font-medium text-tg-hint">
                <Timer className="h-3.5 w-3.5" />
                <span
                  className={timerSeconds <= 10 ? 'font-bold text-tg-destructive' : 'text-tg-text'}
                >
                  {timerSeconds}s left
                </span>
              </div>
            </div>

            {isGroupBattle ? (
              <div className="flex flex-col gap-1.5 pt-1">
                {groupRankings.map((r, idx) => {
                  const isMe = r.userId === currentUserId;
                  const isCompleted = Boolean(r.completedAt);
                  return (
                    <div
                      key={r.userId}
                      className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs transition-colors ${
                        isMe
                          ? 'bg-tg-button/15 font-bold text-tg-button ring-1 ring-tg-button/30'
                          : 'bg-tg-secondary-bg text-tg-text'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-tg-section text-[10px] font-black">
                          {idx === 0 ? (
                            <Crown className="h-3 w-3 text-tg-button" />
                          ) : idx === 1 ? (
                            <Medal className="h-3 w-3 text-tg-button" />
                          ) : idx === 2 ? (
                            <Award className="h-3 w-3 text-tg-button" />
                          ) : (
                            r.rank
                          )}
                        </span>
                        <span className="max-w-[110px] truncate font-semibold">
                          {r.displayName} {isMe ? '(You)' : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {isCompleted ? (
                          <span className="flex items-center gap-0.5 rounded-full bg-tg-button/20 px-2 py-0.5 text-[9px] font-bold text-tg-button">
                            <Check className="h-2.5 w-2.5" />
                            Finished
                          </span>
                        ) : (
                          <span className="flex items-center gap-0.5 rounded-full bg-tg-section px-2 py-0.5 text-[9px] font-medium text-tg-hint">
                            <Loader2 className="h-2.5 w-2.5 animate-spin text-tg-button" />
                            Playing
                          </span>
                        )}
                        <span className="min-w-[45px] text-right text-xs font-black text-tg-text">
                          {r.score} pts
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col gap-3 pt-2">
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col items-center rounded-xl bg-tg-button/15 p-3 text-center ring-1 ring-tg-button/30">
                    <span className="text-[11px] font-bold text-tg-button">You</span>
                    <span className="mt-1 text-lg font-black text-tg-text">{runningScore}</span>
                    <span className="mt-0.5 flex items-center gap-0.5 text-[10px] font-bold text-tg-button">
                      <Check className="h-3 w-3" /> Finished ({battleStart.flags.length}/
                      {battleStart.flags.length})
                    </span>
                  </div>

                  <div className="flex flex-col items-center rounded-xl bg-tg-secondary-bg p-3 text-center">
                    <span className="max-w-[100px] truncate text-[11px] font-bold text-tg-text">
                      {opponentDisplayName || 'Opponent'}
                    </span>
                    <span className="mt-1 text-lg font-black text-tg-text">
                      {opponentProgress?.runningTotal ?? 0}
                    </span>
                    <span className="mt-0.5 flex items-center gap-0.5 text-[10px] font-medium text-tg-hint">
                      {opponentHasFinished ? (
                        <span className="flex items-center gap-0.5 text-tg-button font-bold">
                          <Check className="h-3 w-3" /> Finished
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <Loader2 className="h-2.5 w-2.5 animate-spin text-tg-button" />
                          Flag {opponentProgress ? opponentProgress.flagIndex + 1 : 0}/
                          {battleStart.flags.length}
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl bg-tg-secondary-bg p-2 text-center text-xs font-semibold">
                  {runningScore > (opponentProgress?.runningTotal ?? 0) ? (
                    <span className="text-tg-button font-bold">
                      You are in the lead by +{runningScore - (opponentProgress?.runningTotal ?? 0)}{' '}
                      points!
                    </span>
                  ) : runningScore < (opponentProgress?.runningTotal ?? 0) ? (
                    <span className="text-tg-hint">
                      Opponent leads by +{(opponentProgress?.runningTotal ?? 0) - runningScore}{' '}
                      points
                    </span>
                  ) : (
                    <span className="text-tg-text">Scores are tied at {runningScore} points!</span>
                  )}
                </div>
              </div>
            )}

            <div className="mt-2 flex flex-col items-center gap-2 border-t border-tg-separator/30 pt-3">
              <span className="flex items-center gap-1.5 text-[11px] text-tg-hint">
                <Loader2 className="h-3 w-3 animate-spin text-tg-button" />
                Results will display automatically once all finish
              </span>
              {onCheckFinished && (
                <button
                  type="button"
                  onClick={onCheckFinished}
                  className="rounded-xl bg-tg-button px-4 py-2 text-xs font-bold text-tg-button-text shadow-sm transition-opacity hover:opacity-90 active:opacity-75"
                >
                  Check Final Results
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        currentFlag && (
          <div className="flex w-full flex-col items-center gap-4">
            <div
              key={currentFlagIndex}
              className="flex aspect-[3/2] w-full items-center justify-center overflow-hidden rounded-2xl bg-tg-section p-6 shadow-sm animate-slide-up"
            >
              <span
                className={`fi fi-${currentFlag.isoCode.toLowerCase()} text-8xl rounded-lg shadow-sm`}
              />
            </div>

            {feedback && (
              <div className="flex items-center gap-2 text-xs font-semibold animate-scale-pop">
                {feedback.correct ? (
                  <>
                    <span className="flex items-center gap-1 text-tg-button">
                      <Check className="h-3.5 w-3.5" />
                      <span>+{feedback.pointsThisFlag} pts</span>
                    </span>
                    {feedback.isTier4 && (
                      <span
                        data-testid="tier4-mastery-flourish"
                        className="inline-flex items-center gap-1 rounded-full bg-tg-button/15 px-2 py-0.5 text-[11px] font-bold text-tg-button animate-float"
                      >
                        <Sparkles className="h-3 w-3 text-tg-button" />
                        <span>Tier 4 Mastery</span>
                      </span>
                    )}
                  </>
                ) : (
                  <span className="flex items-center gap-1 text-tg-destructive">
                    <X className="h-3.5 w-3.5" />
                    <span>+0 pts</span>
                  </span>
                )}
              </div>
            )}

            <div className="grid w-full grid-cols-2 gap-2.5">
              {currentFlag.choices.map((choice: string) => {
                const isSelected = selectedChoice === choice;
                let buttonStyle = 'bg-tg-section text-tg-text shadow-sm hover:opacity-90';

                if (isSelected) {
                  if (feedback) {
                    buttonStyle = feedback.correct
                      ? 'bg-tg-button text-tg-button-text font-bold animate-scale-pop shadow-md ring-2 ring-tg-button/50'
                      : 'bg-tg-destructive text-tg-button-text font-bold animate-shake-subtle ring-2 ring-tg-destructive/50';
                  } else {
                    buttonStyle = 'bg-tg-button text-tg-button-text font-bold animate-scale-pop';
                  }
                }

                return (
                  <button
                    key={choice}
                    type="button"
                    onClick={() => void handleSelectChoice(choice)}
                    disabled={isSubmitting || timeExpired}
                    className={`flex min-h-14 items-center justify-center rounded-xl p-3 text-center text-sm font-medium transition-all duration-150 active:scale-[0.98] disabled:pointer-events-none ${buttonStyle}`}
                  >
                    <span className="line-clamp-2">{choice}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )
      )}
      <ConfirmationModal
        isOpen={isForfeitConfirmOpen}
        onClose={() => setIsForfeitConfirmOpen(false)}
        onConfirm={async () => {
          setIsForfeitConfirmOpen(false);
          onForfeit?.();
        }}
        title="Forfeit Active Battle?"
        description="Leaving early counts as an immediate defeat. Your opponent will be awarded the win."
        confirmText="Forfeit Battle"
        cancelText="Keep Playing"
        variant="danger"
        iconType="error"
      />
    </div>
  );
}
