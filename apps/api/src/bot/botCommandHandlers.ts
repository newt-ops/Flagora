import type { Db } from 'mongodb';
import type { BattleSession } from '@flagora/core';
import {
  answerPreCheckoutQuery,
  sendTelegramMessage,
  sendTelegramMessageWithId,
  type InlineKeyboardButton,
} from './botApiClient.js';
import {
  buildGroupGuideMessage,
  buildGroupPresetPickerMessage,
  buildHelpChatMessage,
  buildInviteChatMessage,
  buildLeaderboardChatMessage,
  buildMainMenuKeyboard,
  buildPlayModesChatMessage,
  buildStatsChatMessage,
  buildWelcomeChatMessage,
  formatGroupLobbyMessage,
  isValidProStarsPayment,
} from './botMessages.js';
import { registerReferralSignup } from '../modules/referral/referralService.js';
import { processSuccessfulPayment } from '../modules/pro/subscriptionService.js';
import { createGroupLobby } from '../modules/battle/groupBattleService.js';

export interface TelegramUserPayload {
  id?: number | string;
  is_bot?: boolean;
  username?: string;
  first_name?: string;
}

export interface TelegramMessagePayload {
  message_id?: number;
  chat: {
    id: number | string;
    type?: string;
  };
  from?: TelegramUserPayload;
  text?: string;
  new_chat_members?: TelegramUserPayload[];
  new_chat_participant?: TelegramUserPayload;
  successful_payment?: {
    currency?: string;
    total_amount?: number;
    invoice_payload?: string;
    telegram_payment_charge_id?: string;
  };
}

export interface TelegramPreCheckoutQueryPayload {
  id: string;
  currency?: string;
  total_amount?: number;
  invoice_payload?: string;
  from?: TelegramUserPayload;
}

export interface BotCommandContext {
  db: Db;
  cleanUsername: string;
  frontendUrl: string;
  botToken?: string;
  apiBaseUrl?: string;
  botUserId?: number;
}

export async function handlePreCheckoutQuery(
  query: TelegramPreCheckoutQueryPayload,
  ctx: Pick<BotCommandContext, 'botToken' | 'apiBaseUrl'>,
): Promise<{ handled: true; action: 'pre_checkout_query' }> {
  const valid = isValidProStarsPayment(
    query.currency,
    query.total_amount,
    query.invoice_payload,
    query.from?.id,
  );

  await answerPreCheckoutQuery(
    query.id,
    valid,
    valid ? undefined : 'Invalid currency, amount, or payment payload',
    ctx.botToken,
    ctx.apiBaseUrl,
  );

  return { handled: true, action: 'pre_checkout_query' };
}

