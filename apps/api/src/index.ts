import http from 'node:http';
import dotenv from 'dotenv';
import express from 'express';
import { initSocketServer } from './realtime/socketServer.js';
import { createTelegramAuthMiddleware } from './middleware/telegramAuth.js';
import { createRequireSessionMiddleware } from './middleware/requireSession.js';
import { rateLimit } from './middleware/rateLimit.js';
import { initDatabase, closeDatabase } from './config/mongo.js';
import { initRedis, closeRedis } from './config/redis.js';
import { initNotificationQueue, closeNotificationQueue } from './jobs/notificationQueue.js';
import { seedFlags } from './modules/game/seedFlags.js';
import { initFlagCache } from './modules/game/flagCache.js';
import { reconcileLeaderboard } from './modules/leaderboard/leaderboardService.js';
import { initReferralCollection } from './modules/referral/referralService.js';
import { setTelegramWebhook, setTelegramBotCommands } from './bot/telegramService.js';
import { startTelegramPolling, type TelegramPollingController } from './bot/pollingService.js';
import { proRouter } from './modules/pro/proRoutes.js';
import { createSystemRouter, notFoundHandler } from './routes/systemRoutes.js';
import { createAuthProfileRouter } from './routes/authProfileRoutes.js';
import { createGameRoutesRouter } from './routes/gameRoutes.js';
import { createMultiplayerRoutesRouter } from './routes/multiplayerRoutes.js';
import { createStreakAdminRouter } from './routes/streakAdminRoutes.js';
import { createTelegramRoutesRouter } from './routes/telegramRoutes.js';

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
  app.use(
    createAuthProfileRouter({
      db,
      sessionSecret: sessionSecret!,
      authMiddleware,
      sessionMiddleware,
    }),
  );
  app.use(createGameRoutesRouter({ db, redis, io, sessionMiddleware }));
  app.use(createMultiplayerRoutesRouter({ db, redis, io, sessionMiddleware }));
  app.use(createStreakAdminRouter({ db, redis, sessionMiddleware }));
  app.use(createTelegramRoutesRouter({ db, redis, io, botToken: botToken! }));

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
