export type StreakChange = 'incremented' | 'reset' | 'unchanged';

export interface StreakCalculationResult {
  currentStreak: number;
  longestStreak: number;
  streakChange: StreakChange;
}

export function getUtcDateString(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function getYesterdayUtcDateString(now: Date = new Date()): string {
  const yesterday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1),
  );
  return yesterday.toISOString().slice(0, 10);
}

export function getDaysDifference(dateStrA: string, dateStrB: string): number {
  const [yA, mA, dA] = dateStrA.split('-').map(Number);
  const [yB, mB, dB] = dateStrB.split('-').map(Number);
  const utcA = Date.UTC(yA, mA - 1, dA);
  const utcB = Date.UTC(yB, mB - 1, dB);
  const msPerDay = 86_400_000;
  return Math.round((utcB - utcA) / msPerDay);
}

export function isStreakAtRisk(
  lastPlayedDate: string | null,
  currentStreak: number,
  todayUtcDate: string = getUtcDateString(),
): boolean {
  if (!lastPlayedDate || currentStreak <= 0) {
    return false;
  }
  const diff = getDaysDifference(lastPlayedDate, todayUtcDate);
  return diff > 1;
}

export function calculateStreak(
  lastPlayedDate: string | null,
  currentStreak: number,
  longestStreak: number,
  todayStr: string,
): StreakCalculationResult {
  if (!lastPlayedDate) {
    const nextCurrent = 1;
    return {
      currentStreak: nextCurrent,
      longestStreak: Math.max(longestStreak, nextCurrent),
      streakChange: 'reset',
    };
  }

  const diff = getDaysDifference(lastPlayedDate, todayStr);

  if (diff === 0) {
    const nextCurrent = currentStreak > 0 ? currentStreak : 1;
    return {
      currentStreak: nextCurrent,
      longestStreak: Math.max(longestStreak, nextCurrent),
      streakChange: 'unchanged',
    };
  }

  if (diff === 1) {
    const nextCurrent = (currentStreak > 0 ? currentStreak : 0) + 1;
    return {
      currentStreak: nextCurrent,
      longestStreak: Math.max(longestStreak, nextCurrent),
      streakChange: 'incremented',
    };
  }

  const nextCurrent = 1;
  return {
    currentStreak: nextCurrent,
    longestStreak: Math.max(longestStreak, nextCurrent),
    streakChange: 'reset',
  };
}

export const DAILY_STREAK_CLAIM_PIN_REWARD = 15;
export const STREAK_MILESTONE_INTERVAL_DAYS = 7;

export function isStreakMilestoneDay(streakDays: number): boolean {
  return streakDays > 0 && streakDays % STREAK_MILESTONE_INTERVAL_DAYS === 0;
}

export function getStreakClaimRewardPins(streakDays: number): number {
  return isStreakMilestoneDay(streakDays) ? DAILY_STREAK_CLAIM_PIN_REWARD : 0;
}

const WEEKDAY_SHORT_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

export interface WeeklyStreakDayItem {
  date: string;
  label: string;
  dayIndex: number;
  isPast: boolean;
  isToday: boolean;
  isCompleted: boolean;
}

export function getCurrentWeekDatesUtc(todayUtcDate: string = getUtcDateString()): {
  weekDates: string[];
  todayIndex: number;
} {
  const [y, m, d] = todayUtcDate.split('-').map(Number);
  const anchor = new Date(Date.UTC(y, m - 1, d));
  const jsDay = anchor.getUTCDay();
  const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
  const mondayMs = Date.UTC(y, m - 1, d + mondayOffset);
  const weekDates: string[] = [];

  for (let i = 0; i < 7; i++) {
    weekDates.push(new Date(mondayMs + i * 86_400_000).toISOString().slice(0, 10));
  }

  return {
    weekDates,
    todayIndex: mondayOffset === 0 ? 0 : -mondayOffset,
  };
}

