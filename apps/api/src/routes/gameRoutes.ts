import { Router, type RequestHandler } from 'express';
import type { Db } from 'mongodb';
import type { Redis as RedisClient } from 'ioredis';
import type { AuthenticatedSessionRequest } from '../middleware/requireSession.js';
import type { TypedSocketServer } from '../realtime/socketTypes.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { createRun, submitAnswer, finishRun, getRunHistory } from '../modules/game/runService.js';
import { getPlayerActivityHistory } from '../modules/history/transactionService.js';
import type { HistoryFilterType } from '@flagora/core';
import {
  RunNotFoundError,
  UnauthorizedRunAccessError,
  RunAlreadyFinishedError,
  FlagAlreadyAnsweredError,
  TimeExpiredError,
  InvalidFlagIndexError,
} from '../modules/game/runTypes.js';
import {
  getTopLeaderboard,
  getPlayerLeaderboardRank,
} from '../modules/leaderboard/leaderboardService.js';
import {
  startDailyChallenge,
  getDailyChallengeStatus,
  getDailyLeaderboard,
} from '../modules/daily/dailyService.js';
import { DailyChallengeAlreadyAttemptedError } from '../modules/daily/dailyTypes.js';
import {
  parseBoundedPositiveInt,
  requireSessionUserId,
  sendInternalError,
} from './routeHelpers.js';

