export const STREAK_SAVE_PIN_COST = 50;

export interface StreakStatusResponse {
  isAtRisk: boolean;
  currentStreak: number;
  longestStreak: number;
  lastPlayedDate: string | null;
  lastStreakClaimDate?: string | null;
  hasClaimedToday?: boolean;
  canClaimToday?: boolean;
  previousStreak?: number;
  nextStreak?: number;
  daysSinceLastPlayed?: number | null;
  weeklyStreakDays?: string[];
  claimRewardPins?: number;
}

export interface StreakClaimResponse {
  ok: true;
  claimed: boolean;
  alreadyClaimed: boolean;
  previousStreak: number;
  currentStreak: number;
  longestStreak: number;
  pinsEarned: number;
  pins: number;
  lastPlayedDate: string;
  lastStreakClaimDate: string;
  weeklyStreakDays: string[];
}

export interface StreakSaveSuccessResponse {
  ok: true;
  saved: true;
  pinsDeducted: number;
  pins: number;
  currentStreak: number;
  longestStreak: number;
  lastPlayedDate: string;
  telegramUserId: number;
}

export interface StreakSaveErrorResponse {
  error: string;
  message: string;
}
