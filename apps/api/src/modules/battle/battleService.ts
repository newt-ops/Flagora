import crypto from 'node:crypto';
import type { Db } from 'mongodb';
import type { Redis as RedisClient } from 'ioredis';
import type {
  PlayerProfile,
  BattleSession,
  BattleWinner,
  BattleParticipantResult,
  CreateBattleResponse,
  CreateBattleOptions,
  BattleInfoResponse,
  JoinBattleResponse,
  ActiveBattleSummary,
  Continent,
} from '@flagora/core';
import { getEffectiveBattleStatus, getDisplayName } from '@flagora/core';
import {
  BattleNotFoundError,
  BattleExpiredError,
  SelfBattleNotAllowedError,
  BattleAlreadyJoinedError,
  BattleHostRequiredError,
  BattleAlreadyStartedError,
  UnauthorizedBattleAccessError,
  BattleNotInProgressError,
} from './battleTypes.js';
import { getRedis } from '../../config/redis.js';
import { areBothPlayersPresent, getBattleReadyState } from './battlePresence.js';
import type {
  TypedSocketServer,
  BattleStartPayload,
  BattleFinishedPayload,
  AnswerResultPayload,
  OpponentProgressPayload,
} from '../../realtime/socketTypes.js';
import { selectContinentRunFlags, generateChoices } from '../game/flagSelection.js';
import { getCachedFlags } from '../game/flagCache.js';
import { createRun, finishRun } from '../game/runService.js';
import type { RunFlagItem, GameRun } from '../game/runTypes.js';
import { RunNotFoundError, RunAlreadyFinishedError, TimeExpiredError } from '../game/runTypes.js';
import { scoreAnswer } from '../game/runScoringService.js';
import { notifyBattleCompletion } from '../../bot/telegramService.js';
import { cancelGroupLobby, finalizeGroupBattle, getGroupBattleInfo } from './groupBattleService.js';
import { recordTransaction } from '../history/transactionService.js';

export async function createBattle(
  challengerUserId: number,
  db: Db,
  options?: CreateBattleOptions,
): Promise<CreateBattleResponse> {
  const battleId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const validContinents: Continent[] = ['world', 'africa', 'asia', 'europe', 'americas', 'oceania'];
  const validContinent: Continent =
    options?.continent && validContinents.includes(options.continent) ? options.continent : 'world';
  const clampedFlags =
    typeof options?.flagCount === 'number' && options.flagCount >= 5 && options.flagCount <= 50
      ? Math.floor(options.flagCount)
      : 10;
  const clampedDuration =
    typeof options?.durationSeconds === 'number' &&
    options.durationSeconds >= 15 &&
    options.durationSeconds <= 300
      ? Math.floor(options.durationSeconds)
      : 60;

  const battleDoc: BattleSession = {
    battleId,
    challengerUserId,
    challengerTelegramUserId: challengerUserId,
    opponentUserId: null,
    opponentTelegramUserId: null,
    continent: validContinent,
    flagCount: clampedFlags,
    durationSeconds: clampedDuration,
    status: 'waiting',
    createdAt: now,
    expiresAt,
    updatedAt: now,
  };

  await db.collection<BattleSession>('battles').insertOne(battleDoc);

  return {
    battleId,
    status: 'waiting',
    expiresAt,
  };
}

export async function getBattleById(battleId: string, db: Db): Promise<BattleSession | null> {
  return db.collection<BattleSession>('battles').findOne({ battleId });
}

