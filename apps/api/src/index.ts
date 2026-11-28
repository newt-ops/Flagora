import http from 'node:http';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import express from 'express';
import { initSocketServer } from './realtime/socketServer.js';
import { createTelegramAuthMiddleware } from './middleware/telegramAuth.js';
import type { AuthenticatedRequest } from './middleware/authTypes.js';
import { initDatabase, closeDatabase } from './config/mongo.js';
import { initRedis, closeRedis } from './config/redis.js';
import { initNotificationQueue, closeNotificationQueue } from './jobs/notificationQueue.js';
import {
  findOrCreatePlayerProfile,
  getPlayerProfileByUserId,
  updatePinnedFlags,
} from './modules/profile/profileService.js';
import {
  createRequireSessionMiddleware,
  type AuthenticatedSessionRequest,
} from './middleware/requireSession.js';
import { createSessionToken } from './middleware/tokens.js';
import { createRun, submitAnswer, finishRun, getRunHistory } from './modules/game/runService.js';
import { hasActiveSubscription } from './modules/pro/subscriptionService.js';
import { seedFlags } from './modules/game/seedFlags.js';
import { initFlagCache, reloadFlagCache } from './modules/game/flagCache.js';

import {
  getTopLeaderboard,
  getPlayerLeaderboardRank,
  reconcileLeaderboard,
} from './modules/leaderboard/leaderboardService.js';
import {
  RunNotFoundError,
  UnauthorizedRunAccessError,
  RunAlreadyFinishedError,
  FlagAlreadyAnsweredError,
  TimeExpiredError,
  InvalidFlagIndexError,
} from './modules/game/runTypes.js';
import {
  startDailyChallenge,
  getDailyChallengeStatus,
  getDailyLeaderboard,
} from './modules/daily/dailyService.js';
import { DailyChallengeAlreadyAttemptedError } from './modules/daily/dailyTypes.js';
import {
  createChallenge,
  getChallengeInfo,
  acceptChallenge,
  rematchChallenge,
} from './modules/challenge/challengeService.js';
import {
  ChallengeNotFoundError,
  ChallengeExpiredError,
  ChallengeAlreadyCompletedError,
  ChallengeNotCompletedError,
  SelfChallengeNotAllowedError,
  ChallengeAlreadyAcceptedError,
  UnauthorizedChallengeAccessError,
} from './modules/challenge/challengeTypes.js';
import { createBattle, getBattleInfo, joinBattle } from './modules/battle/battleService.js';
import {
  saveTelegramPreparedShareMessage,
  type PreparedShareKind,
} from './modules/share/shareService.js';
import {
  createGroupLobby,
  joinGroupLobby,
  leaveGroupLobby,
  cancelGroupLobby,
  startGroupBattle,
} from './modules/battle/groupBattleService.js';
import {
  BattleNotFoundError,
  BattleExpiredError,
  SelfBattleNotAllowedError,
  BattleAlreadyJoinedError,
  LobbyFullError,
  BattleHostRequiredError,
  InsufficientPlayersError,
  BattleAlreadyStartedError,
} from './modules/battle/battleTypes.js';
import {
  getTelegramBotMe,
  getTelegramWebhookInfo,
  setTelegramWebhook,
  setTelegramBotCommands,
} from './bot/telegramService.js';
import { handleTelegramUpdate } from './bot/botUpdateHandler.js';
import { startTelegramPolling, type TelegramPollingController } from './bot/pollingService.js';
import {
  getStreakStatus,
  saveStreak,
  claimDailyStreak,
  StreakNotAtRiskError,
  RewardCapReachedError,
  InsufficientPinsError as StreakInsufficientPinsError,
} from './modules/rewards/index.js';
import { getDisplayName, type PlayerProfile } from '@flagora/core';
import { rateLimit } from './middleware/rateLimit.js';
import {
  initReferralCollection,
  registerReferralSignup,
} from './modules/referral/referralService.js';
import { proRouter } from './modules/pro/proRoutes.js';
import { createSystemRouter, notFoundHandler } from './routes/systemRoutes.js';

