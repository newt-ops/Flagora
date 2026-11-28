export type TransactionCategory =
  | 'run_reward'
  | 'battle_match'
  | 'group_podium'
  | 'streak_milestone'
  | 'streak_save'
  | 'referral_bonus'
  | 'referral_welcome';

export type TransactionDirection = 'credit' | 'debit' | 'neutral';

export type HistoryFilterType = 'all' | 'pins' | 'matches';

export interface ActivityHistoryItem {
  id: string;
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
  createdAt: string;
}

export interface ActivityHistoryResponse {
  items: ActivityHistoryItem[];
  currentPins: number;
  totalEarnedPins: number;
  totalSpentPins: number;
  page: number;
  limit: number;
  hasMore: boolean;
}