export async function checkAndFinalizeBattle(
  battleId: string,
  db: Db,
  redis?: RedisClient,
  io?: TypedSocketServer,
): Promise<BattleSession | null> {
  const battle = await db.collection<BattleSession>('battles').findOne({ battleId });
  if (!battle) {
    return null;
  }
  if (battle.isGroupBattle) {
    return finalizeGroupBattle(battleId, db, redis, io);
  }
  if (battle.status !== 'in_progress' || !battle.challengerRunId || !battle.opponentRunId) {
    return battle;
  }

  const runsCollection = db.collection<GameRun>('runs');
  let challengerRun = await runsCollection.findOne({ runId: battle.challengerRunId });
  let opponentRun = await runsCollection.findOne({ runId: battle.opponentRunId });
  if (!challengerRun || !opponentRun) {
    return battle;
  }

  const now = Date.now();

  if (challengerRun.status === 'active' && !challengerRun.profileCredited) {
    const elapsed = now - new Date(challengerRun.startedAt).getTime();
    if (elapsed >= challengerRun.runDurationMs) {
      await finishRun(challengerRun.runId, challengerRun.telegramUserId, db, redis, io);
      challengerRun = await runsCollection.findOne({ runId: battle.challengerRunId });
    }
  }

  if (opponentRun.status === 'active' && !opponentRun.profileCredited) {
    const elapsed = now - new Date(opponentRun.startedAt).getTime();
    if (elapsed >= opponentRun.runDurationMs) {
      await finishRun(opponentRun.runId, opponentRun.telegramUserId, db, redis, io);
      opponentRun = await runsCollection.findOne({ runId: battle.opponentRunId });
    }
  }

  if (
    challengerRun &&
    opponentRun &&
    challengerRun.profileCredited &&
    opponentRun.profileCredited
  ) {
    const challengerScore = challengerRun.finalScore?.totalScore ?? challengerRun.runningTotal;
    const opponentScore = opponentRun.finalScore?.totalScore ?? opponentRun.runningTotal;

    let winner: BattleWinner = 'tie';
    if (challengerScore > opponentScore) {
      winner = 'challenger';
    } else if (opponentScore > challengerScore) {
      winner = 'opponent';
    }

    const completedAt = new Date();
    const updateResult = await db.collection<BattleSession>('battles').findOneAndUpdate(
      { battleId, status: 'in_progress' },
      {
        $set: {
          status: 'completed',
          winner,
          challengerScore,
          opponentScore,
          completedAt,
          updatedAt: completedAt,
        },
      },
      { returnDocument: 'after' },
    );

    if (updateResult) {
      const profilesCollection = db.collection<PlayerProfile>('profiles');
      const challengerProfile = await profilesCollection.findOne({
        telegramUserId: battle.challengerUserId,
      });
      const opponentProfile = await profilesCollection.findOne({
        telegramUserId: battle.opponentUserId!,
      });

      const challengerDisplayName = challengerProfile
        ? getDisplayName(challengerProfile)
        : 'Player';
      const opponentDisplayName = opponentProfile ? getDisplayName(opponentProfile) : 'Player';

      const challengerResult: BattleParticipantResult = {
        userId: battle.challengerUserId,
        displayName: challengerDisplayName,
        photoUrl: challengerProfile?.photoUrl ?? null,
        score: challengerScore,
        correctCount: challengerRun.flags.filter((f) => f.correct).length,
        totalFlags: challengerRun.flags.length,
      };

      const opponentResult: BattleParticipantResult = {
        userId: battle.opponentUserId!,
        displayName: opponentDisplayName,
        photoUrl: opponentProfile?.photoUrl ?? null,
        score: opponentScore,
        correctCount: opponentRun.flags.filter((f) => f.correct).length,
        totalFlags: opponentRun.flags.length,
      };

      if (io) {
        const payload: BattleFinishedPayload = {
          battleId,
          winner,
          challengerScore,
          opponentScore,
          completedAt: completedAt.toISOString(),
          challengerResult,
          opponentResult,
        };
        io.to(`battle:${battleId}`).emit('battleFinished', payload);
      }

      void notifyBattleCompletion(battleId, db);

      const challengerOutcome: 'won' | 'lost' | 'tie' =
        winner === 'challenger' ? 'won' : winner === 'opponent' ? 'lost' : 'tie';
      const opponentOutcome: 'won' | 'lost' | 'tie' =
        winner === 'opponent' ? 'won' : winner === 'challenger' ? 'lost' : 'tie';

      await Promise.all([
        recordTransaction(db, {
          txId: `battle_${battleId}_${battle.challengerUserId}`,
          telegramUserId: battle.challengerUserId,
          category: 'battle_match',
          direction: 'neutral',
          pinDelta: 0,
          balanceAfter: challengerProfile?.pins ?? null,
          title:
            challengerOutcome === 'won'
              ? `1v1 Victory vs ${opponentDisplayName}`
              : challengerOutcome === 'tie'
                ? `1v1 Tie vs ${opponentDisplayName}`
                : `1v1 Match vs ${opponentDisplayName}`,
          subtitle: `${challengerScore.toLocaleString()} vs ${opponentScore.toLocaleString()} pts`,
          mode: 'live-battle',
          score: challengerScore,
          correctCount: challengerResult.correctCount,
          totalFlags: challengerResult.totalFlags,
          battleId,
          result: challengerOutcome,
          createdAt: completedAt,
        }),
        recordTransaction(db, {
          txId: `battle_${battleId}_${battle.opponentUserId!}`,
          telegramUserId: battle.opponentUserId!,
          category: 'battle_match',
          direction: 'neutral',
          pinDelta: 0,
          balanceAfter: opponentProfile?.pins ?? null,
          title:
            opponentOutcome === 'won'
              ? `1v1 Victory vs ${challengerDisplayName}`
              : opponentOutcome === 'tie'
                ? `1v1 Tie vs ${challengerDisplayName}`
                : `1v1 Match vs ${challengerDisplayName}`,
          subtitle: `${opponentScore.toLocaleString()} vs ${challengerScore.toLocaleString()} pts`,
          mode: 'live-battle',
          score: opponentScore,
          correctCount: opponentResult.correctCount,
          totalFlags: opponentResult.totalFlags,
          battleId,
          result: opponentOutcome,
          createdAt: completedAt,
        }),
      ]).catch(() => undefined);

      return updateResult;
    }
  }

  return battle;
}

