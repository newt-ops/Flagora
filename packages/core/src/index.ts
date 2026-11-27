export interface PlayerProfile {
  telegramUserId: number;
  username?: string | null;
  firstName: string;
  lastName?: string | null;
  photoUrl?: string | null;
  pins: number;
  xp: number;
  level: number;
  currentStreak: number;
  longestStreak: number;
  gamesPlayed: number;
  bestScore: number;
  lastPlayedDate: string | null;
  lastStreakClaimDate?: string | null;
  weeklyStreakDays?: string[];
  referredBy?: number | null;
  referralCount?: number;
  battleRating?: number;
  currentSeason?: string | null;
  tier4CorrectCount?: number;
  pinnedIsoCodes?: string[];
  isVerified?: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface RunHistoryItem {
  runId: string;
  mode: string;
  score: number;
  totalScore: number;
  date: string;
  correctCount: number;
  timeUsedMs: number;
  xpEarned: number;
  pinsEarned: number;
}

export interface RunHistoryResponse {
  runs: RunHistoryItem[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface SessionResponse {
  sessionToken: string;
  profile: PlayerProfile;
}

export interface ProfileResponse {
  profile: PlayerProfile;
}

export interface ProStatusResponse {
  isActive: boolean;
  currentPeriodEnd: string | Date | null;
  perks?: string[];
}

export interface CreateInvoiceLinkResponse {
  invoiceLink: string;
}

export * from './data/flags.js';
export * from './logic/scoring.js';
export * from './logic/progression.js';
export * from './logic/streak.js';
export * from './contracts/leaderboard.js';
export * from './contracts/profile.js';
export * from './contracts/daily.js';
export * from './contracts/challenge.js';
export * from './contracts/battle.js';
export * from './contracts/rewards.js';
export * from './logic/rank.js';
export * from './contracts/referral.js';
