import type { Db } from 'mongodb';
import { getDisplayName, type BattleSession, type PlayerProfile } from '@flagora/core';
import type { InlineKeyboardButton } from './botApiClient.js';

export function buildMainMenuKeyboard(frontendUrl: string): InlineKeyboardButton[][] {
  return [
    [{ text: '🚀 Launch Flagora', web_app: { url: frontendUrl } }],
    [
      { text: '🎮 Game Modes', callback_data: 'menu_play' },
      { text: '📊 My Stats', callback_data: 'menu_stats' },
    ],
    [
      { text: '🏆 Leaderboard', callback_data: 'menu_leaderboard' },
      { text: '🎁 Invite (+100 🪙)', callback_data: 'menu_invite' },
    ],
    [{ text: '❓ How to Play', callback_data: 'menu_help' }],
  ];
}

export function buildWelcomeChatMessage(): string {
  return `🌍 <b>Welcome to Flagora!</b> 🚩\n\nTest your geography knowledge across 194 flags! Guess countries, beat streaks, and battle live opponents.\n\nChoose an option below:`;
}

export function buildPlayModesChatMessage(frontendUrl: string): {
  text: string;
  inlineKeyboard: InlineKeyboardButton[][];
} {
  return {
    text: `🎮 <b>Flagora Game Modes:</b>\n\n• <b>Solo Run:</b> 10 flags, 60s timer, combo multipliers\n• <b>Daily Challenge:</b> Same flag set for all players daily\n• <b>Live Battle:</b> Real-time 1v1 flag duel with live score syncing\n• <b>Custom Mode:</b> Pick your continent, flag count & custom time!\n\nTap below to play:`,
    inlineKeyboard: [
      [{ text: '🚀 Play Now', web_app: { url: frontendUrl } }],
      [{ text: '« Back to Menu', callback_data: 'menu_main' }],
    ],
  };
}

export async function buildStatsChatMessage(
  userId: number | undefined,
  frontendUrl: string,
  db: Db,
): Promise<{
  text: string;
  inlineKeyboard: InlineKeyboardButton[][];
}> {
  const profile = userId
    ? await db.collection<PlayerProfile>('profiles').findOne({ telegramUserId: Number(userId) })
    : null;

  const text = profile
    ? `📊 <b>Your Flagora Stats:</b>\n\n👤 <b>Name:</b> ${getDisplayName(profile)}\n⭐ <b>Level:</b> ${profile.level}\n✨ <b>XP:</b> ${profile.xp}\n🪙 <b>Pins:</b> ${profile.pins}\n🔥 <b>Current Streak:</b> ${profile.currentStreak} days\n🏆 <b>Best Score:</b> ${profile.bestScore}\n🎮 <b>Games Played:</b> ${profile.gamesPlayed}\n👥 <b>Friends Invited:</b> ${profile.referralCount ?? 0}`
    : `📊 <b>Your Flagora Stats:</b>\n\nYou haven't played yet! Tap Launch Flagora to start your journey.`;

  return {
    text,
    inlineKeyboard: [
      [{ text: '🚀 Open Flagora', web_app: { url: frontendUrl } }],
      [{ text: '« Back to Menu', callback_data: 'menu_main' }],
    ],
  };
}

export async function buildLeaderboardChatMessage(
  cleanUsername: string,
  frontendUrl: string,
  db: Db,
  isGroup = false,
): Promise<{
  text: string;
  inlineKeyboard: InlineKeyboardButton[][];
}> {
  const topPlayers = await db
    .collection<PlayerProfile>('profiles')
    .find()
    .sort({ bestScore: -1 })
    .limit(5)
    .toArray();

  let text = `🏆 <b>Flagora Top Players:</b>\n\n`;
  if (topPlayers.length === 0) {
    text += `No records yet. Be the first to reach the top!\n`;
  } else {
    topPlayers.forEach((p, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
      text += `${medal} <b>${getDisplayName(p)}</b> — ${p.bestScore} pts (Lvl ${p.level})\n`;
    });
  }
  text += `\nClimb the ranks in Daily Challenges and Solo Runs!`;

  const inlineKeyboard: InlineKeyboardButton[][] = isGroup
    ? [[{ text: '🎮 Open Flagora', url: `https://t.me/${cleanUsername}` }]]
    : [
        [
          {
            text: '🚀 View Full Leaderboard',
            web_app: { url: `${frontendUrl}#leaderboard` },
          },
        ],
        [{ text: '« Back to Menu', callback_data: 'menu_main' }],
      ];

  return { text, inlineKeyboard };
}

