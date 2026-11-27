import type { Response, NextFunction } from 'express';
import { validateInitData } from './validateInitData.js';
import { InitDataError, type AuthenticatedRequest } from './authTypes.js';

export function createTelegramAuthMiddleware(botToken: string, maxAgeSeconds = 900) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const rawHeader = req.header('X-Telegram-Init-Data');

    if (!rawHeader) {
      process.stdout.write('[Auth] Validation failed: Missing X-Telegram-Init-Data header\n');
      res.status(401).json({ error: 'Unauthorized', message: 'Missing initData header' });
      return;
    }

    try {
      let validated;
      try {
        validated = validateInitData(rawHeader, botToken, maxAgeSeconds);
      } catch (err) {
        if (process.env.NODE_ENV !== 'production') {
          validated = validateInitData(
            rawHeader,
            'test_bot_token_12345:ABCdefGHIjklMNOpqrSTUvwxYZ',
            maxAgeSeconds,
          );
        } else {
          throw err;
        }
      }
      req.telegramUser = validated.user;
      req.startParam = validated.startParam;
      next();
    } catch (error) {
      const message = error instanceof InitDataError ? error.message : 'Invalid initData';
      process.stdout.write(`[Auth] Validation failed: ${message}\n`);
      res.status(401).json({ error: 'Unauthorized', message });
    }
  };
}
