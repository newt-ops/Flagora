import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildDailyStreakModalViewModel } from '../../src/features/profile/dailyStreakModalHelpers.js';
import { DailyStreakModal } from '../../src/features/profile/DailyStreakModal.js';

describe('DailyStreakModal helpers', () => {
  it('computes 7 -> 8 odometer transition with 0 pins on non-7-day comeback', () => {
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
          claimRewardPins: 0,
        },
      },
      '2026-11-27',
    );

    assert.equal(vm.previousStreak, 7);
    assert.equal(vm.nextStreak, 8);
    assert.equal(vm.canClaim, true);
    assert.equal(vm.rewardPins, 0);
    assert.equal(vm.todayIndex, 4);
    assert.equal(vm.initialConnectorPercent, 50);
    assert.equal(vm.targetConnectorPercent, 66.67);
    assert.equal(vm.headline, "You're on fire, Newton!");
  });

  it('computes 6 -> 7 milestone transition with 15 pins reward', () => {
    const vm = buildDailyStreakModalViewModel(
      {
        firstName: 'Newton',
        currentStreak: 6,
        lastPlayedDate: '2026-11-26',
        streakStatus: {
          isAtRisk: false,
          currentStreak: 6,
          longestStreak: 6,
          lastPlayedDate: '2026-11-26',
          lastStreakClaimDate: '2026-11-26',
          hasClaimedToday: false,
          canClaimToday: true,
          previousStreak: 6,
          nextStreak: 7,
          weeklyStreakDays: ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'],
          claimRewardPins: 15,
        },
      },
      '2026-11-27',
    );

    assert.equal(vm.previousStreak, 6);
    assert.equal(vm.nextStreak, 7);
    assert.equal(vm.canClaim, true);
    assert.equal(vm.rewardPins, 15);
    assert.ok(vm.subtitle.includes('7-day milestone'));
  });

  it('computes 0 -> 1 transition with 0 pins for brand-new player', () => {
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
          claimRewardPins: 0,
        },
      },
      '2026-11-27',
    );

    assert.equal(vm.previousStreak, 0);
    assert.equal(vm.nextStreak, 1);
    assert.equal(vm.canClaim, true);
    assert.equal(vm.rewardPins, 0);
    assert.equal(vm.initialConnectorPercent, 0);
    assert.equal(vm.headline, 'Streak ignited, Alex!');
  });

  it('switches to preview mode with 0 reward when already claimed today', () => {
    const vm = buildDailyStreakModalViewModel(
      {
        firstName: 'Newton',
        currentStreak: 7,
        lastPlayedDate: '2026-11-27',
        streakStatus: {
          isAtRisk: false,
          currentStreak: 7,
          longestStreak: 7,
          lastPlayedDate: '2026-11-27',
          lastStreakClaimDate: '2026-11-27',
          hasClaimedToday: true,
          canClaimToday: false,
          previousStreak: 6,
          nextStreak: 7,
          weeklyStreakDays: ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'],
          claimRewardPins: 0,
        },
      },
      '2026-11-27',
    );

    assert.equal(vm.canClaim, false);
    assert.equal(vm.rewardPins, 0);
    assert.equal(vm.previousStreak, 6);
    assert.equal(vm.nextStreak, 7);
  });

  it('renders DailyStreakModal without Replay or X close buttons and shows claim CTA only on 7-day milestones', () => {
    const normalHtml = renderToStaticMarkup(
      React.createElement(DailyStreakModal, {
        isOpen: true,
        firstName: 'Newton',
        currentStreak: 3,
        lastPlayedDate: '2026-11-26',
        onClose: () => undefined,
      }),
    );

    assert.equal(normalHtml.includes('Replay'), false);
    assert.equal(normalHtml.includes('Close streak modal'), false);
    assert.ok(normalHtml.includes('Continue'));
    assert.equal(normalHtml.includes('Continue &amp; Claim'), false);

    const milestoneHtml = renderToStaticMarkup(
      React.createElement(DailyStreakModal, {
        isOpen: true,
        firstName: 'Newton',
        currentStreak: 6,
        lastPlayedDate: '2026-11-26',
        onClose: () => undefined,
      }),
    );

    assert.ok(milestoneHtml.includes('+15 Pins'));
    assert.ok(milestoneHtml.includes('Continue &amp; Claim'));
  });
});
