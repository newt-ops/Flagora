import crypto from 'node:crypto';
import type { Db } from 'mongodb';
import type {
  ActivityHistoryItem,
  ActivityHistoryResponse,
  BattleSession,
  HistoryFilterType,
  PlayerProfile,
  TransactionCategory,
  TransactionDirection,
} from '@flagora/core';
import type { GameRun } from '../game/runTypes.js';

export interface StoredTransactionDocument {
  txId: string;
  telegramUserId: number;
  category: TransactionCategory;
  direction: TransactionDirection;
  pinDelta: number;
  balanceAfter: number | null;
  xpDelta: number;
  title: string;
  subtitle: string;
  mode?: string;
  score?: number | null;
  correctCount?: number | null;
  totalFlags?: number | null;
  battleId?: string | null;
  runId?: string | null;
  rank?: number | null;
  result?: 'won' | 'lost' | 'tie' | null;
  createdAt: Date;
}

export interface RecordTransactionInput {
  txId?: string;
  telegramUserId: number;
  category: TransactionCategory;
  direction?: TransactionDirection;
  pinDelta: number;
  balanceAfter?: number | null;
  xpDelta?: number;
  title: string;
  subtitle: string;
  mode?: string;
  score?: number | null;
  correctCount?: number | null;
  totalFlags?: number | null;
  battleId?: string | null;
  runId?: string | null;
  rank?: number | null;
  result?: 'won' | 'lost' | 'tie' | null;
  createdAt?: Date;
}

const ensuredDbs = new WeakSet<Db>();

async function ensureTransactionIndexes(db: Db): Promise<void> {
  if (ensuredDbs.has(db)) return;
  const collection = db.collection<StoredTransactionDocument>('transactions');
  await collection.createIndex({ txId: 1 }, { unique: true });
  await collection.createIndex({ telegramUserId: 1, createdAt: -1 });
  ensuredDbs.add(db);
}

export async function recordTransaction(
  db: Db,
  input: RecordTransactionInput,
): Promise<StoredTransactionDocument | null> {
  await ensureTransactionIndexes(db);
  const collection = db.collection<StoredTransactionDocument>('transactions');

  const direction: TransactionDirection =
    input.direction ?? (input.pinDelta > 0 ? 'credit' : input.pinDelta < 0 ? 'debit' : 'neutral');

  let balanceAfter: number | null = input.balanceAfter !== undefined ? input.balanceAfter : null;
  if (balanceAfter === null) {
    const profile = await db
      .collection<PlayerProfile>('profiles')
      .findOne({ telegramUserId: input.telegramUserId });
    balanceAfter = profile?.pins ?? null;
  }

  const doc: StoredTransactionDocument = {
    txId: input.txId ?? crypto.randomUUID(),
    telegramUserId: input.telegramUserId,
    category: input.category,
    direction,
    pinDelta: input.pinDelta,
    balanceAfter,
    xpDelta: input.xpDelta ?? 0,
    title: input.title,
    subtitle: input.subtitle,
    mode: input.mode,
    score: input.score ?? null,
    correctCount: input.correctCount ?? null,
    totalFlags: input.totalFlags ?? null,
    battleId: input.battleId ?? null,
    runId: input.runId ?? null,
    rank: input.rank ?? null,
    result: input.result ?? null,
    createdAt: input.createdAt ?? new Date(),
  };

  try {
    await collection.insertOne(doc);
    return doc;
  } catch (error: unknown) {
    const mongoErr = error as { code?: number };
    if (mongoErr?.code === 11000) {
      return null;
    }
    throw error;
  }
}

function mapStoredTransaction(doc: StoredTransactionDocument): ActivityHistoryItem {
  return {
    id: doc.txId,
    category: doc.category,
    direction: doc.direction,
    pinDelta: doc.pinDelta,
    balanceAfter: doc.balanceAfter ?? null,
    xpDelta: doc.xpDelta ?? 0,
    title: doc.title,
    subtitle: doc.subtitle,
    mode: doc.mode,
    score: doc.score ?? null,
    correctCount: doc.correctCount ?? null,
    totalFlags: doc.totalFlags ?? null,
    battleId: doc.battleId ?? null,
    runId: doc.runId ?? null,
    rank: doc.rank ?? null,
    result: doc.result ?? null,
    createdAt: doc.createdAt.toISOString(),
  };
}

function formatRunTitle(mode: string): string {
  switch (mode) {
    case 'daily':
      return 'Daily Challenge';
    case 'custom':
      return 'Custom Solo Run';
    case 'challenge':
      return 'Friend Duel Run';
    case 'live-battle':
      return 'Live Battle Match';
    default:
      return 'Solo Practice Run';
  }
}

