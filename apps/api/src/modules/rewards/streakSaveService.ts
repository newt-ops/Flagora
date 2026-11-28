import type { Db } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  type PlayerProfile,
  type StreakStatusResponse,
  type StreakSaveSuccessResponse,
  type StreakClaimResponse,
  STREAK_SAVE_PIN_COST,
  getStreakClaimRewardPins,
  getUtcDateString,
  getYesterdayUtcDateString,
  calculateStreak,
  computeDailyStreakState,
  mergeWeeklyStreakDays,
  buildWeeklyStreakTrack,
} from '@flagora/core';
import {
  StreakNotAtRiskError,
  RewardCapReachedError,
  InsufficientPinsError,
} from './rewardErrors.js';
import { hasActiveSubscription } from '../pro/subscriptionService.js';
import { recordTransaction } from '../history/transactionService.js';

export async function getStreakStatus(
  telegramUserId: number,
  db: Db,
  options?: { now?: Date },
): Promise<StreakStatusResponse> {
  const profile = await db.collection<PlayerProfile>('profiles').findOne({ telegramUserId });

  const currentStreak = profile?.currentStreak ?? 0;
  const longestStreak = profile?.longestStreak ?? 0;
  const lastPlayedDate = profile?.lastPlayedDate ?? null;
  const lastStreakClaimDate = profile?.lastStreakClaimDate ?? null;
  const now = options?.now ?? new Date();
  const todayStr = getUtcDateString(now);

  const dailyState = computeDailyStreakState(
    {
      currentStreak,
      lastPlayedDate,
      lastStreakClaimDate,
    },
    todayStr,
  );

  const weeklyTrack = buildWeeklyStreakTrack(
    {
      currentStreak,
      lastPlayedDate,
      weeklyStreakDays: profile?.weeklyStreakDays,
    },
    todayStr,
  );
  const weeklyStreakDays = weeklyTrack.days.filter((d) => d.isCompleted).map((d) => d.date);

  return {
    isAtRisk: dailyState.isAtRisk,
    currentStreak,
    longestStreak,
    lastPlayedDate,
    lastStreakClaimDate,
    hasClaimedToday: dailyState.hasClaimedToday,
    canClaimToday: dailyState.canClaimToday,
    previousStreak: dailyState.previousStreak,
    nextStreak: dailyState.nextStreak,
    daysSinceLastPlayed: dailyState.daysSinceLastPlayed,
    weeklyStreakDays,
    claimRewardPins: dailyState.claimRewardPins,
  };
}

export interface ClaimDailyStreakOptions {
  now?: Date;
  forceReset?: boolean;
}

