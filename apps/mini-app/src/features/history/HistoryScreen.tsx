import { useState } from 'react';
import type { ActiveBattleSummary, HistoryFilterType } from '@flagora/core';
import { CONTINENT_LABELS } from '@flagora/core';
import {
  Pins,
  History,
  Play,
  Swords,
  Users,
  Flame,
  Gift,
  Shield,
  Zap,
  Globe,
  Trophy,
  Loader2,
  ArrowRight,
  X,
} from '../../components/ui/icons.js';
import { useActivityHistory } from '../../hooks/useActivityHistory.js';
import {
  groupHistoryByDay,
  formatTransactionAmount,
  formatTransactionTime,
} from './historyHelpers.js';
import { CardSkeleton } from '../../components/ui/Skeletons.js';
import { ErrorState } from '../../components/ui/ErrorState.js';

interface HistoryScreenProps {
  sessionToken: string;
  activeBattles?: ActiveBattleSummary[];
  onRejoinBattle?: (battleId: string) => void;
  onCancelBattle?: (battleId: string) => Promise<void> | void;
  onOpenBattleResult?: (battleId: string) => void;
}

function TransactionCategoryIcon({ category, mode }: { category: string; mode?: string }) {
  if (category === 'streak_save') {
    return <Shield className="h-4 w-4 text-tg-destructive" />;
  }
  if (category === 'streak_milestone') {
    return <Flame className="h-4 w-4 text-tg-button" />;
  }
  if (category === 'referral_bonus' || category === 'referral_welcome') {
    return <Gift className="h-4 w-4 text-tg-button" />;
  }
  if (category === 'group_podium') {
    return <Users className="h-4 w-4 text-tg-button" />;
  }
  if (category === 'battle_match') {
    return <Zap className="h-4 w-4 text-tg-button" />;
  }
  if (mode === 'daily') {
    return <Trophy className="h-4 w-4 text-tg-button" />;
  }
  if (mode === 'custom') {
    return <Globe className="h-4 w-4 text-tg-button" />;
  }
  if (mode === 'challenge') {
    return <Swords className="h-4 w-4 text-tg-button" />;
  }
  return <Play className="h-4 w-4 text-tg-button" />;
}

