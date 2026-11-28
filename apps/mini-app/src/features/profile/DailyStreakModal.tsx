import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import type { StreakStatusResponse } from '@flagora/core';
import { Coins as Pins } from '../../components/ui/icons.js';
import { triggerHaptic } from '../../telegram/haptics.js';
import { buildDailyStreakModalViewModel } from './dailyStreakModalHelpers.js';

export interface DailyStreakModalProps {
  isOpen: boolean;
  firstName?: string | null;
  currentStreak: number;
  lastPlayedDate: string | null;
  streakStatus?: StreakStatusResponse | null;
  forceReset?: boolean;
  onClaim?: () => Promise<void> | void;
  onClose: () => void;
}

const SPARKLE_STAR_PATH =
  'M 0 -13 C 2.2 -4.2, 4.2 -2.2, 13 0 C 4.2 2.2, 2.2 4.2, 0 13 C -2.2 4.2, -4.2 2.2, -13 0 C -4.2 -2.2, -2.2 -4.2, 0 -13 Z';

const SPARKLE_POSITIONS = [
  { className: 'sparkle-1', transform: 'translate(155, 83) scale(0.95)' },
  { className: 'sparkle-2', transform: 'translate(64, 150) scale(1.05)' },
  { className: 'sparkle-3', transform: 'translate(175, 167) scale(1.05)' },
  { className: 'sparkle-4', transform: 'translate(88, 194) scale(0.9)' },
  { className: 'sparkle-5', transform: 'translate(120, 212) scale(1.05)' },
] as const;