export async function claimDailyStreak(
  telegramUserId: number,
  db: Db,
  options?: ClaimDailyStreakOptions,
): Promise<StreakClaimResponse> {
  const now = options?.now ?? new Date();
  const todayStr = getUtcDateString(now);
  const profilesCollection = db.collection<PlayerProfile>('profiles');
  const profile = await profilesCollection.findOne({ telegramUserId });

  if (!profile) {
    throw new Error('Player profile not found');
  }

  if (profile.lastStreakClaimDate === todayStr) {
    const currentStreak = Math.max(1, profile.currentStreak ?? 1);
    const weeklyTrack = buildWeeklyStreakTrack(
      {
        currentStreak,
        lastPlayedDate: profile.lastPlayedDate ?? todayStr,
        weeklyStreakDays: profile.weeklyStreakDays,
      },
      todayStr,
    );
    return {
      ok: true,
      claimed: false,
      alreadyClaimed: true,
      previousStreak: Math.max(0, currentStreak - 1),
      currentStreak,
      longestStreak: Math.max(profile.longestStreak ?? 0, currentStreak),
      pinsEarned: 0,
      pins: profile.pins ?? 0,
      lastPlayedDate: profile.lastPlayedDate ?? todayStr,
      lastStreakClaimDate: todayStr,
      weeklyStreakDays: weeklyTrack.days.filter((d) => d.isCompleted).map((d) => d.date),
    };
  }

  const existingStreak = profile.currentStreak ?? 0;
  const existingLongest = profile.longestStreak ?? 0;
  let previousStreak = 0;
  let nextStreak = 1;
  let nextLongest = Math.max(existingLongest, 1);

  if (profile.lastPlayedDate === todayStr && !options?.forceReset) {
    nextStreak = Math.max(1, existingStreak);
    previousStreak = Math.max(0, nextStreak - 1);
    nextLongest = Math.max(existingLongest, nextStreak);
  } else if (options?.forceReset) {
    previousStreak = 0;
    nextStreak = 1;
    nextLongest = Math.max(existingLongest, 1);
  } else {
    const streakResult = calculateStreak(
      profile.lastPlayedDate ?? null,
      existingStreak,
      existingLongest,
      todayStr,
    );
    previousStreak = streakResult.streakChange === 'incremented' ? existingStreak : 0;
    nextStreak = streakResult.currentStreak;
    nextLongest = streakResult.longestStreak;
  }

  let weeklyDays = profile.weeklyStreakDays ?? [];
  if (profile.lastPlayedDate && existingStreak > 0 && previousStreak > 0) {
    const seeded = buildWeeklyStreakTrack(
      {
        currentStreak: existingStreak,
        lastPlayedDate: profile.lastPlayedDate,
        weeklyStreakDays: weeklyDays,
      },
      todayStr,
    );
    weeklyDays = seeded.days.filter((d) => d.isCompleted).map((d) => d.date);
  }
  const mergedWeeklyDays = mergeWeeklyStreakDays(weeklyDays, todayStr, todayStr);
  const pinsEarned = getStreakClaimRewardPins(nextStreak);

  const updateOperation: {
    $inc?: { pins: number };
    $set: Partial<PlayerProfile>;
  } = {
    $set: {
      currentStreak: nextStreak,
      longestStreak: nextLongest,
      lastPlayedDate: todayStr,
      lastStreakClaimDate: todayStr,
      weeklyStreakDays: mergedWeeklyDays,
      updatedAt: now,
    },
  };
  if (pinsEarned > 0) {
    updateOperation.$inc = { pins: pinsEarned };
  }

  const updateResult = await profilesCollection.findOneAndUpdate(
    { telegramUserId, lastStreakClaimDate: { $ne: todayStr } },
    updateOperation,
    { returnDocument: 'after' },
  );

  const updatedDoc = (
    updateResult && 'value' in updateResult ? updateResult.value : updateResult
  ) as PlayerProfile | null;

  if (!updatedDoc) {
    const refreshed = await profilesCollection.findOne({ telegramUserId });
    const currentStreak = Math.max(1, refreshed?.currentStreak ?? nextStreak);
    return {
      ok: true,
      claimed: false,
      alreadyClaimed: true,
      previousStreak: Math.max(0, currentStreak - 1),
      currentStreak,
      longestStreak: Math.max(refreshed?.longestStreak ?? nextLongest, currentStreak),
      pinsEarned: 0,
      pins: refreshed?.pins ?? profile.pins ?? 0,
      lastPlayedDate: refreshed?.lastPlayedDate ?? todayStr,
      lastStreakClaimDate: todayStr,
      weeklyStreakDays: refreshed?.weeklyStreakDays ?? mergedWeeklyDays,
    };
  }

  if (pinsEarned > 0) {
    await recordTransaction(db, {
      txId: `streak_claim_${telegramUserId}_${todayStr}`,
      telegramUserId,
      category: 'streak_milestone',
      pinDelta: pinsEarned,
      balanceAfter: updatedDoc.pins ?? (profile.pins ?? 0) + pinsEarned,
      title: `${updatedDoc.currentStreak ?? nextStreak}-Day Streak Milestone`,
      subtitle: '7-day daily check-in bonus',
      createdAt: now,
    }).catch(() => undefined);
  }

  return {
    ok: true,
    claimed: true,
    alreadyClaimed: false,
    previousStreak,
    currentStreak: updatedDoc.currentStreak ?? nextStreak,
    longestStreak: updatedDoc.longestStreak ?? nextLongest,
    pinsEarned,
    pins: updatedDoc.pins ?? (profile.pins ?? 0) + pinsEarned,
    lastPlayedDate: todayStr,
    lastStreakClaimDate: todayStr,
    weeklyStreakDays: updatedDoc.weeklyStreakDays ?? mergedWeeklyDays,
  };
}