export async function getPlayerActivityHistory(
  telegramUserId: number,
  db: Db,
  options?: {
    filter?: HistoryFilterType;
    page?: number;
    limit?: number;
  },
): Promise<ActivityHistoryResponse> {
  await ensureTransactionIndexes(db);
  const filter: HistoryFilterType = options?.filter ?? 'all';
  const page = typeof options?.page === 'number' && options.page > 0 ? Math.floor(options.page) : 1;
  const limit =
    typeof options?.limit === 'number' && options.limit > 0
      ? Math.min(Math.floor(options.limit), 50)
      : 20;

  const [profile, storedDocs, fallbackRuns, fallbackBattles] = await Promise.all([
    db.collection<PlayerProfile>('profiles').findOne({ telegramUserId }),
    db
      .collection<StoredTransactionDocument>('transactions')
      .find({ telegramUserId })
      .sort({ createdAt: -1 })
      .limit(300)
      .toArray(),
    db
      .collection<GameRun>('runs')
      .find({
        telegramUserId,
        status: { $in: ['finished', 'expired'] },
        mode: { $ne: 'live-battle' },
        finalScore: { $exists: true },
      })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray(),
    db
      .collection<BattleSession>('battles')
      .find({
        status: 'completed',
        $or: [
          { challengerUserId: telegramUserId },
          { opponentUserId: telegramUserId },
          { 'participants.userId': telegramUserId },
        ],
      })
      .sort({ completedAt: -1, createdAt: -1 })
      .limit(100)
      .toArray(),
  ]);

  const knownRunIds = new Set(storedDocs.map((d) => d.runId).filter(Boolean));
  const knownBattleIds = new Set(storedDocs.map((d) => d.battleId).filter(Boolean));

  const merged: ActivityHistoryItem[] = storedDocs.map(mapStoredTransaction);

  for (const run of fallbackRuns) {
    if (knownRunIds.has(run.runId)) continue;
    const score = run.finalScore?.totalScore ?? run.runningTotal ?? 0;
    const pinsEarned = run.finalScore?.pinsEarned ?? 0;
    const xpEarned = run.finalScore?.xpEarned ?? 0;
    const correctCount =
      run.finalScore?.correctCount ?? run.flags.filter((f) => Boolean(f.correct)).length;
    merged.push({
      id: `legacy_run_${run.runId}`,
      category: 'run_reward',
      direction: pinsEarned > 0 ? 'credit' : 'neutral',
      pinDelta: pinsEarned,
      balanceAfter: null,
      xpDelta: xpEarned,
      title: formatRunTitle(run.mode ?? 'practice'),
      subtitle: `${score.toLocaleString()} pts · ${correctCount}/${run.flags.length} flags`,
      mode: run.mode ?? 'practice',
      score,
      correctCount,
      totalFlags: run.flags.length,
      runId: run.runId,
      createdAt: (run.finishedAt ?? run.createdAt).toISOString(),
    });
  }

  for (const battle of fallbackBattles) {
    if (knownBattleIds.has(battle.battleId)) continue;
    const isGroup = Boolean(battle.isGroupBattle);
    if (isGroup) {
      const me = battle.participants?.find((p) => p.userId === telegramUserId);
      const pinsEarned = me?.pinsEarned ?? 0;
      const rank = me?.rank ?? null;
      const score = me?.score ?? 0;
      merged.push({
        id: `legacy_group_${battle.battleId}`,
        category: 'group_podium',
        direction: pinsEarned > 0 ? 'credit' : 'neutral',
        pinDelta: pinsEarned,
        balanceAfter: null,
        xpDelta: 0,
        title: rank ? `Group Battle · #${rank}` : 'Group Battle Match',
        subtitle: `${score.toLocaleString()} pts · ${battle.participants?.length ?? 0} players`,
        mode: 'group-battle',
        score,
        battleId: battle.battleId,
        rank,
        result: rank === 1 ? 'won' : null,
        createdAt: new Date(
          battle.completedAt ?? battle.updatedAt ?? battle.createdAt,
        ).toISOString(),
      });
    } else {
      const isChallenger = battle.challengerUserId === telegramUserId;
      const myScore = isChallenger ? (battle.challengerScore ?? 0) : (battle.opponentScore ?? 0);
      const theirScore = isChallenger ? (battle.opponentScore ?? 0) : (battle.challengerScore ?? 0);
      const outcome: 'won' | 'lost' | 'tie' =
        battle.winner === 'tie'
          ? 'tie'
          : (isChallenger && battle.winner === 'challenger') ||
              (!isChallenger && battle.winner === 'opponent')
            ? 'won'
            : 'lost';
      merged.push({
        id: `legacy_battle_${battle.battleId}`,
        category: 'battle_match',
        direction: 'neutral',
        pinDelta: 0,
        balanceAfter: null,
        xpDelta: 0,
        title:
          outcome === 'won'
            ? 'Live 1v1 Battle · Victory'
            : outcome === 'tie'
              ? 'Live 1v1 Battle · Tie'
              : 'Live 1v1 Battle · Defeat',
        subtitle: `${myScore.toLocaleString()} vs ${theirScore.toLocaleString()} pts`,
        mode: 'live-battle',
        score: myScore,
        battleId: battle.battleId,
        result: outcome,
        createdAt: new Date(
          battle.completedAt ?? battle.updatedAt ?? battle.createdAt,
        ).toISOString(),
      });
    }
  }

  merged.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  let totalEarnedPins = 0;
  let totalSpentPins = 0;
  for (const item of merged) {
    if (item.pinDelta > 0) totalEarnedPins += item.pinDelta;
    if (item.pinDelta < 0) totalSpentPins += Math.abs(item.pinDelta);
  }

  const filtered = merged.filter((item) => {
    if (filter === 'pins') {
      return item.pinDelta !== 0;
    }
    if (filter === 'matches') {
      return (
        item.category === 'run_reward' ||
        item.category === 'battle_match' ||
        item.category === 'group_podium'
      );
    }
    return true;
  });

  const startIndex = (page - 1) * limit;
  const items = filtered.slice(startIndex, startIndex + limit);
  const hasMore = startIndex + items.length < filtered.length;

  return {
    items,
    currentPins: profile?.pins ?? 0,
    totalEarnedPins,
    totalSpentPins,
    page,
    limit,
    hasMore,
  };
}
