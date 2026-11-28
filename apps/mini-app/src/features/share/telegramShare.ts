import type { Continent } from '@flagora/core';
import { prepareTelegramShareMessage, type PrepareShareRequest } from '../../services/apiClient.js';

interface TelegramShareWebApp {
  openTelegramLink?: (url: string) => void;
  shareMessage?: (msgId: string, callback?: (sent: boolean) => void) => void;
}

function getTelegramShareWebApp(): TelegramShareWebApp | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { Telegram?: { WebApp?: TelegramShareWebApp } }).Telegram?.WebApp;
}

export function buildFallbackShareUrl(deepLink: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(deepLink)}&text=${encodeURIComponent(text)}`;
}

export function openFallbackShareUrl(deepLink: string, text: string): void {
  const shareUrl = buildFallbackShareUrl(deepLink, text);
  const tg = getTelegramShareWebApp();
  if (typeof tg?.openTelegramLink === 'function') {
    tg.openTelegramLink(shareUrl);
  } else if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(shareUrl, '_blank');
  }
}

export interface ShareWithMarkupOptions {
  sessionToken?: string | null;
  kind: PrepareShareRequest['kind'];
  targetId: string;
  continent?: Continent;
  flagCount?: number;
  durationSeconds?: number;
  maxPlayers?: number;
  score?: number;
  summaryText?: string;
  fallbackDeepLink: string;
  fallbackText: string;
}

export function shareWithTelegramMarkup(options: ShareWithMarkupOptions): void {
  const tg = getTelegramShareWebApp();
  if (options.sessionToken && typeof tg?.shareMessage === 'function') {
    const shareMessageFn = tg.shareMessage;
    void prepareTelegramShareMessage(options.sessionToken, {
      kind: options.kind,
      targetId: options.targetId,
      continent: options.continent,
      flagCount: options.flagCount,
      durationSeconds: options.durationSeconds,
      maxPlayers: options.maxPlayers,
      score: options.score,
      summaryText: options.summaryText,
    })
      .then((res) => {
        if (res.available && res.preparedMessageId) {
          shareMessageFn(res.preparedMessageId);
        } else {
          openFallbackShareUrl(options.fallbackDeepLink, options.fallbackText);
        }
      })
      .catch(() => {
        openFallbackShareUrl(options.fallbackDeepLink, options.fallbackText);
      });
    return;
  }

  openFallbackShareUrl(options.fallbackDeepLink, options.fallbackText);
}

function escapeHtmlValue(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function copyMaskedInviteLink(
  label: string,
  deepLink: string,
  headline?: string,
): Promise<boolean> {
  const plainText = headline ? `${headline}\n${deepLink}` : deepLink;
  const escapedHref = escapeHtmlValue(deepLink);
  const escapedLabel = escapeHtmlValue(label);
  const htmlMarkup = headline
    ? `${escapeHtmlValue(headline)}<br/><a href="${escapedHref}">${escapedLabel}</a>`
    : `<a href="${escapedHref}">${escapedLabel}</a>`;

  if (
    typeof navigator !== 'undefined' &&
    typeof ClipboardItem !== 'undefined' &&
    navigator.clipboard?.write
  ) {
    try {
      const item = new ClipboardItem({
        'text/html': new Blob([htmlMarkup], { type: 'text/html' }),
        'text/plain': new Blob([plainText], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      return true;
    } catch {
      void 0;
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(deepLink);
      return true;
    } catch {
      return false;
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = deepLink;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
