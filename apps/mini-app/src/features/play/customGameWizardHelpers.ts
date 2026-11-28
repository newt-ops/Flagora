export type CustomWizardStep = 1 | 2 | 3;

export interface PresetOption {
  value: number;
  label: string;
  subtitle: string;
}

export const SLOTS_MIN = 2;
export const SLOTS_MAX = 20;
export const SLOTS_STEP = 1;

export const FLAG_COUNT_MIN = 5;
export const FLAG_COUNT_MAX = 50;
export const FLAG_COUNT_STEP = 5;

export const DURATION_MIN = 15;
export const DURATION_MAX = 120;
export const DURATION_STEP = 15;

export const STOPWATCH_RADIUS = 50;
export const STOPWATCH_CIRCUMFERENCE = 2 * Math.PI * STOPWATCH_RADIUS;

export const SLOT_PRESET_OPTIONS: PresetOption[] = [
  { value: 3, label: '3 Players', subtitle: 'Quick Squad' },
  { value: 5, label: '5 Players', subtitle: 'Party Room' },
  { value: 10, label: '10 Players', subtitle: 'Arena Match' },
  { value: 20, label: '20 Players', subtitle: 'Mega Lobby' },
];

export const FLAG_PRESET_OPTIONS: PresetOption[] = [
  { value: 10, label: '10 Flags', subtitle: 'Quick Sprint' },
  { value: 20, label: '20 Flags', subtitle: 'Classic Round' },
  { value: 30, label: '30 Flags', subtitle: 'Deep Dive' },
  { value: 50, label: '50 Flags', subtitle: 'Endurance Run' },
];

export const DURATION_PRESET_OPTIONS: PresetOption[] = [
  { value: 30, label: '30 sec', subtitle: 'Speed Blitz' },
  { value: 60, label: '60 sec', subtitle: 'Standard Pace' },
  { value: 90, label: '90 sec', subtitle: 'Relaxed' },
  { value: 120, label: '120 sec', subtitle: 'Explorer' },
];

export function clampAndSnapValue(value: number, min: number, max: number, step: number): number {
  const clamped = Math.max(min, Math.min(max, value));
  const snapped = Math.round((clamped - min) / step) * step + min;
  return Math.max(min, Math.min(max, snapped));
}

export function getScrubberPercent(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  const clamped = Math.max(min, Math.min(max, value));
  return ((clamped - min) / (max - min)) * 100;
}

export function getPlayerSlotTierInfo(maxPlayers: number): string {
  if (maxPlayers <= 3) return 'Quick Squad • Intimate clash';
  if (maxPlayers <= 6) return 'Party Room • Fast lobby fill';
  if (maxPlayers <= 12) return 'Arena Match • Group showdown';
  return 'Mega Lobby • Full tournament';
}

export function getVisibleAvatarCount(maxPlayers: number): 3 | 4 | 5 {
  if (maxPlayers <= 3) return 3;
  if (maxPlayers <= 8) return 4;
  return 5;
}

export function getFlagTierInfo(flagCount: number): string {
  if (flagCount <= 10) return 'Quick Sprint • Great warmup';
  if (flagCount <= 20) return 'Classic Round • Balanced deck';
  if (flagCount <= 35) return 'Deep Dive • Geography test';
  return 'Endurance Run • Ultimate challenge';
}

export function getFannedDeckCount(flagCount: number): 3 | 4 | 5 {
  if (flagCount <= 10) return 3;
  if (flagCount <= 25) return 4;
  return 5;
}

export function getPaceIndicator(flagCount: number, durationSeconds: number): string {
  const safeFlags = Math.max(1, flagCount);
  const secPerFlag = durationSeconds / safeFlags;
  let paceTag = 'Balanced Pace';
  if (secPerFlag <= 1.5) {
    paceTag = 'Hyper Blitz';
  } else if (secPerFlag <= 3.0) {
    paceTag = 'Fast Rush';
  } else if (secPerFlag >= 8.0) {
    paceTag = 'Explorer Pace';
  }
  return `${secPerFlag.toFixed(1)}s / flag • ${paceTag}`;
}

export function getStopwatchDashOffset(
  durationSeconds: number,
  maxDuration = DURATION_MAX,
  circumference = STOPWATCH_CIRCUMFERENCE,
): number {
  const ratio = Math.max(0, Math.min(1, durationSeconds / maxDuration));
  return Number((circumference * (1 - ratio)).toFixed(2));
}