export function HistoryScreen({
  sessionToken,
  activeBattles = [],
  onRejoinBattle,
  onCancelBattle,
  onOpenBattleResult,
}: HistoryScreenProps) {
  const [filter, setFilter] = useState<HistoryFilterType>('all');
  const [cancelingId, setCancelingId] = useState<string | null>(null);
  const { items, summary, hasMore, isLoading, isLoadingMore, error, loadMore, refetch } =
    useActivityHistory(sessionToken, filter);

  const grouped = groupHistoryByDay(items);
  const filterTabs: { id: HistoryFilterType; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'pins', label: 'Pins' },
    { id: 'matches', label: 'Matches' },
  ];

  const handleCancelClick = async (battleId: string) => {
    if (!onCancelBattle || cancelingId) return;
    setCancelingId(battleId);
    try {
      await onCancelBattle(battleId);
    } finally {
      setCancelingId(null);
    }
  };

  return (
    <div className="flex w-full max-w-md mx-auto flex-col gap-3 text-tg-text pb-28">
      <div className="rounded-2xl bg-tg-section p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-tg-hint">
              Pin Account Balance
            </span>
            <div className="mt-1 flex items-center gap-2">
              <Pins className="h-5 w-5 text-tg-button" />
              <span className="text-3xl font-black tracking-tight tabular-nums text-tg-text">
                {summary.currentPins.toLocaleString()}
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-tg-hint">Pins</span>
            </div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-tg-secondary-bg text-tg-button">
            <History className="h-5 w-5" />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-tg-secondary-bg px-3 py-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-tg-hint">
              Total In
            </span>
            <p className="mt-0.5 text-sm font-extrabold tabular-nums text-tg-button">
              +{summary.totalEarnedPins.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl bg-tg-secondary-bg px-3 py-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-tg-hint">
              Total Out
            </span>
            <p className="mt-0.5 text-sm font-extrabold tabular-nums text-tg-text">
              -{summary.totalSpentPins.toLocaleString()}
            </p>
          </div>
        </div>
      </div>

      {activeBattles.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="px-1 text-[11px] font-bold uppercase tracking-wider text-tg-hint">
            Active & Open Battles
          </h2>
          {activeBattles.map((battle) => {
            const region = CONTINENT_LABELS[battle.continent] ?? battle.continent;
            const statusText =
              battle.status === 'in_progress'
                ? 'Live Match'
                : battle.status === 'ready'
                  ? 'Opponent Joined'
                  : 'Waiting in Lobby';
            const canCancel =
              battle.isHost && (battle.status === 'waiting' || battle.status === 'ready');

            return (
              <div
                key={battle.battleId}
                className="flex items-center justify-between gap-2 rounded-2xl bg-tg-section p-3.5 shadow-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-tg-button/15 text-tg-button">
                    {battle.isGroupBattle ? (
                      <Users className="h-4 w-4" />
                    ) : (
                      <Zap className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 text-left">
                    <p className="text-xs font-bold text-tg-text truncate">
                      {battle.isGroupBattle ? 'Group Battle' : 'Live 1v1 Battle'} · {statusText}
                    </p>
                    <p className="text-[11px] text-tg-hint truncate">
                      {region} · {battle.flagCount} Flags · {battle.durationSeconds}s
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {canCancel && onCancelBattle && (
                    <button
                      type="button"
                      onClick={() => void handleCancelClick(battle.battleId)}
                      disabled={cancelingId === battle.battleId}
                      aria-label="Cancel match"
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-tg-secondary-bg text-tg-destructive hover:opacity-85 disabled:opacity-50"
                    >
                      {cancelingId === battle.battleId ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <X className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                  {onRejoinBattle && (
                    <button
                      type="button"
                      onClick={() => onRejoinBattle(battle.battleId)}
                      className="flex h-8 items-center gap-1 rounded-lg bg-tg-button px-2.5 text-xs font-bold text-tg-button-text shadow-sm active:scale-95"
                    >
                      <span>{battle.status === 'in_progress' ? 'Resume' : 'Rejoin'}</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-tg-section p-1.5">
        {filterTabs.map((tab) => {
          const isActive = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`h-9 rounded-xl text-xs font-bold transition-all ${
                isActive
                  ? 'bg-tg-button text-tg-button-text shadow-sm'
                  : 'text-tg-hint hover:text-tg-text'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {isLoading && <CardSkeleton message="Loading transaction ledger..." />}

      {!isLoading && error && (
        <ErrorState title="Could Not Load History" message={error} onRetry={refetch} />
      )}

      {!isLoading && !error && grouped.length === 0 && (
        <div className="flex flex-col items-center rounded-2xl bg-tg-section px-6 py-10 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-tg-secondary-bg text-tg-hint">
            <History className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-bold text-tg-text">No transactions yet</p>
          <p className="mt-1 text-xs text-tg-hint">
            Play runs, claim 7-day streaks, invite friends, or join battles to see every entry here.
          </p>
        </div>
      )}

      {!isLoading &&
        !error &&
        grouped.map((group) => (
          <div key={group.dateKey} className="flex flex-col gap-1.5">
            <span className="px-1 text-[11px] font-bold uppercase tracking-wider text-tg-hint">
              {group.label}
            </span>

            <div className="flex flex-col gap-1 rounded-2xl bg-tg-section p-2">
              {group.items.map((item) => {
                const amount = formatTransactionAmount(item);
                const isClickableBattle = Boolean(item.battleId && onOpenBattleResult);
                const amountBadgeClass =
                  amount.tone === 'credit'
                    ? 'bg-tg-button/15 text-tg-button'
                    : amount.tone === 'debit'
                      ? 'bg-tg-destructive/15 text-tg-destructive'
                      : 'bg-tg-secondary-bg text-tg-hint';

                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!isClickableBattle}
                    onClick={() => {
                      if (item.battleId && onOpenBattleResult) {
                        onOpenBattleResult(item.battleId);
                      }
                    }}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition-opacity ${
                      isClickableBattle ? 'hover:bg-tg-secondary-bg active:opacity-80' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-tg-secondary-bg">
                        <TransactionCategoryIcon category={item.category} mode={item.mode} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-tg-text truncate">{item.title}</p>
                        <p className="text-[11px] text-tg-hint truncate">
                          {item.subtitle} · {formatTransactionTime(item.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end shrink-0">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums ${amountBadgeClass}`}
                      >
                        {amount.text}
                        {item.pinDelta !== 0 ? ' Pins' : ''}
                      </span>
                      {item.balanceAfter !== null && item.balanceAfter !== undefined ? (
                        <span className="mt-0.5 text-[10px] font-medium tabular-nums text-tg-hint">
                          Bal: {item.balanceAfter.toLocaleString()}
                        </span>
                      ) : item.xpDelta > 0 ? (
                        <span className="mt-0.5 text-[10px] font-medium tabular-nums text-tg-hint">
                          +{item.xpDelta} XP
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}

      {hasMore && !isLoading && (
        <button
          type="button"
          onClick={loadMore}
          disabled={isLoadingMore}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-tg-section text-xs font-bold text-tg-button transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {isLoadingMore ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading more...</span>
            </>
          ) : (
            <span>Load More Transactions</span>
          )}
        </button>
      )}
    </div>
  );
}
