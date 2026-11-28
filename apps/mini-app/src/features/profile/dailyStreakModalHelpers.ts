import {
  buildWeeklyStreakTrack,
  getUtcDateString,
  getStreakClaimRewardPins,
  type StreakStatusResponse,
  type WeeklyStreakDayItem,
} from '@flagora/core';

export interface DailyStreakModalViewModel {
  previousStreak: number;
  nextStreak: number;
  rewardPins: number;
  canClaim: boolean;
  headline: string;
  subtitle: string;
  days: WeeklyStreakDayItem[];
  todayIndex: number;
  initialConnectorPercent: number;
  targetConnectorPercent: number;
}

export function buildDailyStreakModalViewModel(
  params: {
    firstName?: string | null;
    currentStreak: number;
    lastPlayedDate: string | null;
    streakStatus?: StreakStatusResponse | null;
    forceReset?: boolean;
  },
  todayUtcDate: string = getUtcDateString(),
): DailyStreakModalViewModel {
  const { firstName, currentStreak, lastPlayedDate, streakStatus, forceReset = false } = params;
  const displayName = (firstName || 'Explorer').trim() || 'Explorer';

  const hasClaimedToday = Boolean(streakStatus?.hasClaimedToday);
  const canClaim = forceReset || !hasClaimedToday;

  let previousStreak = 0;
  let nextStreak = 1;

  if (forceReset) {
    previousStreak = 0;
    nextStreak = 1;
  } else if (streakStatus && typeof streakStatus.nextStreak === 'number') {
    previousStreak = streakStatus.previousStreak ?? Math.max(0, streakStatus.nextStreak - 1);
    nextStreak = streakStatus.nextStreak;
  } else if (hasClaimedToday || lastPlayedDate === todayUtcDate) {
    nextStreak = Math.max(1, currentStreak);
    previousStreak = Math.max(0, nextStreak - 1);
  } else {
    previousStreak = Math.max(0, currentStreak);
    nextStreak = previousStreak + 1;
  }

  const effectiveForTrack = forceReset ? 0 : currentStreak;
  const track = buildWeeklyStreakTrack(
    {
      currentStreak: effectiveForTrack,
      lastPlayedDate: forceReset ? null : lastPlayedDate,
      weeklyStreakDays: forceReset ? [] : streakStatus?.weeklyStreakDays,
    },
    todayUtcDate,
  );

  let earliestPastCompleted = -1;
  let latestPastCompleted = -1;
  for (const day of track.days) {
    if (day.isPast && day.isCompleted) {
      if (earliestPastCompleted === -1) earliestPastCompleted = day.dayIndex;
      latestPastCompleted = day.dayIndex;
    }
  }

  const initialConnectorPercent =
    latestPastCompleted > 0 && earliestPastCompleted !== -1
      ? Number(((latestPastCompleted / 6) * 100).toFixed(2))
      : 0;

  const targetConnectorPercent = Number(((track.todayIndex / 6) * 100).toFixed(2));

  const milestoneReward = getStreakClaimRewardPins(nextStreak);
  const rewardPins =
    canClaim && milestoneReward > 0
      ? streakStatus?.claimRewardPins && streakStatus.claimRewardPins > 0
        ? streakStatus.claimRewardPins
        : milestoneReward
      : 0;

  const headline =
    nextStreak <= 1 ? `Streak ignited, ${displayName}!` : `You're on fire, ${displayName}!`;

  const subtitle =
    canClaim && rewardPins > 0
      ? `${nextStreak}-day milestone! Claim +${rewardPins} Pins and keep your streak alive.`
      : `Complete a flag round daily to keep your ${nextStreak}-day streak alive.`;

  return {
    previousStreak,
    nextStreak,
    rewardPins,
    canClaim,
    headline,
    subtitle,
    days: track.days,
    todayIndex: track.todayIndex,
    initialConnectorPercent,
    targetConnectorPercent,
  };
}
