import { Router, type RequestHandler } from 'express';
import type { Db } from 'mongodb';
import type { Redis as RedisClient } from 'ioredis';
import { getDisplayName, type Continent, type PlayerProfile } from '@flagora/core';
import type { AuthenticatedSessionRequest } from '../middleware/requireSession.js';
import type { TypedSocketServer } from '../realtime/socketTypes.js';
import { rateLimit } from '../middleware/rateLimit.js';
import {
  createChallenge,
  getChallengeInfo,
  acceptChallenge,
  rematchChallenge,
} from '../modules/challenge/challengeService.js';
import {
  ChallengeNotFoundError,
  ChallengeExpiredError,
  ChallengeAlreadyCompletedError,
  ChallengeNotCompletedError,
  SelfChallengeNotAllowedError,
  ChallengeAlreadyAcceptedError,
  UnauthorizedChallengeAccessError,
} from '../modules/challenge/challengeTypes.js';
import {
  createBattle,
  getBattleInfo,
  joinBattle,
  getActiveBattlesForUser,
  cancelBattle,
} from '../modules/battle/battleService.js';
import {
  createGroupLobby,
  joinGroupLobby,
  leaveGroupLobby,
  cancelGroupLobby,
  startGroupBattle,
} from '../modules/battle/groupBattleService.js';
import {
  BattleNotFoundError,
  BattleExpiredError,
  SelfBattleNotAllowedError,
  BattleAlreadyJoinedError,
  LobbyFullError,
  BattleHostRequiredError,
  InsufficientPlayersError,
  BattleAlreadyStartedError,
} from '../modules/battle/battleTypes.js';
import {
  saveTelegramPreparedShareMessage,
  type PreparedShareKind,
} from '../modules/share/shareService.js';
import { requireSessionUserId, sendInternalError } from './routeHelpers.js';