export function buildInviteChatMessage(
  userId: number | string,
  cleanUsername: string,
): {
  text: string;
  inlineKeyboard: InlineKeyboardButton[][];
} {
  const inviteLink = `https://t.me/${cleanUsername}?start=ref_${userId}`;
  const shareText = encodeURIComponent(
    'Join me on Flagora and test your flag knowledge in live battles! 🚩🌍',
  );
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(inviteLink)}&text=${shareText}`;
  const text = `🎁 <b>Invite Friends & Earn Rewards!</b>\n\nInvite your friends to Flagora and earn <b>+100 Pins</b> 🪙 for each friend who joins!\nYour friend also gets a <b>+50 Pin</b> welcome bonus.\n\n👉 <a href="${inviteLink}">Tap here to join Flagora</a>`;

  return {
    text,
    inlineKeyboard: [
      [{ text: '📤 Share to Telegram', url: shareUrl }],
      [{ text: '« Back to Menu', callback_data: 'menu_main' }],
    ],
  };
}

export function buildHelpChatMessage(
  cleanUsername: string,
  frontendUrl: string,
  isGroup = false,
): {
  text: string;
  inlineKeyboard: InlineKeyboardButton[][];
} {
  if (isGroup) {
    return {
      text: `❓ <b>How to Play in Groups:</b>\n\n1. Type <code>/battle</code> to open a new battle lobby.\n2. Group members tap <b>🚩 Join</b> to enter.\n3. The host taps <b>🚀 Launch Battle</b> when ready.\n4. Everyone races to answer 10 flags in 60s.\n5. Winners earn pin rewards & climb the victory podium! 🏆`,
      inlineKeyboard: [
        [{ text: '⚔️ Start Battle 🚩', callback_data: 'gb_preset:5' }],
        [{ text: '🎮 Open Flagora', url: `https://t.me/${cleanUsername}` }],
      ],
    };
  }

  return {
    text: `❓ <b>How to Play Flagora:</b>\n\n1. <b>Identify the Flag:</b> Look at the country flag shown.\n2. <b>Select Country:</b> Pick the correct name among 4 options.\n3. <b>Build Combos:</b> Fast consecutive correct answers earn multiplier points!\n4. <b>Live Battles:</b> 1v1 real-time flag duel against friends or random opponents.\n\nHave fun and explore the world! 🚩`,
    inlineKeyboard: [
      [{ text: '🚀 Start Playing', web_app: { url: frontendUrl } }],
      [{ text: '« Back to Menu', callback_data: 'menu_main' }],
    ],
  };
}