export async function getBattleInfo(
  battleId: string,
  requestingUserId: number,
  db: Db,
): Promise<BattleInfoResponse> {
  let battle = await db.collection<BattleSession>('battles').findOne({ battleId });
  if (!battle) {
    throw new BattleNotFoundError();
  }

  if (battle.isGroupBattle) {
    if (battle.status === 'in_progress') {
      await finalizeGroupBattle(battleId, db);
    }
    return getGroupBattleInfo(battleId, requestingUserId, db);
  }

  if (battle.status === 'in_progress') {
    await checkAndFinalizeBattle(battleId, db);
    const refreshed = await db.collection<BattleSession>('battles').findOne({ battleId });
    if (refreshed) {
      battle = refreshed;
    }
  }

  const effectiveStatus = getEffectiveBattleStatus(battle);
  if (effectiveStatus === 'expired' && battle.status === 'waiting') {
    await db
      .collection('battles')
      .updateOne({ battleId }, { $set: { status: 'expired', updatedAt: new Date() } });
    battle.status = 'expired';
  }

  const challengerProfile = await db
    .collection<PlayerProfile>('profiles')
    .findOne({ telegramUserId: battle.challengerUserId });
  const challengerDisplayName = challengerProfile ? getDisplayName(challengerProfile) : 'Player';
  const challengerPhotoUrl = challengerProfile?.photoUrl ?? null;

  let opponentDisplayName: string | null = null;
  let opponentPhotoUrl: string | null = null;

  if (battle.opponentUserId) {
    const opponentProfile = await db
      .collection<PlayerProfile>('profiles')
      .findOne({ telegramUserId: battle.opponentUserId });
    opponentDisplayName = opponentProfile ? getDisplayName(opponentProfile) : 'Player';
    opponentPhotoUrl = opponentProfile?.photoUrl ?? null;
  }

  const isChallenger = requestingUserId === battle.challengerUserId;
  const isOwnInvite = isChallenger;
  const isOpponent = battle.opponentUserId !== null && requestingUserId === battle.opponentUserId;
  const isJoinable = effectiveStatus === 'waiting' && battle.opponentUserId === null;

  let challengerResult: BattleParticipantResult | null = null;
  let opponentResult: BattleParticipantResult | null = null;

  if (battle.status === 'completed') {
    const runsCollection = db.collection<GameRun>('runs');
    const cRun = battle.challengerRunId
      ? await runsCollection.findOne({ runId: battle.challengerRunId })
      : null;
    const oRun = battle.opponentRunId
      ? await runsCollection.findOne({ runId: battle.opponentRunId })
      : null;

    if (cRun) {
      challengerResult = {
        userId: battle.challengerUserId,
        displayName: challengerDisplayName,
        photoUrl: challengerPhotoUrl,
        score: battle.challengerScore ?? cRun.finalScore?.totalScore ?? cRun.runningTotal,
        correctCount: cRun.flags.filter((f) => f.correct).length,
        totalFlags: cRun.flags.length,
      };
    }

    if (oRun && battle.opponentUserId) {
      opponentResult = {
        userId: battle.opponentUserId,
        displayName: opponentDisplayName ?? 'Player',
        photoUrl: opponentPhotoUrl,
        score: battle.opponentScore ?? oRun.finalScore?.totalScore ?? oRun.runningTotal,
        correctCount: oRun.flags.filter((f) => f.correct).length,
        totalFlags: oRun.flags.length,
      };
    }
  }

  let redisClient: RedisClient | null = null;
  try {
    redisClient = getRedis();
  } catch {
    redisClient = null;
  }

  const readyState = await getBattleReadyState(
    redisClient,
    battle.battleId,
    battle.challengerUserId,
    battle.opponentUserId,
  );

  let inProgressMyRunId: string | null = null;
  let inProgressFlags: Array<{ flagIndex: number; isoCode: string; choices: string[] }> | undefined;
  let myAnsweredCount = 0;
  let myCurrentScore = 0;
  let myComboCount = 0;
  let remainingSeconds: number | undefined;

  if (battle.status === 'in_progress' && (isChallenger || isOpponent)) {
    inProgressMyRunId = (isChallenger ? battle.challengerRunId : battle.opponentRunId) ?? null;
    if (inProgressMyRunId) {
      const myRun = await db.collection<GameRun>('runs').findOne({ runId: inProgressMyRunId });
      if (myRun) {
        inProgressFlags = myRun.flags.map((f) => ({
          flagIndex: f.flagIndex,
          isoCode: f.isoCode,
          choices: f.choices,
        }));
        myAnsweredCount = myRun.flags.filter((f) => f.answered).length;
        myCurrentScore = myRun.runningTotal ?? 0;
        myComboCount = myRun.comboCount ?? 0;
      }
    }
    const durationMs = (battle.durationSeconds ?? 60) * 1000;
    if (battle.startedAt) {
      remainingSeconds = Math.max(
        0,
        Math.ceil((durationMs - (Date.now() - new Date(battle.startedAt).getTime())) / 1000),
      );
    }
  }

  return {
    battleId: battle.battleId,
    challengerUserId: battle.challengerUserId,
    challengerTelegramUserId: battle.challengerUserId,
    challengerDisplayName,
    challengerPhotoUrl,
    status: battle.status,
    isChallenger,
    isOwnInvite,
    isOpponent,
    isJoinable,
    expiresAt: battle.expiresAt,
    opponentUserId: battle.opponentUserId,
    opponentTelegramUserId: battle.opponentUserId,
    opponentDisplayName,
    opponentPhotoUrl,
    winner: battle.winner ?? null,
    challengerScore: battle.challengerScore ?? null,
    opponentScore: battle.opponentScore ?? null,
    completedAt: battle.completedAt ?? null,
    challengerResult,
    opponentResult,
    totalFlags: battle.flagCount ?? 10,
    durationSeconds: battle.durationSeconds ?? 60,
    continent: battle.continent ?? 'world',
    challengerReady: readyState.challengerReady,
    opponentReady: readyState.opponentReady,
    startedAt: battle.startedAt ?? null,
    flags: inProgressFlags,
    myRunId: inProgressMyRunId,
    myAnsweredCount,
    myCurrentScore,
    myComboCount,
    remainingSeconds,
  };
}

