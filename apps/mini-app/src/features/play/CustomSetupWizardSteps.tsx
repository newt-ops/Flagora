import { useEffect, useRef, useState } from 'react';
import type { Continent } from '@flagora/core';
import { CONTINENT_LABELS, getCountriesByContinent } from '@flagora/core';
import { ArrowLeft, RotateCcw, X, Check, User } from '../../components/ui/icons.js';
import { ContinentMap } from './ContinentMap.js';
import { getContinentAtlasMeta } from './continentMapHelpers.js';
import { triggerSelectionHaptic } from '../../telegram/haptics.js';
import {
  SLOTS_MIN,
  SLOTS_MAX,
  SLOTS_STEP,
  SLOT_PRESET_OPTIONS,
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
  clampAndSnapValue,
  getScrubberPercent,
  getPlayerSlotTierInfo,
  getVisibleAvatarCount,
  getFlagTierInfo,
  getFannedDeckCount,
  getPaceIndicator,
  getStopwatchDashOffset,
} from './customGameWizardHelpers.js';

interface WizardModalHeaderProps {
  title: string;
  canGoBack: boolean;
  onBack: () => void;
  onReset: () => void;
  onClose: () => void;
}

export function WizardModalHeader({
  title,
  canGoBack,
  onBack,
  onReset,
  onClose,
}: WizardModalHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-2 pb-1">
      <button
        type="button"
        onClick={onBack}
        disabled={!canGoBack}
        aria-label="Previous step"
        className={`flex h-8 w-8 items-center justify-center rounded-full bg-tg-secondary-bg text-tg-hint transition-all hover:text-tg-text active:scale-90 shrink-0 ${
          !canGoBack ? 'opacity-0 pointer-events-none scale-90' : 'opacity-100 scale-100'
        }`}
      >
        <ArrowLeft className="w-4 h-4" />
      </button>

      <h2 className="text-sm font-bold text-tg-text truncate text-center flex-1">{title}</h2>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onReset}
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
  );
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
  tickValues: number[];
  onChange: (nextValue: number) => void;
}

