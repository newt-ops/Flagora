import { useEffect, useRef, useState } from 'react';
import { Play, ArrowLeft, ArrowRight, RotateCcw, X, Check } from '../../components/ui/icons.js';
import { ButtonLoader } from '../../components/ui/ButtonLoader.js';
import type { Continent } from '@flagora/core';
import { CONTINENT_LABELS } from '@flagora/core';
import { ContinentMap } from './ContinentMap.js';
import { getContinentAtlasMeta } from './continentMapHelpers.js';
import { AnimatedModal } from '../../components/ui/AnimatedModal.js';
import {
  triggerHaptic,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from '../../telegram/haptics.js';
import {
  type CustomWizardStep,
  FLAG_COUNT_MIN,
  FLAG_COUNT_MAX,
  FLAG_COUNT_STEP,
  FLAG_PRESET_OPTIONS,
  DURATION_MIN,
  DURATION_MAX,
  DURATION_STEP,
  DURATION_PRESET_OPTIONS,
  STOPWATCH_RADIUS,
  STOPWATCH_CIRCUMFERENCE,
  getStepMeta,
  clampAndSnapValue,
  getScrubberPercent,
  getFlagTierInfo,
  getFannedDeckCount,
  getPaceIndicator,
  getStopwatchDashOffset,
} from './customGameWizardHelpers.js';

export interface CustomGameConfig {
  continent: Continent;
  flagCount: number;
  durationSeconds: number;
}

interface CustomGameModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStart: (config: CustomGameConfig) => void;
  loading?: boolean;
}

interface CalibratedScrubberProps {
  label: string;
  minLabel: string;
  maxLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  majorValues: number[];
  tickCount: number;
  onChange: (nextValue: number) => void;
}

function CalibratedScrubber({
  label,
  minLabel,
  maxLabel,
  min,
  max,
  step,
  value,
  majorValues,
  tickCount,
  onChange,
}: CalibratedScrubberProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const percent = getScrubberPercent(value, min, max);

  useEffect(() => {
    panelRef.current?.style.setProperty('--scrub-pct', `${percent}%`);
  }, [percent]);

  const updateFromClientX = (clientX: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const rawValue = min + ratio * (max - min);
    const snapped = clampAndSnapValue(rawValue, min, max, step);
    if (snapped !== value) {
      triggerSelectionHaptic();
      onChange(snapped);
    }
  };

  return (
    <div
      ref={panelRef}
      className={`scrub-panel rounded-2xl bg-tg-secondary-bg px-3.5 py-3 mb-3 transition-shadow ${
        isScrubbing ? 'scrubbing ring-2 ring-tg-button/45' : ''
      }`}
    >
      <div className="flex items-center justify-between text-[10.5px] font-semibold text-tg-hint mb-1.5">
        <span>{minLabel}</span>
        <span className="text-tg-button">Drag to fine-tune</span>
        <span>{maxLabel}</span>
      </div>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            const next = clampAndSnapValue(value + step, min, max, step);
            if (next !== value) {
              triggerSelectionHaptic();
              onChange(next);
            }
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            const next = clampAndSnapValue(value - step, min, max, step);
            if (next !== value) {
              triggerSelectionHaptic();
              onChange(next);
            }
          }
        }}
        onPointerDown={(e) => {
          activePointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          setIsScrubbing(true);
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (activePointerIdRef.current !== e.pointerId) return;
          updateFromClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          if (activePointerIdRef.current !== e.pointerId) return;
          activePointerIdRef.current = null;
          setIsScrubbing(false);
        }}
        onPointerCancel={(e) => {
          if (activePointerIdRef.current !== e.pointerId) return;
          activePointerIdRef.current = null;
          setIsScrubbing(false);
        }}
        className="relative h-8 flex items-center cursor-pointer touch-none"
      >
        <div className="relative w-full h-2.5 rounded-full bg-tg-section overflow-hidden">
          <div className="scrub-track-fill" />
          <div className="absolute inset-0 flex justify-between items-center px-2 pointer-events-none">
            {Array.from({ length: tickCount }, (_, index) => {
              const tickValue = min + index * step;
              const isMajor = majorValues.includes(tickValue);
              return (
                <span
                  key={tickValue}
                  className={`w-0.5 rounded-full bg-tg-hint/35 ${isMajor ? 'h-1.5 bg-tg-hint/60' : 'h-1'}`}
                />
              );
            })}
          </div>
        </div>
        <div className="scrub-thumb-knob" />
      </div>
    </div>
  );
}

