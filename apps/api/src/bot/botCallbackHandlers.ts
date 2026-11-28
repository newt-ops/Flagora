import type { Db } from 'mongodb';
import type { Redis as RedisClient } from 'ioredis';
import type { BattleSession } from '@flagora/core';
import type { TypedSocketServer } from '../realtime/socketTypes.js';
import {
  answerCallbackQuery,
  deleteTelegramMessage,
  editTelegramMessage,
  type InlineKeyboardButton,
} from './botApiClient.js';
import {
  buildHelpChatMessage,
  buildInviteChatMessage,
  buildLeaderboardChatMessage,
  buildMainMenuKeyboard,
  buildPlayModesChatMessage,
  buildStatsChatMessage,
  buildWelcomeChatMessage,
  formatGroupLobbyMessage,
} from './botMessages.js';
import {
  cancelGroupLobby,
  createGroupLobby,
  joinGroupLobby,
  leaveGroupLobby,
  startGroupBattle,
} from '../modules/battle/groupBattleService.js';
import {
  BattleAlreadyJoinedError,
  BattleAlreadyStartedError,
  LobbyFullError,
} from '../modules/battle/battleTypes.js';

export interface BotCallbackContext {
  db: Db;
  cleanUsername: string;
  frontendUrl: string;
  botToken?: string;
  apiBaseUrl?: string;
  io?: TypedSocketServer;
  redis?: RedisClient;
}

export interface TelegramCallbackQueryPayload {
  id?: string;
  data?: string;
  from?: {
    id?: number | string;
    username?: string;
    first_name?: string;
  };
  message?: {
    message_id?: number;
    chat?: {
      id?: number | string;
    };
  };
}