export async function getActiveBattlesForUser(
  userId: number,
  db: Db,
): Promise<ActiveBattleSummary[]> {
  const candidates = await db
    .collection<BattleSession>('battles')
    .find({
      status: { $in: ['waiting', 'ready', 'in_progress'] },
      $or: [
        { challengerUserId: userId },
        { hostUserId: userId },
        { opponentUserId: userId },
        { 'participants.userId': userId },
      ],
    })
    .sort({ createdAt: -1 })
    .limit(10)
    .toArray();

  const active: ActiveBattleSummary[] = [];
  const now = new Date();

  for (const candidate of candidates) {
    let battle: BattleSession = candidate;
    if (battle.status === 'in_progress') {
      if (battle.isGroupBattle) {
        const refreshed = await finalizeGroupBattle(battle.battleId, db);
        if (refreshed) battle = refreshed;
      } else {
        const refreshed = await checkAndFinalizeBattle(battle.battleId, db);
        if (refreshed) battle = refreshed;
      }
      if (battle.status !== 'in_progress') {
        continue;
      }
    }

    const effective = getEffectiveBattleStatus(battle, now);
    if (effective === 'expired') {
      await db
        .collection<BattleSession>('battles')
        .updateOne(
          { battleId: battle.battleId, status: 'waiting' },
          { $set: { status: 'expired', updatedAt: now } },
        );
      continue;
    }

    let opponentDisplayName: string | null = null;
    if (!battle.isGroupBattle) {
      const otherUserId =
        battle.challengerUserId === userId ? battle.opponentUserId : battle.challengerUserId;
      if (otherUserId) {
        const otherProfile = await db
          .collection<PlayerProfile>('profiles')
          .findOne({ telegramUserId: otherUserId });
        opponentDisplayName = otherProfile ? getDisplayName(otherProfile) : 'Opponent';
      }
    }

    active.push({
      battleId: battle.battleId,
      isGroupBattle: Boolean(battle.isGroupBattle),
      status: battle.status,
      isHost: battle.hostUserId ? battle.hostUserId === userId : battle.challengerUserId === userId,
      continent: battle.continent ?? 'world',
      flagCount: battle.flagCount ?? 10,
      durationSeconds: battle.durationSeconds ?? 60,
      maxPlayers: battle.maxPlayers ?? (battle.isGroupBattle ? 5 : 2),
      participantCount: battle.isGroupBattle
        ? (battle.participants?.length ?? 1)
        : battle.opponentUserId
          ? 2
          : 1,
      opponentDisplayName,
      expiresAt: battle.expiresAt,
      startedAt: battle.startedAt ?? null,
      createdAt: battle.createdAt,
    });
  }

  return active;
}