export function CustomGameModal({
  isOpen,
  onClose,
  onStart,
  loading = false,
}: CustomGameModalProps) {
  const [step, setStep] = useState<CustomWizardStep>(1);
  const [slideDirection, setSlideDirection] = useState<'none' | 'forward' | 'backward'>('none');
  const [continent, setContinent] = useState<Continent>('world');
  const [flagCount, setFlagCount] = useState<number>(10);
  const [durationSeconds, setDurationSeconds] = useState<number>(60);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setSlideDirection('none');
    }
  }, [isOpen]);

  const continents: Continent[] = ['world', 'africa', 'asia', 'europe', 'americas', 'oceania'];
  const stepMeta = getStepMeta(step);
  const atlasMeta = getContinentAtlasMeta(continent);
  const fannedCount = getFannedDeckCount(flagCount);
  const dashOffset = getStopwatchDashOffset(durationSeconds);
  const paceText = getPaceIndicator(flagCount, durationSeconds);

  const goToStep = (targetStep: CustomWizardStep) => {
    if (targetStep === step) return;
    setSlideDirection(targetStep > step ? 'forward' : 'backward');
    setStep(targetStep);
    triggerImpactHaptic('light');
  };

  const handleResetAll = () => {
    setContinent('world');
    setFlagCount(10);
    setDurationSeconds(60);
    if (step !== 1) {
      setSlideDirection('backward');
      setStep(1);
    }
    triggerSelectionHaptic();
  };

  const handlePrimaryAction = () => {
    if (step === 1) {
      goToStep(2);
    } else if (step === 2) {
      goToStep(3);
    } else {
      triggerHaptic('success');
      onStart({ continent, flagCount, durationSeconds });
    }
  };

  const slideAnimationClass =
    slideDirection === 'forward'
      ? 'wizard-step-forward'
      : slideDirection === 'backward'
        ? 'wizard-step-backward'
        : '';

  return (
    <AnimatedModal
      isOpen={isOpen}
      onClose={onClose}
      hideHeader
      borderless
      maxWidthClass="max-w-[404px]"
      ariaLabel="Custom Game Mode Setup"
      footer={
        <button
          type="button"
          data-testid="custom-wizard-primary-btn"
          onClick={handlePrimaryAction}
          disabled={loading}
          className="cta-sweep-btn w-full h-12 flex items-center justify-center gap-2 rounded-2xl bg-tg-button text-tg-button-text font-bold text-sm shadow-md hover:opacity-95 active:scale-[0.98] transition-all disabled:opacity-50"
        >
          {loading ? (
            <ButtonLoader className="text-tg-button-text" />
          ) : step === 3 ? (
            <Play className="w-4 h-4 fill-current shrink-0" />
          ) : (
            <ArrowRight className="w-4 h-4 shrink-0" />
          )}
          <span>
            {loading
              ? 'Starting Game...'
              : step === 3
                ? `Start ${flagCount} Flags (${durationSeconds}s)`
                : stepMeta.ctaLabel}
          </span>
        </button>
      }
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => goToStep((step - 1) as CustomWizardStep)}
          disabled={step === 1}
          aria-label="Previous step"
          className={`flex h-8 w-8 items-center justify-center rounded-full bg-tg-secondary-bg text-tg-hint transition-all hover:text-tg-text active:scale-90 ${
            step === 1 ? 'opacity-0 pointer-events-none scale-90' : 'opacity-100 scale-100'
          }`}
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center flex-1 gap-1.5">
          <div
            className="grid grid-cols-3 gap-1.5 w-full max-w-[164px]"
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={3}
            aria-valuenow={step}
          >
            {([1, 2, 3] as CustomWizardStep[]).map((segStep) => {
              const isFilled = segStep <= step;
              return (
                <button
                  key={segStep}
                  type="button"
                  onClick={() => goToStep(segStep)}
                  aria-label={`Step ${segStep}`}
                  className="h-1.5 rounded-full bg-tg-secondary-bg overflow-hidden relative cursor-pointer"
                >
                  <span
                    className={`block h-full rounded-full bg-tg-button transition-all duration-300 ${
                      isFilled ? 'w-full opacity-100' : 'w-0 opacity-0'
                    }`}
                  />
                </button>
              );
            })}
          </div>
          <span className="text-[10.5px] font-bold tracking-wider uppercase text-tg-button">
            {stepMeta.counterLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetAll}
            aria-label="Reset custom setup"
            title="Reset custom setup"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-tg-secondary-bg text-tg-hint transition-colors hover:text-tg-text active:scale-90"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-tg-secondary-bg text-tg-hint transition-colors hover:text-tg-text active:scale-90"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Custom Game Steps">
        {[
          { stepNum: 1 as CustomWizardStep, label: CONTINENT_LABELS[continent] },
          { stepNum: 2 as CustomWizardStep, label: `${flagCount} Flags` },
          { stepNum: 3 as CustomWizardStep, label: `${durationSeconds}s` },
        ].map((crumb) => {
          const isCurrent = step === crumb.stepNum;
          const isDone = crumb.stepNum < step;
          return (
            <button
              key={crumb.stepNum}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              onClick={() => goToStep(crumb.stepNum)}
              className={`inline-flex items-center justify-center gap-1.5 h-8 px-2 rounded-xl text-[11px] font-semibold transition-all active:scale-95 ${
                isCurrent
                  ? 'bg-tg-button/15 text-tg-text ring-2 ring-tg-button/45'
                  : isDone
                    ? 'bg-tg-button/10 text-tg-button'
                    : 'bg-tg-secondary-bg text-tg-hint hover:text-tg-text'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isCurrent || isDone ? 'bg-tg-button' : 'bg-tg-hint/50'
                }`}
              />
              <span className="truncate">{crumb.label}</span>
            </button>
          );
        })}
      </div>

      <div key={step} className={slideAnimationClass}>
        {step === 1 && (
          <section aria-label="Step 1: Choose Region">
            <div className="mb-3 text-left">
              <h2 className="text-lg font-bold tracking-tight text-tg-text leading-tight">
                Where do we explore?
              </h2>
              <p className="text-xs text-tg-hint mt-0.5">
                Tap any continent on the atlas or pick a region below.
              </p>
            </div>

            <ContinentMap selectedContinent={continent} onSelectContinent={setContinent} />

            <div
              className="grid grid-cols-3 gap-2 mt-3"
              role="radiogroup"
              aria-label="Select Region"
            >
              {continents.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    triggerSelectionHaptic();
                    setContinent(c);
                  }}
                  className={`h-9 px-2 rounded-xl text-xs font-semibold transition-all text-center truncate active:scale-95 ${
                    continent === c
                      ? 'bg-tg-button text-tg-button-text font-bold shadow-sm'
                      : 'bg-tg-secondary-bg text-tg-text hover:bg-tg-secondary-bg/80'
                  }`}
                >
                  {CONTINENT_LABELS[c]}
                </button>
              ))}
            </div>
          </section>
        )}

        {step === 2 && (
          <section aria-label="Step 2: Number of Flags">
            <div className="mb-3 text-left">
              <h2 className="text-lg font-bold tracking-tight text-tg-text leading-tight">
                How many flags?
              </h2>
              <p className="text-xs text-tg-hint mt-0.5">
                Set your round deck size for{' '}
                <span className="font-semibold text-tg-button">{CONTINENT_LABELS[continent]}</span>.
              </p>
            </div>

            <div className="rounded-2xl bg-tg-secondary-bg px-4 pt-5 pb-4 flex flex-col items-center text-center mb-3">
              <div className="fan-deck-stage mb-2.5" data-count={fannedCount} aria-hidden="true">
                {Array.from({ length: fannedCount }, (_, idx) => {
                  const isoCode =
                    atlasMeta.sampleIsoCodes[idx % atlasMeta.sampleIsoCodes.length] ?? 'jp';
                  return (
                    <div key={`${continent}-${idx}`} className="fan-deck-card">
                      <span className={`fi fi-${isoCode}`} />
                    </div>
                  );
                })}
              </div>

              <div className="flex items-baseline gap-2">
                <span
                  key={flagCount}
                  className="text-[42px] font-extrabold leading-none tracking-tight text-tg-text tabular-nums animate-scale-pop"
                >
                  {flagCount}
                </span>
                <span className="text-xs font-bold uppercase tracking-wider text-tg-hint">
                  Flags
                </span>
              </div>

              <div className="mt-2 inline-flex items-center px-3 py-1 rounded-full bg-tg-button/15 text-tg-button text-[11px] font-semibold">
                {getFlagTierInfo(flagCount)}
              </div>
            </div>

            <CalibratedScrubber
              label="Number of Flags"
              minLabel="5 Flags"
              maxLabel="50 Flags"
              min={FLAG_COUNT_MIN}
              max={FLAG_COUNT_MAX}
              step={FLAG_COUNT_STEP}
              value={flagCount}
              majorValues={[10, 20, 30, 50]}
              tickCount={10}
              onChange={setFlagCount}
            />

            <div className="grid grid-cols-2 gap-2">
              {FLAG_PRESET_OPTIONS.map((option) => {
                const isActive = flagCount === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      triggerSelectionHaptic();
                      setFlagCount(option.value);
                    }}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-all active:scale-95 ${
                      isActive
                        ? 'bg-tg-button/15 ring-2 ring-tg-button/55'
                        : 'bg-tg-secondary-bg hover:bg-tg-secondary-bg/80'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-tg-text">{option.label}</div>
                      <div className="text-[11px] text-tg-hint">{option.subtitle}</div>
                    </div>
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full transition-all ${
                        isActive
                          ? 'bg-tg-button text-tg-button-text scale-105'
                          : 'bg-tg-section text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3" strokeWidth={2.8} />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {step === 3 && (
          <section aria-label="Step 3: Time Limit">
            <div className="mb-3 text-left">
              <h2 className="text-lg font-bold tracking-tight text-tg-text leading-tight">
                Set your time limit
              </h2>
              <p className="text-xs text-tg-hint mt-0.5">
                Choose your clock speed for your{' '}
                <span className="font-semibold text-tg-button">{flagCount}-flag</span> deck.
              </p>
            </div>

            <div className="rounded-2xl bg-tg-secondary-bg px-4 pt-4 pb-4 flex flex-col items-center text-center mb-3">
              <div className="relative w-[116px] h-[116px] flex items-center justify-center mb-2.5">
                <svg className="stopwatch-svg w-full h-full" viewBox="0 0 120 120">
                  <circle
                    cx="60"
                    cy="60"
                    r={STOPWATCH_RADIUS}
                    fill="none"
                    className="stroke-tg-section"
                    strokeWidth="8"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="41"
                    fill="none"
                    className="stroke-tg-hint opacity-25"
                    strokeWidth="1.5"
                    strokeDasharray="2 7.5"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r={STOPWATCH_RADIUS}
                    fill="none"
                    className="stopwatch-arc-main stroke-tg-button"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={STOPWATCH_CIRCUMFERENCE.toFixed(2)}
                    strokeDashoffset={dashOffset}
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span
                    key={durationSeconds}
                    className="text-[30px] font-extrabold leading-none tracking-tight text-tg-text tabular-nums animate-scale-pop"
                  >
                    {durationSeconds}s
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-tg-hint mt-1">
                    Clock
                  </span>
                </div>
              </div>

              <div className="inline-flex items-center px-3 py-1 rounded-full bg-tg-button/15 text-tg-button text-[11px] font-semibold">
                {paceText}
              </div>
            </div>

            <CalibratedScrubber
              label="Time Limit in Seconds"
              minLabel="15s Blitz"
              maxLabel="120s Max"
              min={DURATION_MIN}
              max={DURATION_MAX}
              step={DURATION_STEP}
              value={durationSeconds}
              majorValues={[30, 60, 90, 120]}
              tickCount={8}
              onChange={setDurationSeconds}
            />

            <div className="grid grid-cols-2 gap-2">
              {DURATION_PRESET_OPTIONS.map((option) => {
                const isActive = durationSeconds === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      triggerSelectionHaptic();
                      setDurationSeconds(option.value);
                    }}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-all active:scale-95 ${
                      isActive
                        ? 'bg-tg-button/15 ring-2 ring-tg-button/55'
                        : 'bg-tg-secondary-bg hover:bg-tg-secondary-bg/80'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-tg-text">{option.label}</div>
                      <div className="text-[11px] text-tg-hint">{option.subtitle}</div>
                    </div>
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full transition-all ${
                        isActive
                          ? 'bg-tg-button text-tg-button-text scale-105'
                          : 'bg-tg-section text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3" strokeWidth={2.8} />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </AnimatedModal>
  );
}