export function buildGroupGuideMessage(
  cleanUsername: string,
  variant: 'added' | 'guide' = 'guide',
): {
  text: string;
  inlineKeyboard: InlineKeyboardButton[][];
} {
  const text =
    variant === 'added'
      ? `👋 <b>Hello everyone! I'm Flagora!</b> 🚩\n\nI host real-time multiplayer flag trivia battles right here in your group!\n\n⚔️ <b>Group Commands:</b>\n• <code>/battle</code> — Start a multiplayer flag battle\n• <code>/battle 5</code> — Custom player limit (e.g. 2, 5, 10)\n• <code>/help</code> — How to play\n• <code>/play</code> — Launch Flagora Mini App\n\nOr mention me anytime: @${cleanUsername} battle! 🏆`
      : `👋 <b>Flagora Group Battle Bot</b> 🚩\n\nChallenge your friends in real-time flag trivia duels!\n\n⚔️ <b>Group Commands:</b>\n• <code>/battle</code> — Start a multiplayer battle\n• <code>/battle 5</code> — Set custom player limit (e.g. 2, 5, 10)\n• <code>/help</code> — How to play\n• <code>/play</code> — Open Flagora Mini App\n\n<i>Tap below to create a match:</i>`;

  return {
    text,
    inlineKeyboard: [
      [{ text: '⚔️ Start Group Battle 🚩', callback_data: 'gb_preset:5' }],
      [{ text: '🎮 Open Flagora', url: `https://t.me/${cleanUsername}` }],
    ],
  };
}

export function buildGroupPresetPickerMessage(): {
  text: string;
  inlineKeyboard: InlineKeyboardButton[][];
} {
  return {
    text: `⚔️ <b>Flagora Group Battle</b> 🚩\n\nChoose player capacity for this battle:`,
    inlineKeyboard: [
      [
        { text: '👥 2 Players (Duel)', callback_data: 'gb_preset:2' },
        { text: '⚔️ 5 Players (Squad)', callback_data: 'gb_preset:5' },
      ],
      [
        { text: '🏆 10 Players (Party)', callback_data: 'gb_preset:10' },
        { text: '🎲 15 Players (Large)', callback_data: 'gb_preset:15' },
      ],
    ],
  };
}

export function formatGroupLobbyMessage(
  battle: BattleSession,
  botUsername?: string,
): {
  text: string;
  inlineKeyboard: InlineKeyboardButton[][];
} {
  const participants = battle.participants ?? [];
  const maxPlayers = battle.maxPlayers ?? 5;
  const isFull = participants.length >= maxPlayers;
  const host = participants.find((p) => p.userId === battle.hostUserId) || participants[0];
  const hostName = host?.displayName ?? 'Host';
  const cleanUsername = (botUsername || process.env.TELEGRAM_BOT_USERNAME || 'flagora_bot').replace(
    /^@/,
    '',
  );
  const miniAppUrl = `https://t.me/${cleanUsername}?startapp=battle_${battle.battleId}`;

  const rosterList = participants
    .map((p) => (p.userId === battle.hostUserId ? `${p.displayName} 👑` : p.displayName))
    .join(', ');

  let text = `⚔️ <b>FLAGORA BATTLE LOBBY</b> 🚩\n\n`;
  text += `👑 <b>Host:</b> ${hostName} • 👥 <b>Players:</b> ${participants.length}/${maxPlayers} ${isFull ? '<i>(FULL)</i>' : ''}\n`;
  text += `🎯 <b>Roster:</b> ${rosterList}\n\n`;
  text += `<i>${isFull ? 'Lobby is full! Host can launch anytime.' : 'Tap below to enter the lobby in Flagora:'}</i>`;

  const inlineKeyboard: InlineKeyboardButton[][] = [
    [
      {
        text: `🎮 Enter Lobby (${participants.length}/${maxPlayers}) 🚩`,
        url: miniAppUrl,
      },
    ],
  ];

  return { text, inlineKeyboard };
}

export function isValidProStarsPayment(
  currency?: string,
  totalAmount?: number,
  payload?: string,
  userId?: number | string,
): boolean {
  const isStars = currency === 'XTR';
  const hasValidAmount =
    totalAmount === undefined || (typeof totalAmount === 'number' && totalAmount > 0);
  const parts = typeof payload === 'string' ? payload.split('_') : [];
  const isProPayload =
    typeof payload === 'string' &&
    payload.startsWith('pro_sub_') &&
    (parts.length < 3 || isNaN(Number(parts[2])) || Number(parts[2]) === Number(userId));

  return isStars && hasValidAmount && isProPayload;
}
