import { Router } from 'express';
import type { Db } from 'mongodb';
import type { Redis as RedisClient } from 'ioredis';
import type { TypedSocketServer } from '../realtime/socketTypes.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { getTelegramBotMe, getTelegramWebhookInfo } from '../bot/telegramService.js';
import { handleTelegramUpdate } from '../bot/botUpdateHandler.js';
import { timingSafeEqualStrings } from './routeHelpers.js';

export function createTelegramRoutesRouter(deps: {
  db: Db;
  redis: RedisClient;
  io: TypedSocketServer;
  botToken: string;
}): Router {
  const { db, redis, io, botToken } = deps;
  const router = Router();

  router.post(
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
      } else if (
        !providedToken ||
        typeof providedToken !== 'string' ||
        !timingSafeEqualStrings(providedToken, webhookSecret)
      ) {
        res.status(401).json({ error: 'Unauthorized', message: 'Invalid webhook secret token' });
        return;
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

  router.get('/api/telegram/status', async (_req, res) => {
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

  return router;
}
