import { getChallengeDeepLink } from '@flagora/core';
import { buildFallbackShareUrl, shareWithTelegramMarkup } from '../share/telegramShare.js';

export function formatChallengeShareText(score: number): string {
  return `Beat my score: ${score.toLocaleString()} points in Flagora!`;
}

export function getTelegramShareUrl(deepLink: string, text: string): string {
  return buildFallbackShareUrl(deepLink, text);
}

export function shareChallenge(
  challengeId: string,
  score: number,
  botUsername?: string,
  sessionToken?: string | null,
): void {
  const deepLink = getChallengeDeepLink(challengeId, botUsername);
  const text = formatChallengeShareText(score);
  shareWithTelegramMarkup({
    sessionToken,
    kind: 'challenge',
    targetId: challengeId,
    score,
    fallbackDeepLink: deepLink,
    fallbackText: text,
  });
}
