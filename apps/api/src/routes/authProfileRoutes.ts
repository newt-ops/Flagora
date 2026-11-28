import { Router, type RequestHandler } from 'express';
import type { Db } from 'mongodb';
import type { AuthenticatedRequest } from '../middleware/authTypes.js';
import type { AuthenticatedSessionRequest } from '../middleware/requireSession.js';
import { createSessionToken } from '../middleware/tokens.js';
import { rateLimit } from '../middleware/rateLimit.js';
import {
  findOrCreatePlayerProfile,
  getPlayerProfileByUserId,
  updatePinnedFlags,
} from '../modules/profile/profileService.js';
import { registerReferralSignup } from '../modules/referral/referralService.js';
import { hasActiveSubscription } from '../modules/pro/subscriptionService.js';
import { requireSessionUserId, sendInternalError } from './routeHelpers.js';

export function createAuthProfileRouter(deps: {
  db: Db;
  sessionSecret: string;
  authMiddleware: RequestHandler;
  sessionMiddleware: RequestHandler;
}): Router {
  const { db, sessionSecret, authMiddleware, sessionMiddleware } = deps;
  const router = Router();

  router.post(
    '/api/session',
    rateLimit({ endpoint: 'session', limit: 30, windowSeconds: 60 }),
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      try {
        const user = req.telegramUser;
        if (!user) {
          res.status(401).json({ error: 'Unauthorized', message: 'Missing authenticated user' });
          return;
        }

        const profile = await findOrCreatePlayerProfile(user, db);
        const startParam =
          req.startParam ||
          (typeof req.query.startapp === 'string' ? req.query.startapp : undefined);
        if (startParam && startParam.startsWith('ref_')) {
          const inviterUserId = Number(startParam.replace(/^ref_/, ''));
          if (inviterUserId && inviterUserId !== profile.telegramUserId) {
            await registerReferralSignup(inviterUserId, profile.telegramUserId, db);
          }
        }
        const sessionToken = createSessionToken(profile.telegramUserId, sessionSecret);
        res.status(200).json({ sessionToken, profile });
      } catch (error) {
        sendInternalError(res, error, 'Session creation failed');
      }
    },
  );

  router.get(
    '/api/profile/me',
    sessionMiddleware,
    rateLimit({ endpoint: 'profile_me', limit: 120, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const profile = await getPlayerProfileByUserId(telegramUserId, db);
        if (!profile) {
          res.status(404).json({ error: 'Not found', message: 'Profile not found' });
          return;
        }
        res.status(200).json({ profile });
      } catch (error) {
        sendInternalError(res, error, 'Failed to fetch profile');
      }
    },
  );

  router.post(
    '/api/profile/pinned-flags',
    sessionMiddleware,
    rateLimit({ endpoint: 'profile_pinned_flags', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const { pinnedIsoCodes } = req.body ?? {};
        if (
          !Array.isArray(pinnedIsoCodes) ||
          pinnedIsoCodes.length > 10 ||
          pinnedIsoCodes.some((code) => typeof code !== 'string' || code.length !== 2)
        ) {
          res.status(400).json({
            error: 'Bad request',
            message: 'pinnedIsoCodes must be an array of at most 10 2-letter country codes',
          });
          return;
        }

        const isPro = await hasActiveSubscription(telegramUserId, db);
        if (!isPro) {
          res
            .status(403)
            .json({ error: 'Forbidden', message: 'Active Pro subscription required to pin flags' });
          return;
        }

        const updated = await updatePinnedFlags(telegramUserId, pinnedIsoCodes, db);
        res
          .status(200)
          .json({ success: true, pinnedIsoCodes: updated.pinnedIsoCodes ?? [], profile: updated });
      } catch (error) {
        sendInternalError(res, error, 'Failed to update pinned flags');
      }
    },
  );

  return router;
}