export async function cancelBattle(
  battleId: string,
  userId: number,
  db: Db,
  io?: TypedSocketServer,
): Promise<BattleSession> {
  const battle = await db.collection<BattleSession>('battles').findOne({ battleId });
  if (!battle) {
    throw new BattleNotFoundError();
  }

  if (battle.isGroupBattle) {
    return cancelGroupLobby(battleId, userId, db, io);
  }

  if (battle.challengerUserId !== userId) {
    throw new BattleHostRequiredError('Only the battle host can cancel this battle');
  }

  if (battle.status !== 'waiting' && battle.status !== 'ready') {
    throw new BattleAlreadyStartedError('Cannot cancel a battle that has already started');
  }

  const now = new Date();
  const updated = await db
    .collection<BattleSession>('battles')
    .findOneAndUpdate(
      { battleId, status: { $in: ['waiting', 'ready'] } },
      { $set: { status: 'expired', updatedAt: now } },
      { returnDocument: 'after' },
    );

  if (!updated) {
    throw new BattleAlreadyStartedError('Battle cannot be canceled');
  }

  if (io) {
    io.to(`battle:${battleId}`).emit('battleError', {
      message: 'Battle was canceled by host',
      battleId,
    });
  }

  return updated;
}

export async function joinBattle(
  battleId: string,
  opponentUserId: number,
  db: Db,
  io?: TypedSocketServer,
  redis?: RedisClient,
): Promise<JoinBattleResponse> {
  const battle = await db.collection<BattleSession>('battles').findOne({ battleId });
  if (!battle) {
    throw new BattleNotFoundError();
  }

  const now = new Date();
  const effectiveStatus = getEffectiveBattleStatus(battle, now);

  if (effectiveStatus === 'expired') {
    throw new BattleExpiredError();
  }

  if (opponentUserId === battle.challengerUserId) {
    throw new SelfBattleNotAllowedError();
  }

  if (battle.opponentUserId !== null || battle.status !== 'waiting') {
    throw new BattleAlreadyJoinedError();
  }

  const updateResult = await db.collection<BattleSession>('battles').findOneAndUpdate(
    {
      battleId,
      status: 'waiting',
      opponentUserId: null,
      expiresAt: { $gt: now },
      challengerUserId: { $ne: opponentUserId },
    },
    {
      $set: {
        opponentUserId,
        opponentTelegramUserId: opponentUserId,
        status: 'ready',
        updatedAt: now,
      },
    },
    { returnDocument: 'after' },
  );

  if (!updateResult) {
    const latest = await db.collection<BattleSession>('battles').findOne({ battleId });
    if (!latest) {
      throw new BattleNotFoundError();
    }
    if (getEffectiveBattleStatus(latest, now) === 'expired') {
      throw new BattleExpiredError();
    }
    if (latest.challengerUserId === opponentUserId) {
      throw new SelfBattleNotAllowedError();
    }
    throw new BattleAlreadyJoinedError();
  }

  const opponentProfile = await db
    .collection<PlayerProfile>('profiles')
    .findOne({ telegramUserId: opponentUserId });
  const opponentDisplayName = opponentProfile ? getDisplayName(opponentProfile) : 'Player';
  const opponentPhotoUrl = opponentProfile?.photoUrl ?? null;

  if (io) {
    const roomName = `battle:${battleId}`;
    io.to(roomName).emit('opponentJoined', {
      battleId,
      opponentUserId,
      opponentDisplayName,
      opponentPhotoUrl,
    });

    let redisClient: RedisClient | null = redis ?? null;
    if (!redisClient) {
      try {
        redisClient = getRedis();
      } catch {
        redisClient = null;
      }
    }

    const bothPresent = await areBothPlayersPresent(
      redisClient,
      battleId,
      battle.challengerUserId,
      opponentUserId,
    );

    if (bothPresent) {
      io.to(roomName).emit('bothPlayersPresent', { battleId });
    } else if (!redisClient) {
      const sockets = await io.in(roomName).fetchSockets();
      const presentUserIds = new Set(sockets.map((s) => s.data.telegramUserId));
      if (presentUserIds.has(battle.challengerUserId) && presentUserIds.has(opponentUserId)) {
        io.to(roomName).emit('bothPlayersPresent', { battleId });
      }
    }
  }

  return {
    battleId,
    status: 'ready',
    opponentUserId,
    opponentTelegramUserId: opponentUserId,
  };
}