dotenv.config();

const botToken = process.env.TELEGRAM_BOT_TOKEN;
const mongoUri = process.env.MONGODB_URI;
const sessionSecret = process.env.SESSION_SECRET;
const redisUrl = process.env.REDIS_URL;

if (!botToken || !mongoUri || !sessionSecret || !redisUrl) {
  process.stderr.write(
    'Fatal: TELEGRAM_BOT_TOKEN, MONGODB_URI, SESSION_SECRET, and REDIS_URL environment variables are required.\n',
  );
  process.exit(1);
}

const app = express();
const port = process.env.PORT || 3001;

app.use(express.json());

function timingSafeEqualStrings(
  a: string | undefined | null,
  b: string | undefined | null,
): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const origin = req.headers.origin;
  const configuredClient =
    process.env.CLIENT_URL || process.env.FRONTEND_URL || 'https://flagora-delta.vercel.app';
  const allowedOrigins = new Set([
    configuredClient,
    'https://flagora-delta.vercel.app',
    'https://web.telegram.org',
    'https://webk.telegram.org',
    'https://webz.telegram.org',
  ]);

  if (origin) {
    const isLocalhost =
      process.env.NODE_ENV !== 'production' &&
      (/^https?:\/\/localhost(:\d+)?$/.test(origin) ||
        /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin));

    if (allowedOrigins.has(origin) || isLocalhost) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Telegram-Init-Data, X-Admin-Secret, X-Telegram-Bot-Api-Secret-Token',
  );

  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

app.use(createSystemRouter());

