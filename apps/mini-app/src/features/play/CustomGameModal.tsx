import { useEffect, useState } from 'react';
import type { Continent } from '@flagora/core';
import { getCountriesByContinent } from '@flagora/core';
import { Play, ArrowRight, Zap } from '../../components/ui/icons.js';
import { ButtonLoader } from '../../components/ui/ButtonLoader.js';
import { AnimatedModal } from '../../components/ui/AnimatedModal.js';
import {
  triggerHaptic,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from '../../telegram/haptics.js';
import {
  WizardModalHeader,
  RegionStep,
  FlagCountStep,
  TimerStep,
} from './CustomSetupWizardSteps.js';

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
  title?: string;
  ctaIcon?: 'play' | 'zap';
  finalActionLabel?: (flagCount: number, durationSeconds: number) => string;
}

type SoloStep = 'region' | 'flags' | 'timer';
const SOLO_STEPS: SoloStep[] = ['region', 'flags', 'timer'];

export function CustomGameModal({
  isOpen,
  onClose,
  onStart,
  loading = false,
  title = 'Custom Mode',
  ctaIcon = 'play',
  finalActionLabel,
}: CustomGameModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState<'none' | 'forward' | 'backward'>('none');
  const [continent, setContinent] = useState<Continent>('world');
  const [flagCount, setFlagCount] = useState<number>(10);
  const [durationSeconds, setDurationSeconds] = useState<number>(60);

  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
      setSlideDirection('none');
    }
  }, [isOpen]);

  const currentStep = SOLO_STEPS[stepIndex] ?? 'region';
  const isFinalStep = stepIndex === SOLO_STEPS.length - 1;

  const goToIndex = (nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= SOLO_STEPS.length || nextIndex === stepIndex) return;
    setSlideDirection(nextIndex > stepIndex ? 'forward' : 'backward');
    setStepIndex(nextIndex);
    triggerImpactHaptic('light');
  };

  const handleChangeContinent = (nextContinent: Continent) => {
    setContinent(nextContinent);
    const maxForContinent = Math.max(
      5,
      Math.min(50, getCountriesByContinent(nextContinent).length),
    );
    setFlagCount((prev) => Math.min(prev, maxForContinent));
  };

  const handleResetAll = () => {
    setContinent('world');
    setFlagCount(10);
    setDurationSeconds(60);
    if (stepIndex !== 0) {
      setSlideDirection('backward');
      setStepIndex(0);
    }
    triggerSelectionHaptic();
  };

  const handlePrimaryAction = () => {
    if (!isFinalStep) {
      goToIndex(stepIndex + 1);
      return;
    }
    const maxForContinent = Math.max(5, Math.min(50, getCountriesByContinent(continent).length));
    const effectiveFlagCount = Math.min(flagCount, maxForContinent);
    triggerHaptic('success');
    onStart({ continent, flagCount: effectiveFlagCount, durationSeconds });
  };

  const defaultFinalLabel = `Start ${flagCount} Flags (${durationSeconds}s)`;
  const ctaLabel =
    currentStep === 'region'
      ? 'Continue to Flags'
      : currentStep === 'flags'
        ? 'Continue to Timer'
        : finalActionLabel
          ? finalActionLabel(flagCount, durationSeconds)
          : defaultFinalLabel;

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
      ariaLabel={title}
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
          ) : isFinalStep ? (
            ctaIcon === 'zap' ? (
              <Zap className="w-4 h-4 shrink-0" />
            ) : (
              <Play className="w-4 h-4 fill-current shrink-0" />
            )
          ) : (
            <ArrowRight className="w-4 h-4 shrink-0" />
          )}
          <span>
            {loading ? (ctaIcon === 'zap' ? 'Creating Battle...' : 'Starting Game...') : ctaLabel}
          </span>
        </button>
      }
    >
      <WizardModalHeader
        title={title}
        canGoBack={stepIndex > 0}
        onBack={() => goToIndex(stepIndex - 1)}
        onReset={handleResetAll}
        onClose={onClose}
      />

      <div key={currentStep} className={slideAnimationClass}>
        {currentStep === 'region' && (
          <RegionStep continent={continent} onChangeContinent={handleChangeContinent} />
        )}
        {currentStep === 'flags' && (
          <FlagCountStep
            continent={continent}
            flagCount={flagCount}
            onChangeFlagCount={setFlagCount}
          />
        )}
        {currentStep === 'timer' && (
          <TimerStep
            flagCount={flagCount}
            durationSeconds={durationSeconds}
            onChangeDurationSeconds={setDurationSeconds}
          />
        )}
      </div>
    </AnimatedModal>
  );
}
