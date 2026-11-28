import { calculateFlagPoints, getCountryByIsoCode, isTier4Flag } from '@flagora/core';
import { Timer, Check, X, Sparkles, AlertCircle } from '../../components/ui/icons.js';

export interface PlayFeedbackState {
  correct: boolean;
  pointsThisFlag: number;
  isTier4?: boolean;
  correctCountryName?: string;
}

export function evaluateOptimisticAnswer(params: {
  isoCode?: string;
  choiceText: string;
  currentCombo: number;
  runningScore: number;
}): {
  isCorrect: boolean;
  nextCombo: number;
  pointsThisFlag: number;
  nextRunningTotal: number;
  feedback: PlayFeedbackState;
} {
  const correctCountry = params.isoCode ? getCountryByIsoCode(params.isoCode) : undefined;
  const correctCountryName = correctCountry?.name;
  const isCorrect = Boolean(
    correctCountryName &&
    params.choiceText.trim().toLowerCase() === correctCountryName.toLowerCase(),
  );
  const nextCombo = isCorrect ? params.currentCombo + 1 : 0;
  const pointsThisFlag = isCorrect ? calculateFlagPoints(correctCountry?.tier ?? 1, nextCombo) : 0;
  const nextRunningTotal = params.runningScore + pointsThisFlag;
  const isTier4 = params.isoCode ? isTier4Flag(params.isoCode) : false;

  return {
    isCorrect,
    nextCombo,
    pointsThisFlag,
    nextRunningTotal,
    feedback: {
      correct: isCorrect,
      pointsThisFlag,
      isTier4,
      correctCountryName,
    },
  };
}

interface PlayTimerBarProps {
  timerSeconds: number;
  timerPercentage: number;
  label?: string;
  onForfeitClick?: () => void;
}

export function PlayTimerBar({
  timerSeconds,
  timerPercentage,
  label = 'Time Left',
  onForfeitClick,
}: PlayTimerBarProps) {
  const isUrgent = timerSeconds <= 10;

  return (
    <div className={isUrgent ? 'animate-pulse-urgent rounded-xl p-1 -m-1' : ''}>
      <div className="flex items-center justify-between text-xs font-medium text-tg-hint">
        <span className="flex items-center gap-1">
          <Timer className="h-3.5 w-3.5" />
          <span>{label}</span>
        </span>
        <div className="flex items-center gap-2">
          <span className={isUrgent ? 'font-bold text-tg-destructive' : 'text-tg-text'}>
            {timerSeconds}s
          </span>
          {onForfeitClick && (
            <button
              type="button"
              onClick={onForfeitClick}
              className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-tg-hint hover:text-tg-destructive hover:bg-tg-destructive/10 transition-colors"
            >
              Forfeit
            </button>
          )}
        </div>
      </div>

      <svg className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-tg-secondary-bg">
        <rect
          x="0"
          y="0"
          width={`${timerPercentage}%`}
          height="100%"
          rx="3"
          className={`transition-all duration-100 ease-linear ${
            isUrgent ? 'fill-tg-destructive' : 'fill-tg-button'
          }`}
        />
      </svg>
    </div>
  );
}

interface PlayFlagStageProps {
  flagKey: string | number;
  isoCode: string;
  choices: string[];
  selectedChoice: string | null;
  feedback: PlayFeedbackState | null;
  submitError?: string | null;
  disabled: boolean;
  onSelectChoice: (choice: string) => void;
}

export function PlayFlagStage({
  flagKey,
  isoCode,
  choices,
  selectedChoice,
  feedback,
  submitError,
  disabled,
  onSelectChoice,
}: PlayFlagStageProps) {
  return (
    <div className="flex w-full flex-col items-center gap-4">
      <div
        key={flagKey}
        className="flex aspect-[3/2] w-full items-center justify-center overflow-hidden rounded-2xl bg-tg-section p-6 shadow-sm animate-slide-up"
      >
        <span className={`fi fi-${isoCode.toLowerCase()} text-8xl rounded-lg shadow-sm`} />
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
        {choices.map((choice) => {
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
            buttonStyle = 'bg-tg-button text-tg-button-text font-bold animate-scale-pop shadow-sm';
          }

          return (
            <button
              key={choice}
              type="button"
              onClick={() => onSelectChoice(choice)}
              disabled={disabled}
              className={`flex min-h-14 items-center justify-center rounded-xl p-3 text-center text-sm font-medium transition-all duration-150 active:scale-[0.98] disabled:pointer-events-none ${buttonStyle}`}
            >
              <span className="line-clamp-2">{choice}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
