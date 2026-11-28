import type { Continent } from '@flagora/core';
import { Play, Zap } from '../../components/ui/icons.js';
import { SetupWizardModal, type WizardStepKey } from './SetupWizardModal.js';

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

const SOLO_STEPS: WizardStepKey[] = ['region', 'flags', 'timer'];

export function CustomGameModal({
  isOpen,
  onClose,
  onStart,
  loading = false,
  title = 'Custom Mode',
  ctaIcon = 'play',
  finalActionLabel,
}: CustomGameModalProps) {
  return (
    <SetupWizardModal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      steps={SOLO_STEPS}
      loading={loading}
      loadingLabel={ctaIcon === 'zap' ? 'Creating Battle...' : 'Starting Game...'}
      ctaTestId="custom-wizard-primary-btn"
      finalIcon={
        ctaIcon === 'zap' ? (
          <Zap className="w-4 h-4 shrink-0" />
        ) : (
          <Play className="w-4 h-4 fill-current shrink-0" />
        )
      }
      getStepLabel={(step, values) => {
        if (step === 'region') return 'Continue to Flags';
        if (step === 'flags') return 'Continue to Timer';
        return finalActionLabel
          ? finalActionLabel(values.flagCount, values.durationSeconds)
          : `Start ${values.flagCount} Flags (${values.durationSeconds}s)`;
      }}
      onComplete={({ continent, flagCount, durationSeconds }) => {
        onStart({ continent, flagCount, durationSeconds });
      }}
    />
  );
}
