import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import type { StreakStatusResponse } from '@flagora/core';
import { RotateCcw, Coins as Pins, X } from '../../components/ui/icons.js';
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

interface EmberParticle {
  angle: number;
  radius: number;
  speedY: number;
  spinSpeed: number;
  swirlSpeed: number;
  y: number;
  maxY: number;
  size: number;
  color: string;
}

function getConnectorWidthClass(percent: number): string {
  if (percent >= 95) return 'w-full';
  if (percent >= 80) return 'w-[83.33%]';
  if (percent >= 60) return 'w-[66.67%]';
  if (percent >= 45) return 'w-[50%]';
  if (percent >= 30) return 'w-[33.33%]';
  if (percent >= 12) return 'w-[16.67%]';
  return 'w-0';
}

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
  const [stepOdometerRolled, setStepOdometerRolled] = useState(false);
  const [stepLabelLit, setStepLabelLit] = useState(false);
  const [stepConnectorFilled, setStepConnectorFilled] = useState(false);
  const [stepTodayActive, setStepTodayActive] = useState(false);
  const [stepCopyRevealed, setStepCopyRevealed] = useState(false);
  const [isReplayingSpin, setIsReplayingSpin] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [hasCelebrated, setHasCelebrated] = useState(false);
  const [celebratedRewardPins, setCelebratedRewardPins] = useState<number | null>(null);

  const ctaBtnRef = useRef<HTMLButtonElement | null>(null);
  const flameStageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const celebrationLayerRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const flameStateRef = useRef({
    targetScale: 0.01,
    currentScale: 0.01,
    shockwaveProgress: 1,
  });

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const triggerShockwave = useCallback(() => {
    flameStateRef.current.shockwaveProgress = 0;
  }, []);

  const runChoreography = useCallback(() => {
    clearAllTimers();

    setStepCardActive(false);
    setStepOdometerRolled(false);
    setStepLabelLit(false);
    setStepConnectorFilled(false);
    setStepTodayActive(false);
    setStepCopyRevealed(false);
    setHasCelebrated(false);
    setCelebratedRewardPins(null);

    flameStateRef.current.targetScale = 0.01;
    flameStateRef.current.currentScale = 0.01;

    timersRef.current.push(
      setTimeout(() => {
        setStepCardActive(true);
      }, 20),
    );

    timersRef.current.push(
      setTimeout(() => {
        flameStateRef.current.targetScale = 1.0;
        triggerShockwave();
      }, 180),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepOdometerRolled(true);
        setStepLabelLit(true);
      }, 420),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepConnectorFilled(true);
      }, 680),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepTodayActive(true);
      }, 920),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepCopyRevealed(true);
      }, 980),
    );
  }, [clearAllTimers, triggerShockwave]);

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

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    const stage = flameStageRef.current;
    if (!canvas || !stage) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const emberColors = ['#2AABEE', '#67C5FF', '#2481CC'];
    const embers: EmberParticle[] = Array.from({ length: 16 }, (_, i) => ({
      angle: Math.random() * Math.PI * 2,
      radius: 20 + Math.random() * 40,
      speedY: 28 + Math.random() * 38,
      spinSpeed: (Math.random() - 0.5) * 3,
      swirlSpeed: (Math.random() - 0.5) * 1.5,
      y: Math.random() * 90 - 45,
      maxY: 55 + Math.random() * 25,
      size: 2.5 + Math.random() * 2.5,
      color: emberColors[i % emberColors.length],
    }));

    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = stage.clientWidth || 320;
      const h = stage.clientHeight || 136;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const drawFlameTongue = (
      cx: number,
      cy: number,
      width: number,
      height: number,
      swayX: number,
      gradTop: string,
      gradBottom: string,
      alpha: number,
    ) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      const grad = ctx.createLinearGradient(cx, cy - height * 0.65, cx, cy + height * 0.35);
      grad.addColorStop(0, gradTop);
      grad.addColorStop(1, gradBottom);
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.moveTo(cx, cy + height * 0.36);
      ctx.bezierCurveTo(
        cx - width * 0.82,
        cy + height * 0.32,
        cx - width * 0.9,
        cy - height * 0.14,
        cx + swayX,
        cy - height * 0.66,
      );
      ctx.bezierCurveTo(
        cx + width * 0.86,
        cy - height * 0.12,
        cx + width * 0.82,
        cy + height * 0.32,
        cx,
        cy + height * 0.36,
      );
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const renderFrame = (now: number) => {
      const delta = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const elapsed = (now - startTime) / 1000;

      const w = stage.clientWidth || 320;
      const h = stage.clientHeight || 136;
      ctx.clearRect(0, 0, w, h);

      const st = flameStateRef.current;
      st.currentScale += (st.targetScale - st.currentScale) * Math.min(1, delta * 9.5);

      const cx = w / 2;
      const cy = h / 2 + 4 + Math.sin(elapsed * 2.4) * 2.5;
      const breathe = 1 + Math.sin(elapsed * 3.2) * 0.024;
      const scaleX = st.currentScale * breathe;
      const scaleY = st.currentScale * (2 - breathe);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scaleX, scaleY);

      const radialGlow = ctx.createRadialGradient(0, 0, 6, 0, 0, 68);
      radialGlow.addColorStop(0, 'rgba(42, 171, 238, 0.28)');
      radialGlow.addColorStop(0.55, 'rgba(36, 129, 204, 0.08)');
      radialGlow.addColorStop(1, 'rgba(36, 129, 204, 0)');
      ctx.fillStyle = radialGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 68, 0, Math.PI * 2);
      ctx.fill();

      if (st.shockwaveProgress < 1) {
        st.shockwaveProgress = Math.min(1, st.shockwaveProgress + delta * 1.8);
        const easeOut = 1 - Math.pow(1 - st.shockwaveProgress, 3);
        const swRx = 20 + easeOut * 54;
        const swRy = (20 + easeOut * 54) * 0.34;
        ctx.save();
        ctx.strokeStyle = '#2AABEE';
        ctx.globalAlpha = (1 - st.shockwaveProgress) * 0.65;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, 24, swRx, swRy, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const wave1 = Math.sin(elapsed * 4.2) * 4;
      drawFlameTongue(0, 4, 40, 108, 5 + wave1, '#67C5FF', '#1B6FB5', 0.35);

      const wave2 = Math.sin(elapsed * 4.8 + 1.2) * 3.5;
      drawFlameTongue(0, 6, 32, 94, 3 + wave2, '#67C5FF', '#2481CC', 0.9);

      const wave3 = Math.sin(elapsed * 5.5 + 2.4) * 2.8;
      drawFlameTongue(-10, 12, 18, 64, -8 + wave3, '#BCE6FF', '#2AABEE', 0.85);

      const wave4 = Math.sin(elapsed * 5.1 + 3.1) * 2.2;
      drawFlameTongue(0, 16, 16, 52, 2 + wave4, '#E0F4FF', '#67C5FF', 0.95);

      for (const e of embers) {
        e.y -= e.speedY * delta;
        e.angle += e.swirlSpeed * delta;
        const progress = (55 - e.y) / (55 + e.maxY);
        const taper = Math.max(0.3, 1 - progress * 0.45);
        const px = Math.cos(e.angle) * e.radius * taper;
        const py = e.y;
        const fade = progress < 0.2 ? progress / 0.2 : Math.max(0, 1 - (progress - 0.55) / 0.45);

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(elapsed * e.spinSpeed);
        ctx.globalAlpha = fade * 0.85;
        ctx.fillStyle = e.color;
        const s = e.size * (0.6 + fade * 0.5);
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.75, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.75, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        if (e.y <= -e.maxY) {
          e.y = 44 + Math.random() * 10;
          e.angle = Math.random() * Math.PI * 2;
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    window.addEventListener('resize', resize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [isOpen]);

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

  const handleReplay = () => {
    setIsReplayingSpin(true);
    setTimeout(() => setIsReplayingSpin(false), 500);
    triggerHaptic('success');
    runChoreography();
  };

  const handleContinueClick = async () => {
    if (isClaiming || hasCelebrated) return;

    const claimPinsSnapshot = vm.canClaim ? vm.rewardPins : 0;
    triggerShockwave();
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

  const connectorWidthClass = getConnectorWidthClass(
    stepConnectorFilled ? vm.targetConnectorPercent : vm.initialConnectorPercent,
  );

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
        className={`relative w-full max-w-[360px] rounded-3xl bg-tg-section border border-tg-separator/50 p-5 pb-6 text-center shadow-2xl transition-all duration-300 ${
          stepCardActive ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
        }`}
      >
        <div className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 w-48 h-48 rounded-full bg-tg-button/10 blur-2xl" />

        <div className="relative z-10 flex items-center justify-between mb-1">
          <button
            type="button"
            onClick={handleReplay}
            aria-label="Replay streak animation"
            className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-tg-secondary-bg border border-tg-button/30 text-tg-button text-xs font-semibold hover:opacity-90 active:scale-95 transition-all"
          >
            <RotateCcw
              className={`h-3 w-3 transition-transform duration-500 ${
                isReplayingSpin ? '-rotate-[360deg]' : ''
              }`}
            />
            <span>Replay</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            disabled={isClaiming}
            aria-label="Close streak modal"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-tg-secondary-bg border border-tg-separator/50 text-tg-hint hover:text-tg-text transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          ref={flameStageRef}
          aria-label="Streak Flame"
          className="relative z-10 w-full h-[136px] mx-auto flex items-center justify-center select-none"
        >
          <canvas ref={canvasRef} className="block w-full h-full" />
        </div>

        <div className="relative z-10 text-center mb-4">
          <div
            className="relative h-14 overflow-hidden flex items-center justify-center mx-auto"
            aria-label={`${vm.nextStreak} Day Streak`}
          >
            <div
              className={`flex flex-col transition-transform duration-700 ease-[cubic-bezier(0.2,1.2,0.3,1)] ${
                stepOdometerRolled ? '-translate-y-1/2' : 'translate-y-0'
              }`}
            >
              <span
                data-testid="odometer-from"
                className="h-14 flex items-center justify-center text-5xl font-black text-tg-text tabular-nums"
              >
                {vm.previousStreak}
              </span>
              <span
                data-testid="odometer-to"
                className="h-14 flex items-center justify-center text-5xl font-black text-tg-button tabular-nums"
              >
                {vm.nextStreak}
              </span>
            </div>
          </div>
          <div
            className={`text-xs font-extrabold tracking-widest uppercase text-tg-button mt-1 transition-opacity duration-300 ${
              stepLabelLit ? 'opacity-100' : 'opacity-60'
            }`}
          >
            DAY STREAK!
          </div>
        </div>

        <div
          className="relative z-10 rounded-2xl bg-tg-secondary-bg border border-tg-separator/50 p-3.5 mb-4 shadow-none"
          aria-label="Weekly Streak Progress"
        >
          <div className="relative grid grid-cols-7 items-center gap-1">
            <div className="absolute bottom-[14px] left-[7.14%] right-[7.14%] h-1 rounded-full bg-tg-bg border border-tg-separator/30 overflow-hidden">
              <div
                className={`weekly-connector-fill h-full rounded-full bg-tg-button ${connectorWidthClass}`}
              />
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
                          ? 'bg-tg-button text-tg-button-text border border-tg-button today-active'
                          : 'bg-tg-bg text-tg-hint border border-tg-separator/50'
                        : isPastDone
                          ? 'bg-tg-button text-tg-button-text border border-tg-button'
                          : 'bg-tg-bg text-tg-hint border border-tg-separator/50'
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
            <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-tg-button/15 border border-tg-button/30 px-3 py-1 text-xs font-bold text-tg-button">
              <Pins className="h-3.5 w-3.5 text-tg-button" />
              <span>+{vm.rewardPins} Daily Streak Pins</span>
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
              : vm.canClaim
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
