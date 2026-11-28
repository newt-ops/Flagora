export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
}

export interface SendTelegramMessageOptions {
  chatId: number | string;
  text: string;
  buttonText?: string;
  buttonUrl?: string;
  webAppUrl?: string;
  inlineKeyboard?: InlineKeyboardButton[][];
  parseMode?: 'HTML' | 'MarkdownV2';
  disableNotification?: boolean;
  botToken?: string;
  apiBaseUrl?: string;
}

export interface EditTelegramMessageOptions {
  chatId: number | string;
  messageId: number;
  text: string;
  inlineKeyboard?: InlineKeyboardButton[][];
  parseMode?: 'HTML' | 'MarkdownV2';
  botToken?: string;
  apiBaseUrl?: string;
}

export interface TelegramServiceOverrides {
  botToken?: string;
  apiBaseUrl?: string;
  botUsername?: string;
}

export interface TelegramWebhookInfo {
  url: string;
  has_custom_certificate: boolean;
  pending_update_count: number;
  ip_address?: string;
  last_error_date?: number;
  last_error_message?: string;
  last_synchronization_error_date?: number;
  max_connections?: number;
  allowed_updates?: string[];
}

export interface TelegramBotUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  username?: string;
  can_join_groups?: boolean;
  can_read_all_group_messages?: boolean;
  supports_inline_queries?: boolean;
}

export interface TelegramRawUpdate {
  update_id?: number;
  [key: string]: unknown;
}

function resolveTelegramConfig(botToken?: string, apiBaseUrl?: string) {
  const token = botToken ?? process.env.TELEGRAM_BOT_TOKEN;
  const base = apiBaseUrl ?? process.env.TELEGRAM_API_BASE_URL ?? 'https://api.telegram.org';
  return { token, base };
}

export function resolveBotUsername(override?: string): string {
  const raw =
    override ?? process.env.TELEGRAM_BOT_USERNAME ?? process.env.BOT_USERNAME ?? 'flagora_bot';
  return raw.replace(/^@/, '');
}

