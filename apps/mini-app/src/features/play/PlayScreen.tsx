import { useState } from 'react';
import {
  Play,
  Flame,
  Trophy,
  Calendar,
  CheckCircle2,
  Swords,
  Zap,
  Coins as Pins,
  Globe,
  Sliders,
  Users,
  ArrowRight,
  X,
} from '../../components/ui/icons.js';
import { ButtonLoader } from '../../components/ui/ButtonLoader.js';
import type {
  ActiveBattleSummary,
  PlayerProfile,
  DailyChallengeStatusResponse,
  StreakStatusResponse,
} from '@flagora/core';
import { CONTINENT_LABELS, getDisplayName } from '@flagora/core';
import { getDailyResultSummary } from './dailyChallengeHelpers.js';
import { CustomGameModal, type CustomGameConfig } from './CustomGameModal.js';
import {
  GroupBattleCustomModal,
  type GroupBattleCustomConfig,
} from '../battle/GroupBattleCustomModal.js';
import { StreakSaveBanner } from '../profile/StreakSaveBanner.js';
import { VerifiedBadge } from '../../components/ui/VerifiedBadge.js';

interface PlayScreenProps {
  profile: PlayerProfile;
  dailyStatus?: DailyChallengeStatusResponse | null;
  streakStatus?: StreakStatusResponse | null;
  activeBattles?: ActiveBattleSummary[];
  sessionToken?: string | null;
  onPlayPractice: () => void;
  onStartDaily: () => void;
  onChallengeFriend: () => void;
  onBattleFriend: (config?: CustomGameConfig) => void;
  onStartGroupBattle?: (config: GroupBattleCustomConfig) => void;
  onRejoinBattle?: (battleId: string) => void;
  onCancelActiveBattle?: (battleId: string) => Promise<void> | void;
  onStartCustomGame?: (config: CustomGameConfig) => void;
  onViewDailyLeaderboard: () => void;
  onNavigateToProfile: () => void;
  isPro?: boolean;
  onRefetchProfile?: () => void;
  onRefetchStreakStatus?: () => void;
  onOpenStreakModal?: () => void;
  onStartFreshStreak?: () => void;
  isStarting?: boolean;
  isStartingDaily?: boolean;
  isStartingChallenge?: boolean;
  isStartingBattle?: boolean;
  isStartingGroupBattle?: boolean;
}

