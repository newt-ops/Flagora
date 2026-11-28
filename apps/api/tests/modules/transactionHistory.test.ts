import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, type Db } from 'mongodb';
import type { PlayerProfile } from '@flagora/core';
import {
  recordTransaction,
  getPlayerActivityHistory,
} from '../../src/modules/history/transactionService.js';
import { claimDailyStreak, saveStreak } from '../../src/modules/rewards/streakSaveService.js';
import {
  createBattle,
  getBattleInfo,
  getActiveBattlesForUser,
  cancelBattle,
  joinBattle,
} from '../../src/modules/battle/battleService.js';

describe('Transaction History Ledger & Active Battle Rejoin', () => {
  let mongod: MongoMemoryServer;
  let client: MongoClient;
  let db: Db;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    client = new MongoClient(mongod.getUri());
    await client.connect();
    db = client.db('flagora_test_history');
  });

  after(async () => {
    await client.close();
    await mongod.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      db.collection('profiles').deleteMany({}),
      db.collection('transactions').deleteMany({}),
      db.collection('runs').deleteMany({}),
      db.collection('battles').deleteMany({}),
    ]);
  });

  it('records credit and debit transactions idempotently with running balance and filters', async () => {
    const userId = 445566;
    await db.collection<PlayerProfile>('profiles').insertOne({
      telegramUserId: userId,
      firstName: 'BankTester',
      pins: 100,
      xp: 0,
      level: 1,
      currentStreak: 6,
      longestStreak: 6,
      gamesPlayed: 1,
      bestScore: 500,
      lastPlayedDate: '2026-11-27',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const milestoneDate = new Date('2026-11-28T08:00:00Z');
    const claimRes = await claimDailyStreak(userId, db, { now: milestoneDate });
    assert.equal(claimRes.pinsEarned, 15);
    assert.equal(claimRes.pins, 115);

    await recordTransaction(db, {
      txId: `dup_check_${userId}`,
      telegramUserId: userId,
      category: 'run_reward',
      pinDelta: 20,
      balanceAfter: 135,
      xpDelta: 40,
      title: 'Solo Practice Run',
      subtitle: '900 pts · 9/10 flags',
      mode: 'practice',
      score: 900,
      createdAt: new Date('2026-11-28T09:00:00Z'),
    });

    const duplicate = await recordTransaction(db, {
      txId: `dup_check_${userId}`,
      telegramUserId: userId,
      category: 'run_reward',
      pinDelta: 20,
      balanceAfter: 135,
      xpDelta: 40,
      title: 'Solo Practice Run',
      subtitle: 'Duplicate should be ignored',
      mode: 'practice',
      createdAt: new Date('2026-11-28T09:00:00Z'),
    });
    assert.equal(duplicate, null);

    await db.collection<PlayerProfile>('profiles').updateOne(
      { telegramUserId: userId },
      {
        $set: {
          pins: 135,
          lastPlayedDate: '2026-11-26',
          lastStreakClaimDate: '2026-11-26',
        },
      },
    );
    await saveStreak(userId, db, { now: new Date('2026-11-28T10:00:00Z') });

    const allHistory = await getPlayerActivityHistory(userId, db, { filter: 'all', limit: 20 });
    assert.equal(allHistory.items.length, 3);
    assert.equal(allHistory.totalEarnedPins, 35);
    assert.equal(allHistory.totalSpentPins, 50);
    assert.equal(allHistory.currentPins, 85);
    assert.equal(allHistory.items[0].category, 'streak_save');
    assert.equal(allHistory.items[0].pinDelta, -50);
    assert.equal(allHistory.items[0].direction, 'debit');
    assert.equal(allHistory.items[1].category, 'run_reward');
    assert.equal(allHistory.items[2].category, 'streak_milestone');

    const matchesOnly = await getPlayerActivityHistory(userId, db, {
      filter: 'matches',
      limit: 20,
    });
    assert.equal(matchesOnly.items.length, 1);
    assert.equal(matchesOnly.items[0].category, 'run_reward');

    const pinsOnly = await getPlayerActivityHistory(userId, db, { filter: 'pins', limit: 20 });
    assert.equal(pinsOnly.items.length, 3);
  });

  it('lists active battles when host leaves lobby and allows host cancellation', async () => {
    const hostId = 771122;
    const guestId = 771123;

    const created = await createBattle(hostId, db, {
      continent: 'europe',
      flagCount: 15,
      durationSeconds: 75,
    });

    const activeWhileWaiting = await getActiveBattlesForUser(hostId, db);
    assert.equal(activeWhileWaiting.length, 1);
    assert.equal(activeWhileWaiting[0].battleId, created.battleId);
    assert.equal(activeWhileWaiting[0].isHost, true);
    assert.equal(activeWhileWaiting[0].continent, 'europe');
    assert.equal(activeWhileWaiting[0].flagCount, 15);
    assert.equal(activeWhileWaiting[0].durationSeconds, 75);

    await joinBattle(created.battleId, guestId, db);
    const activeForGuest = await getActiveBattlesForUser(guestId, db);
    assert.equal(activeForGuest.length, 1);
    assert.equal(activeForGuest[0].isHost, false);
    assert.equal(activeForGuest[0].status, 'ready');

    await assert.rejects(() => cancelBattle(created.battleId, guestId, db));

    await cancelBattle(created.battleId, hostId, db);
    const activeAfterCancel = await getActiveBattlesForUser(hostId, db);
    assert.equal(activeAfterCancel.length, 0);

    const updatedInfo = await getBattleInfo(created.battleId, hostId, db);
    assert.equal(updatedInfo.status, 'expired');
  });
});