export async function startBattleSession(
  battleId: string,
  db: Db,
  io: TypedSocketServer,
): Promise<BattleStartPayload | null> {
  const battle = await db.collection<BattleSession>('battles').findOne({ battleId });
  if (!battle || battle.status !== 'ready' || battle.opponentUserId === null) {
    return null;
  }

  const { selectedFlags, flagsPool } = selectContinentRunFlags({
    continent: battle.continent,
    flagCount: battle.flagCount ?? 10,
  });
  const distractorPool = flagsPool.length >= 4 ? flagsPool : getCachedFlags();
  const flagItems: RunFlagItem[] = selectedFlags.map((flag, index) => {
    const choices = generateChoices(flag, distractorPool);
    return {
      flagIndex: index,
      isoCode: flag.isoCode,
      name: flag.name,
      tier: flag.tier,
      choices,
      answered: false,
    };
  });

  const serverStartTime = new Date();
  const durationSeconds = battle.durationSeconds ?? 60;

  const challengerRun = await createRun(battle.challengerUserId, db, {
    mode: 'live-battle',
    battleId,
    flags: flagItems,
    startedAt: serverStartTime,
    continent: battle.continent,
    flagCount: flagItems.length,
    durationSeconds,
  });

  const opponentRun = await createRun(battle.opponentUserId, db, {
    mode: 'live-battle',
    battleId,
    flags: flagItems,
    startedAt: serverStartTime,
    continent: battle.continent,
    flagCount: flagItems.length,
    durationSeconds,
  });

  await db.collection<BattleSession>('battles').updateOne(
    { battleId },
    {
      $set: {
        status: 'in_progress',
        challengerRunId: challengerRun.runId,
        opponentRunId: opponentRun.runId,
        startedAt: serverStartTime,
        updatedAt: serverStartTime,
      },
    },
  );

  const startPayload: BattleStartPayload = {
    battleId,
    startedAt: serverStartTime.toISOString(),
    runDurationMs: challengerRun.runDurationMs,
    flags: challengerRun.flags,
    challengerRunId: challengerRun.runId,
    opponentRunId: opponentRun.runId,
  };

  io.to(`battle:${battleId}`).emit('battleStart', startPayload);

  const autoFinalizeTimer = setTimeout(async () => {
    try {
      await checkAndFinalizeBattle(battleId, db, undefined, io);
    } catch {
      void 0;
    }
  }, challengerRun.runDurationMs + 1000);
  autoFinalizeTimer.unref?.();

  return startPayload;
}

