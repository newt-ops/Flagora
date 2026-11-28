import {
  CONTINENT_LABELS,
  getBattleDeepLink,
  getChallengeDeepLink,
  type Continent,
} from '@flagora/core';

export type PreparedShareKind =
  'battle' | 'group_battle' | 'battle_result' | 'challenge' | 'referral';

export interface PrepareSharePayload {
  kind: PreparedShareKind;
  targetId: string;
  continent?: Continent;
  flagCount?: number;
  durationSeconds?: number;
  maxPlayers?: number;
  score?: number;
  summaryText?: string;
}

export interface BuiltShareMessage {
  deepLink: string;
  title: string;
  description: string;
  htmlText: string;
  buttonText: string;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function buildShareMessage(
  payload: PrepareSharePayload,
  botUsername: string = process.env.TELEGRAM_BOT_USERNAME || 'flagora_bot',
): BuiltShareMessage {
  const cleanBot = botUsername.replace(/^@/, '');
  const continentLabel = payload.continent
    ? (CONTINENT_LABELS[payload.continent] ?? payload.continent)
    : 'All World';
  const flagsLabel = payload.flagCount ? `${payload.flagCount} Flags` : '10 Flags';
  const timerLabel = payload.durationSeconds ? `${payload.durationSeconds}s` : '60s';

  switch (payload.kind) {
    case 'group_battle': {
      const deepLink = getBattleDeepLink(payload.targetId, cleanBot);
      const slotsLabel = payload.maxPlayers ? `${payload.maxPlayers} Players` : 'Group Arena';
      return {
        deepLink,
        title: 'Flagora Group Battle Invite',
        description: `${continentLabel} • ${flagsLabel} • ${timerLabel}`,
        htmlText: `⚔️ <b>Flagora Group Battle Invite</b>\n🌍 ${escapeHtml(continentLabel)} • 🚩 ${escapeHtml(flagsLabel)} • ⏱ ${escapeHtml(timerLabel)} • 👥 ${escapeHtml(slotsLabel)}\n\n👉 <a href="${deepLink}">Tap here to enter the battle lobby</a>`,
        buttonText: '🎮 Join Group Battle',
      };
    }
    case 'battle_result': {
      const deepLink = getBattleDeepLink(payload.targetId, cleanBot);
      const summary = payload.summaryText
        ? escapeHtml(payload.summaryText)
        : 'Flagora Live Battle finished!';
      return {
        deepLink,
        title: 'Flagora Battle Result',
        description: summary,
        htmlText: `🏆 <b>Flagora Match Summary</b>\n${summary}\n\n👉 <a href="${deepLink}">Tap here to view match &amp; play</a>`,
        buttonText: '⚔️ Open Flagora',
      };
    }
    case 'challenge': {
      const deepLink = getChallengeDeepLink(payload.targetId, cleanBot);
      const scoreText = (payload.score ?? 0).toLocaleString();
      return {
        deepLink,
        title: 'Flagora Score Challenge',
        description: `Beat ${scoreText} points in Flagora`,
        htmlText: `🔥 <b>Beat my score: ${scoreText} pts in Flagora!</b>\nThink you know world flags better? Try the exact same set of flags.\n\n👉 <a href="${deepLink}">Tap here to accept challenge</a>`,
        buttonText: '🎯 Accept Challenge',
      };
    }
    case 'referral': {
      const deepLink = `https://t.me/${cleanBot}?start=${encodeURIComponent(`ref_${payload.targetId}`)}`;
      return {
        deepLink,
        title: 'Join Flagora & Claim +50 Pins',
        description: 'Play live flag battles on Telegram',
        htmlText: `🎁 <b>Join me on Flagora!</b>\nTest your flag knowledge in live duels and start with a <b>+50 Pin</b> welcome bonus.\n\n👉 <a href="${deepLink}">Tap here to start playing</a>`,
        buttonText: '🚀 Play Flagora (+50 Pins)',
      };
    }
    case 'battle':
    default: {
      const deepLink = getBattleDeepLink(payload.targetId, cleanBot);
      return {
        deepLink,
        title: 'Live 1v1 Battle Invite',
        description: `${continentLabel} • ${flagsLabel} • ${timerLabel}`,
        htmlText: `⚡ <b>Flagora Live 1v1 Duel!</b>\n🌍 ${escapeHtml(continentLabel)} • 🚩 ${escapeHtml(flagsLabel)} • ⏱ ${escapeHtml(timerLabel)}\n\n👉 <a href="${deepLink}">Tap here to join the live battle</a>`,
        buttonText: '⚔️ Accept 1v1 Battle',
      };
    }
  }
}

export async function saveTelegramPreparedShareMessage(
  telegramUserId: number,
  payload: PrepareSharePayload,
  overrides?: { botToken?: string; apiBaseUrl?: string; botUsername?: string },
): Promise<{ preparedMessageId: string; deepLink: string } | null> {
  const token = overrides?.botToken ?? process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return null;
  }

  const base =
    overrides?.apiBaseUrl ?? process.env.TELEGRAM_API_BASE_URL ?? 'https://api.telegram.org';
  const built = buildShareMessage(payload, overrides?.botUsername);

  const body = {
    user_id: telegramUserId,
    result: {
      type: 'article',
      id: `${payload.kind}_${payload.targetId}`.slice(0, 64),
      title: built.title,
      description: built.description,
      input_message_content: {
        message_text: built.htmlText,
        parse_mode: 'HTML',
        link_preview_options: {
          is_disabled: true,
        },
      },
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: built.buttonText,
              url: built.deepLink,
            },
          ],
        ],
      },
    },
    allow_user_chats: true,
    allow_bot_chats: true,
    allow_group_chats: true,
    allow_channel_chats: true,
  };

  try {
    const res = await fetch(`${base}/bot${token}/savePreparedInlineMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as { ok?: boolean; result?: { id?: string } };
    if (data?.ok && data.result?.id) {
      return {
        preparedMessageId: data.result.id,
        deepLink: built.deepLink,
      };
    }
    return null;
  } catch {
    return null;
  }
}
