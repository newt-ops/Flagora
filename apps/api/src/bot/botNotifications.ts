import type { Db } from 'mongodb';
import {
  getDisplayName,
  getChallengeDeepLink,
  getBattleDeepLink,
  type Challenge,
  type PlayerProfile,
  type BattleSession,
} from '@flagora/core';
import { enqueueTelegramNotification } from '../jobs/notificationQueue.js';
import { resolveBotUsername, type TelegramServiceOverrides } from './botApiClient.js';

async function resolvePlayerPairNames(
  challengerUserId: number,
  opponentUserId: number,
  db: Db,
): Promise<{ challengerName: string; opponentName: string }> {
  const profiles = db.collection<PlayerProfile>('profiles');
  const [challengerProfile, opponentProfile] = await Promise.all([
    profiles.findOne({ telegramUserId: challengerUserId }),
    profiles.findOne({ telegramUserId: opponentUserId }),
  ]);

  return {
    challengerName: challengerProfile
      ? getDisplayName(challengerProfile)
      : `Player ${challengerUserId}`,
    opponentName: opponentProfile ? getDisplayName(opponentProfile) : `Player ${opponentUserId}`,
  };
}

export async function notifyChallengeCompletion(
  challengeId: string,
  db: Db,
  overrides?: TelegramServiceOverrides,
): Promise<void> {
  try {
    const challenge = await db.collection<Challenge>('challenges').findOne({ challengeId });
    if (!challenge || challenge.status !== 'completed' || !challenge.opponentUserId) {
      return;
    }

    const { challengerName, opponentName } = await resolvePlayerPairNames(
      challenge.challengerUserId,
      challenge.opponentUserId,
      db,
    );

    const challengerScore = challenge.challengerScore ?? 0;
    const opponentScore = challenge.opponentScore ?? 0;
    const winner = challenge.winner ?? 'tie';
    const deepLink = getChallengeDeepLink(
      challenge.challengeId,
      resolveBotUsername(overrides?.botUsername),
    );

    let challengerText = '';
    let opponentText = '';

    if (winner === 'challenger') {
      challengerText = `You won the challenge against ${opponentName}! Your score: ${challengerScore} vs ${opponentScore}.\n\n<a href="${deepLink}">View Result</a>`;
      opponentText = `${challengerName} won the challenge! Your score: ${opponentScore} vs ${challengerScore}.\n\n<a href="${deepLink}">View Result</a>`;
    } else if (winner === 'opponent') {
      challengerText = `${opponentName} beat your score in the challenge! Your score: ${challengerScore} vs ${opponentScore}.\n\n<a href="${deepLink}">View Result</a>`;
      opponentText = `You won the challenge against ${challengerName}! Your score: ${opponentScore} vs ${challengerScore}.\n\n<a href="${deepLink}">View Result</a>`;
    } else {
      challengerText = `Your challenge against ${opponentName} ended in a tie! Both scored ${challengerScore} points.\n\n<a href="${deepLink}">View Result</a>`;
      opponentText = `Your challenge against ${challengerName} ended in a tie! Both scored ${opponentScore} points.\n\n<a href="${deepLink}">View Result</a>`;
    }

    await Promise.all([
      enqueueTelegramNotification({
        chatId: challenge.challengerUserId,
        text: challengerText,
        parseMode: 'HTML',
        buttonText: 'View Result',
        buttonUrl: deepLink,
        botToken: overrides?.botToken,
        apiBaseUrl: overrides?.apiBaseUrl,
      }),
      enqueueTelegramNotification({
        chatId: challenge.opponentUserId,
        text: opponentText,
        parseMode: 'HTML',
        buttonText: 'View Result',
        buttonUrl: deepLink,
        botToken: overrides?.botToken,
        apiBaseUrl: overrides?.apiBaseUrl,
      }),
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Warning: Failed to complete challenge notifications: ${message}\n`);
  }
}

export async function notifyRematchInvitation(
  newChallengeId: string,
  targetUserId: number,
  requesterUserId: number,
  db: Db,
  overrides?: TelegramServiceOverrides,
): Promise<void> {
  try {
    const requesterProfile = await db
      .collection<PlayerProfile>('profiles')
      .findOne({ telegramUserId: requesterUserId });
    const requesterName = requesterProfile
      ? getDisplayName(requesterProfile)
      : `Player ${requesterUserId}`;

    const deepLink = getChallengeDeepLink(
      newChallengeId,
      resolveBotUsername(overrides?.botUsername),
    );
    const message = `${requesterName} has challenged you to a rematch! Tap below to play.\n\n<a href="${deepLink}">Accept Rematch</a>`;

    await enqueueTelegramNotification({
      chatId: targetUserId,
      text: message,
      parseMode: 'HTML',
      buttonText: 'Accept Rematch',
      buttonUrl: deepLink,
      botToken: overrides?.botToken,
      apiBaseUrl: overrides?.apiBaseUrl,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Warning: Failed to send rematch invitation: ${message}\n`);
  }
}

export async function notifyBattleCompletion(
  battleId: string,
  db: Db,
  overrides?: TelegramServiceOverrides,
): Promise<void> {
  try {
    const battle = await db.collection<BattleSession>('battles').findOne({ battleId });
    if (!battle || battle.status !== 'completed' || !battle.opponentUserId) {
      return;
    }

    const { challengerName, opponentName } = await resolvePlayerPairNames(
      battle.challengerUserId,
      battle.opponentUserId,
      db,
    );

    const challengerScore = battle.challengerScore ?? 0;
    const opponentScore = battle.opponentScore ?? 0;
    const winner = battle.winner ?? 'tie';
    const deepLink = getBattleDeepLink(battle.battleId, resolveBotUsername(overrides?.botUsername));

    let challengerText = '';
    let opponentText = '';

    if (winner === 'challenger') {
      challengerText = `🏆 <b>Live Battle Won!</b>\nYou defeated <b>${opponentName}</b>!\nScore: <b>${challengerScore}</b> vs <b>${opponentScore}</b>\n\n<a href="${deepLink}">View Match Details</a>`;
      opponentText = `⚔️ <b>Live Battle Finished</b>\n<b>${challengerName}</b> won the match.\nScore: <b>${challengerScore}</b> vs <b>${opponentScore}</b>\n\n<a href="${deepLink}">View Match Details</a>`;
    } else if (winner === 'opponent') {
      challengerText = `⚔️ <b>Live Battle Finished</b>\n<b>${opponentName}</b> won the match.\nScore: <b>${opponentScore}</b> vs <b>${challengerScore}</b>\n\n<a href="${deepLink}">View Match Details</a>`;
      opponentText = `🏆 <b>Live Battle Won!</b>\nYou defeated <b>${challengerName}</b>!\nScore: <b>${opponentScore}</b> vs <b>${challengerScore}</b>\n\n<a href="${deepLink}">View Match Details</a>`;
    } else {
      challengerText = `🤝 <b>Live Battle Tied!</b>\nBoth scored <b>${challengerScore}</b> against <b>${opponentName}</b>.\n\n<a href="${deepLink}">View Match Details</a>`;
      opponentText = `🤝 <b>Live Battle Tied!</b>\nBoth scored <b>${opponentScore}</b> against <b>${challengerName}</b>.\n\n<a href="${deepLink}">View Match Details</a>`;
    }

    await Promise.all([
      enqueueTelegramNotification({
        chatId: battle.challengerUserId,
        text: challengerText,
        parseMode: 'HTML',
        buttonText: 'View Match',
        buttonUrl: deepLink,
        botToken: overrides?.botToken,
        apiBaseUrl: overrides?.apiBaseUrl,
      }),
      enqueueTelegramNotification({
        chatId: battle.opponentUserId,
        text: opponentText,
        parseMode: 'HTML',
        buttonText: 'View Match',
        buttonUrl: deepLink,
        botToken: overrides?.botToken,
        apiBaseUrl: overrides?.apiBaseUrl,
      }),
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Warning: Failed to send battle completion notifications: ${message}\n`);
  }
}

export async function notifyOpponentReady(
  battleId: string,
  readyUserId: number,
  db: Db,
  overrides?: TelegramServiceOverrides,
): Promise<void> {
  try {
    const battle = await db.collection<BattleSession>('battles').findOne({ battleId });
    if (!battle || battle.status !== 'ready') return;

    const targetUserId =
      battle.challengerUserId === readyUserId ? battle.opponentUserId : battle.challengerUserId;
    if (!targetUserId) return;

    const readyProfile = await db
      .collection<PlayerProfile>('profiles')
      .findOne({ telegramUserId: readyUserId });
    const readyName = readyProfile ? getDisplayName(readyProfile) : 'Your opponent';

    const deepLink = getBattleDeepLink(battleId, resolveBotUsername(overrides?.botUsername));
    const message = `⚡ <b>${readyName}</b> is ready for your Live Battle!\nTap below to start the countdown: <a href="${deepLink}">Launch Battle</a>`;

    await enqueueTelegramNotification({
      chatId: targetUserId,
      text: message,
      parseMode: 'HTML',
      buttonText: 'Join Battle',
      buttonUrl: deepLink,
      botToken: overrides?.botToken,
      apiBaseUrl: overrides?.apiBaseUrl,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Warning: Failed to send opponent ready notification: ${message}\n`);
  }
}

export async function notifyReferralReward(
  referrerUserId: number,
  invitedName: string,
  _db: Db,
  overrides?: TelegramServiceOverrides,
): Promise<void> {
  try {
    const message = `🎉 <b>New Referral Reward!</b>\n<b>${invitedName}</b> joined Flagora with your invite link.\nYou earned <b>+100 Pins</b>! 🪙`;
    await enqueueTelegramNotification({
      chatId: referrerUserId,
      text: message,
      parseMode: 'HTML',
      botToken: overrides?.botToken,
      apiBaseUrl: overrides?.apiBaseUrl,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Warning: Failed to send referral notification: ${message}\n`);
  }
}
