import type { Continent } from '@flagora/core';
import { Users } from '../../components/ui/icons.js';
import { SetupWizardModal, type WizardStepKey } from '../play/SetupWizardModal.js';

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

const GROUP_STEPS: WizardStepKey[] = ['slots', 'region', 'flags', 'timer'];

export function GroupBattleCustomModal({
  isOpen,
  onClose,
  onStart,
  loading = false,
}: GroupBattleCustomModalProps) {
  return (
    <SetupWizardModal
      isOpen={isOpen}
      onClose={onClose}
      title="Host Group Battle"
      steps={GROUP_STEPS}
      loading={loading}
      loadingLabel="Creating Lobby..."
      ctaTestId="group-wizard-primary-btn"
      finalIcon={<Users className="w-4 h-4 shrink-0" />}
      getStepLabel={(step, values) => {
        if (step === 'slots') return 'Continue to Region';
        if (step === 'region') return 'Continue to Flags';
        if (step === 'flags') return 'Continue to Timer';
        return `Host Lobby (${values.maxPlayers} Slots • ${values.flagCount} Flags)`;
      }}
      onComplete={({ maxPlayers, continent, flagCount, durationSeconds }) => {
        onStart({ maxPlayers, continent, flagCount, durationSeconds });
      }}
    />
  );
}