export async function handleBotMessage(
  message: TelegramMessagePayload,
  ctx: BotCommandContext,
): Promise<{ handled: boolean; action: string }> {
  const { db, cleanUsername, frontendUrl, botToken, apiBaseUrl, botUserId } = ctx;

  const reply = (
    chatId: number | string,
    text: string,
    inlineKeyboard: InlineKeyboardButton[][],
    disableNotification = false,
  ) =>
    sendTelegramMessage({
      chatId,
      text,
      parseMode: 'HTML',
      inlineKeyboard,
      disableNotification,
      botToken,
      apiBaseUrl,
    });

  const newMembers =
    message.new_chat_members ||
    (message.new_chat_participant ? [message.new_chat_participant] : []);

  if (Array.isArray(newMembers) && newMembers.length > 0 && message.chat?.id !== undefined) {
    const isBotAdded = newMembers.some(
      (m) =>
        m?.is_bot &&
        (m?.username?.toLowerCase() === cleanUsername.toLowerCase() ||
          (botUserId && m?.id === botUserId)),
    );
    if (isBotAdded) {
      const guide = buildGroupGuideMessage(cleanUsername, 'added');
      await reply(Number(message.chat.id), guide.text, guide.inlineKeyboard);
      return { handled: true, action: 'bot_added_to_group' };
    }
  }

  if (message.successful_payment) {
    const payment = message.successful_payment;
    const userId = Number(message.from?.id);
    const chargeId = payment.telegram_payment_charge_id;
    const isValid = isValidProStarsPayment(
      payment.currency,
      payment.total_amount,
      payment.invoice_payload,
      userId,
    );

    if (isValid && chargeId && userId) {
      await processSuccessfulPayment(userId, chargeId, db, {
        amount: payment.total_amount,
        currency: payment.currency,
        payload: payment.invoice_payload,
      });

      await reply(
        userId,
        `⭐ <b>Payment Confirmed!</b>\n\nThank you for subscribing to <b>Flagora Pro</b>!\n\n✨ <b>Your Perks Are Now Active:</b>\n• Verified Pro checkmark badge\n• Ad-free streak saver protection\n• Exclusive Pro player flair\n\nEnjoy the game! 🚩`,
        [[{ text: '🎮 Launch Flagora Pro', web_app: { url: frontendUrl } }]],
      );
    }

    return { handled: true, action: 'successful_payment' };
  }

  if (!message.text || typeof message.text !== 'string') {
    return { handled: false, action: 'unhandled_update_type' };
  }

  const chatId = Number(message.chat.id);
  const chatType = message.chat?.type;
  const isGroup = chatType === 'group' || chatType === 'supergroup';
  const text = message.text.trim();
  const parts = text.split(/\s+/);
  const command = (parts[0] || '').split('@')[0].toLowerCase();
  const startParam = parts[1];
  const lowerText = text.toLowerCase();
  const isBotMentioned = lowerText.includes(`@${cleanUsername}`.toLowerCase());

  if (isGroup && isBotMentioned) {
    if (lowerText.includes('battle')) {
      const numberMatch = text.match(/\b([2-9]|1[0-5])\b/);
      const customLimit = numberMatch ? parseInt(numberMatch[1], 10) : undefined;
      if (customLimit && customLimit >= 2 && customLimit <= 20) {
        const lobby = await createGroupLobby(
          {
            chatId,
            hostUserId: Number(message.from?.id ?? 0),
            hostDisplayName: message.from?.first_name || message.from?.username || 'Host',
            hostPhotoUrl: null,
            maxPlayers: customLimit,
          },
          db,
        );
        const lobbyMsg = formatGroupLobbyMessage(lobby);
        await reply(chatId, lobbyMsg.text, lobbyMsg.inlineKeyboard);
        return { handled: true, action: 'mention_battle_created' };
      }

      const preset = buildGroupPresetPickerMessage();
      await reply(chatId, preset.text, preset.inlineKeyboard);
      return { handled: true, action: 'mention_battle_preset_picker' };
    }

    const guide = buildGroupGuideMessage(cleanUsername, 'guide');
    await reply(chatId, guide.text, guide.inlineKeyboard, true);
    return { handled: true, action: 'mention_group_guide' };
  }

  if (command === '/start') {
    if (isGroup) {
      const guide = buildGroupGuideMessage(cleanUsername, 'guide');
      await reply(chatId, guide.text, guide.inlineKeyboard, true);
      return { handled: true, action: 'command_start_group' };
    }

    if (startParam && startParam.startsWith('ref_')) {
      const refUserId = Number(startParam.replace(/^ref_/, ''));
      if (refUserId && refUserId !== chatId) {
        try {
          await registerReferralSignup(refUserId, chatId, db);
        } catch (refErr) {
          const msg = refErr instanceof Error ? refErr.message : String(refErr);
          process.stderr.write(`Warning: Failed to register referral signup: ${msg}\n`);
        }
      }
    }

    const webAppUrl = startParam
      ? `${frontendUrl}?startapp=${encodeURIComponent(startParam)}`
      : frontendUrl;

    await reply(chatId, buildWelcomeChatMessage(), buildMainMenuKeyboard(webAppUrl));
    return { handled: true, action: 'command_start' };
  }

  if (command === '/help') {
    const helpMsg = buildHelpChatMessage(cleanUsername, frontendUrl, isGroup);
    await reply(chatId, helpMsg.text, helpMsg.inlineKeyboard, isGroup);
    return { handled: true, action: isGroup ? 'command_help_group' : 'command_help' };
  }

  if (command === '/play') {
    if (isGroup) {
      await reply(
        chatId,
        `🎮 <b>Play Flagora!</b>\n\nTap below to launch the game:`,
        [
          [{ text: '⚔️ Start Group Battle', callback_data: 'gb_preset:5' }],
          [{ text: '🎮 Open Flagora Solo', url: `https://t.me/${cleanUsername}` }],
        ],
        true,
      );
      return { handled: true, action: 'command_play_group' };
    }

    const playMsg = buildPlayModesChatMessage(frontendUrl);
    await reply(chatId, playMsg.text, playMsg.inlineKeyboard);
    return { handled: true, action: 'command_play' };
  }

  if (command === '/stats') {
    const statsMsg = await buildStatsChatMessage(chatId, frontendUrl, db);
    await reply(chatId, statsMsg.text, statsMsg.inlineKeyboard);
    return { handled: true, action: 'command_stats' };
  }

  if (command === '/leaderboard') {
    const lbMsg = await buildLeaderboardChatMessage(cleanUsername, frontendUrl, db, isGroup);
    await reply(chatId, lbMsg.text, lbMsg.inlineKeyboard, isGroup);
    return { handled: true, action: 'command_leaderboard' };
  }

  if (command === '/invite') {
    const inviteMsg = buildInviteChatMessage(chatId, cleanUsername);
    await reply(chatId, inviteMsg.text, inviteMsg.inlineKeyboard);
    return { handled: true, action: 'command_invite' };
  }

  if (command === '/battle') {
    if (!isGroup) {
      await reply(
        chatId,
        `⚔️ <b>Flagora Group Battles!</b> 🚩\n\nTo play live multiplayer battles with friends:\n1. Add @${cleanUsername} to your Telegram group\n2. Type <code>/battle</code> in the group\n3. Choose your battle limit & duel in real time!\n\nOr launch a 1v1 battle below:`,
        [
          [{ text: '🚀 Play 1v1 Battle', web_app: { url: frontendUrl } }],
          [{ text: '« Main Menu', callback_data: 'menu_main' }],
        ],
      );
      return { handled: true, action: 'command_battle_private' };
    }

    const parsedLimit = parseInt(parts[1] || '', 10);
    if (!isNaN(parsedLimit) && parsedLimit >= 2 && parsedLimit <= 20) {
      const lobby = await createGroupLobby(
        {
          chatId,
          hostUserId: Number(message.from?.id ?? 0),
          hostDisplayName: message.from?.first_name || message.from?.username || 'Host',
          hostPhotoUrl: null,
          maxPlayers: parsedLimit,
        },
        db,
      );
      const lobbyMsg = formatGroupLobbyMessage(lobby, cleanUsername);
      const sent = await sendTelegramMessageWithId({
        chatId,
        text: lobbyMsg.text,
        parseMode: 'HTML',
        inlineKeyboard: lobbyMsg.inlineKeyboard,
        disableNotification: true,
        botToken,
        apiBaseUrl,
      });
      if (sent.ok && sent.messageId) {
        await db
          .collection<BattleSession>('battles')
          .updateOne({ battleId: lobby.battleId }, { $set: { messageId: sent.messageId } });
      }
      return { handled: true, action: 'command_battle_group_created' };
    }

    const preset = buildGroupPresetPickerMessage();
    await reply(chatId, preset.text, preset.inlineKeyboard, true);
    return { handled: true, action: 'command_battle_preset_picker' };
  }

  return { handled: false, action: 'unknown_command' };
}