export function CalibratedScrubber({
  label,
  minLabel,
  maxLabel,
  min,
  max,
  step,
  value,
  majorValues,
  tickValues,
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
            {tickValues.map((tickValue) => {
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

interface PlayerSlotsStepProps {
  maxPlayers: number;
  onChangeMaxPlayers: (slots: number) => void;
}

export function PlayerSlotsStep({ maxPlayers, onChangeMaxPlayers }: PlayerSlotsStepProps) {
  const visibleAvatars = getVisibleAvatarCount(maxPlayers);
  const overflowCount = maxPlayers - visibleAvatars;

  return (
    <section aria-label="Choose Player Slots">
      <div className="mb-3 text-left">
        <h3 className="text-lg font-bold tracking-tight text-tg-text leading-tight">
          How many players?
        </h3>
        <p className="text-xs text-tg-hint mt-0.5">Set lobby capacity for your multiplayer room.</p>
      </div>

      <div className="rounded-2xl bg-tg-secondary-bg px-4 pt-5 pb-4 flex flex-col items-center text-center mb-3">
        <div className="flex items-center justify-center mb-3" aria-hidden="true">
          <div className="flex items-center -space-x-2">
            {Array.from({ length: visibleAvatars }, (_, idx) => (
              <div
                key={idx}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-tg-button/15 text-tg-button ring-2 ring-tg-secondary-bg shadow-sm"
              >
                <User className="w-4 h-4" />
              </div>
            ))}
            {overflowCount > 0 && (
              <div className="flex h-10 min-w-[2.5rem] px-2 items-center justify-center rounded-full bg-tg-button text-tg-button-text text-xs font-extrabold ring-2 ring-tg-secondary-bg shadow-sm">
                +{overflowCount}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-baseline gap-2">
          <span
            key={maxPlayers}
            className="text-[42px] font-extrabold leading-none tracking-tight text-tg-text tabular-nums animate-scale-pop"
          >
            {maxPlayers}
          </span>
          <span className="text-xs font-bold uppercase tracking-wider text-tg-hint">Players</span>
        </div>

        <div className="mt-2 inline-flex items-center px-3 py-1 rounded-full bg-tg-button/15 text-tg-button text-[11px] font-semibold">
          {getPlayerSlotTierInfo(maxPlayers)}
        </div>
      </div>

      <CalibratedScrubber
        label="Player Slots"
        minLabel="2 Players"
        maxLabel="20 Players"
        min={SLOTS_MIN}
        max={SLOTS_MAX}
        step={SLOTS_STEP}
        value={maxPlayers}
        majorValues={[2, 5, 10, 15, 20]}
        tickValues={[2, 5, 8, 10, 13, 15, 18, 20]}
        onChange={onChangeMaxPlayers}
      />

      <div className="grid grid-cols-2 gap-2">
        {SLOT_PRESET_OPTIONS.map((option) => {
          const isActive = maxPlayers === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => {
                triggerSelectionHaptic();
                onChangeMaxPlayers(option.value);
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
  );
}

interface RegionStepProps {
  continent: Continent;
  onChangeContinent: (continent: Continent) => void;
}

export function RegionStep({ continent, onChangeContinent }: RegionStepProps) {
  const continents: Continent[] = ['world', 'africa', 'asia', 'europe', 'americas', 'oceania'];

  return (
    <section aria-label="Choose Region">
      <div className="mb-3 text-left">
        <h3 className="text-lg font-bold tracking-tight text-tg-text leading-tight">
          Where do we explore?
        </h3>
        <p className="text-xs text-tg-hint mt-0.5">
          Tap any continent on the atlas or pick a region below.
        </p>
      </div>

      <ContinentMap selectedContinent={continent} onSelectContinent={onChangeContinent} />

      <div className="grid grid-cols-3 gap-2 mt-3" role="radiogroup" aria-label="Select Region">
        {continents.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => {
              triggerSelectionHaptic();
              onChangeContinent(c);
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
  );
}

interface FlagCountStepProps {
  continent: Continent;
  flagCount: number;
  onChangeFlagCount: (count: number) => void;
}

export function FlagCountStep({ continent, flagCount, onChangeFlagCount }: FlagCountStepProps) {
  const atlasMeta = getContinentAtlasMeta(continent);
  const availableCount = getCountriesByContinent(continent).length;
  const effectiveMax = Math.max(FLAG_COUNT_MIN, Math.min(FLAG_COUNT_MAX, availableCount));
  const clampedFlagCount = Math.min(flagCount, effectiveMax);
  const fannedCount = getFannedDeckCount(clampedFlagCount);
  const tickValues = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50].filter((v) => v <= effectiveMax);
  if (effectiveMax > (tickValues[tickValues.length - 1] ?? 0)) {
    tickValues.push(effectiveMax);
  }

  return (
    <section aria-label="Number of Flags">
      <div className="mb-3 text-left">
        <h3 className="text-lg font-bold tracking-tight text-tg-text leading-tight">
          How many flags?
        </h3>
        <p className="text-xs text-tg-hint mt-0.5">
          Set your round deck size for{' '}
          <span className="font-semibold text-tg-button">{CONTINENT_LABELS[continent]}</span>
          {effectiveMax < FLAG_COUNT_MAX ? ` (up to ${effectiveMax})` : ''}.
        </p>
      </div>

      <div className="rounded-2xl bg-tg-secondary-bg px-4 pt-5 pb-4 flex flex-col items-center text-center mb-3">
        <div className="fan-deck-stage mb-2.5" data-count={fannedCount} aria-hidden="true">
          {Array.from({ length: fannedCount }, (_, idx) => {
            const isoCode = atlasMeta.sampleIsoCodes[idx % atlasMeta.sampleIsoCodes.length] ?? 'jp';
            return (
              <div key={`${continent}-${idx}`} className="fan-deck-card">
                <span className={`fi fi-${isoCode}`} />
              </div>
            );
          })}
        </div>

        <div className="flex items-baseline gap-2">
          <span
            key={clampedFlagCount}
            className="text-[42px] font-extrabold leading-none tracking-tight text-tg-text tabular-nums animate-scale-pop"
          >
            {clampedFlagCount}
          </span>
          <span className="text-xs font-bold uppercase tracking-wider text-tg-hint">Flags</span>
        </div>

        <div className="mt-2 inline-flex items-center px-3 py-1 rounded-full bg-tg-button/15 text-tg-button text-[11px] font-semibold">
          {getFlagTierInfo(clampedFlagCount)}
        </div>
      </div>

      <CalibratedScrubber
        label="Number of Flags"
        minLabel="5 Flags"
        maxLabel={`${effectiveMax} Flags`}
        min={FLAG_COUNT_MIN}
        max={effectiveMax}
        step={FLAG_COUNT_STEP}
        value={clampedFlagCount}
        majorValues={[10, 20, 30, effectiveMax]}
        tickValues={tickValues}
        onChange={onChangeFlagCount}
      />

      <div className="grid grid-cols-2 gap-2">
        {FLAG_PRESET_OPTIONS.map((option) => {
          const isUnavailable = option.value > effectiveMax;
          const isActive = clampedFlagCount === option.value && !isUnavailable;
          return (
            <button
              key={option.value}
              type="button"
              disabled={isUnavailable}
              onClick={() => {
                triggerSelectionHaptic();
                onChangeFlagCount(option.value);
              }}
              className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-all active:scale-95 disabled:opacity-40 disabled:pointer-events-none ${
                isActive
                  ? 'bg-tg-button/15 ring-2 ring-tg-button/55'
                  : 'bg-tg-secondary-bg hover:bg-tg-secondary-bg/80'
              }`}
            >
              <div>
                <div className="text-xs font-bold text-tg-text">{option.label}</div>
                <div className="text-[11px] text-tg-hint">
                  {isUnavailable ? `Max ${effectiveMax}` : option.subtitle}
                </div>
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
  );
}

interface TimerStepProps {
  flagCount: number;
  durationSeconds: number;
  onChangeDurationSeconds: (seconds: number) => void;
}

export function TimerStep({ flagCount, durationSeconds, onChangeDurationSeconds }: TimerStepProps) {
  const dashOffset = getStopwatchDashOffset(durationSeconds);
  const paceText = getPaceIndicator(flagCount, durationSeconds);

  return (
    <section aria-label="Time Limit">
      <div className="mb-3 text-left">
        <h3 className="text-lg font-bold tracking-tight text-tg-text leading-tight">
          Set your time limit
        </h3>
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
        tickValues={[15, 30, 45, 60, 75, 90, 105, 120]}
        onChange={onChangeDurationSeconds}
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
                onChangeDurationSeconds(option.value);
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
  );
}
