import {
  isTMA,
  hapticFeedbackNotificationOccurred,
  hapticFeedbackSelectionChanged,
  hapticFeedbackImpactOccurred,
} from '@telegram-apps/sdk';

export function triggerHaptic(type: 'success' | 'error' | 'warning'): void {
  try {
    if (isTMA()) {
      hapticFeedbackNotificationOccurred(type);
    }
  } catch {
    void 0;
  }
}

export function triggerSelectionHaptic(): void {
  try {
    if (isTMA()) {
      hapticFeedbackSelectionChanged();
    }
  } catch {
    void 0;
  }
}

export function triggerImpactHaptic(style: 'light' | 'medium' | 'heavy' = 'light'): void {
  try {
    if (isTMA()) {
      hapticFeedbackImpactOccurred(style);
    }
  } catch {
    void 0;
  }
}
