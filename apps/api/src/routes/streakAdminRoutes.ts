import { Router, type RequestHandler } from 'express';
import type { Db } from 'mongodb';
import type { Redis as RedisClient } from 'ioredis';
import type { AuthenticatedSessionRequest } from '../middleware/requireSession.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { reloadFlagCache } from '../modules/game/flagCache.js';
import {
  getStreakStatus,
  saveStreak,
  claimDailyStreak,
  StreakNotAtRiskError,
  RewardCapReachedError,
  InsufficientPinsError as StreakInsufficientPinsError,
} from '../modules/rewards/index.js';
import { requireSessionUserId, sendInternalError, timingSafeEqualStrings } from './routeHelpers.js';

export function createStreakAdminRouter(deps: {
  db: Db;
  redis: RedisClient;
  sessionMiddleware: RequestHandler;
}): Router {
  const { db, redis, sessionMiddleware } = deps;
  const router = Router();

  router.get(
    '/api/streak/status',
    sessionMiddleware,
    rateLimit({ endpoint: 'streak_status', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const result = await getStreakStatus(telegramUserId, db);
        res.status(200).json(result);
      } catch (error) {
        sendInternalError(res, error, 'Failed to fetch streak status');
      }
    },
  );

  router.post(
    '/api/streak/save',
    sessionMiddleware,
    rateLimit({ endpoint: 'streak_save', limit: 10, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const result = await saveStreak(telegramUserId, db, { redis });
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof StreakNotAtRiskError) {
          res.status(400).json({ error: 'Streak not at risk', message: error.message });
          return;
        }
        if (error instanceof StreakInsufficientPinsError) {
          res.status(400).json({ error: 'Insufficient pins', message: error.message });
          return;
        }
        if (error instanceof RewardCapReachedError) {
          res.status(429).json({
            ok: false,
            error: 'Daily cap reached',
            message: error.message,
            dailyCap: error.dailyCap,
            usedCount: error.usedCount,
            resetAtUtc: error.resetAtUtc,
          });
          return;
        }
        sendInternalError(res, error, 'Failed to save streak');
      }
    },
  );

  router.post(
    '/api/streak/claim',
    sessionMiddleware,
    rateLimit({ endpoint: 'streak_claim', limit: 20, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const forceReset = Boolean(req.body?.forceReset);
        const result = await claimDailyStreak(telegramUserId, db, { forceReset });
        res.status(200).json(result);
      } catch (error) {
        sendInternalError(res, error, 'Failed to claim daily streak');
      }
    },
  );

  router.post(
    '/api/admin/flags/reload',
    rateLimit({ endpoint: 'admin_flags_reload', limit: 10, windowSeconds: 60 }),
    async (req, res) => {
      try {
        const adminSecret = process.env.ADMIN_SECRET;
        const providedSecret = req.headers['x-admin-secret'];
        if (
          !adminSecret ||
          typeof providedSecret !== 'string' ||
          !timingSafeEqualStrings(providedSecret, adminSecret)
        ) {
          res.status(403).json({ error: 'Forbidden', message: 'Invalid admin secret' });
          return;
        }
        const result = await reloadFlagCache(db);
        res.status(200).json({ ok: true, count: result.count });
      } catch (error) {
        sendInternalError(res, error, 'Failed to reload flag cache');
      }
    },
  );

  return router;
}