export function mergeWeeklyStreakDays(
  existingDays: readonly string[] | undefined,
  dateToAdd: string,
  todayUtcDate: string = getUtcDateString(),
): string[] {
  const merged = new Set<string>(existingDays ?? []);
  merged.add(dateToAdd);
  return Array.from(merged)
    .filter((d) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
      const age = getDaysDifference(d, todayUtcDate);
      return age >= -1 && age <= 14;
    })
    .sort();
}

export function buildWeeklyStreakTrack(
  params: {
    currentStreak: number;
    lastPlayedDate: string | null;
    weeklyStreakDays?: readonly string[];
  },
  todayUtcDate: string = getUtcDateString(),
): {
  days: WeeklyStreakDayItem[];
  todayIndex: number;
  completedBeforeTodayCount: number;
} {
  const { weekDates, todayIndex } = getCurrentWeekDatesUtc(todayUtcDate);
  const recordedSet = new Set(params.weeklyStreakDays ?? []);

  if (params.lastPlayedDate && params.currentStreak > 0) {
    const gapToToday = getDaysDifference(params.lastPlayedDate, todayUtcDate);
    if (gapToToday >= 0 && gapToToday <= 1) {
      const [ly, lm, ld] = params.lastPlayedDate.split('-').map(Number);
      const daysToBackfill = Math.min(params.currentStreak, 7);
      for (let i = 0; i < daysToBackfill; i++) {
        const dateStr = new Date(Date.UTC(ly, lm - 1, ld - i)).toISOString().slice(0, 10);
        if (weekDates.includes(dateStr)) {
          recordedSet.add(dateStr);
        }
      }
    }
  }

  const days: WeeklyStreakDayItem[] = weekDates.map((date, idx) => ({
    date,
    label: WEEKDAY_SHORT_LABELS[idx],
    dayIndex: idx,
    isPast: idx < todayIndex,
    isToday: idx === todayIndex,
    isCompleted: recordedSet.has(date),
  }));

  const completedBeforeTodayCount = days.filter((d) => d.isPast && d.isCompleted).length;

  return {
    days,
    todayIndex,
    completedBeforeTodayCount,
  };
}

export interface DailyStreakComputation {
  todayStr: string;
  daysSinceLastPlayed: number | null;
  isAtRisk: boolean;
  hasClaimedToday: boolean;
  canClaimToday: boolean;
  previousStreak: number;
  nextStreak: number;
  claimRewardPins: number;
}

export function computeDailyStreakState(
  params: {
    currentStreak: number;
    lastPlayedDate: string | null;
    lastStreakClaimDate?: string | null;
  },
  todayUtcDate: string = getUtcDateString(),
): DailyStreakComputation {
  const { currentStreak, lastPlayedDate, lastStreakClaimDate } = params;
  const daysSinceLastPlayed = lastPlayedDate
    ? getDaysDifference(lastPlayedDate, todayUtcDate)
    : null;
  const isAtRisk = isStreakAtRisk(lastPlayedDate, currentStreak, todayUtcDate);
  const hasClaimedToday = lastStreakClaimDate === todayUtcDate;
  const canClaimToday = !hasClaimedToday;

  let previousStreak = 0;
  let nextStreak = 1;

  if (hasClaimedToday) {
    nextStreak = Math.max(1, currentStreak);
    previousStreak = Math.max(0, nextStreak - 1);
  } else if (lastPlayedDate === todayUtcDate) {
    nextStreak = Math.max(1, currentStreak);
    previousStreak = Math.max(0, nextStreak - 1);
  } else if (daysSinceLastPlayed === 1) {
    previousStreak = Math.max(0, currentStreak);
    nextStreak = previousStreak + 1;
  } else {
    previousStreak = 0;
    nextStreak = 1;
  }

  return {
    todayStr: todayUtcDate,
    daysSinceLastPlayed,
    isAtRisk,
    hasClaimedToday,
    canClaimToday,
    previousStreak,
    nextStreak,
    claimRewardPins: canClaimToday ? getStreakClaimRewardPins(nextStreak) : 0,
  };
}