export interface SaveStreakOptions {
  now?: Date;
  redis?: Redis | null;
}

export async function saveStreak(
  telegramUserId: number,
  db: Db,
  options?: SaveStreakOptions,
): Promise<StreakSaveSuccessResponse> {
  const now = options?.now ?? new Date();
  const todayStr = getUtcDateString(now);
  const yesterdayStr = getYesterdayUtcDateString(now);

  const status = await getStreakStatus(telegramUserId, db, { now });
  if (!status.isAtRisk) {
    throw new StreakNotAtRiskError('Streak is not currently at risk');
  }

  const profilesCollection = db.collection<PlayerProfile>('profiles');
  const profile = await profilesCollection.findOne({ telegramUserId });
  if (!profile) {
    throw new Error('Player profile not found');
  }

  const isPro = await hasActiveSubscription(telegramUserId, db);
  const pinsCost = isPro ? 0 : STREAK_SAVE_PIN_COST;

  if (pinsCost > 0 && (profile.pins ?? 0) < pinsCost) {
    throw new InsufficientPinsError('Insufficient pins to save streak');
  }

  let redisKeyIncremented = false;
  let dailyKey = '';

  if (options?.redis) {
    dailyKey = `streak_save:daily:${telegramUserId}:${todayStr}`;
    const used = await options.redis.incr(dailyKey);
    if (used === 1) {
      await options.redis.expire(dailyKey, 86400 * 2);
      redisKeyIncremented = true;
    } else if (used > 1) {
      const tomorrowMidnight = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
      );
      throw new RewardCapReachedError(
        telegramUserId,
        'streak-save',
        1,
        used,
        tomorrowMidnight.toISOString(),
        'Daily streak save limit reached',
      );
    }
  }

  const mergedWeeklyDays = mergeWeeklyStreakDays(profile.weeklyStreakDays, yesterdayStr, todayStr);

  let updatedDoc: PlayerProfile | null = null;
  try {
    const updateResult = await profilesCollection.findOneAndUpdate(
      pinsCost > 0 ? { telegramUserId, pins: { $gte: pinsCost } } : { telegramUserId },
      {
        $inc: pinsCost > 0 ? { pins: -pinsCost } : {},
        $set: {
          lastPlayedDate: yesterdayStr,
          weeklyStreakDays: mergedWeeklyDays,
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );

    updatedDoc = (
      updateResult && 'value' in updateResult ? updateResult.value : updateResult
    ) as PlayerProfile | null;
    if (!updatedDoc) {
      throw new InsufficientPinsError('Insufficient pins to save streak');
    }
  } catch (error) {
    if (redisKeyIncremented && options?.redis && dailyKey) {
      try {
        const remaining = await options.redis.decr(dailyKey);
        if (remaining <= 0) {
          await options.redis.del(dailyKey);
        }
      } catch {
        void 0;
      }
    }
    throw error;
  }

  const newPins = updatedDoc.pins ?? 0;

  if (pinsCost > 0) {
    await recordTransaction(db, {
      txId: `streak_save_${telegramUserId}_${todayStr}`,
      telegramUserId,
      category: 'streak_save',
      direction: 'debit',
      pinDelta: -pinsCost,
      balanceAfter: newPins,
      title: 'Streak Saver Protection',
      subtitle: `Preserved ${status.currentStreak}-day streak`,
      createdAt: now,
    }).catch(() => undefined);
  }

  return {
    ok: true,
    saved: true,
    pinsDeducted: pinsCost,
    pins: newPins,
    currentStreak: status.currentStreak,
    longestStreak: status.longestStreak,
    lastPlayedDate: yesterdayStr,
    telegramUserId,
  };
}