export function DailyStreakModal({
  isOpen,
  firstName,
  currentStreak,
  lastPlayedDate,
  streakStatus,
  forceReset = false,
  onClaim,
  onClose,
}: DailyStreakModalProps) {
  const vm = useMemo(
    () =>
      buildDailyStreakModalViewModel({
        firstName,
        currentStreak,
        lastPlayedDate,
        streakStatus,
        forceReset,
      }),
    [firstName, currentStreak, lastPlayedDate, streakStatus, forceReset],
  );

  const [stepCardActive, setStepCardActive] = useState(false);
  const [stepFlameIgnited, setStepFlameIgnited] = useState(false);
  const [stepOdometerRolled, setStepOdometerRolled] = useState(false);
  const [stepLabelLit, setStepLabelLit] = useState(false);
  const [stepConnectorFilled, setStepConnectorFilled] = useState(false);
  const [stepTodayActive, setStepTodayActive] = useState(false);
  const [stepCopyRevealed, setStepCopyRevealed] = useState(false);
  const [isCelebratingBounce, setIsCelebratingBounce] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [hasCelebrated, setHasCelebrated] = useState(false);
  const [celebratedRewardPins, setCelebratedRewardPins] = useState<number | null>(null);

  const ctaBtnRef = useRef<HTMLButtonElement | null>(null);
  const celebrationLayerRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const runChoreography = useCallback(() => {
    clearAllTimers();

    setStepCardActive(false);
    setStepFlameIgnited(false);
    setStepOdometerRolled(false);
    setStepLabelLit(false);
    setStepConnectorFilled(false);
    setStepTodayActive(false);
    setStepCopyRevealed(false);
    setIsCelebratingBounce(false);
    setHasCelebrated(false);
    setCelebratedRewardPins(null);

    timersRef.current.push(
      setTimeout(() => {
        setStepCardActive(true);
      }, 20),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepFlameIgnited(true);
      }, 180),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepOdometerRolled(true);
        setStepLabelLit(true);
      }, 440),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepConnectorFilled(true);
      }, 720),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepTodayActive(true);
      }, 1020),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepCopyRevealed(true);
      }, 1080),
    );
  }, [clearAllTimers]);

  useEffect(() => {
    if (!isOpen) {
      clearAllTimers();
      return;
    }
    runChoreography();
    return () => {
      clearAllTimers();
    };
  }, [isOpen, runChoreography, clearAllTimers]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isClaiming) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isClaiming, onClose]);

  const spawnCelebrationParticles = useCallback(() => {
    const btn = ctaBtnRef.current;
    const layer = celebrationLayerRef.current;
    if (!btn || !layer) return;

    const rect = btn.getBoundingClientRect();
    const originX = rect.left + rect.width / 2;
    const originY = rect.top + rect.height / 2;
    const colors = ['#2AABEE', '#2481CC', '#67C5FF', '#1B6FB5', '#52BAF5'];

    for (let i = 0; i < 28; i++) {
      const p = document.createElement('span');
      p.className = 'streak-burst-particle';
      const angle = (Math.PI * 2 * i) / 28 + (Math.random() - 0.5) * 0.45;
      const distance = 60 + Math.random() * 110;
      const tx = Math.cos(angle) * distance;
      const ty = Math.sin(angle) * distance - 35;
      const rot = (Math.random() - 0.5) * 540;
      const size = 5 + Math.random() * 4;

      p.style.left = `${originX}px`;
      p.style.top = `${originY}px`;
      p.style.width = `${size}px`;
      p.style.height = `${i % 3 === 0 ? size : size * 0.65}px`;
      p.style.borderRadius = i % 2 === 0 ? '50%' : '2px';
      p.style.backgroundColor = colors[i % colors.length];
      p.style.boxShadow = `0 0 6px ${colors[i % colors.length]}`;
      p.style.setProperty('--tx', `${tx.toFixed(1)}px`);
      p.style.setProperty('--ty', `${ty.toFixed(1)}px`);
      p.style.setProperty('--rot', `${rot.toFixed(0)}deg`);

      layer.appendChild(p);
      timersRef.current.push(
        setTimeout(() => {
          p.remove();
        }, 850),
      );
    }
  }, []);

  const handleContinueClick = async () => {
    if (isClaiming || hasCelebrated) return;

    const claimPinsSnapshot = vm.canClaim ? vm.rewardPins : 0;
    setIsCelebratingBounce(true);
    spawnCelebrationParticles();
    triggerHaptic('success');
    setCelebratedRewardPins(claimPinsSnapshot);
    setHasCelebrated(true);

    if (vm.canClaim && onClaim) {
      setIsClaiming(true);
      try {
        await onClaim();
      } catch {
        void 0;
      } finally {
        setIsClaiming(false);
      }
    }

    timersRef.current.push(
      setTimeout(() => {
        onClose();
      }, 650),
    );
  };

  if (!isOpen) return null;

  const digitSizeClass = vm.nextStreak >= 100 ? 'text-[28px]' : 'text-[38px]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Daily Streak Continue"
      data-testid="daily-streak-modal"
      onClick={() => {
        if (!isClaiming) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-modal-fade"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-[360px] rounded-3xl bg-tg-section border border-tg-separator p-5 pb-6 text-center shadow-2xl transition-all duration-300 ${
          stepCardActive ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
        }`}
      >
        <div className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 w-56 h-48 rounded-full bg-tg-button/10 blur-2xl" />

        <div
          className={`flame-2d-stage ${stepFlameIgnited ? 'ignited' : ''} ${
            isCelebratingBounce ? 'celebrate-bounce' : ''
          }`}
          aria-label={`${vm.nextStreak} Day Streak`}
        >
          <svg
            className="w-full h-full overflow-visible"
            viewBox="0 0 240 240"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <ellipse cx="120" cy="224" rx="40" ry="6.5" fill="rgba(42, 171, 238, 0.12)" />

            <g className="flame-body-group">
              <path
                d="M 120 206 C 85 206, 61 179, 63 142 C 65 106, 82 62, 95 43 C 100 36, 108 37, 111 45 C 116 62, 120 83, 127 83 C 133 83, 137 67, 144 64 C 149 61, 155 63, 159 71 C 169 93, 178 119, 177 142 C 179 179, 155 206, 120 206 Z"
                fill="#2481CC"
              />
              <path
                d="M 120 192 C 97 192, 84 173, 85 147 C 86 123, 96 101, 103 91 C 107 86, 112 87, 115 93 C 119 103, 123 112, 128 111 C 132 110, 135 105, 139 106 C 143 107, 146 112, 149 120 C 153 130, 156 139, 155 147 C 156 173, 143 192, 120 192 Z"
                fill="#BCE6FF"
              />
            </g>

            {SPARKLE_POSITIONS.map((sparkle) => (
              <g key={sparkle.className} transform={sparkle.transform}>
                <path
                  d={SPARKLE_STAR_PATH}
                  className={`sparkle-star ${sparkle.className}`}
                  fill="#BCE6FF"
                />
              </g>
            ))}
          </svg>

          <div className="flame-number-overlay">
            <div className={`odometer-2d-track ${stepOdometerRolled ? 'rolled' : ''}`}>
              <span data-testid="odometer-from" className={`odometer-2d-digit ${digitSizeClass}`}>
                {vm.previousStreak}
              </span>
              <span data-testid="odometer-to" className={`odometer-2d-digit ${digitSizeClass}`}>
                {vm.nextStreak}
              </span>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-center mb-4">
          <div
            className={`text-xs font-extrabold tracking-[0.14em] uppercase text-tg-button transition-all duration-300 ${
              stepLabelLit ? 'opacity-100 translate-y-0' : 'opacity-60 translate-y-1'
            }`}
          >
            DAY STREAK!
          </div>
        </div>

        <div
          className="relative z-10 rounded-2xl bg-tg-secondary-bg border border-tg-separator p-3.5 mb-4 shadow-none"
          aria-label="Weekly Streak Progress"
        >
          <div className="relative grid grid-cols-7 items-center">
            <div className="absolute bottom-[14px] left-[7.14%] right-[7.14%] h-1 grid grid-cols-6 pointer-events-none">
              {vm.segments.map((segment) => {
                const isFilled = stepConnectorFilled ? segment.targetActive : segment.initialActive;
                return (
                  <div key={segment.index} className="h-full overflow-hidden">
                    <div
                      data-testid={`streak-connector-segment-${segment.index}`}
                      className={`weekly-connector-fill h-full bg-tg-button ${
                        isFilled ? 'w-full' : 'w-0'
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            {vm.days.map((day) => {
              const isTodayPopped = day.isToday && (stepTodayActive || day.isCompleted);
              const isPastDone = day.isPast && day.isCompleted;

              return (
                <div key={day.date} className="relative z-10 flex flex-col items-center gap-1.5">
                  <span
                    className={`text-[11px] transition-colors duration-200 ${
                      day.isToday
                        ? 'text-tg-button font-extrabold'
                        : isPastDone
                          ? 'text-tg-text font-bold'
                          : 'text-tg-hint font-medium'
                    }`}
                  >
                    {day.label}
                  </span>

                  <div
                    data-testid={`streak-day-node-${day.dayIndex}`}
                    className={`w-8 h-8 rounded-full flex items-center justify-center relative transition-all duration-300 ${
                      day.isToday
                        ? isTodayPopped
                          ? 'bg-tg-button text-tg-button-text today-active'
                          : 'bg-tg-bg border border-tg-separator text-tg-hint'
                        : isPastDone
                          ? 'bg-tg-button text-tg-button-text'
                          : 'bg-tg-bg border border-tg-separator text-tg-hint'
                    }`}
                  >
                    {day.isToday && <span className="streak-pulse-ring" />}
                    {(isPastDone || day.isToday) && (
                      <svg
                        width={day.isToday ? 15 : 14}
                        height={day.isToday ? 15 : 14}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={day.isToday ? 3.2 : 3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={day.isToday ? '' : isPastDone ? 'opacity-100' : 'opacity-0'}
                      >
                        <polyline
                          className={day.isToday ? 'streak-today-check-path' : ''}
                          points="20 6 9 17 4 12"
                        />
                      </svg>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div
          className={`relative z-10 text-center mb-5 transition-all duration-300 ${
            stepCopyRevealed ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
          }`}
        >
          <h2 className="text-lg font-bold text-tg-text mb-1">{vm.headline}</h2>
          <p className="text-xs text-tg-hint leading-relaxed">{vm.subtitle}</p>

          {vm.canClaim && vm.rewardPins > 0 && (
            <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-tg-button/15 px-3 py-1 text-xs font-bold text-tg-button">
              <Pins className="h-3.5 w-3.5 text-tg-button" />
              <span>+{vm.rewardPins} Pins · 7-Day Milestone</span>
            </div>
          )}
        </div>

        <button
          ref={ctaBtnRef}
          type="button"
          onClick={() => void handleContinueClick()}
          disabled={isClaiming}
          data-testid="daily-streak-continue-btn"
          className="relative z-10 w-full h-12 rounded-xl bg-tg-button text-tg-button-text text-sm font-bold shadow-none hover:opacity-95 active:scale-[0.98] transition-all disabled:opacity-75 inline-flex items-center justify-center gap-2"
        >
          <span>
            {hasCelebrated
              ? (celebratedRewardPins ?? 0) > 0
                ? `Claimed +${celebratedRewardPins} Pins!`
                : 'Streak Active!'
              : vm.canClaim && vm.rewardPins > 0
                ? 'Continue & Claim'
                : 'Continue'}
          </span>
        </button>
      </div>

      <div
        ref={celebrationLayerRef}
        className="fixed inset-0 pointer-events-none z-[60] overflow-hidden"
      />
    </div>
  );
}
