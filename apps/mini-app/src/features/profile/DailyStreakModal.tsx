import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import type { StreakStatusResponse } from '@flagora/core';
import { RotateCcw, Sparkles, Coins as Pins, X } from '../../components/ui/icons.js';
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
  const [showDragHint, setShowDragHint] = useState(false);
  const [isReplayingSpin, setIsReplayingSpin] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [hasCelebrated, setHasCelebrated] = useState(false);
  const [celebratedRewardPins, setCelebratedRewardPins] = useState<number | null>(null);
  const [isCardTilting, setIsCardTilting] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);
  const ctaBtnRef = useRef<HTMLButtonElement | null>(null);
  const flameStageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const celebrationLayerRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const flameStateRef = useRef({
    targetScale: 0.01,
    currentScale: 0.01,
    targetRotY: -0.35,
    targetRotX: 0.08,
    currentRotY: -0.35,
    currentRotX: 0.08,
    spinSurgeVelocity: 0,
    shockwaveProgress: 1,
    isDragging: false,
    prevX: 0,
    prevY: 0,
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
    setShowDragHint(false);
    setHasCelebrated(false);
    setCelebratedRewardPins(null);

    flameStateRef.current.targetScale = 0.01;
    flameStateRef.current.currentScale = 0.01;
    flameStateRef.current.targetRotY = -0.35;
    flameStateRef.current.targetRotX = 0.08;
    flameStateRef.current.currentRotY = -0.35;
    flameStateRef.current.currentRotX = 0.08;
    flameStateRef.current.spinSurgeVelocity = 0;

    timersRef.current.push(
      setTimeout(() => {
        setStepCardActive(true);
      }, 20),
    );

    timersRef.current.push(
      setTimeout(() => {
        flameStateRef.current.targetScale = 1.04;
        flameStateRef.current.targetRotY = 0.12;
        flameStateRef.current.targetRotX = 0;
        triggerShockwave();
      }, 200),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepOdometerRolled(true);
        setStepLabelLit(true);
      }, 450),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepConnectorFilled(true);
      }, 750),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepTodayActive(true);
      }, 1060),
    );

    timersRef.current.push(
      setTimeout(() => {
        setStepCopyRevealed(true);
        setShowDragHint(true);
        timersRef.current.push(
          setTimeout(() => {
            setShowDragHint(false);
          }, 3600),
        );
      }, 1100),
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

    const emberColors = ['#BCE6FF', '#67C5FF', '#2AABEE'];
    const embers: EmberParticle[] = Array.from({ length: 20 }, (_, i) => ({
      angle: Math.random() * Math.PI * 2,
      radius: 26 + Math.random() * 52,
      speedY: 32 + Math.random() * 44,
      spinSpeed: (Math.random() - 0.5) * 4,
      swirlSpeed: (Math.random() - 0.5) * 1.8,
      y: Math.random() * 110 - 50,
      maxY: 68 + Math.random() * 28,
      size: 2.5 + Math.random() * 2.8,
      color: emberColors[i % emberColors.length],
    }));

    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = stage.clientWidth || 320;
      const h = stage.clientHeight || 164;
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
      const h = stage.clientHeight || 164;
      ctx.clearRect(0, 0, w, h);

      const st = flameStateRef.current;
      st.currentScale += (st.targetScale - st.currentScale) * Math.min(1, delta * 9.5);

      if (Math.abs(st.spinSurgeVelocity) > 0.001) {
        st.targetRotY += st.spinSurgeVelocity * delta;
        st.spinSurgeVelocity *= 0.92;
      }

      if (!st.isDragging) {
        st.targetRotY += Math.sin(elapsed * 1.3) * 0.0025;
        st.targetRotX += (0 - st.targetRotX) * Math.min(1, delta * 3.5);
      }

      st.currentRotY += (st.targetRotY - st.currentRotY) * Math.min(1, delta * 10);
      st.currentRotX += (st.targetRotX - st.currentRotX) * Math.min(1, delta * 10);

      const cx = w / 2;
      const cy = h / 2 + 8 + Math.sin(elapsed * 2.4) * 3.5;
      const breathe = 1 + Math.sin(elapsed * 3.2) * 0.028;
      const scaleX = st.currentScale * breathe;
      const scaleY = st.currentScale * (2 - breathe);
      const rotParallax = Math.sin(st.currentRotY) * 14;
      const tiltScale = Math.max(0.76, Math.cos(st.currentRotX * 0.8));

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scaleX, scaleY * tiltScale);

      const radialGlow = ctx.createRadialGradient(0, 0, 6, 0, 0, 74);
      radialGlow.addColorStop(0, 'rgba(103, 197, 255, 0.34)');
      radialGlow.addColorStop(0.55, 'rgba(42, 171, 238, 0.12)');
      radialGlow.addColorStop(1, 'rgba(42, 171, 238, 0)');
      ctx.fillStyle = radialGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 74, 0, Math.PI * 2);
      ctx.fill();

      const drawGyroRing = (
        rx: number,
        ry: number,
        angle: number,
        color: string,
        alpha: number,
        lineW: number,
      ) => {
        ctx.save();
        ctx.rotate(angle);
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = lineW;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };

      drawGyroRing(
        64,
        22 + Math.sin(elapsed * 1.4) * 6,
        0.48 + st.currentRotY * 0.35 + elapsed * 0.45,
        '#67C5FF',
        0.52,
        1.5,
      );
      drawGyroRing(
        72,
        24 + Math.cos(elapsed * 1.2) * 6,
        -0.55 - st.currentRotY * 0.35 - elapsed * 0.36,
        '#2AABEE',
        0.34,
        1.2,
      );

      if (st.shockwaveProgress < 1) {
        st.shockwaveProgress = Math.min(1, st.shockwaveProgress + delta * 1.65);
        const easeOut = 1 - Math.pow(1 - st.shockwaveProgress, 3);
        const swRx = 26 + easeOut * 62;
        const swRy = (26 + easeOut * 62) * 0.36;
        ctx.save();
        ctx.strokeStyle = '#67C5FF';
        ctx.globalAlpha = (1 - st.shockwaveProgress) * 0.72;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.ellipse(0, 26, swRx, swRy, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const wave1 = Math.sin(elapsed * 4.2) * 5;
      drawFlameTongue(
        rotParallax * 0.2,
        4,
        44,
        118,
        6 + wave1 + rotParallax * 0.4,
        '#67C5FF',
        '#1B6FB5',
        0.36,
      );

      const wave2 = Math.sin(elapsed * 4.8 + 1.2) * 4.2;
      drawFlameTongue(
        rotParallax * 0.3,
        6,
        35,
        104,
        4 + wave2 + rotParallax * 0.35,
        '#67C5FF',
        '#2481CC',
        0.92,
      );

      const wave3 = Math.sin(elapsed * 5.5 + 2.4) * 3.5;
      drawFlameTongue(
        -13 + rotParallax * 0.45,
        14,
        20,
        70,
        -10 + wave3,
        '#BCE6FF',
        '#2AABEE',
        0.86,
      );

      const wave4 = Math.sin(elapsed * 5.1 + 3.1) * 2.5;
      drawFlameTongue(rotParallax * 0.15, 18, 18, 58, 2 + wave4, '#FFFFFF', '#67C5FF', 0.96);

      for (const e of embers) {
        e.y -= e.speedY * delta;
        e.angle += e.swirlSpeed * delta;
        const progress = (60 - e.y) / (60 + e.maxY);
        const taper = Math.max(0.3, 1 - progress * 0.45);
        const px = Math.cos(e.angle + st.currentRotY) * e.radius * taper;
        const py = e.y;
        const fade = progress < 0.2 ? progress / 0.2 : Math.max(0, 1 - (progress - 0.55) / 0.45);

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(elapsed * e.spinSpeed);
        ctx.globalAlpha = fade * 0.9;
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
          e.y = 48 + Math.random() * 12;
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

  const handleStagePointerDown = (clientX: number, clientY: number) => {
    flameStateRef.current.isDragging = true;
    flameStateRef.current.prevX = clientX;
    flameStateRef.current.prevY = clientY;
    setShowDragHint(false);
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleMove = (clientX: number, clientY: number) => {
      const st = flameStateRef.current;
      if (st.isDragging) {
        const dx = clientX - st.prevX;
        const dy = clientY - st.prevY;
        st.prevX = clientX;
        st.prevY = clientY;
        st.targetRotY += dx * 0.015;
        st.targetRotX = Math.max(-0.65, Math.min(0.65, st.targetRotX + dy * 0.01));
        return;
      }

      const card = cardRef.current;
      if (!card || !stepCardActive) return;
      const rect = card.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const normX = ((clientX - rect.left) / rect.width) * 2 - 1;
      const normY = ((clientY - rect.top) / rect.height) * 2 - 1;
      const clampedX = Math.max(-1, Math.min(1, normX));
      const clampedY = Math.max(-1, Math.min(1, normY));

      const tiltX = (-clampedY * 6.5).toFixed(2);
      const tiltY = (clampedX * 6.5).toFixed(2);
      card.style.setProperty('--tilt-x', `${tiltX}deg`);
      card.style.setProperty('--tilt-y', `${tiltY}deg`);
      setIsCardTilting(true);

      if (sheenRef.current) {
        const px = ((clampedX + 1) * 50).toFixed(1);
        const py = ((clampedY + 1) * 50).toFixed(1);
        sheenRef.current.style.setProperty('--sheen-x', `${px}%`);
        sheenRef.current.style.setProperty('--sheen-y', `${py}%`);
      }
    };

    const onMouseMove = (e: MouseEvent) => handleMove(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        handleMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onPointerUp = () => {
      flameStateRef.current.isDragging = false;
    };
    const onMouseLeave = () => {
      if (cardRef.current) {
        cardRef.current.style.setProperty('--tilt-x', '0deg');
        cardRef.current.style.setProperty('--tilt-y', '0deg');
      }
      setIsCardTilting(false);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onPointerUp);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onPointerUp);
    document.addEventListener('mouseleave', onMouseLeave);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onPointerUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onPointerUp);
      document.removeEventListener('mouseleave', onMouseLeave);
    };
  }, [isOpen, stepCardActive]);

  const spawnCelebrationParticles = useCallback(() => {
    const btn = ctaBtnRef.current;
    const layer = celebrationLayerRef.current;
    if (!btn || !layer) return;

    const rect = btn.getBoundingClientRect();
    const originX = rect.left + rect.width / 2;
    const originY = rect.top + rect.height / 2;
    const colors = ['#2AABEE', '#2481CC', '#67C5FF', '#1B6FB5', '#BCE6FF', '#FFFFFF'];

    for (let i = 0; i < 34; i++) {
      const p = document.createElement('span');
      p.className = 'streak-burst-particle';
      const angle = (Math.PI * 2 * i) / 34 + (Math.random() - 0.5) * 0.45;
      const distance = 70 + Math.random() * 125;
      const tx = Math.cos(angle) * distance;
      const ty = Math.sin(angle) * distance - 40;
      const rot = (Math.random() - 0.5) * 540;
      const size = 5 + Math.random() * 5;

      p.style.left = `${originX}px`;
      p.style.top = `${originY}px`;
      p.style.width = `${size}px`;
      p.style.height = `${i % 3 === 0 ? size : size * 0.65}px`;
      p.style.borderRadius = i % 2 === 0 ? '50%' : '2px';
      p.style.backgroundColor = colors[i % colors.length];
      p.style.boxShadow = `0 0 8px ${colors[i % colors.length]}`;
      p.style.setProperty('--tx', `${tx.toFixed(1)}px`);
      p.style.setProperty('--ty', `${ty.toFixed(1)}px`);
      p.style.setProperty('--rot', `${rot.toFixed(0)}deg`);

      layer.appendChild(p);
      timersRef.current.push(
        setTimeout(() => {
          p.remove();
        }, 900),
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
    flameStateRef.current.spinSurgeVelocity = 14.5;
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0E1621]/85 backdrop-blur-md animate-modal-fade streak-modal-viewport"
    >
      <div
        ref={cardRef}
        onClick={(e) => e.stopPropagation()}
        className={`streak-modal-card relative w-full max-w-[376px] p-[22px] pb-6 overflow-hidden ${
          stepCardActive ? 'step-active' : ''
        } ${isCardTilting ? 'is-tilting' : ''}`}
      >
        <div
          ref={sheenRef}
          className="streak-card-sheen pointer-events-none absolute inset-0 rounded-[inherit] z-[1]"
        />
        <div className="streak-modal-ambient pointer-events-none absolute -top-[55px] left-1/2 -translate-x-1/2 w-[290px] h-[240px] z-0" />

        <div className="relative z-10 flex items-center justify-between mb-1">
          <button
            type="button"
            onClick={handleReplay}
            aria-label="Replay streak animation"
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-[#1E2C3A]/85 border border-[#2AABEE]/30 text-[#67C5FF] text-[11px] font-bold hover:border-[#2AABEE]/60 active:scale-95 transition-all"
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
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1E2C3A]/85 text-[#8E9BAE] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          ref={flameStageRef}
          aria-label="Interactive 3D Streak Flame"
          onMouseDown={(e) => {
            e.stopPropagation();
            handleStagePointerDown(e.clientX, e.clientY);
          }}
          onTouchStart={(e) => {
            if (e.touches.length > 0) {
              handleStagePointerDown(e.touches[0].clientX, e.touches[0].clientY);
            }
          }}
          className="streak-z-26 relative z-[3] w-full h-[156px] mx-auto mb-0.5 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none select-none"
        >
          <canvas ref={canvasRef} className="block w-full h-full" />
          <div
            className={`pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#0E1621]/70 border border-[#67C5FF]/20 text-[#67C5FF] text-[10.5px] font-semibold tracking-wide transition-opacity duration-300 ${
              showDragHint ? 'opacity-90' : 'opacity-0'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            <span>Drag 3D Flame</span>
          </div>
        </div>

        <div className="streak-z-18 relative z-[3] text-center mb-[18px]">
          <div className="odometer-3d-window mx-auto" aria-label={`${vm.nextStreak} Day Streak`}>
            <div className={`odometer-3d-drum ${stepOdometerRolled ? 'rolled' : ''}`}>
              <span className="odometer-3d-face odometer-face-front" data-testid="odometer-from">
                {vm.previousStreak}
              </span>
              <span className="odometer-3d-face odometer-face-bottom" data-testid="odometer-to">
                {vm.nextStreak}
              </span>
            </div>
          </div>
          <div
            className={`streak-day-label text-[13px] font-extrabold tracking-[0.15em] uppercase text-[#2AABEE] mt-0.5 ${
              stepLabelLit ? 'lit' : ''
            }`}
          >
            DAY STREAK!
          </div>
        </div>

        <div
          className="streak-z-12 relative z-[3] rounded-[18px] bg-[#1E2C3A]/85 border border-[#67C5FF]/12 px-3 pt-3.5 pb-3 mb-[18px] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_8px_20px_rgba(0,0,0,0.25)]"
          aria-label="Weekly Streak Progress"
        >
          <div className="relative grid grid-cols-7 items-center gap-1">
            <div className="absolute bottom-[15px] left-[7.14%] right-[7.14%] h-1 rounded-full bg-white/10 z-[1] overflow-hidden">
              <div className={`weekly-connector-fill h-full rounded-full ${connectorWidthClass}`} />
            </div>

            {vm.days.map((day) => {
              const isTodayPopped = day.isToday && (stepTodayActive || day.isCompleted);
              const isPastDone = day.isPast && day.isCompleted;

              return (
                <div key={day.date} className="relative z-[2] flex flex-col items-center gap-[7px]">
                  <span
                    className={`text-[11.5px] transition-colors duration-300 ${
                      day.isToday
                        ? 'text-[#2AABEE] font-extrabold'
                        : isPastDone
                          ? 'text-[#67C5FF] font-bold'
                          : 'text-[#8E9BAE] font-bold'
                    }`}
                  >
                    {day.label}
                  </span>

                  <div
                    data-testid={`streak-day-node-${day.dayIndex}`}
                    className={`streak-day-circle w-[33px] h-[33px] rounded-full flex items-center justify-center relative ${
                      day.isToday
                        ? isTodayPopped
                          ? 'today-active'
                          : ''
                        : isPastDone
                          ? 'completed'
                          : ''
                    }`}
                  >
                    {day.isToday && <span className="streak-pulse-ring" />}
                    {(isPastDone || day.isToday) && (
                      <svg
                        width={day.isToday ? 15 : 14}
                        height={day.isToday ? 15 : 14}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="#FFFFFF"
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
          className={`streak-copy-block relative z-[3] text-center mb-5 ${
            stepCopyRevealed ? 'revealed' : ''
          }`}
        >
          <h2 className="text-[18px] font-bold tracking-tight text-white mb-1">{vm.headline}</h2>
          <p className="text-[13px] text-[#8E9BAE] leading-relaxed">{vm.subtitle}</p>

          {vm.canClaim && vm.rewardPins > 0 && (
            <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#2AABEE]/15 border border-[#67C5FF]/25 px-3 py-1 text-xs font-bold text-[#67C5FF]">
              <Pins className="h-3.5 w-3.5 text-[#67C5FF]" />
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
          className="streak-z-16 btn-streak-shimmer relative z-[3] overflow-hidden w-full h-[50px] rounded-[14px] bg-gradient-to-br from-[#2481CC] to-[#2AABEE] text-white text-[15px] font-bold tracking-[-0.01em] inline-flex items-center justify-center gap-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_10px_24px_rgba(36,129,204,0.42)] hover:brightness-105 active:scale-[0.96] transition-all disabled:opacity-75"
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
