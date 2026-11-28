import { useState, useEffect, useRef, useCallback } from 'react';
import { Timer, Zap, Award, Check, X, AlertCircle, Sparkles } from '../../components/ui/icons.js';
import {
  calculateComboMultiplier,
  calculateFlagPoints,
  isTier4Flag,
  getCountryByIsoCode,
  type StartRunResponse,
  type FinishRunResponse,
} from '@flagora/core';
import { useGameRun } from '../../hooks/useGameRun.js';
import { triggerHaptic } from '../../telegram/haptics.js';
import { TimeExpiredApiError } from '../../services/apiClient.js';

interface GameScreenProps {
  run: StartRunResponse;
  sessionToken: string;
  onFinish: (result: FinishRunResponse) => void;
}

export function GameScreen({ run, sessionToken, onFinish }: GameScreenProps) {
  const { answerRun, finishRun } = useGameRun();

  const [currentFlagIndex, setCurrentFlagIndex] = useState(0);
  const [runningScore, setRunningScore] = useState(0);
  const [comboCount, setComboCount] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    correct: boolean;
    pointsThisFlag: number;
    isTier4?: boolean;
    correctCountryName?: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [timeLeftMs, setTimeLeftMs] = useState(run.runDurationMs);
  const [timeExpired, setTimeExpired] = useState(false);

  const startTimestampRef = useRef<number>(Date.now());
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const advanceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const answerQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingCountRef = useRef<number>(0);
  const hasFinishedRef = useRef(false);

  const handleFinishRun = useCallback(async () => {
    if (hasFinishedRef.current) {
      return;
    }
    hasFinishedRef.current = true;
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
    }
    if (advanceTimeoutRef.current) {
      clearTimeout(advanceTimeoutRef.current);
    }
    try {
      await answerQueueRef.current;
      const finishResult = await finishRun({
        sessionToken,
        runId: run.runId,
      });
      onFinish(finishResult);
    } catch {
      const fallbackResult: FinishRunResponse = {
        correctCount: 0,
        timeUsedMs: run.runDurationMs,
        maxCombo: comboCount,
        leftoverBonus: 0,
        totalScore: runningScore,
        xpEarned: 0,
        pinsEarned: 0,
        newXp: 0,
        newPins: 0,
        newLevel: 1,
        leveledUp: false,
        bestScore: runningScore,
        isNewBest: false,
        currentStreak: 1,
        longestStreak: 1,
        streakChange: 'unchanged',
      };
      onFinish(fallbackResult);
    }
  }, [comboCount, finishRun, onFinish, run.runDurationMs, run.runId, runningScore, sessionToken]);

  const handleFinishRunRef = useRef(handleFinishRun);
  handleFinishRunRef.current = handleFinishRun;

  useEffect(() => {
    startTimestampRef.current = Date.now();

    timerIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTimestampRef.current;
      const remaining = Math.max(0, run.runDurationMs - elapsed);
      setTimeLeftMs(remaining);

      if (remaining <= 0) {
        if (timerIntervalRef.current) {
          clearInterval(timerIntervalRef.current);
        }
        setTimeExpired(true);
        void handleFinishRunRef.current();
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
  }, [run.runId, run.runDurationMs]);

  const currentFlag = run.flags[currentFlagIndex];

  const handleSelectChoice = (choiceText: string) => {
    if (isSubmitting || selectedChoice !== null || timeExpired || hasFinishedRef.current) {
      return;
    }

    const flagAtSubmit = currentFlag;
    const submittedFlagIndex = currentFlagIndex;
    const isLastFlag = submittedFlagIndex >= run.flags.length - 1;
    const correctCountry = flagAtSubmit ? getCountryByIsoCode(flagAtSubmit.isoCode) : undefined;
    const correctCountryName = correctCountry?.name;
    const isOptimisticCorrect = Boolean(
      correctCountryName && choiceText.trim().toLowerCase() === correctCountryName.toLowerCase(),
    );
    const nextCombo = isOptimisticCorrect ? comboCount + 1 : 0;
    const pointsThisFlag = isOptimisticCorrect
      ? calculateFlagPoints(correctCountry?.tier ?? 1, nextCombo)
      : 0;
    const nextRunningTotal = runningScore + pointsThisFlag;
    const optimisticTier4 = flagAtSubmit ? isTier4Flag(flagAtSubmit.isoCode) : false;

    setIsSubmitting(true);
    setSelectedChoice(choiceText);
    setSubmitError(null);
    triggerHaptic(isOptimisticCorrect ? 'success' : 'error');
    setRunningScore(nextRunningTotal);
    setComboCount(nextCombo);
    setFeedback({
      correct: isOptimisticCorrect,
      pointsThisFlag,
      isTier4: optimisticTier4,
      correctCountryName,
    });

    pendingCountRef.current += 1;
    answerQueueRef.current = answerQueueRef.current.then(async () => {
      try {
        const answerResponse = await answerRun({
          sessionToken,
          runId: run.runId,
          flagIndex: submittedFlagIndex,
          selectedIsoCode: choiceText,
        });
        pendingCountRef.current = Math.max(0, pendingCountRef.current - 1);
        if (pendingCountRef.current === 0 && !hasFinishedRef.current) {
          setRunningScore(answerResponse.runningTotal);
          setComboCount(answerResponse.comboCount);
        }
      } catch (error) {
        pendingCountRef.current = Math.max(0, pendingCountRef.current - 1);
        if (error instanceof TimeExpiredApiError) {
          triggerHaptic('warning');
          setTimeExpired(true);
          void handleFinishRunRef.current();
          return;
        }
        const msg = error instanceof Error ? error.message : 'Network error submitting answer';
        setSubmitError(msg);
      }
    });

    advanceTimeoutRef.current = setTimeout(() => {
      if (hasFinishedRef.current) {
        return;
      }

      if (isLastFlag) {
        void handleFinishRunRef.current();
      } else {
        setCurrentFlagIndex((prev) => prev + 1);
        setSelectedChoice(null);
        setFeedback(null);
        setIsSubmitting(false);
      }
    }, 360);
  };

  const timerSeconds = Math.ceil(timeLeftMs / 1000);
  const timerPercentage = Math.min(100, Math.max(0, (timeLeftMs / run.runDurationMs) * 100));
  const comboMultiplier = calculateComboMultiplier(comboCount);

  return (
    <div className="flex w-full max-w-md mx-auto flex-col items-center gap-4 text-tg-text">
      <div className="w-full rounded-2xl bg-tg-section p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-tg-hint">
            <span>Flag</span>
            <span className="text-tg-text">
              {currentFlagIndex + 1}/{run.flags.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {comboCount > 0 && (
              <div
                key={comboCount}
                className={`flex items-center gap-1.5 rounded-full bg-tg-button/15 px-2.5 py-0.5 text-xs font-bold text-tg-button animate-scale-pop ${
                  comboMultiplier >= 1.3 ? 'ring-1 ring-tg-button/40 animate-pulse-glow' : ''
                }`}
              >
                <Zap className="h-3 w-3" />
                <span>{comboMultiplier}x</span>
              </div>
            )}

            <div className="flex items-center gap-1 rounded-full bg-tg-secondary-bg px-2.5 py-0.5 text-xs font-bold text-tg-text">
              <Award className="h-3.5 w-3.5 text-tg-button" />
              <span>{runningScore}</span>
            </div>
          </div>
        </div>

        <div
          className={`mt-3 ${timerSeconds <= 10 ? 'animate-pulse-urgent rounded-xl p-1 -m-1' : ''}`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-tg-hint">
            <span className="flex items-center gap-1">
              <Timer className="h-3.5 w-3.5" />
              <span>Time Left</span>
            </span>
            <span className={timerSeconds <= 10 ? 'font-bold text-tg-destructive' : 'text-tg-text'}>
              {timerSeconds}s
            </span>
          </div>

          <svg className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-tg-secondary-bg">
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

      {timeExpired && (
        <div className="flex w-full items-center justify-center gap-2 rounded-xl bg-tg-destructive/15 p-3 text-sm font-semibold text-tg-destructive animate-scale-pop">
          <AlertCircle className="h-4 w-4" />
          <span>Time Expired! Wrapping up run...</span>
        </div>
      )}

      {currentFlag && !timeExpired && (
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
                  <span>Incorrect</span>
                </span>
              )}
            </div>
          )}

          {submitError && (
            <div className="flex items-center gap-1.5 text-xs text-tg-destructive bg-tg-destructive/15 px-3 py-1.5 rounded-xl animate-shake-subtle">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="grid w-full grid-cols-2 gap-2.5">
            {currentFlag.choices.map((choice: string) => {
              const isSelected = selectedChoice === choice;
              const isCorrectReveal = Boolean(
                feedback && !feedback.correct && feedback.correctCountryName === choice,
              );

              let buttonStyle = 'bg-tg-section text-tg-text shadow-sm hover:opacity-90';

              if (isSelected) {
                if (feedback) {
                  buttonStyle = feedback.correct
                    ? 'bg-tg-button text-tg-button-text font-bold animate-scale-pop shadow-md ring-2 ring-tg-button/50'
                    : 'bg-tg-destructive text-tg-button-text font-bold animate-shake-subtle ring-2 ring-tg-destructive/50';
                } else {
                  buttonStyle = 'bg-tg-button text-tg-button-text font-bold animate-scale-pop';
                }
              } else if (isCorrectReveal) {
                buttonStyle =
                  'bg-tg-button text-tg-button-text font-bold animate-scale-pop shadow-sm';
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
      )}
    </div>
  );
}