async function bootstrap() {
  let db;
  try {
    db = await initDatabase(mongoUri!);
    process.stdout.write('Connected to MongoDB successfully\n');
    const seedResult = await seedFlags(db);
    process.stdout.write(`Seeded flags collection (${seedResult.total} total flags)\n`);
    await initFlagCache(db);
    await initReferralCollection(db);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown database error';
    process.stderr.write(`Fatal: Failed to connect or initialize MongoDB: ${message}\n`);
    process.exit(1);
  }

  let redis;
  try {
    redis = await initRedis(redisUrl!);
    process.stdout.write('Redis initialized successfully\n');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Redis error';
    process.stderr.write(`Fatal: Failed to connect to Redis: ${message}\n`);
    process.exit(1);
  }

  try {
    await initNotificationQueue({ redisUrl: redisUrl! });
    process.stdout.write('Notification queue initialized successfully\n');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Queue error';
    process.stderr.write(`Warning: Failed to initialize notification queue: ${message}\n`);
  }

  reconcileLeaderboard(db, redis).catch((error) => {
    const message = error instanceof Error ? error.message : 'Reconciliation error';
    process.stderr.write(`Warning: Failed to reconcile leaderboard: ${message}\n`);
  });

  const authMiddleware = createTelegramAuthMiddleware(botToken!);
  const sessionMiddleware = createRequireSessionMiddleware(sessionSecret!);

  const httpServer = http.createServer(app);
  const io = initSocketServer(httpServer, sessionSecret!, db, { redis });

  app.use(
    '/api/pro',
    sessionMiddleware,
    rateLimit({ endpoint: 'pro_routes', limit: 60, windowSeconds: 60 }),
    proRouter,
  );

  app.post(
    '/api/session',
    rateLimit({ endpoint: 'session', limit: 30, windowSeconds: 60 }),
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      try {
        const user = req.telegramUser;
        if (!user) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing authenticated user' });
          return;
        }

        const profile = await findOrCreatePlayerProfile(user, db);
        const startParam =
          req.startParam ||
          (typeof req.query.startapp === 'string' ? req.query.startapp : undefined);
        if (startParam && startParam.startsWith('ref_')) {
          const inviterUserId = Number(startParam.replace(/^ref_/, ''));
          if (inviterUserId && inviterUserId !== profile.telegramUserId) {
            await registerReferralSignup(inviterUserId, profile.telegramUserId, db);
          }
        }
        const sessionToken = createSessionToken(profile.telegramUserId, sessionSecret!);

        res.status(200).json({ sessionToken, profile });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Session creation failed';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.get(
    '/api/profile/me',
    sessionMiddleware,
    rateLimit({ endpoint: 'profile_me', limit: 120, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const profile = await getPlayerProfileByUserId(telegramUserId, db);
        if (!profile) {
          res.status(404).json({ error: 'Not found', message: 'Profile not found' });
          return;
        }

        res.status(200).json({ profile });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to fetch profile';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/profile/pinned-flags',
    sessionMiddleware,
    rateLimit({ endpoint: 'profile_pinned_flags', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const { pinnedIsoCodes } = req.body ?? {};
        if (
          !Array.isArray(pinnedIsoCodes) ||
          pinnedIsoCodes.length > 10 ||
          pinnedIsoCodes.some((code) => typeof code !== 'string' || code.length !== 2)
        ) {
          res.status(400).json({
            error: 'Bad request',
            message: 'pinnedIsoCodes must be an array of at most 10 2-letter country codes',
          });
          return;
        }

        const isPro = await hasActiveSubscription(telegramUserId, db);
        if (!isPro) {
          res
            .status(403)
            .json({ error: 'Forbidden', message: 'Active Pro subscription required to pin flags' });
          return;
        }

        const updated = await updatePinnedFlags(telegramUserId, pinnedIsoCodes, db);
        res
          .status(200)
          .json({ success: true, pinnedIsoCodes: updated.pinnedIsoCodes ?? [], profile: updated });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to update pinned flags';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.get(
    '/api/runs/history',
    sessionMiddleware,
    rateLimit({ endpoint: 'runs_history', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const rawPage = Number(req.query.page);
        const rawLimit = Number(req.query.limit);
        const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
        const limit = Math.min(
          Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : 10,
          50,
        );

        const history = await getRunHistory(telegramUserId, db, { page, limit });
        res.status(200).json(history);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to fetch run history';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/runs/start',
    sessionMiddleware,
    rateLimit({ endpoint: 'run_start', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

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
        const message = error instanceof Error ? error.message : 'Failed to start run';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/runs/:id/answer',
    sessionMiddleware,
    rateLimit({ endpoint: 'run_answer', limit: 150, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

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

        const message = error instanceof Error ? error.message : 'Answer submission failed';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/runs/:id/finish',
    sessionMiddleware,
    rateLimit({ endpoint: 'run_finish', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const id = String(req.params.id);
        const result = await finishRun(id, telegramUserId, db, redis, io);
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

        const message = error instanceof Error ? error.message : 'Failed to finish run';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.get(
    '/api/leaderboard/top',
    sessionMiddleware,
    rateLimit({ endpoint: 'leaderboard_top', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const rawLimit = Number(req.query.limit);
        const limit = Math.min(
          Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : 50,
          100,
        );
        const entries = await getTopLeaderboard(limit, db, redis);
        res.status(200).json(entries);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to fetch leaderboard';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.get(
    '/api/leaderboard/me',
    sessionMiddleware,
    rateLimit({ endpoint: 'leaderboard_me', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const rankInfo = await getPlayerLeaderboardRank(telegramUserId, redis, undefined, db);
        res.status(200).json(rankInfo);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to fetch player rank';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/daily/start',
    sessionMiddleware,
    rateLimit({ endpoint: 'daily_start', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const run = await startDailyChallenge(telegramUserId, db);
        res.status(200).json(run);
      } catch (error) {
        if (error instanceof DailyChallengeAlreadyAttemptedError) {
          res.status(400).json({ error: 'Already attempted', message: error.message });
          return;
        }
        const message = error instanceof Error ? error.message : 'Failed to start daily challenge';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.get(
    '/api/daily/status',
    sessionMiddleware,
    rateLimit({ endpoint: 'daily_status', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const status = await getDailyChallengeStatus(telegramUserId, db);
        res.status(200).json(status);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to get daily challenge status';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.get(
    '/api/daily/leaderboard',
    sessionMiddleware,
    rateLimit({ endpoint: 'daily_leaderboard', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const rawLimit = Number(req.query.limit);
        const limit = Math.min(
          Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : 50,
          100,
        );
        const result = await getDailyLeaderboard(telegramUserId, db, redis, undefined, limit);
        res.status(200).json(result);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to fetch daily leaderboard';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/challenges',
    sessionMiddleware,
    rateLimit({ endpoint: 'challenge_create', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const challenge = await createChallenge(telegramUserId, db);
        res.status(200).json(challenge);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to create challenge';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.get(
    '/api/challenges/:id',
    sessionMiddleware,
    rateLimit({ endpoint: 'challenge_get', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const id = String(req.params.id);
        const info = await getChallengeInfo(id, telegramUserId, db);
        res.status(200).json(info);
      } catch (error) {
        if (error instanceof ChallengeNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        const message = error instanceof Error ? error.message : 'Failed to fetch challenge info';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/challenges/:id/accept',
    sessionMiddleware,
    rateLimit({ endpoint: 'challenge_accept', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const id = String(req.params.id);
        const run = await acceptChallenge(id, telegramUserId, db);
        res.status(200).json(run);
      } catch (error) {
        if (error instanceof ChallengeNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof ChallengeExpiredError) {
          res.status(400).json({ error: 'Challenge expired', message: error.message });
          return;
        }
        if (error instanceof ChallengeAlreadyCompletedError) {
          res.status(400).json({ error: 'Challenge completed', message: error.message });
          return;
        }
        if (error instanceof SelfChallengeNotAllowedError) {
          res.status(400).json({ error: 'Self challenge not allowed', message: error.message });
          return;
        }
        if (error instanceof ChallengeAlreadyAcceptedError) {
          res.status(400).json({ error: 'Challenge already accepted', message: error.message });
          return;
        }
        const message = error instanceof Error ? error.message : 'Failed to accept challenge';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/challenges/:id/rematch',
    sessionMiddleware,
    rateLimit({ endpoint: 'challenge_rematch', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const id = String(req.params.id);
        const challenge = await rematchChallenge(id, telegramUserId, db);
        res.status(200).json(challenge);
      } catch (error) {
        if (error instanceof ChallengeNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof ChallengeNotCompletedError) {
          res.status(400).json({ error: 'Challenge not completed', message: error.message });
          return;
        }
        if (error instanceof UnauthorizedChallengeAccessError) {
          res.status(403).json({ error: 'Forbidden', message: error.message });
          return;
        }
        const message = error instanceof Error ? error.message : 'Failed to create rematch';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/battles',
    sessionMiddleware,
    rateLimit({ endpoint: 'battle_create', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const continent = typeof req.body?.continent === 'string' ? req.body.continent : undefined;
        const flagCount = typeof req.body?.flagCount === 'number' ? req.body.flagCount : undefined;
        const durationSeconds =
          typeof req.body?.durationSeconds === 'number' ? req.body.durationSeconds : undefined;

        const battle = await createBattle(telegramUserId, db, {
          continent: continent as
            'world' | 'africa' | 'asia' | 'europe' | 'americas' | 'oceania' | undefined,
          flagCount,
          durationSeconds,
        });
        res.status(200).json(battle);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to create battle';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/share/prepare',
    sessionMiddleware,
    rateLimit({ endpoint: 'share_prepare', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const kind = req.body?.kind as PreparedShareKind | undefined;
        const targetId = typeof req.body?.targetId === 'string' ? req.body.targetId.trim() : '';
        const allowedKinds: PreparedShareKind[] = [
          'battle',
          'group_battle',
          'battle_result',
          'challenge',
          'referral',
        ];
        if (!kind || !allowedKinds.includes(kind) || !targetId) {
          res
            .status(400)
            .json({ error: 'Bad request', message: 'Valid kind and targetId required' });
          return;
        }

        const result = await saveTelegramPreparedShareMessage(telegramUserId, {
          kind,
          targetId,
          continent: req.body?.continent,
          flagCount: typeof req.body?.flagCount === 'number' ? req.body.flagCount : undefined,
          durationSeconds:
            typeof req.body?.durationSeconds === 'number' ? req.body.durationSeconds : undefined,
          maxPlayers: typeof req.body?.maxPlayers === 'number' ? req.body.maxPlayers : undefined,
          score: typeof req.body?.score === 'number' ? req.body.score : undefined,
          summaryText: typeof req.body?.summaryText === 'string' ? req.body.summaryText : undefined,
        });

        if (!result) {
          res.status(200).json({ available: false });
          return;
        }

        res.status(200).json({
          available: true,
          preparedMessageId: result.preparedMessageId,
          deepLink: result.deepLink,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to prepare share message';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/battles/group',
    sessionMiddleware,
    rateLimit({ endpoint: 'battle_create_group', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const maxPlayers = typeof req.body?.maxPlayers === 'number' ? req.body.maxPlayers : 5;
        const continent = typeof req.body?.continent === 'string' ? req.body.continent : 'world';
        const flagCount = typeof req.body?.flagCount === 'number' ? req.body.flagCount : 10;
        const durationSeconds =
          typeof req.body?.durationSeconds === 'number' ? req.body.durationSeconds : 60;
        const userProfile = await db
          .collection<PlayerProfile>('profiles')
          .findOne({ telegramUserId });
        const hostName = userProfile ? getDisplayName(userProfile) : 'Host';
        const hostPhotoUrl = userProfile?.photoUrl ?? null;

        const battle = await createGroupLobby(
          {
            chatId: 0,
            hostUserId: telegramUserId,
            hostDisplayName: hostName,
            hostPhotoUrl,
            maxPlayers,
            continent,
            flagCount,
            durationSeconds,
          },
          db,
        );
        res.status(200).json(battle);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to create group battle';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.get(
    '/api/battles/:id',
    sessionMiddleware,
    rateLimit({ endpoint: 'battle_get', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const id = String(req.params.id);
        const battleInfo = await getBattleInfo(id, telegramUserId, db);
        res.status(200).json(battleInfo);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        const message = error instanceof Error ? error.message : 'Failed to get battle info';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/battles/:id/join',
    sessionMiddleware,
    rateLimit({ endpoint: 'battle_join', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const id = String(req.params.id);
        const result = await joinBattle(id, telegramUserId, db, io, redis);
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof BattleExpiredError) {
          res.status(400).json({ error: 'Battle expired', message: error.message });
          return;
        }
        if (error instanceof SelfBattleNotAllowedError) {
          res.status(400).json({ error: 'Self battle not allowed', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyJoinedError) {
          res.status(400).json({ error: 'Battle already joined', message: error.message });
          return;
        }
        const message = error instanceof Error ? error.message : 'Failed to join battle';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/battles/:id/group-join',
    sessionMiddleware,
    rateLimit({ endpoint: 'group_battle_join', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const id = String(req.params.id);
        const profile = await db.collection('profiles').findOne({ telegramUserId });
        const displayName = profile?.displayName || profile?.username || 'Player';
        const photoUrl = profile?.photoUrl || null;

        const result = await joinGroupLobby(
          {
            battleId: id,
            userId: telegramUserId,
            telegramUserId,
            displayName,
            photoUrl,
          },
          db,
          io,
        );
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof BattleExpiredError) {
          res.status(400).json({ error: 'Battle expired', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyStartedError) {
          res.status(400).json({ error: 'Battle already started', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyJoinedError) {
          res.status(400).json({ error: 'Already joined', message: error.message });
          return;
        }
        if (error instanceof LobbyFullError) {
          res.status(400).json({ error: 'Lobby full', message: error.message });
          return;
        }
        const message = error instanceof Error ? error.message : 'Failed to join group battle';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/battles/:id/group-leave',
    sessionMiddleware,
    rateLimit({ endpoint: 'group_battle_leave', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const id = String(req.params.id);
        const result = await leaveGroupLobby(id, telegramUserId, db, io);
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyStartedError) {
          res.status(400).json({ error: 'Battle already started', message: error.message });
          return;
        }
        const message = error instanceof Error ? error.message : 'Failed to leave group battle';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/battles/:id/group-start',
    sessionMiddleware,
    rateLimit({ endpoint: 'group_battle_start', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const id = String(req.params.id);
        const result = await startGroupBattle(id, telegramUserId, db, redis, io);
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof BattleHostRequiredError) {
          res.status(403).json({ error: 'Forbidden', message: error.message });
          return;
        }
        if (error instanceof InsufficientPlayersError) {
          res.status(400).json({ error: 'Insufficient players', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyStartedError) {
          res.status(400).json({ error: 'Already started', message: error.message });
          return;
        }
        const message = error instanceof Error ? error.message : 'Failed to start group battle';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/battles/:id/group-cancel',
    sessionMiddleware,
    rateLimit({ endpoint: 'group_battle_cancel', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const id = String(req.params.id);
        const result = await cancelGroupLobby(id, telegramUserId, db, io);
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof BattleHostRequiredError) {
          res.status(403).json({ error: 'Forbidden', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyStartedError) {
          res.status(400).json({ error: 'Battle already started', message: error.message });
          return;
        }
        const message = error instanceof Error ? error.message : 'Failed to cancel group battle';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.get(
    '/api/streak/status',
    sessionMiddleware,
    rateLimit({ endpoint: 'streak_status', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const result = await getStreakStatus(telegramUserId, db);
        res.status(200).json(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to fetch streak status';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/streak/save',
    sessionMiddleware,
    rateLimit({ endpoint: 'streak_save', limit: 10, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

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
        const message = error instanceof Error ? error.message : 'Failed to save streak';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/streak/claim',
    sessionMiddleware,
    rateLimit({ endpoint: 'streak_claim', limit: 20, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = req.sessionUser?.telegramUserId;
        if (!telegramUserId) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
          return;
        }

        const forceReset = Boolean(req.body?.forceReset);
        const result = await claimDailyStreak(telegramUserId, db, { forceReset });
        res.status(200).json(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to claim daily streak';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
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
        const message = error instanceof Error ? error.message : 'Failed to reload flag cache';
        res.status(500).json({ error: 'Internal server error', message });
      }
    },
  );

  app.post(
    '/api/telegram/webhook',
    rateLimit({ endpoint: 'telegram_webhook', limit: 120, windowSeconds: 60 }),
    async (req, res) => {
      const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
      const providedToken = req.headers['x-telegram-bot-api-secret-token'];

      if (!webhookSecret) {
        if (process.env.NODE_ENV === 'production') {
          res.status(401).json({ error: 'Unauthorized', message: 'Webhook secret not configured' });
          return;
        }
      } else {
        if (
          !providedToken ||
          typeof providedToken !== 'string' ||
          !timingSafeEqualStrings(providedToken, webhookSecret)
        ) {
          res.status(401).json({ error: 'Unauthorized', message: 'Invalid webhook secret token' });
          return;
        }
      }

      try {
        const update = req.body;
        const rawUsername =
          process.env.TELEGRAM_BOT_USERNAME || process.env.BOT_USERNAME || 'flagora_bot';
        const frontendUrl =
          process.env.CLIENT_URL || process.env.FRONTEND_URL || 'https://flagora-delta.vercel.app';

        await handleTelegramUpdate(update, db, {
          rawUsername,
          frontendUrl,
          botToken,
          io,
          redis,
        });

        if (!res.headersSent) {
          res.status(200).json({ ok: true });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        process.stderr.write(`[Telegram Webhook] Error: ${message}\n`);
        if (!res.headersSent) {
          res.status(200).json({ ok: true });
        }
      }
    },
  );

  app.get('/api/telegram/status', async (_req, res) => {
    try {
      const [botMe, webhookInfo] = await Promise.all([
        getTelegramBotMe(),
        getTelegramWebhookInfo(),
      ]);
      res.status(200).json({
        ok: true,
        bot: botMe,
        webhook: webhookInfo,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.use(notFoundHandler);

  app.use(
    (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
      void next;
      const message = err instanceof Error ? err.message : 'Internal server error';
      const status =
        typeof (err as { status?: number }).status === 'number'
          ? (err as { status?: number }).status!
          : 500;
      res.status(status).json({
        error:
          status === 400
            ? 'Bad request'
            : status === 401
              ? 'Unauthorized'
              : status === 403
                ? 'Forbidden'
                : status === 404
                  ? 'Not found'
                  : 'Internal server error',
        message:
          status === 500 && process.env.NODE_ENV === 'production'
            ? 'An unexpected error occurred'
            : message,
      });
    },
  );

  let pollingController: TelegramPollingController | null = null;

  httpServer.listen(port, () => {
    process.stdout.write(`Server listening on port ${port}\n`);

    void setTelegramBotCommands().then((ok) => {
      if (ok) {
        process.stdout.write('[Telegram Bot] Bot command list registered with Telegram!\n');
      }
    });

    const usePolling = process.env.TELEGRAM_USE_POLLING === 'true';
    const configuredWebhookUrl =
      process.env.TELEGRAM_WEBHOOK_URL ||
      (process.env.SERVER_URL
        ? `${process.env.SERVER_URL.replace(/\/+$/, '')}/api/telegram/webhook`
        : undefined);

    if (usePolling) {
      pollingController = startTelegramPolling(db, {
        rawUsername: process.env.TELEGRAM_BOT_USERNAME,
        frontendUrl: process.env.CLIENT_URL || process.env.FRONTEND_URL,
        io,
        redis,
      });
    } else if (configuredWebhookUrl) {
      void (async () => {
        try {
          const secretToken = process.env.TELEGRAM_WEBHOOK_SECRET;
          process.stdout.write(
            `[Telegram Bot] Syncing webhook with Telegram at: ${configuredWebhookUrl} (secret: ${secretToken ? 'configured' : 'none'})\n`,
          );
          const setRes = await setTelegramWebhook({
            url: configuredWebhookUrl,
            secretToken: secretToken || undefined,
          });
          if (setRes.ok) {
            process.stdout.write(`[Telegram Bot] Webhook successfully registered with Telegram!\n`);
          } else {
            process.stderr.write(
              `[Telegram Bot] Warning: Failed to set webhook: ${setRes.description}\n`,
            );
          }
        } catch (webhookErr) {
          process.stderr.write(`[Telegram Bot] Webhook sync error: ${String(webhookErr)}\n`);
        }
      })();
    } else {
      process.stdout.write(
        '[Telegram Bot] Notice: Neither TELEGRAM_WEBHOOK_URL nor TELEGRAM_USE_POLLING is configured.\n' +
          '  • If running locally: Add TELEGRAM_USE_POLLING=true to apps/api/.env to receive /start\n' +
          '  • If deploying publicly: Set TELEGRAM_WEBHOOK_URL=https://your-domain.com/api/telegram/webhook\n' +
          '  • Run "pnpm --filter @flagora/api run bot:status" to check your bot\'s connection status.\n',
      );
    }
  });

  const shutdown = async () => {
    try {
      if (pollingController) {
        await pollingController.stop();
      }
      if (typeof httpServer.closeIdleConnections === 'function') {
        httpServer.closeIdleConnections();
      }
      const closeHttp = new Promise<void>((resolve) => httpServer.close(() => resolve()));
      const timeout = new Promise<void>((resolve) => setTimeout(resolve, 3000));
      await Promise.race([closeHttp, timeout]);
      io.close();
      await closeNotificationQueue();
      await closeRedis();
      await closeDatabase();
    } catch {
      void 0;
    }
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((error) => {
  const message = error instanceof Error ? error.message : 'Bootstrap error';
  process.stderr.write(`Fatal error during startup: ${message}\n`);
  process.exit(1);
});
