import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ActivityHistoryItem } from '@flagora/core';
import {
  formatDayLabel,
  groupHistoryByDay,
  formatTransactionAmount,
} from '../../src/features/history/historyHelpers.js';
import { PlayScreen } from '../../src/features/play/PlayScreen.js';

describe('History ledger helpers & Active Match UI', () => {
  it('groups transactions chronologically into Today, Yesterday, and older dates', () => {
    const now = new Date('2026-11-28T12:00:00Z');
    assert.equal(formatDayLabel('2026-11-28T09:15:00Z', now).label, 'Today');
    assert.equal(formatDayLabel('2026-11-27T21:00:00Z', now).label, 'Yesterday');
    assert.equal(formatDayLabel('2026-11-24T10:00:00Z', now).label, 'Nov 24');

    const sampleItems: ActivityHistoryItem[] = [
      {
        id: '1',
        category: 'run_reward',
        direction: 'credit',
        pinDelta: 12,
        balanceAfter: 112,
        xpDelta: 45,
        title: 'Solo Run',
        subtitle: '950 pts',
        createdAt: '2026-11-28T09:00:00Z',
      },
      {
        id: '2',
        category: 'streak_save',
        direction: 'debit',
        pinDelta: -50,
        balanceAfter: 50,
        xpDelta: 0,
        title: 'Streak Saver',
        subtitle: 'Preserved streak',
        createdAt: '2026-11-27T18:00:00Z',
      },
    ];

    const grouped = groupHistoryByDay(sampleItems, now);
    assert.equal(grouped.length, 2);
    assert.equal(grouped[0].label, 'Today');
    assert.equal(grouped[1].label, 'Yesterday');
  });

  it('formats bank transaction credit, debit, and neutral badges accurately', () => {
    const credit = formatTransactionAmount({
      id: 'c1',
      category: 'referral_bonus',
      direction: 'credit',
      pinDelta: 100,
      balanceAfter: 200,
      xpDelta: 0,
      title: 'Referral Reward',
      subtitle: 'Friend joined',
      createdAt: '2026-11-28T09:00:00Z',
    });
    assert.equal(credit.text, '+100');
    assert.equal(credit.tone, 'credit');

    const debit = formatTransactionAmount({
      id: 'd1',
      category: 'streak_save',
      direction: 'debit',
      pinDelta: -50,
      balanceAfter: 150,
      xpDelta: 0,
      title: 'Streak Saver',
      subtitle: 'Preserved streak',
      createdAt: '2026-11-28T09:00:00Z',
    });
    assert.equal(debit.text, '-50');
    assert.equal(debit.tone, 'debit');
  });

  it('renders Active Match Rejoin banner on PlayScreen when host leaves an open battle', () => {
    const html = renderToStaticMarkup(
      React.createElement(PlayScreen, {
        profile: {
          telegramUserId: 100,
          firstName: 'Host',
          pins: 250,
          xp: 120,
          level: 1,
          currentStreak: 3,
          longestStreak: 5,
          gamesPlayed: 4,
          bestScore: 1000,
          lastPlayedDate: '2026-11-28',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        activeBattles: [
          {
            battleId: 'battle-abc',
            isGroupBattle: false,
            status: 'waiting',
            isHost: true,
            continent: 'europe',
            flagCount: 15,
            durationSeconds: 75,
            maxPlayers: 2,
            participantCount: 1,
            expiresAt: new Date(Date.now() + 60000).toISOString(),
            createdAt: new Date().toISOString(),
          },
        ],
        onPlayPractice: () => undefined,
        onStartDaily: () => undefined,
        onChallengeFriend: () => undefined,
        onBattleFriend: () => undefined,
        onRejoinBattle: () => undefined,
        onCancelActiveBattle: () => undefined,
        onViewDailyLeaderboard: () => undefined,
        onNavigateToProfile: () => undefined,
      }),
    );

    assert.ok(html.includes('Active 1v1 Battle'));
    assert.ok(html.includes('Rejoin Lobby'));
    assert.ok(html.includes('Europe · 15 Flags · 75s'));
  });
});
