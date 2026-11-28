import { useEffect, useState } from 'react';
import type { Continent } from '@flagora/core';
import { getCountriesByContinent } from '@flagora/core';
import { Users, ArrowRight } from '../../components/ui/icons.js';
import { ButtonLoader } from '../../components/ui/ButtonLoader.js';
import { AnimatedModal } from '../../components/ui/AnimatedModal.js';
import {
  triggerHaptic,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from '../../telegram/haptics.js';
import {
  WizardModalHeader,
  PlayerSlotsStep,
  RegionStep,
  FlagCountStep,
  TimerStep,
} from '../play/CustomSetupWizardSteps.js';

export interface GroupBattleCustomConfig {
  maxPlayers: number;
  continent: Continent;
  flagCount: number;
  durationSeconds: number;
}

interface GroupBattleCustomModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStart: (config: GroupBattleCustomConfig) => void;
  loading?: boolean;
}

type GroupStep = 'slots' | 'region' | 'flags' | 'timer';
const GROUP_STEPS: GroupStep[] = ['slots', 'region', 'flags', 'timer'];

export function GroupBattleCustomModal({
  isOpen,
  onClose,
  onStart,
  loading = false,
}: GroupBattleCustomModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState<'none' | 'forward' | 'backward'>('none');
  const [maxPlayers, setMaxPlayers] = useState<number>(5);
  const [continent, setContinent] = useState<Continent>('world');
  const [flagCount, setFlagCount] = useState<number>(10);
  const [durationSeconds, setDurationSeconds] = useState<number>(60);

  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
      setSlideDirection('none');
    }
  }, [isOpen]);

  const currentStep = GROUP_STEPS[stepIndex] ?? 'slots';
  const isFinalStep = stepIndex === GROUP_STEPS.length - 1;

  const goToIndex = (nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= GROUP_STEPS.length || nextIndex === stepIndex) return;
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
    setMaxPlayers(5);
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
    onStart({ maxPlayers, continent, flagCount: effectiveFlagCount, durationSeconds });
  };

  const ctaLabel =
    currentStep === 'slots'
      ? 'Continue to Region'
      : currentStep === 'region'
        ? 'Continue to Flags'
        : currentStep === 'flags'
          ? 'Continue to Timer'
          : `Host Lobby (${maxPlayers} Slots • ${flagCount} Flags)`;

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
      ariaLabel="Host Group Battle"
      footer={
        <button
          type="button"
          data-testid="group-wizard-primary-btn"
          onClick={handlePrimaryAction}
          disabled={loading}
          className="cta-sweep-btn w-full h-12 flex items-center justify-center gap-2 rounded-2xl bg-tg-button text-tg-button-text font-bold text-sm shadow-md hover:opacity-95 active:scale-[0.98] transition-all disabled:opacity-50"
        >
          {loading ? (
            <ButtonLoader className="text-tg-button-text" />
          ) : isFinalStep ? (
            <Users className="w-4 h-4 shrink-0" />
          ) : (
            <ArrowRight className="w-4 h-4 shrink-0" />
          )}
          <span>{loading ? 'Creating Lobby...' : ctaLabel}</span>
        </button>
      }
    >
      <WizardModalHeader
        title="Host Group Battle"
        canGoBack={stepIndex > 0}
        onBack={() => goToIndex(stepIndex - 1)}
        onReset={handleResetAll}
        onClose={onClose}
      />

      <div key={currentStep} className={slideAnimationClass}>
        {currentStep === 'slots' && (
          <PlayerSlotsStep maxPlayers={maxPlayers} onChangeMaxPlayers={setMaxPlayers} />
        )}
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