export function createMultiplayerRoutesRouter(deps: {
  db: Db;
  redis: RedisClient;
  io: TypedSocketServer;
  sessionMiddleware: RequestHandler;
}): Router {
  const { db, redis, io, sessionMiddleware } = deps;
  const router = Router();

  router.post(
    '/api/challenges',
    sessionMiddleware,
    rateLimit({ endpoint: 'challenge_create', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const challenge = await createChallenge(telegramUserId, db);
        res.status(200).json(challenge);
      } catch (error) {
        sendInternalError(res, error, 'Failed to create challenge');
      }
    },
  );

  router.get(
    '/api/challenges/:id',
    sessionMiddleware,
    rateLimit({ endpoint: 'challenge_get', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const info = await getChallengeInfo(String(req.params.id), telegramUserId, db);
        res.status(200).json(info);
      } catch (error) {
        if (error instanceof ChallengeNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        sendInternalError(res, error, 'Failed to fetch challenge info');
      }
    },
  );

  router.post(
    '/api/challenges/:id/accept',
    sessionMiddleware,
    rateLimit({ endpoint: 'challenge_accept', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const run = await acceptChallenge(String(req.params.id), telegramUserId, db);
        res.status(200).json(run);
      } catch (error) {
        if (error instanceof ChallengeNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof ChallengeExpiredError) {
          res.status(400).json({ error: 'Challenge expired', message: error.message });
          return;
        }
        if (error instanceof ChallengeAlreadyCompletedError) {
          res.status(400).json({ error: 'Challenge completed', message: error.message });
          return;
        }
        if (error instanceof SelfChallengeNotAllowedError) {
          res.status(400).json({ error: 'Self challenge not allowed', message: error.message });
          return;
        }
        if (error instanceof ChallengeAlreadyAcceptedError) {
          res.status(400).json({ error: 'Challenge already accepted', message: error.message });
          return;
        }
        sendInternalError(res, error, 'Failed to accept challenge');
      }
    },
  );

  router.post(
    '/api/challenges/:id/rematch',
    sessionMiddleware,
    rateLimit({ endpoint: 'challenge_rematch', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const challenge = await rematchChallenge(String(req.params.id), telegramUserId, db);
        res.status(200).json(challenge);
      } catch (error) {
        if (error instanceof ChallengeNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof ChallengeNotCompletedError) {
          res.status(400).json({ error: 'Challenge not completed', message: error.message });
          return;
        }
        if (error instanceof UnauthorizedChallengeAccessError) {
          res.status(403).json({ error: 'Forbidden', message: error.message });
          return;
        }
        sendInternalError(res, error, 'Failed to create rematch');
      }
    },
  );

  router.post(
    '/api/battles',
    sessionMiddleware,
    rateLimit({ endpoint: 'battle_create', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const continent = typeof req.body?.continent === 'string' ? req.body.continent : undefined;
        const flagCount = typeof req.body?.flagCount === 'number' ? req.body.flagCount : undefined;
        const durationSeconds =
          typeof req.body?.durationSeconds === 'number' ? req.body.durationSeconds : undefined;

        const battle = await createBattle(telegramUserId, db, {
          continent: continent as Continent | undefined,
          flagCount,
          durationSeconds,
        });
        res.status(200).json(battle);
      } catch (error) {
        sendInternalError(res, error, 'Failed to create battle');
      }
    },
  );

  router.post(
    '/api/share/prepare',
    sessionMiddleware,
    rateLimit({ endpoint: 'share_prepare', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const kind = req.body?.kind as PreparedShareKind | undefined;
        const targetId = typeof req.body?.targetId === 'string' ? req.body.targetId.trim() : '';
        const allowedKinds: PreparedShareKind[] = [
          'battle',
          'group_battle',
          'battle_result',
          'challenge',
          'referral',
        ];
        if (!kind || !allowedKinds.includes(kind) || !targetId) {
          res
            .status(400)
            .json({ error: 'Bad request', message: 'Valid kind and targetId required' });
          return;
        }

        const result = await saveTelegramPreparedShareMessage(telegramUserId, {
          kind,
          targetId,
          continent: req.body?.continent,
          flagCount: typeof req.body?.flagCount === 'number' ? req.body.flagCount : undefined,
          durationSeconds:
            typeof req.body?.durationSeconds === 'number' ? req.body.durationSeconds : undefined,
          maxPlayers: typeof req.body?.maxPlayers === 'number' ? req.body.maxPlayers : undefined,
          score: typeof req.body?.score === 'number' ? req.body.score : undefined,
          summaryText: typeof req.body?.summaryText === 'string' ? req.body.summaryText : undefined,
        });

        if (!result) {
          res.status(200).json({ available: false });
          return;
        }

        res.status(200).json({
          available: true,
          preparedMessageId: result.preparedMessageId,
          deepLink: result.deepLink,
        });
      } catch (error) {
        sendInternalError(res, error, 'Failed to prepare share message');
      }
    },
  );

  router.post(
    '/api/battles/group',
    sessionMiddleware,
    rateLimit({ endpoint: 'battle_create_group', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const maxPlayers = typeof req.body?.maxPlayers === 'number' ? req.body.maxPlayers : 5;
        const continent = typeof req.body?.continent === 'string' ? req.body.continent : 'world';
        const flagCount = typeof req.body?.flagCount === 'number' ? req.body.flagCount : 10;
        const durationSeconds =
          typeof req.body?.durationSeconds === 'number' ? req.body.durationSeconds : 60;
        const userProfile = await db
          .collection<PlayerProfile>('profiles')
          .findOne({ telegramUserId });
        const hostName = userProfile ? getDisplayName(userProfile) : 'Host';

        const battle = await createGroupLobby(
          {
            chatId: 0,
            hostUserId: telegramUserId,
            hostDisplayName: hostName,
            hostPhotoUrl: userProfile?.photoUrl ?? null,
            maxPlayers,
            continent,
            flagCount,
            durationSeconds,
          },
          db,
        );
        res.status(200).json(battle);
      } catch (error) {
        sendInternalError(res, error, 'Failed to create group battle');
      }
    },
  );

  router.get(
    '/api/battles/active',
    sessionMiddleware,
    rateLimit({ endpoint: 'battles_active', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const battles = await getActiveBattlesForUser(telegramUserId, db);
        res.status(200).json({ battles });
      } catch (error) {
        sendInternalError(res, error, 'Failed to fetch active battles');
      }
    },
  );

  router.post(
    '/api/battles/:id/cancel',
    sessionMiddleware,
    rateLimit({ endpoint: 'battle_cancel', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const result = await cancelBattle(String(req.params.id), telegramUserId, db, io);
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof BattleHostRequiredError) {
          res.status(403).json({ error: 'Forbidden', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyStartedError) {
          res.status(400).json({ error: 'Battle already started', message: error.message });
          return;
        }
        sendInternalError(res, error, 'Failed to cancel battle');
      }
    },
  );

  router.get(
    '/api/battles/:id',
    sessionMiddleware,
    rateLimit({ endpoint: 'battle_get', limit: 60, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const battleInfo = await getBattleInfo(String(req.params.id), telegramUserId, db);
        res.status(200).json(battleInfo);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        sendInternalError(res, error, 'Failed to get battle info');
      }
    },
  );

  router.post(
    '/api/battles/:id/join',
    sessionMiddleware,
    rateLimit({ endpoint: 'battle_join', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const result = await joinBattle(String(req.params.id), telegramUserId, db, io, redis);
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof BattleExpiredError) {
          res.status(400).json({ error: 'Battle expired', message: error.message });
          return;
        }
        if (error instanceof SelfBattleNotAllowedError) {
          res.status(400).json({ error: 'Self battle not allowed', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyJoinedError) {
          res.status(400).json({ error: 'Battle already joined', message: error.message });
          return;
        }
        sendInternalError(res, error, 'Failed to join battle');
      }
    },
  );

  router.post(
    '/api/battles/:id/group-join',
    sessionMiddleware,
    rateLimit({ endpoint: 'group_battle_join', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const profile = await db.collection<PlayerProfile>('profiles').findOne({ telegramUserId });
        const displayName = profile ? getDisplayName(profile) : 'Player';

        const result = await joinGroupLobby(
          {
            battleId: String(req.params.id),
            userId: telegramUserId,
            telegramUserId,
            displayName,
            photoUrl: profile?.photoUrl || null,
          },
          db,
          io,
        );
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof BattleExpiredError) {
          res.status(400).json({ error: 'Battle expired', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyStartedError) {
          res.status(400).json({ error: 'Battle already started', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyJoinedError) {
          res.status(400).json({ error: 'Already joined', message: error.message });
          return;
        }
        if (error instanceof LobbyFullError) {
          res.status(400).json({ error: 'Lobby full', message: error.message });
          return;
        }
        sendInternalError(res, error, 'Failed to join group battle');
      }
    },
  );

  router.post(
    '/api/battles/:id/group-leave',
    sessionMiddleware,
    rateLimit({ endpoint: 'group_battle_leave', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const result = await leaveGroupLobby(String(req.params.id), telegramUserId, db, io);
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyStartedError) {
          res.status(400).json({ error: 'Battle already started', message: error.message });
          return;
        }
        sendInternalError(res, error, 'Failed to leave group battle');
      }
    },
  );

  router.post(
    '/api/battles/:id/group-start',
    sessionMiddleware,
    rateLimit({ endpoint: 'group_battle_start', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const result = await startGroupBattle(String(req.params.id), telegramUserId, db, redis, io);
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof BattleHostRequiredError) {
          res.status(403).json({ error: 'Forbidden', message: error.message });
          return;
        }
        if (error instanceof InsufficientPlayersError) {
          res.status(400).json({ error: 'Insufficient players', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyStartedError) {
          res.status(400).json({ error: 'Already started', message: error.message });
          return;
        }
        sendInternalError(res, error, 'Failed to start group battle');
      }
    },
  );

  router.post(
    '/api/battles/:id/group-cancel',
    sessionMiddleware,
    rateLimit({ endpoint: 'group_battle_cancel', limit: 30, windowSeconds: 60 }),
    async (req: AuthenticatedSessionRequest, res) => {
      try {
        const telegramUserId = requireSessionUserId(req, res);
        if (!telegramUserId) return;

        const result = await cancelGroupLobby(String(req.params.id), telegramUserId, db, io);
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof BattleNotFoundError) {
          res.status(404).json({ error: 'Not found', message: error.message });
          return;
        }
        if (error instanceof BattleHostRequiredError) {
          res.status(403).json({ error: 'Forbidden', message: error.message });
          return;
        }
        if (error instanceof BattleAlreadyStartedError) {
          res.status(400).json({ error: 'Battle already started', message: error.message });
          return;
        }
        sendInternalError(res, error, 'Failed to cancel group battle');
      }
    },
  );

  return router;
}