export function PlayScreen({
  profile,
  dailyStatus,
  streakStatus,
  activeBattles = [],
  sessionToken,
  onPlayPractice,
  onStartDaily,
  onChallengeFriend,
  onBattleFriend,
  onStartCustomGame,
  onRejoinBattle,
  onCancelActiveBattle,
  onViewDailyLeaderboard,
  onNavigateToProfile,
  isPro = false,
  onRefetchProfile,
  onRefetchStreakStatus,
  onOpenStreakModal,
  onStartFreshStreak,
  isStarting = false,
  isStartingDaily = false,
  isStartingChallenge = false,
  isStartingBattle = false,
  onStartGroupBattle,
  isStartingGroupBattle = false,
}: PlayScreenProps) {
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [isLiveBattleModalOpen, setIsLiveBattleModalOpen] = useState(false);
  const [isGroupCustomModalOpen, setIsGroupCustomModalOpen] = useState(false);
  const [cancelingBattleId, setCancelingBattleId] = useState<string | null>(null);
  const displayName = getDisplayName(profile);
  const firstName = profile.firstName || displayName;
  const initial = profile.firstName ? profile.firstName.charAt(0).toUpperCase() : 'P';
  const dailySummary = getDailyResultSummary(dailyStatus?.result ?? null);

  return (
    <div className="flex w-full max-w-md mx-auto flex-col gap-4 text-tg-text pb-28">
      <div
        role="button"
        tabIndex={0}
        onClick={onNavigateToProfile}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            onNavigateToProfile();
          }
        }}
        className="flex cursor-pointer items-center justify-between flex-wrap gap-2.5 rounded-2xl bg-tg-section p-4 shadow-none transition-opacity hover:opacity-95 active:scale-[0.99]"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
            {profile.photoUrl ? (
              <img
                src={profile.photoUrl}
                alt={firstName}
                className="h-10 w-10 rounded-full object-cover bg-tg-section"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-tg-button text-xl font-bold text-tg-button-text">
                {initial}
              </div>
            )}
          </div>
          <div className="flex flex-col text-left min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h1 className="text-base font-bold text-tg-text truncate">{firstName}</h1>
              {(profile.isVerified || isPro) && (
                <VerifiedBadge className="h-4 w-4 text-[#2AABEE]" />
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-tg-hint flex-wrap">
              <span>Level {profile.level}</span>
              {profile.username && (
                <span className="truncate">• @{profile.username.replace(/^@/, '')}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 rounded-full bg-tg-secondary-bg px-2.5 py-1 text-xs font-bold text-tg-text">
            <Pins className="h-3.5 w-3.5 text-tg-button" />
            <span>{profile.pins.toLocaleString()}</span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenStreakModal?.();
            }}
            aria-label="Open daily streak"
            className="flex items-center gap-1.5 rounded-full bg-tg-secondary-bg px-2.5 py-1 text-xs font-bold text-tg-text hover:opacity-85 active:scale-95 transition-all"
          >
            <Flame className="h-3.5 w-3.5 fill-current text-tg-button animate-float" />
            <span>{streakStatus?.currentStreak ?? profile.currentStreak}</span>
          </button>
        </div>
      </div>

      {streakStatus?.isAtRisk && (
        <StreakSaveBanner
          sessionToken={sessionToken}
          streakStatus={streakStatus}
          userPins={profile.pins}
          isPro={isPro}
          onSuccess={() => {
            onRefetchProfile?.();
            onRefetchStreakStatus?.();
          }}
          onStartFresh={onStartFreshStreak}
        />
      )}

      {activeBattles.length > 0 && onRejoinBattle && (
        <div className="flex flex-col gap-2">
          {activeBattles.map((battle) => {
            const region = CONTINENT_LABELS[battle.continent] ?? battle.continent;
            const statusText =
              battle.status === 'in_progress'
                ? 'Live Match in Progress'
                : battle.status === 'ready'
                  ? 'Opponent Joined · Ready'
                  : battle.isGroupBattle
                    ? `${battle.participantCount}/${battle.maxPlayers} Joined`
                    : 'Waiting for Opponent';
            const canCancel =
              battle.isHost && (battle.status === 'waiting' || battle.status === 'ready');

            return (
              <div
                key={battle.battleId}
                className="flex flex-col gap-3 rounded-2xl bg-tg-section p-4 shadow-sm ring-1 ring-tg-button/35"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-tg-button/15 text-tg-button">
                      {battle.isGroupBattle ? (
                        <Users className="h-4 w-4" />
                      ) : (
                        <Zap className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 text-left">
                      <p className="text-xs font-bold text-tg-text truncate">
                        {battle.isGroupBattle ? 'Active Group Battle' : 'Active 1v1 Battle'}
                      </p>
                      <p className="text-[11px] text-tg-hint truncate">
                        {region} · {battle.flagCount} Flags · {battle.durationSeconds}s
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-tg-button/15 px-2.5 py-0.5 text-[10px] font-bold text-tg-button">
                    {statusText}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onRejoinBattle(battle.battleId)}
                    className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-tg-button px-3 text-xs font-bold text-tg-button-text shadow-sm active:scale-[0.98]"
                  >
                    <span>{battle.status === 'in_progress' ? 'Resume Match' : 'Rejoin Lobby'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  {canCancel && onCancelActiveBattle && (
                    <button
                      type="button"
                      disabled={cancelingBattleId === battle.battleId}
                      onClick={async () => {
                        setCancelingBattleId(battle.battleId);
                        try {
                          await onCancelActiveBattle(battle.battleId);
                        } finally {
                          setCancelingBattleId(null);
                        }
                      }}
                      aria-label="Cancel active battle"
                      className="flex h-9 items-center justify-center gap-1 rounded-xl bg-tg-secondary-bg px-3 text-xs font-bold text-tg-destructive hover:opacity-85 disabled:opacity-50"
                    >
                      {cancelingBattleId === battle.battleId ? (
                        <ButtonLoader className="text-tg-destructive" />
                      ) : (
                        <>
                          <X className="h-3.5 w-3.5" />
                          <span>Cancel</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="rounded-2xl bg-tg-section p-5 shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-tg-button/10 text-tg-button">
              <Calendar className="h-4 w-4" />
            </div>
            <div className="text-left min-w-0">
              <h2 className="text-sm font-bold text-tg-text truncate">Daily Challenge</h2>
              <p className="text-[11px] text-tg-hint truncate">10 daily flags for all players</p>
            </div>
          </div>

          {dailyStatus?.attempted ? (
            <span className="flex items-center gap-1 rounded-full bg-tg-secondary-bg px-2.5 py-0.5 text-[11px] font-semibold text-tg-hint shrink-0">
              <CheckCircle2 className="h-3 w-3" />
              Completed
            </span>
          ) : (
            <span className="rounded-full bg-tg-button/15 px-2.5 py-0.5 text-[11px] font-bold text-tg-button shrink-0 animate-pulse-glow">
              Available
            </span>
          )}
        </div>

        {dailyStatus?.attempted ? (
          <div className="mt-4 flex flex-col gap-2.5">
            {dailySummary && (
              <div className="flex items-center justify-between rounded-xl bg-tg-secondary-bg px-3.5 py-2.5 text-xs">
                <div>
                  <span className="font-extrabold text-tg-text">{dailySummary.scoreText}</span>
                  <span className="ml-2 text-tg-hint">{dailySummary.correctText}</span>
                </div>
                <span className="text-tg-hint">{dailySummary.timeText}</span>
              </div>
            )}

            <button
              type="button"
              onClick={onViewDailyLeaderboard}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-tg-secondary-bg font-bold text-tg-text transition-opacity hover:opacity-90 active:opacity-75"
            >
              <Trophy className="h-4 w-4 text-tg-button" />
              <span>View Daily Leaderboard</span>
            </button>
          </div>
        ) : (
          <div className="mt-4">
            <button
              type="button"
              onClick={onStartDaily}
              disabled={isStartingDaily}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-tg-button font-bold text-tg-button-text shadow-sm transition-opacity hover:opacity-90 active:opacity-75 disabled:pointer-events-none disabled:opacity-50"
            >
              {isStartingDaily ? (
                <ButtonLoader className="text-tg-button-text" />
              ) : (
                <Play className="h-4 w-4 fill-current shrink-0" />
              )}
              <span>{isStartingDaily ? 'Starting Challenge...' : 'Play Daily Challenge'}</span>
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-tg-hint">Game Modes</h2>

        <div className="rounded-2xl bg-tg-section p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tg-button/10 text-tg-button">
                <Play className="h-5 w-5 fill-current" />
              </div>
              <div className="text-left min-w-0">
                <h3 className="text-sm font-bold text-tg-text truncate">Practice Solo</h3>
                <p className="text-xs text-tg-hint truncate">
                  60s speed blitz with combo multipliers
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onPlayPractice?.()}
            disabled={isStarting}
            className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-tg-button font-bold text-tg-button-text shadow-sm transition-all hover:opacity-90 active:scale-[0.98] active:opacity-75 disabled:pointer-events-none disabled:opacity-50"
          >
            {isStarting ? (
              <ButtonLoader className="text-tg-button-text" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current shrink-0" />
            )}
            <span>{isStarting ? 'Starting...' : 'Play Solo'}</span>
          </button>
        </div>

        <div className="rounded-2xl bg-tg-section p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tg-button/10 text-tg-button">
                <Globe className="h-5 w-5 animate-float" />
              </div>
              <div className="text-left min-w-0">
                <h3 className="text-sm font-bold text-tg-text truncate">Custom Mode</h3>
                <p className="text-xs text-tg-hint truncate">
                  Choose continents, flag count & timer
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsCustomModalOpen(true)}
            className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-tg-secondary-bg font-bold text-tg-text shadow-sm transition-all hover:opacity-90 active:scale-[0.98] active:opacity-75"
          >
            <Sliders className="h-3.5 w-3.5 text-tg-button" />
            <span>Customize & Play</span>
          </button>
        </div>

        <div className="rounded-2xl bg-tg-section p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tg-button/10 text-tg-button">
                <Zap className="h-5 w-5 animate-float text-tg-button" />
              </div>
              <div className="text-left min-w-0">
                <h3 className="text-sm font-bold text-tg-text truncate">Live 1v1 Battle</h3>
                <p className="text-xs text-tg-hint truncate">Real-time head-to-head multiplayer</p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsLiveBattleModalOpen(true)}
            disabled={isStartingBattle}
            className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-tg-button font-bold text-tg-button-text shadow-sm transition-all hover:opacity-90 active:scale-[0.98] active:opacity-75 disabled:pointer-events-none disabled:opacity-50"
          >
            {isStartingBattle ? (
              <ButtonLoader className="text-tg-button-text" />
            ) : (
              <Zap className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{isStartingBattle ? 'Creating Battle...' : 'Customize & Battle Live'}</span>
          </button>
        </div>

        <div className="rounded-2xl bg-tg-section p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tg-button/10 text-tg-button">
                <Swords className="h-5 w-5 animate-float" />
              </div>
              <div className="text-left min-w-0">
                <h3 className="text-sm font-bold text-tg-text truncate">Duel a Friend</h3>
                <p className="text-xs text-tg-hint truncate">
                  Send a challenge score to any Telegram chat
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onChallengeFriend}
            disabled={isStartingChallenge}
            className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-tg-button font-bold text-tg-button-text shadow-sm transition-all hover:opacity-90 active:scale-[0.98] active:opacity-75 disabled:pointer-events-none disabled:opacity-50"
          >
            {isStartingChallenge ? (
              <ButtonLoader className="text-tg-button-text" />
            ) : (
              <Swords className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{isStartingChallenge ? 'Creating Challenge...' : 'Start Duel'}</span>
          </button>
        </div>

        {onStartGroupBattle && (
          <div className="rounded-2xl bg-tg-section p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tg-button/10 text-tg-button">
                  <Users className="h-5 w-5 animate-float" />
                </div>
                <div className="text-left min-w-0">
                  <h3 className="text-sm font-bold text-tg-text truncate">
                    Group Battle (2–15 Players)
                  </h3>
                  <p className="text-xs text-tg-hint truncate">
                    Host a multiplayer room for friends or groups
                  </p>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsGroupCustomModalOpen(true)}
              disabled={isStartingGroupBattle}
              className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-tg-button font-bold text-tg-button-text shadow-sm transition-all hover:opacity-90 active:scale-[0.98] active:opacity-75 disabled:pointer-events-none disabled:opacity-50"
            >
              {isStartingGroupBattle ? (
                <ButtonLoader className="text-tg-button-text" />
              ) : (
                <Users className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>
                {isStartingGroupBattle ? 'Creating Group Lobby...' : 'Customize & Host Battle'}
              </span>
            </button>
          </div>
        )}
      </div>

      <CustomGameModal
        isOpen={isCustomModalOpen}
        onClose={() => setIsCustomModalOpen(false)}
        onStart={(config) => {
          setIsCustomModalOpen(false);
          onStartCustomGame?.(config);
        }}
        loading={isStarting}
      />

      <CustomGameModal
        isOpen={isLiveBattleModalOpen}
        onClose={() => setIsLiveBattleModalOpen(false)}
        onStart={(config) => {
          setIsLiveBattleModalOpen(false);
          onBattleFriend(config);
        }}
        loading={isStartingBattle}
        title="Live 1v1 Battle"
        ctaIcon="zap"
        finalActionLabel={(flags, secs) => `Create 1v1 Battle (${flags} Flags • ${secs}s)`}
      />

      <GroupBattleCustomModal
        isOpen={isGroupCustomModalOpen}
        onClose={() => setIsGroupCustomModalOpen(false)}
        onStart={(config) => {
          setIsGroupCustomModalOpen(false);
          onStartGroupBattle?.(config);
        }}
        loading={isStartingGroupBattle}
      />
    </div>
  );
}