export interface SubmitBattleAnswerResult {
  answerResult: AnswerResultPayload;
  opponentProgress: OpponentProgressPayload;
}

export async function submitBattleAnswer(
  battleId: string,
  userId: number,
  flagIndex: number,
  selectedIsoCode: string,
  db: Db,
  nowMs: number = Date.now(),
  redis?: RedisClient,
  io?: TypedSocketServer,
): Promise<SubmitBattleAnswerResult> {
  const battle = await db.collection<BattleSession>('battles').findOne({ battleId });
  if (!battle) {
    throw new BattleNotFoundError();
  }

  const isGroup = Boolean(battle.isGroupBattle);
  const isChallenger = battle.challengerUserId === userId;
  const isOpponent = battle.opponentUserId !== null && battle.opponentUserId === userId;
  const participant = isGroup ? battle.participants?.find((p) => p.userId === userId) : null;

  if (isGroup) {
    if (!participant) {
      throw new UnauthorizedBattleAccessError();
    }
  } else {
    if (!isChallenger && !isOpponent) {
      throw new UnauthorizedBattleAccessError();
    }
  }

  if (battle.status !== 'in_progress') {
    throw new BattleNotInProgressError();
  }

  const runId = isGroup
    ? participant?.runId
    : isChallenger
      ? battle.challengerRunId
      : battle.opponentRunId;
  if (!runId) {
    throw new RunNotFoundError();
  }

  const runsCollection = db.collection<GameRun>('runs');
  const run = await runsCollection.findOne({ runId });
  if (!run) {
    throw new RunNotFoundError();
  }

  if (run.status !== 'active') {
    throw new RunAlreadyFinishedError();
  }

  let scored;
  try {
    scored = scoreAnswer(run, flagIndex, selectedIsoCode, nowMs, 2000);
  } catch (error) {
    if (error instanceof TimeExpiredError) {
      await runsCollection.updateOne(
        { runId },
        {
          $set: {
            status: 'expired',
            finishedAt: new Date(nowMs),
            updatedAt: new Date(nowMs),
          },
        },
      );
      await finishRun(runId, userId, db, redis, io);
      if (isGroup) {
        await finalizeGroupBattle(battleId, db, redis, io);
      } else {
        await checkAndFinalizeBattle(battleId, db, redis, io);
      }
    }
    throw error;
  }

  const flag = run.flags[flagIndex];
  const updatedFlags = [...run.flags];
  updatedFlags[flagIndex] = {
    ...flag,
    answered: true,
    selectedIsoCode,
    correct: scored.isCorrect,
    points: scored.pointsThisFlag,
    comboCount: scored.newCombo,
    answeredAt: scored.answeredAt,
  };

  await runsCollection.updateOne(
    { runId },
    {
      $set: {
        flags: updatedFlags,
        comboCount: scored.newCombo,
        maxCombo: scored.newMaxCombo,
        runningTotal: scored.newRunningTotal,
        updatedAt: new Date(nowMs),
      },
    },
  );

  if (isGroup) {
    await db.collection<BattleSession>('battles').updateOne(
      { battleId, 'participants.userId': userId },
      {
        $set: {
          'participants.$.score': scored.newRunningTotal,
          'participants.$.correctCount': updatedFlags.filter((f) => f.correct).length,
          'participants.$.totalFlags': updatedFlags.length,
          updatedAt: new Date(nowMs),
        },
      },
    );
  }

  if (updatedFlags.every((f) => f.answered)) {
    await finishRun(runId, userId, db, redis, io);
    if (isGroup) {
      await finalizeGroupBattle(battleId, db, redis, io);
    } else {
      await checkAndFinalizeBattle(battleId, db, redis, io);
    }
  }

  const answerResult: AnswerResultPayload = {
    correct: scored.isCorrect,
    comboCount: scored.newCombo,
    pointsThisFlag: scored.pointsThisFlag,
    runningTotal: scored.newRunningTotal,
  };

  const opponentProgress: OpponentProgressPayload = {
    flagIndex,
    correct: scored.isCorrect,
    runningTotal: scored.newRunningTotal,
  };

  return {
    answerResult,
    opponentProgress,
  };
}