async function callTelegramApi<T = unknown>(
  method: string,
  options?: {
    payload?: Record<string, unknown>;
    botToken?: string;
    apiBaseUrl?: string;
    signal?: AbortSignal;
    httpMethod?: 'GET' | 'POST';
    logPrefix?: string;
  },
): Promise<{
  ok: boolean;
  status?: number;
  result?: T;
  description?: string;
  rawText?: string;
}> {
  const { token, base } = resolveTelegramConfig(options?.botToken, options?.apiBaseUrl);
  if (!token) {
    if (options?.logPrefix) {
      process.stderr.write(`${options.logPrefix}: TELEGRAM_BOT_TOKEN is missing\n`);
    }
    return { ok: false, description: 'Missing bot token' };
  }

  try {
    const httpMethod = options?.httpMethod ?? (options?.payload ? 'POST' : 'GET');
    const res = await fetch(`${base}/bot${token}/${method}`, {
      method: httpMethod,
      headers: httpMethod === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: httpMethod === 'POST' ? JSON.stringify(options?.payload ?? {}) : undefined,
      signal: options?.signal,
    });

    if (!res.ok) {
      const errorText = await res.text().catch(() => '');
      if (options?.logPrefix) {
        process.stderr.write(`${options.logPrefix} (${res.status}): ${errorText}\n`);
      }
      return { ok: false, status: res.status, rawText: errorText };
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: T;
      description?: string;
    };

    return {
      ok: Boolean(data?.ok ?? true),
      status: res.status,
      result: data?.result,
      description: data?.description,
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    if (options?.logPrefix) {
      process.stderr.write(`${options.logPrefix} network error: ${message}\n`);
    }
    return { ok: false, description: message };
  }
}

export async function sendTelegramMessageWithId(
  options: SendTelegramMessageOptions,
): Promise<{ ok: boolean; messageId?: number }> {
  const { token } = resolveTelegramConfig(options.botToken, options.apiBaseUrl);
  if (!token) {
    process.stderr.write('Warning: TELEGRAM_BOT_TOKEN is missing when sending message\n');
    return { ok: false };
  }

  const payload: Record<string, unknown> = {
    chat_id: options.chatId,
    text: options.text,
  };

  if (options.disableNotification !== undefined) {
    payload.disable_notification = options.disableNotification;
  }

  if (options.parseMode) {
    payload.parse_mode = options.parseMode;
  }

  if (options.inlineKeyboard) {
    payload.reply_markup = { inline_keyboard: options.inlineKeyboard };
  } else if (options.buttonText && options.webAppUrl) {
    payload.reply_markup = {
      inline_keyboard: [[{ text: options.buttonText, web_app: { url: options.webAppUrl } }]],
    };
  } else if (options.buttonText && options.buttonUrl) {
    payload.reply_markup = {
      inline_keyboard: [[{ text: options.buttonText, url: options.buttonUrl }]],
    };
  }

  const res = await callTelegramApi<{ message_id?: number }>('sendMessage', {
    payload,
    botToken: options.botToken,
    apiBaseUrl: options.apiBaseUrl,
    logPrefix: `Warning: Failed to send Telegram message to ${options.chatId}`,
  });

  return {
    ok: res.ok,
    messageId: res.result?.message_id,
  };
}

export async function sendTelegramMessage(options: SendTelegramMessageOptions): Promise<boolean> {
  const result = await sendTelegramMessageWithId(options);
  return result.ok;
}

export async function deleteTelegramMessage(options: {
  chatId: number | string;
  messageId: number;
  botToken?: string;
  apiBaseUrl?: string;
}): Promise<boolean> {
  const res = await callTelegramApi('deleteMessage', {
    payload: {
      chat_id: options.chatId,
      message_id: options.messageId,
    },
    botToken: options.botToken,
    apiBaseUrl: options.apiBaseUrl,
  });
  return res.ok;
}

export async function editTelegramMessage(options: EditTelegramMessageOptions): Promise<boolean> {
  const payload: Record<string, unknown> = {
    chat_id: options.chatId,
    message_id: options.messageId,
    text: options.text,
  };

  if (options.parseMode) {
    payload.parse_mode = options.parseMode;
  }

  if (options.inlineKeyboard) {
    payload.reply_markup = { inline_keyboard: options.inlineKeyboard };
  }

  const res = await callTelegramApi('editMessageText', {
    payload,
    botToken: options.botToken,
    apiBaseUrl: options.apiBaseUrl,
    logPrefix: '[Telegram Bot] editMessageText error',
  });
  return res.ok;
}

export async function answerCallbackQuery(
  callbackQueryId: string,
  text?: string,
  showAlert?: boolean,
  botToken?: string,
  apiBaseUrl?: string,
): Promise<boolean> {
  const res = await callTelegramApi('answerCallbackQuery', {
    payload: {
      callback_query_id: callbackQueryId,
      text,
      show_alert: showAlert,
    },
    botToken,
    apiBaseUrl,
  });
  return res.ok;
}

export async function answerInlineQuery(
  payload: Record<string, unknown>,
  botToken?: string,
  apiBaseUrl?: string,
): Promise<boolean> {
  const res = await callTelegramApi('answerInlineQuery', {
    payload,
    botToken,
    apiBaseUrl,
  });
  return res.ok;
}

export async function createInvoiceLink(
  title: string,
  description: string,
  payload: string,
  currency: string,
  prices: { label: string; amount: number }[],
  botToken?: string,
  apiBaseUrl?: string,
): Promise<string | null> {
  const res = await callTelegramApi<string>('createInvoiceLink', {
    payload: {
      title,
      description,
      payload,
      provider_token: '',
      currency,
      prices,
    },
    botToken,
    apiBaseUrl,
    logPrefix: 'Warning: createInvoiceLink failed',
  });
  return res.ok && res.result ? res.result : null;
}

export async function answerPreCheckoutQuery(
  preCheckoutQueryId: string,
  ok: boolean,
  errorMessage?: string,
  botToken?: string,
  apiBaseUrl?: string,
): Promise<boolean> {
  const res = await callTelegramApi('answerPreCheckoutQuery', {
    payload: {
      pre_checkout_query_id: preCheckoutQueryId,
      ok,
      error_message: errorMessage,
    },
    botToken,
    apiBaseUrl,
    logPrefix: 'Warning: answerPreCheckoutQuery error',
  });
  return res.ok;
}

export async function getTelegramBotMe(
  overrides?: TelegramServiceOverrides,
): Promise<TelegramBotUser | null> {
  const res = await callTelegramApi<TelegramBotUser>('getMe', {
    botToken: overrides?.botToken,
    apiBaseUrl: overrides?.apiBaseUrl,
    logPrefix: 'Warning: getMe failed',
  });
  return res.ok && res.result ? res.result : null;
}

export async function getTelegramWebhookInfo(
  overrides?: TelegramServiceOverrides,
): Promise<TelegramWebhookInfo | null> {
  const res = await callTelegramApi<TelegramWebhookInfo>('getWebhookInfo', {
    botToken: overrides?.botToken,
    apiBaseUrl: overrides?.apiBaseUrl,
    logPrefix: 'Warning: getWebhookInfo failed',
  });
  return res.ok && res.result ? res.result : null;
}

export async function setTelegramWebhook(options: {
  url: string;
  secretToken?: string;
  dropPendingUpdates?: boolean;
  maxConnections?: number;
  allowedUpdates?: string[];
  botToken?: string;
  apiBaseUrl?: string;
}): Promise<{ ok: boolean; description?: string }> {
  const payload: Record<string, unknown> = { url: options.url };
  if (options.secretToken) payload.secret_token = options.secretToken;
  if (options.dropPendingUpdates !== undefined) {
    payload.drop_pending_updates = options.dropPendingUpdates;
  }
  if (options.maxConnections !== undefined) payload.max_connections = options.maxConnections;
  if (options.allowedUpdates) payload.allowed_updates = options.allowedUpdates;

  const res = await callTelegramApi('setWebhook', {
    payload,
    botToken: options.botToken,
    apiBaseUrl: options.apiBaseUrl,
  });
  return { ok: res.ok, description: res.description };
}

export async function deleteTelegramWebhook(options?: {
  dropPendingUpdates?: boolean;
  botToken?: string;
  apiBaseUrl?: string;
}): Promise<{ ok: boolean; description?: string }> {
  const payload: Record<string, unknown> = {};
  if (options?.dropPendingUpdates !== undefined) {
    payload.drop_pending_updates = options.dropPendingUpdates;
  }

  const res = await callTelegramApi('deleteWebhook', {
    payload,
    botToken: options?.botToken,
    apiBaseUrl: options?.apiBaseUrl,
  });
  return { ok: res.ok, description: res.description };
}

export async function getTelegramUpdates(options?: {
  offset?: number;
  limit?: number;
  timeout?: number;
  allowedUpdates?: string[];
  botToken?: string;
  apiBaseUrl?: string;
  signal?: AbortSignal;
}): Promise<TelegramRawUpdate[]> {
  const payload: Record<string, unknown> = {};
  if (options?.offset !== undefined) payload.offset = options.offset;
  if (options?.limit !== undefined) payload.limit = options.limit;
  if (options?.timeout !== undefined) payload.timeout = options.timeout;
  if (options?.allowedUpdates) payload.allowed_updates = options.allowedUpdates;

  const res = await callTelegramApi<TelegramRawUpdate[]>('getUpdates', {
    payload,
    botToken: options?.botToken,
    apiBaseUrl: options?.apiBaseUrl,
    signal: options?.signal,
    logPrefix: '[Telegram Bot] getUpdates failed',
  });

  return res.ok && Array.isArray(res.result) ? res.result : [];
}

export interface TelegramBotCommand {
  command: string;
  description: string;
}

export async function setTelegramBotCommands(
  overrides?: TelegramServiceOverrides,
): Promise<boolean> {
  const defaultCommands: TelegramBotCommand[] = [
    { command: 'start', description: 'Open Flagora & main menu' },
    { command: 'play', description: 'Play Flagora Solo & Modes' },
    { command: 'battle', description: 'Real-time flag battles' },
    { command: 'stats', description: 'View your profile & rank' },
    { command: 'leaderboard', description: 'Top global players' },
    { command: 'help', description: 'How to play Flagora' },
    { command: 'invite', description: 'Invite friends (+100 pins)' },
  ];

  const groupCommands: TelegramBotCommand[] = [
    { command: 'battle', description: 'Start a group multiplayer battle' },
    { command: 'help', description: 'How to play in groups' },
    { command: 'play', description: 'Open Flagora Mini App' },
    { command: 'leaderboard', description: 'View top players' },
  ];

  const [resDefault, resGroup] = await Promise.all([
    callTelegramApi('setMyCommands', {
      payload: { commands: defaultCommands, scope: { type: 'default' } },
      botToken: overrides?.botToken,
      apiBaseUrl: overrides?.apiBaseUrl,
      logPrefix: '[Telegram Bot] setMyCommands (default) failed',
    }),
    callTelegramApi('setMyCommands', {
      payload: { commands: groupCommands, scope: { type: 'all_group_chats' } },
      botToken: overrides?.botToken,
      apiBaseUrl: overrides?.apiBaseUrl,
      logPrefix: '[Telegram Bot] setMyCommands (group) failed',
    }),
  ]);

  return resDefault.ok && resGroup.ok;
}
