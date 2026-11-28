import type { Db } from 'mongodb';
import type { Redis as RedisClient } from 'ioredis';
import type { TypedSocketServer } from '../realtime/socketTypes.js';
import { resolveBotUsername } from './botApiClient.js';
import {
  handleBotCallbackQuery,
  type TelegramCallbackQueryPayload,
} from './botCallbackHandlers.js';
import {
  handleBotMessage,
  handlePreCheckoutQuery,
  type TelegramMessagePayload,
  type TelegramPreCheckoutQueryPayload,
} from './botCommandHandlers.js';
import {
  handleMiniAppInlineShareQuery,
  type TelegramInlineQueryPayload,
} from './botInlineQuery.js';

export { buildMainMenuKeyboard, formatGroupLobbyMessage } from './botMessages.js';
export type { TelegramMessagePayload, TelegramUserPayload } from './botCommandHandlers.js';

export interface HandleUpdateOptions {
  rawUsername?: string;
  frontendUrl?: string;
  botToken?: string;
  apiBaseUrl?: string;
  io?: TypedSocketServer;
  redis?: RedisClient;
  botUserId?: number;
}

export interface HandleUpdateResult {
  handled: boolean;
  action?: string;
  error?: string;
}

export interface TelegramUpdatePayload {
  update_id?: number;
  inline_query?: TelegramInlineQueryPayload;
  callback_query?: TelegramCallbackQueryPayload;
  pre_checkout_query?: TelegramPreCheckoutQueryPayload;
  message?: TelegramMessagePayload;
}

export async function handleTelegramUpdate(
  update: TelegramUpdatePayload,
  db: Db,
  options?: HandleUpdateOptions,
): Promise<HandleUpdateResult> {
  const cleanUsername = resolveBotUsername(options?.rawUsername);
  const frontendUrl =
    options?.frontendUrl ||
    process.env.CLIENT_URL ||
    process.env.FRONTEND_URL ||
    'https://flagora-delta.vercel.app';
  const botToken = options?.botToken ?? process.env.TELEGRAM_BOT_TOKEN;
  const apiBaseUrl =
    options?.apiBaseUrl ?? process.env.TELEGRAM_API_BASE_URL ?? 'https://api.telegram.org';

  try {
    if (update.inline_query) {
      return await handleMiniAppInlineShareQuery(update.inline_query, {
        cleanUsername,
        botToken,
        apiBaseUrl,
      });
    }

    if (update.callback_query) {
      return await handleBotCallbackQuery(update.callback_query, {
        db,
        cleanUsername,
        frontendUrl,
        botToken,
        apiBaseUrl,
        io: options?.io,
        redis: options?.redis,
      });
    }

    if (update.pre_checkout_query) {
      return await handlePreCheckoutQuery(update.pre_checkout_query, {
        botToken,
        apiBaseUrl,
      });
    }

    if (update.message) {
      return await handleBotMessage(update.message, {
        db,
        cleanUsername,
        frontendUrl,
        botToken,
        apiBaseUrl,
        botUserId: options?.botUserId,
      });
    }

    return { handled: false, action: 'unhandled_update_type' };
  } catch (error) {
    const errMessage = error instanceof Error ? error.message : String(error);
    process.stderr.write(`[Telegram Update] Handler error: ${errMessage}\n`);
    return { handled: false, error: errMessage };
  }
}