export function createGameRoutesRouter(deps: {
  db: Db;
  redis: RedisClient;
  io: TypedSocketServer;
  sessionMiddleware: RequestHandler;
}): Router {
  const { db, redis, io, sessionMiddleware } = deps;
  const router = Router();

  router.get(
    '/api/history',
    sessionMiddleware,
    rateLimit({ endpoint: 'activity_history', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const rawFilter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
        const filter: HistoryFilterType =
          rawFilter === 'pins' || rawFilter === 'matches' ? rawFilter : 'all';
        const page = parseBoundedPositiveInt(req.query.page, 1, Number.MAX_SAFE_INTEGER);
        const limit = parseBoundedPositiveInt(req.query.limit, 20, 50);

        const history = await getPlayerActivityHistory(telegramUserId, db, { filter, page, limit });
        res.status(200).json(history);
      } catch (error) {
        sendInternalError(res, error, 'Failed to fetch activity history');
      }
    },
  );

  router.get(
    '/api/runs/history',
    sessionMiddleware,
    rateLimit({ endpoint: 'runs_history', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const page = parseBoundedPositiveInt(req.query.page, 1, Number.MAX_SAFE_INTEGER);
        const limit = parseBoundedPositiveInt(req.query.limit, 10, 50);
        const history = await getRunHistory(telegramUserId, db, { page, limit });
        res.status(200).json(history);
      } catch (error) {
        sendInternalError(res, error, 'Failed to fetch run history');
      }
    },
  );

  router.post(
    '/api/runs/start',
    sessionMiddleware,
    rateLimit({ endpoint: 'run_start', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const { continent, flagCount, durationSeconds } = req.body ?? {};
        const parsedFlagCount =
          typeof flagCount === 'number' && flagCount > 0
            ? Math.min(Math.floor(flagCount), 50)
            : undefined;
        const parsedDuration =
          typeof durationSeconds === 'number' && durationSeconds > 0
            ? Math.min(Math.floor(durationSeconds), 300)
            : undefined;
        const run = await createRun(telegramUserId, db, {
          continent,
          flagCount: parsedFlagCount,
          durationSeconds: parsedDuration,
          mode: continent || parsedFlagCount || parsedDuration ? 'custom' : 'practice',
        });
        res.status(200).json(run);
      } catch (error) {
        sendInternalError(res, error, 'Failed to start run');
      }
    },
  );

  router.post(
    '/api/runs/:id/answer',
    sessionMiddleware,
    rateLimit({ endpoint: 'run_answer', limit: 150, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const id = String(req.params.id);
        const { flagIndex, selectedIsoCode } = req.body ?? {};

        if (
          typeof flagIndex !== 'number' ||
          !Number.isInteger(flagIndex) ||
          flagIndex < 0 ||
          flagIndex > 50 ||
          typeof selectedIsoCode !== 'string' ||
          selectedIsoCode.trim().length === 0 ||
          selectedIsoCode.trim().length > 100
        ) {
          res.status(400).json({
            error: 'Bad request',
            message: 'flagIndex (integer 0-50) and selectedIsoCode (non-empty string) are required',
          });
          return;
        }

        const result = await submitAnswer(id, telegramUserId, flagIndex, selectedIsoCode, db);
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof RunNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof UnauthorizedRunAccessError) {
          res.status(403).json({ error: 'Forbidden', message: error.message });
          return;
        }
        if (error instanceof TimeExpiredError) {
          res
            .status(400)
            .json({ error: 'Time expired', message: error.message, timeExpired: true });
          return;
        }
        if (
          error instanceof RunAlreadyFinishedError ||
          error instanceof FlagAlreadyAnsweredError ||
          error instanceof InvalidFlagIndexError
        ) {
          res.status(400).json({ error: 'Bad request', message: error.message });
          return;
        }

        sendInternalError(res, error, 'Answer submission failed');
      }
    },
  );

  router.post(
    '/api/runs/:id/finish',
    sessionMiddleware,
    rateLimit({ endpoint: 'run_finish', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const result = await finishRun(String(req.params.id), telegramUserId, db, redis, io);
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof RunNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof UnauthorizedRunAccessError) {
          res.status(403).json({ error: 'Forbidden', message: error.message });
          return;
        }
        sendInternalError(res, error, 'Failed to finish run');
      }
    },
  );

  router.get(
    '/api/leaderboard/top',
    sessionMiddleware,
    rateLimit({ endpoint: 'leaderboard_top', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const limit = parseBoundedPositiveInt(req.query.limit, 50, 100);
        const entries = await getTopLeaderboard(limit, db, redis);
        res.status(200).json(entries);
      } catch (error) {
        sendInternalError(res, error, 'Failed to fetch leaderboard');
      }
    },
  );

  router.get(
    '/api/leaderboard/me',
    sessionMiddleware,
    rateLimit({ endpoint: 'leaderboard_me', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const rankInfo = await getPlayerLeaderboardRank(telegramUserId, redis, undefined, db);
        res.status(200).json(rankInfo);
      } catch (error) {
        sendInternalError(res, error, 'Failed to fetch player rank');
      }
    },
  );

  router.post(
    '/api/daily/start',
    sessionMiddleware,
    rateLimit({ endpoint: 'daily_start', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const run = await startDailyChallenge(telegramUserId, db);
        res.status(200).json(run);
      } catch (error) {
        if (error instanceof DailyChallengeAlreadyAttemptedError) {
          res.status(400).json({ error: 'Already attempted', message: error.message });
          return;
        }
        sendInternalError(res, error, 'Failed to start daily challenge');
      }
    },
  );

  router.get(
    '/api/daily/status',
    sessionMiddleware,
    rateLimit({ endpoint: 'daily_status', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const status = await getDailyChallengeStatus(telegramUserId, db);
        res.status(200).json(status);
      } catch (error) {
        sendInternalError(res, error, 'Failed to get daily challenge status');
      }
    },
  );

  router.get(
    '/api/daily/leaderboard',
    sessionMiddleware,
    rateLimit({ endpoint: 'daily_leaderboard', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const limit = parseBoundedPositiveInt(req.query.limit, 50, 100);
        const result = await getDailyLeaderboard(telegramUserId, db, redis, undefined, limit);
        res.status(200).json(result);
      } catch (error) {
        sendInternalError(res, error, 'Failed to fetch daily leaderboard');
      }
    },
  );

  return router;
}
