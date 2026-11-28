import crypto from 'node:crypto';
import type { Response } from 'express';
import type { AuthenticatedSessionRequest } from '../middleware/requireSession.js';

export function timingSafeEqualStrings(
  a: string | undefined | null,
  b: string | undefined | null,
): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function requireSessionUserId(
  req: AuthenticatedSessionRequest,
  res: Response,
): number | null {
  const telegramUserId = req.sessionUser?.telegramUserId;
  if (!telegramUserId) {
    res.status(401).json({ error: 'Unauthorized', message: 'Missing session user' });
    return null;
  }
  return telegramUserId;
}

export function parseBoundedPositiveInt(value: unknown, fallback: number, max: number): number {
  const parsed = Number(value);
  return Math.min(Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback, max);
}

export function sendInternalError(res: Response, error: unknown, fallbackMessage: string): void {
  const message = error instanceof Error ? error.message : fallbackMessage;
  res.status(500).json({ error: 'Internal server error', message });
}