export async function handleBotCallbackQuery(
  callbackQuery: TelegramCallbackQueryPayload,
  ctx: BotCallbackContext,
): Promise<{ handled: boolean; action: string }> {
  const { db, cleanUsername, frontendUrl, botToken, apiBaseUrl, io, redis } = ctx;
  const data = callbackQuery.data;
  const msg = callbackQuery.message;
  const fromUser = callbackQuery.from;
  const chatId = msg?.chat?.id;
  const messageId = msg?.message_id;

  let queryAnswered = false;
  const replyQuery = async (text?: string, showAlert?: boolean) => {
    if (!queryAnswered && callbackQuery.id) {
      queryAnswered = true;
      await answerCallbackQuery(callbackQuery.id, text, showAlert, botToken, apiBaseUrl);
    }
  };

  if (!chatId || !messageId) {
    await replyQuery();
    return { handled: true, action: 'callback_query_missing_chat' };
  }

  const editReply = async (text: string, inlineKeyboard: InlineKeyboardButton[][]) => {
    await editTelegramMessage({
      chatId,
      messageId,
      text,
      parseMode: 'HTML',
      inlineKeyboard,
      botToken,
      apiBaseUrl,
    });
  };

  if (data === 'menu_main') {
    await editReply(buildWelcomeChatMessage(), buildMainMenuKeyboard(frontendUrl));
    await replyQuery();
  } else if (data === 'menu_play') {
    const playMsg = buildPlayModesChatMessage(frontendUrl);
    await editReply(playMsg.text, playMsg.inlineKeyboard);
    await replyQuery();
  } else if (data === 'menu_stats') {
    const statsMsg = await buildStatsChatMessage(
      fromUser?.id ? Number(fromUser.id) : undefined,
      frontendUrl,
      db,
    );
    await editReply(statsMsg.text, statsMsg.inlineKeyboard);
    await replyQuery();
  } else if (data === 'menu_leaderboard') {
    const lbMsg = await buildLeaderboardChatMessage(cleanUsername, frontendUrl, db, false);
    await editReply(lbMsg.text, lbMsg.inlineKeyboard);
    await replyQuery();
  } else if (data === 'menu_invite') {
    const inviteMsg = buildInviteChatMessage(fromUser?.id ?? chatId, cleanUsername);
    await editReply(inviteMsg.text, inviteMsg.inlineKeyboard);
    await replyQuery();
  } else if (data === 'menu_help') {
    const helpMsg = buildHelpChatMessage(cleanUsername, frontendUrl, false);
    await editReply(helpMsg.text, helpMsg.inlineKeyboard);
    await replyQuery();
  } else if (data && typeof data === 'string' && data.startsWith('gb_preset:')) {
    const limit = parseInt(data.split(':')[1] || '', 10) || 5;
    const hostUserId = Number(fromUser?.id ?? 0);
    const hostName = fromUser?.first_name || fromUser?.username || 'Host';

    if (hostUserId) {
      const lobby = await createGroupLobby(
        {
          chatId: Number(chatId),
          messageId: Number(messageId),
          hostUserId,
          hostDisplayName: hostName,
          hostPhotoUrl: null,
          maxPlayers: limit,
        },
        db,
      );
      const { text, inlineKeyboard } = formatGroupLobbyMessage(lobby, cleanUsername);
      await editReply(text, inlineKeyboard);
      await replyQuery('Battle lobby created!');
    }
  } else if (data && typeof data === 'string' && data.startsWith('gb_join:')) {
    const battleId = data.replace('gb_join:', '');
    const userId = Number(fromUser?.id ?? 0);
    const userName = fromUser?.first_name || fromUser?.username || 'Player';

    if (userId) {
      try {
        const updated = await joinGroupLobby(
          {
            battleId,
            userId,
            telegramUserId: userId,
            displayName: userName,
            photoUrl: null,
          },
          db,
          io,
        );
        const { text, inlineKeyboard } = formatGroupLobbyMessage(updated, cleanUsername);
        await editReply(text, inlineKeyboard);
        await replyQuery('✅ You joined the battle!', false);
      } catch (err: unknown) {
        let alertMsg = '⚠️ Could not join battle';
        if (err instanceof LobbyFullError) {
          alertMsg = '⚠️ Sorry, this battle lobby is full!';
        } else if (err instanceof BattleAlreadyJoinedError) {
          alertMsg = 'ℹ️ You are already in this battle!';
        } else if (err instanceof BattleAlreadyStartedError) {
          alertMsg = '⚠️ Battle has already started!';
        }
        await replyQuery(alertMsg, true);
      }
    }
  } else if (data && typeof data === 'string' && data.startsWith('gb_leave:')) {
    const battleId = data.replace('gb_leave:', '');
    const userId = Number(fromUser?.id ?? 0);

    if (userId) {
      try {
        const updated = await leaveGroupLobby(battleId, userId, db, io);
        if (updated && updated.status !== 'expired') {
          const { text, inlineKeyboard } = formatGroupLobbyMessage(updated, cleanUsername);
          await editReply(text, inlineKeyboard);
        } else {
          await editReply(
            '❌ <b>Battle lobby canceled because the host left.</b>\nType /battle to start a new one.',
            [],
          );
        }
        await replyQuery('You left the battle lobby.', false);
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : 'Could not leave lobby';
        await replyQuery(`⚠️ ${errorMsg}`, true);
      }
    }
  } else if (data && typeof data === 'string' && data.startsWith('gb_start:')) {
    const battleId = data.replace('gb_start:', '');
    const userId = Number(fromUser?.id ?? 0);

    if (userId) {
      const battle = await db.collection<BattleSession>('battles').findOne({ battleId });
      if (!battle) {
        await replyQuery('⚠️ Battle not found or expired', true);
      } else if (battle.hostUserId !== userId) {
        await replyQuery('⚠️ Only the host can launch the battle!', true);
      } else if ((battle.participants?.length ?? 0) < 2) {
        await replyQuery(
          '⚠️ At least 2 players are needed to start! Ask group members to tap "🚩 Join".',
          true,
        );
      } else {
        try {
          await startGroupBattle(battleId, userId, db, redis, io);
          await editReply(
            `⚔️ <b>BATTLE LAUNCHED!</b> 🚀\n\nAll joined players, enter the battle arena now!\n⏱️ <b>Time Limit:</b> 60 seconds\n\n<i>Tap below to enter:</i>`,
            [
              [
                {
                  text: '🎮 ENTER BATTLE NOW 🚩',
                  url: `https://t.me/${cleanUsername}?startapp=battle_${battleId}`,
                },
              ],
            ],
          );
          await replyQuery('🚀 Battle launched!', false);
        } catch (err: unknown) {
          const errorMsg = err instanceof Error ? err.message : 'Could not launch battle';
          await replyQuery(`⚠️ ${errorMsg}`, true);
        }
      }
    }
  } else if (data && typeof data === 'string' && data.startsWith('gb_cancel:')) {
    const battleId = data.replace('gb_cancel:', '');
    const userId = Number(fromUser?.id ?? 0);

    if (userId) {
      const battle = await db.collection<BattleSession>('battles').findOne({ battleId });
      if (!battle) {
        await replyQuery('⚠️ Battle not found or already closed', true);
      } else if (battle.hostUserId !== userId && (battle.participants?.length ?? 0) > 1) {
        await replyQuery('⚠️ Only the host can cancel this battle lobby!', true);
      } else {
        await cancelGroupLobby(battleId, battle.hostUserId ?? userId, db, io);
        await deleteTelegramMessage({ chatId, messageId, botToken, apiBaseUrl });
        await replyQuery('Lobby canceled.', false);
      }
    }
  }

  if (!queryAnswered) {
    await replyQuery();
  }

  return { handled: true, action: `callback_query_${data}` };
}
