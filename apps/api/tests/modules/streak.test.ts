import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, type Db } from 'mongodb';
import {
  calculateStreak,
  getUtcDateString,
  getDaysDifference,
  buildWeeklyStreakTrack,
  computeDailyStreakState,
  getStreakClaimRewardPins,
  isStreakMilestoneDay,
  DAILY_STREAK_CLAIM_PIN_REWARD,
  type PlayerProfile,
} from '@flagora/core';
import { createRun, finishRun } from '../../src/modules/game/runService.js';
import { claimDailyStreak, getStreakStatus } from '../../src/modules/rewards/streakSaveService.js';

describe('daily play streak rules and integration', () => {
  let mongod: MongoMemoryServer;
  let client: MongoClient;
  let db: Db;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    client = new MongoClient(mongod.getUri());
    await client.connect();
    db = client.db('test-streak');
  });

  after(async () => {
    if (client) {
      await client.close();
    }
    if (mongod) {
      await mongod.stop();
    }
  });

  describe('pure streak calculation unit tests', () => {
    it('calculates getDaysDifference correctly across days and months', () => {
      assert.equal(getDaysDifference('2026-09-06', '2026-09-06'), 0);
      assert.equal(getDaysDifference('2026-09-06', '2026-09-07'), 1);
      assert.equal(getDaysDifference('2026-09-05', '2026-09-07'), 2);
      assert.equal(getDaysDifference('2026-08-31', '2026-09-01'), 1);
      assert.equal(getDaysDifference('2026-09-07', '2026-09-06'), -1);
    });

    it('handles first run ever when lastPlayedDate is null', () => {
      const res = calculateStreak(null, 0, 0, '2026-09-07');
      assert.equal(res.currentStreak, 1);
      assert.equal(res.longestStreak, 1);
      assert.equal(res.streakChange, 'reset');
    });

    it('leaves streak unchanged when played on the same day', () => {
      const res = calculateStreak('2026-09-07', 5, 5, '2026-09-07');
      assert.equal(res.currentStreak, 5);
      assert.equal(res.longestStreak, 5);
      assert.equal(res.streakChange, 'unchanged');
    });

    it('increments streak when played the consecutive day after lastPlayedDate', () => {
      const res = calculateStreak('2026-09-06', 3, 5, '2026-09-07');
      assert.equal(res.currentStreak, 4);
      assert.equal(res.longestStreak, 5);
      assert.equal(res.streakChange, 'incremented');

      const res2 = calculateStreak('2026-09-06', 5, 5, '2026-09-07');
      assert.equal(res2.currentStreak, 6);
      assert.equal(res2.longestStreak, 6);
      assert.equal(res2.streakChange, 'incremented');
    });

    it('resets streak to 1 when played two or more days after lastPlayedDate', () => {
      const resGap2 = calculateStreak('2026-09-05', 4, 8, '2026-09-07');
      assert.equal(resGap2.currentStreak, 1);
      assert.equal(resGap2.longestStreak, 8);
      assert.equal(resGap2.streakChange, 'reset');

      const resGap5 = calculateStreak('2026-09-01', 10, 10, '2026-09-07');
      assert.equal(resGap5.currentStreak, 1);
      assert.equal(resGap5.longestStreak, 10);
      assert.equal(resGap5.streakChange, 'reset');
    });
  });

  describe('end-to-end finishRun streak integration', () => {
    it('scenario 1: first run ever sets currentStreak = 1 and lastPlayedDate = today', async () => {
      const profiles = db.collection<PlayerProfile>('profiles');
      const userId = 4001;
      const today = getUtcDateString();

      const profile: PlayerProfile = {
        telegramUserId: userId,
        firstName: 'FirstTimer',
        pins: 0,
        xp: 0,
        level: 1,
        currentStreak: 0,
        longestStreak: 0,
        gamesPlayed: 0,
        bestScore: 0,
        lastPlayedDate: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await profiles.insertOne(profile);

      const run = await createRun(userId, db);
      const res = await finishRun(run.runId, userId, db);

      assert.equal(res.currentStreak, 1);
      assert.equal(res.longestStreak, 1);
      assert.equal(res.streakChange, 'reset');

      const updated = await profiles.findOne({ telegramUserId: userId });
      assert.equal(updated?.currentStreak, 1);
      assert.equal(updated?.longestStreak, 1);
      assert.equal(updated?.lastPlayedDate, today);
    });

    it('scenario 2: a second run the same day leaves currentStreak unchanged', async () => {
      const profiles = db.collection<PlayerProfile>('profiles');
      const userId = 4002;
      const today = getUtcDateString();

      const profile: PlayerProfile = {
        telegramUserId: userId,
        firstName: 'SameDayRunner',
        pins: 10,
        xp: 50,
        level: 1,
        currentStreak: 3,
        longestStreak: 5,
        gamesPlayed: 2,
        bestScore: 100,
        lastPlayedDate: today,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await profiles.insertOne(profile);

      const run = await createRun(userId, db);
      const res = await finishRun(run.runId, userId, db);

      assert.equal(res.currentStreak, 3);
      assert.equal(res.longestStreak, 5);
      assert.equal(res.streakChange, 'unchanged');

      const updated = await profiles.findOne({ telegramUserId: userId });
      assert.equal(updated?.currentStreak, 3);
      assert.equal(updated?.longestStreak, 5);
      assert.equal(updated?.lastPlayedDate, today);
    });

    it('scenario 3: a run the day after lastPlayedDate increments currentStreak by 1', async () => {
      const profiles = db.collection<PlayerProfile>('profiles');
      const userId = 4003;
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

      const profile: PlayerProfile = {
        telegramUserId: userId,
        firstName: 'ConsecutiveRunner',
        pins: 20,
        xp: 100,
        level: 1,
        currentStreak: 4,
        longestStreak: 4,
        gamesPlayed: 4,
        bestScore: 200,
        lastPlayedDate: yesterday,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await profiles.insertOne(profile);

      const run = await createRun(userId, db);
      const res = await finishRun(run.runId, userId, db);

      assert.equal(res.currentStreak, 5);
      assert.equal(res.longestStreak, 5);
      assert.equal(res.streakChange, 'incremented');

      const updated = await profiles.findOne({ telegramUserId: userId });
      assert.equal(updated?.currentStreak, 5);
      assert.equal(updated?.longestStreak, 5);
      assert.equal(updated?.lastPlayedDate, getUtcDateString());
    });

    it('scenario 4: a run two or more days after lastPlayedDate resets currentStreak to 1, not 0', async () => {
      const profiles = db.collection<PlayerProfile>('profiles');
      const userId = 4004;
      const threeDaysAgo = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);

      const profile: PlayerProfile = {
        telegramUserId: userId,
        firstName: 'GapRunner',
        pins: 50,
        xp: 300,
        level: 1,
        currentStreak: 6,
        longestStreak: 6,
        gamesPlayed: 6,
        bestScore: 350,
        lastPlayedDate: threeDaysAgo,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await profiles.insertOne(profile);

      const run = await createRun(userId, db);
      const res = await finishRun(run.runId, userId, db);

      assert.equal(res.currentStreak, 1);
      assert.equal(res.longestStreak, 6);
      assert.equal(res.streakChange, 'reset');

      const updated = await profiles.findOne({ telegramUserId: userId });
      assert.equal(updated?.currentStreak, 1);
      assert.equal(updated?.longestStreak, 6);
      assert.equal(updated?.lastPlayedDate, getUtcDateString());
    });

    it('scenario 5: longestStreak tracks highest value ever and does not decrease when currentStreak resets', async () => {
      const profiles = db.collection<PlayerProfile>('profiles');
      const userId = 4005;
      const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 10);

      const profile: PlayerProfile = {
        telegramUserId: userId,
        firstName: 'RecordHolder',
        pins: 100,
        xp: 800,
        level: 2,
        currentStreak: 12,
        longestStreak: 12,
        gamesPlayed: 15,
        bestScore: 900,
        lastPlayedDate: tenDaysAgo,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await profiles.insertOne(profile);

      const run = await createRun(userId, db);
      const res = await finishRun(run.runId, userId, db);

      assert.equal(res.currentStreak, 1);
      assert.equal(res.longestStreak, 12);
      assert.equal(res.streakChange, 'reset');

      const updated = await profiles.findOne({ telegramUserId: userId });
      assert.equal(updated?.currentStreak, 1);
      assert.equal(updated?.longestStreak, 12);
    });

    it('scenario 6: retrying an already-credited finish call does not double-increment the streak', async () => {
      const profiles = db.collection<PlayerProfile>('profiles');
      const userId = 4006;
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

      const profile: PlayerProfile = {
        telegramUserId: userId,
        firstName: 'RetryTester',
        pins: 20,
        xp: 100,
        level: 1,
        currentStreak: 2,
        longestStreak: 2,
        gamesPlayed: 2,
        bestScore: 100,
        lastPlayedDate: yesterday,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await profiles.insertOne(profile);

      const run = await createRun(userId, db);
      const res1 = await finishRun(run.runId, userId, db);

      assert.equal(res1.currentStreak, 3);
      assert.equal(res1.longestStreak, 3);
      assert.equal(res1.streakChange, 'incremented');

      const res2 = await finishRun(run.runId, userId, db);
      assert.deepEqual(res1, res2);

      const updated = await profiles.findOne({ telegramUserId: userId });
      assert.equal(updated?.currentStreak, 3);
      assert.equal(updated?.longestStreak, 3);
      assert.equal(updated?.gamesPlayed, 3);
    });
  });

  describe('daily streak claim & weekly track integration', () => {
    it('builds Mon-Sun weekly streak track and backfills consecutive days', () => {
      const track = buildWeeklyStreakTrack(
        {
          currentStreak: 4,
          lastPlayedDate: '2026-11-26',
        },
        '2026-11-27',
      );
      assert.equal(track.todayIndex, 4);
      assert.equal(track.days.length, 7);
      assert.deepEqual(
        track.days.map((d) => d.label),
        ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
      );
      assert.equal(track.days[0].isCompleted, true);
      assert.equal(track.days[3].isCompleted, true);
      assert.equal(track.days[4].isToday, true);
      assert.equal(track.days[4].isCompleted, false);
      assert.equal(track.completedBeforeTodayCount, 4);
    });

    it('computes 7 -> 8 transition on consecutive comeback day with 0 milestone pins', () => {
      const state = computeDailyStreakState(
        {
          currentStreak: 7,
          lastPlayedDate: '2026-11-26',
          lastStreakClaimDate: '2026-11-26',
        },
        '2026-11-27',
      );
      assert.equal(state.canClaimToday, true);
      assert.equal(state.hasClaimedToday, false);
      assert.equal(state.isAtRisk, false);
      assert.equal(state.previousStreak, 7);
      assert.equal(state.nextStreak, 8);
      assert.equal(state.claimRewardPins, 0);
    });

    it('awards pins only on 7-day streak milestones', () => {
      assert.equal(isStreakMilestoneDay(0), false);
      assert.equal(isStreakMilestoneDay(1), false);
      assert.equal(isStreakMilestoneDay(6), false);
      assert.equal(isStreakMilestoneDay(7), true);
      assert.equal(isStreakMilestoneDay(8), false);
      assert.equal(isStreakMilestoneDay(14), true);
      assert.equal(getStreakClaimRewardPins(6), 0);
      assert.equal(getStreakClaimRewardPins(7), DAILY_STREAK_CLAIM_PIN_REWARD);
      assert.equal(getStreakClaimRewardPins(8), 0);
      assert.equal(getStreakClaimRewardPins(14), DAILY_STREAK_CLAIM_PIN_REWARD);
    });

    it('claimDailyStreak increments 7 -> 8 without extra pins, is idempotent, and avoids double-counting on finishRun', async () => {
      const profiles = db.collection<PlayerProfile>('profiles');
      const userId = 5001;
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      const today = getUtcDateString();

      await profiles.insertOne({
        telegramUserId: userId,
        firstName: 'Newton',
        pins: 100,
        xp: 0,
        level: 1,
        currentStreak: 7,
        longestStreak: 7,
        gamesPlayed: 7,
        bestScore: 500,
        lastPlayedDate: yesterday,
        lastStreakClaimDate: yesterday,
        weeklyStreakDays: [yesterday],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const statusBefore = await getStreakStatus(userId, db);
      assert.equal(statusBefore.canClaimToday, true);
      assert.equal(statusBefore.previousStreak, 7);
      assert.equal(statusBefore.nextStreak, 8);
      assert.equal(statusBefore.claimRewardPins, 0);

      const claim1 = await claimDailyStreak(userId, db);
      assert.equal(claim1.claimed, true);
      assert.equal(claim1.alreadyClaimed, false);
      assert.equal(claim1.previousStreak, 7);
      assert.equal(claim1.currentStreak, 8);
      assert.equal(claim1.longestStreak, 8);
      assert.equal(claim1.pinsEarned, 0);
      assert.equal(claim1.pins, 100);
      assert.equal(claim1.lastPlayedDate, today);
      assert.equal(claim1.lastStreakClaimDate, today);
      assert.ok(claim1.weeklyStreakDays.includes(today));

      const claim2 = await claimDailyStreak(userId, db);
      assert.equal(claim2.claimed, false);
      assert.equal(claim2.alreadyClaimed, true);
      assert.equal(claim2.currentStreak, 8);
      assert.equal(claim2.pinsEarned, 0);
      assert.equal(claim2.pins, 100);

      const run = await createRun(userId, db);
      const runFinish = await finishRun(run.runId, userId, db);
      assert.equal(runFinish.currentStreak, 8);
      assert.equal(runFinish.streakChange, 'unchanged');
    });

    it('claimDailyStreak awards 15 pins on every 7-day streak milestone (Day 7 and Day 14)', async () => {
      const profiles = db.collection<PlayerProfile>('profiles');
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

      const day7UserId = 5003;
      await profiles.insertOne({
        telegramUserId: day7UserId,
        firstName: 'Milestone7',
        pins: 100,
        xp: 0,
        level: 1,
        currentStreak: 6,
        longestStreak: 6,
        gamesPlayed: 6,
        bestScore: 500,
        lastPlayedDate: yesterday,
        lastStreakClaimDate: yesterday,
        weeklyStreakDays: [yesterday],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const statusDay7 = await getStreakStatus(day7UserId, db);
      assert.equal(statusDay7.nextStreak, 7);
      assert.equal(statusDay7.claimRewardPins, DAILY_STREAK_CLAIM_PIN_REWARD);

      const claimDay7 = await claimDailyStreak(day7UserId, db);
      assert.equal(claimDay7.claimed, true);
      assert.equal(claimDay7.currentStreak, 7);
      assert.equal(claimDay7.pinsEarned, DAILY_STREAK_CLAIM_PIN_REWARD);
      assert.equal(claimDay7.pins, 100 + DAILY_STREAK_CLAIM_PIN_REWARD);

      const day14UserId = 5004;
      await profiles.insertOne({
        telegramUserId: day14UserId,
        firstName: 'Milestone14',
        pins: 200,
        xp: 0,
        level: 2,
        currentStreak: 13,
        longestStreak: 13,
        gamesPlayed: 13,
        bestScore: 700,
        lastPlayedDate: yesterday,
        lastStreakClaimDate: yesterday,
        weeklyStreakDays: [yesterday],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const claimDay14 = await claimDailyStreak(day14UserId, db);
      assert.equal(claimDay14.claimed, true);
      assert.equal(claimDay14.currentStreak, 14);
      assert.equal(claimDay14.pinsEarned, DAILY_STREAK_CLAIM_PIN_REWARD);
      assert.equal(claimDay14.pins, 200 + DAILY_STREAK_CLAIM_PIN_REWARD);
    });

    it('claimDailyStreak supports forceReset to start Day 1 after missed days', async () => {
      const profiles = db.collection<PlayerProfile>('profiles');
      const userId = 5002;
      const fourDaysAgo = new Date(Date.now() - 4 * 86_400_000).toISOString().slice(0, 10);

      await profiles.insertOne({
        telegramUserId: userId,
        firstName: 'Returning',
        pins: 10,
        xp: 0,
        level: 1,
        currentStreak: 5,
        longestStreak: 9,
        gamesPlayed: 5,
        bestScore: 400,
        lastPlayedDate: fourDaysAgo,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const claim = await claimDailyStreak(userId, db, { forceReset: true });
      assert.equal(claim.claimed, true);
      assert.equal(claim.previousStreak, 0);
      assert.equal(claim.currentStreak, 1);
      assert.equal(claim.longestStreak, 9);
    });
  });
});
