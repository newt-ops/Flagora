import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildDailyStreakModalViewModel } from '../../src/features/profile/dailyStreakModalHelpers.js';

describe('DailyStreakModal helpers', () => {
  it('computes 7 -> 8 odometer transition and weekly bar progression for Friday comeback', () => {
    const vm = buildDailyStreakModalViewModel(
      {
        firstName: 'Newton',
        currentStreak: 7,
        lastPlayedDate: '2026-11-26',
        streakStatus: {
          isAtRisk: false,
          currentStreak: 7,
          longestStreak: 7,
          lastPlayedDate: '2026-11-26',
          lastStreakClaimDate: '2026-11-26',
          hasClaimedToday: false,
          canClaimToday: true,
          previousStreak: 7,
          nextStreak: 8,
          weeklyStreakDays: ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'],
          claimRewardPins: 15,
        },
      },
      '2026-11-27',
    );

    assert.equal(vm.previousStreak, 7);
    assert.equal(vm.nextStreak, 8);
    assert.equal(vm.canClaim, true);
    assert.equal(vm.rewardPins, 15);
    assert.equal(vm.todayIndex, 4);
    assert.equal(vm.initialConnectorPercent, 50);
    assert.equal(vm.targetConnectorPercent, 66.67);
    assert.equal(vm.headline, "You're on fire, Newton!");
  });

  it('computes 0 -> 1 transition for brand-new player', () => {
    const vm = buildDailyStreakModalViewModel(
      {
        firstName: 'Alex',
        currentStreak: 0,
        lastPlayedDate: null,
        streakStatus: {
          isAtRisk: false,
          currentStreak: 0,
          longestStreak: 0,
          lastPlayedDate: null,
          lastStreakClaimDate: null,
          hasClaimedToday: false,
          canClaimToday: true,
          previousStreak: 0,
          nextStreak: 1,
          weeklyStreakDays: [],
          claimRewardPins: 15,
        },
      },
      '2026-11-27',
    );

    assert.equal(vm.previousStreak, 0);
    assert.equal(vm.nextStreak, 1);
    assert.equal(vm.canClaim, true);
    assert.equal(vm.initialConnectorPercent, 0);
    assert.equal(vm.headline, 'Streak ignited, Alex!');
  });

  it('switches to preview mode with 0 reward when already claimed today', () => {
    const vm = buildDailyStreakModalViewModel(
      {
        firstName: 'Newton',
        currentStreak: 8,
        lastPlayedDate: '2026-11-27',
        streakStatus: {
          isAtRisk: false,
          currentStreak: 8,
          longestStreak: 8,
          lastPlayedDate: '2026-11-27',
          lastStreakClaimDate: '2026-11-27',
          hasClaimedToday: true,
          canClaimToday: false,
          previousStreak: 7,
          nextStreak: 8,
          weeklyStreakDays: ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'],
          claimRewardPins: 15,
        },
      },
      '2026-11-27',
    );

    assert.equal(vm.canClaim, false);
    assert.equal(vm.rewardPins, 0);
    assert.equal(vm.previousStreak, 7);
    assert.equal(vm.nextStreak, 8);
  });
});
