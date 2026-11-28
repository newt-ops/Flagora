import { buildShareMessage } from '../modules/share/shareService.js';
import { answerInlineQuery } from './botApiClient.js';

export interface TelegramInlineQueryPayload {
  id?: string;
  query?: string;
  from?: {
    id?: number | string;
  };
}

export async function handleMiniAppInlineShareQuery(
  inlineQuery: TelegramInlineQueryPayload,
  options: {
    cleanUsername: string;
    botToken?: string;
    apiBaseUrl?: string;
  },
): Promise<{ handled: true; action: 'inline_query' }> {
  const queryId = inlineQuery.id;
  if (!queryId) {
    return { handled: true, action: 'inline_query' };
  }

  const rawQuery = (inlineQuery.query || '').trim();
  const userId = inlineQuery.from?.id ?? 'share';

  let sharePayload = buildShareMessage(
    {
      kind: 'referral',
      targetId: String(userId),
    },
    options.cleanUsername,
  );

  if (rawQuery.startsWith('gb_')) {
    sharePayload = buildShareMessage(
      {
        kind: 'group_battle',
        targetId: rawQuery.slice('gb_'.length),
      },
      options.cleanUsername,
    );
  } else if (rawQuery.startsWith('battle_')) {
    sharePayload = buildShareMessage(
      {
        kind: 'battle',
        targetId: rawQuery.slice('battle_'.length),
      },
      options.cleanUsername,
    );
  } else if (rawQuery.startsWith('ch_')) {
    sharePayload = buildShareMessage(
      {
        kind: 'challenge',
        targetId: rawQuery,
      },
      options.cleanUsername,
    );
  } else if (rawQuery.startsWith('ref_')) {
    sharePayload = buildShareMessage(
      {
        kind: 'referral',
        targetId: rawQuery.slice('ref_'.length),
      },
      options.cleanUsername,
    );
  }

  await answerInlineQuery(
    {
      inline_query_id: queryId,
      cache_time: 10,
      is_personal: true,
      results: [
        {
          type: 'article',
          id: rawQuery || `flagora_${userId}`,
          title: sharePayload.title,
          description: sharePayload.description,
          input_message_content: {
            message_text: sharePayload.htmlText,
            parse_mode: 'HTML',
            link_preview_options: { is_disabled: true },
          },
          reply_markup: {
            inline_keyboard: [[{ text: sharePayload.buttonText, url: sharePayload.deepLink }]],
          },
        },
      ],
    },
    options.botToken,
    options.apiBaseUrl,
  );

  return { handled: true, action: 'inline_query' };
}
