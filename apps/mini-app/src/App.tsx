import { useEffect, useState, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getUtcDateString,
  type StartRunResponse,
  type FinishRunResponse,
  type ChallengeInfoResponse,
  type BattleInfoResponse,
  type BattleStartPayload,
  type BattleFinishedPayload,
  type CreateBattleOptions,
} from '@flagora/core';
import { useProfile } from './hooks/useProfile.js';
import { useStore } from './store/useStore.js';
import { useGameRun } from './hooks/useGameRun.js';
import { useDailyChallenge } from './hooks/useDailyChallenge.js';
import { useStreakStatus } from './hooks/useStreakStatus.js';
import { useBattleSocket } from './hooks/useBattleSocket.js';
import { useProStatus } from './hooks/useProStatus.js';
import { useDeepLinkLoader, type AppScreenName } from './hooks/useDeepLinkLoader.js';
import { useBattleFallbackPoller } from './hooks/useBattleFallbackPoller.js';
import { useActiveBattles } from './hooks/useActiveBattles.js';
import {
  createChallenge,
  getChallengeInfo,
  acceptChallenge,
  rematchChallenge,
  createBattle,
  createGroupBattle,
  getBattleInfo,
  joinBattle,
  joinGroupBattle,
  cancelBattle,
  claimDailyStreak,
} from './services/apiClient.js';
import { shareChallenge } from './features/challenge/challengeShareHelpers.js';
import { ProfileCard } from './features/profile/ProfileCard.js';
import { GameScreen } from './features/game/GameScreen.js';
import { ResultsScreen } from './features/game/ResultsScreen.js';
import { LeaderboardScreen } from './features/leaderboard/LeaderboardScreen.js';
import { HistoryScreen } from './features/history/HistoryScreen.js';
import { ChallengeLandingScreen } from './features/challenge/ChallengeLandingScreen.js';
import { HeadToHeadResultScreen } from './features/challenge/HeadToHeadResultScreen.js';
import { BattleLobbyScreen } from './features/battle/BattleLobbyScreen.js';
import { LiveBattleScreen } from './features/battle/LiveBattleScreen.js';
import { BattleResultScreen } from './features/battle/BattleResultScreen.js';
import { ErrorState } from './components/ui/ErrorState.js';
import { NonTelegramFallback } from './features/profile/NonTelegramFallback.js';
import { PlayScreen } from './features/play/PlayScreen.js';
import type { GroupBattleCustomConfig } from './features/battle/GroupBattleCustomModal.js';
import { BottomNav, type NavTab } from './components/ui/BottomNav.js';
import { PlaySkeleton, CardSkeleton } from './components/ui/Skeletons.js';
import { ToastContainer } from './components/ui/ToastNotification.js';
import { toast } from './store/toastStore.js';
import { DailyStreakModal } from './features/profile/DailyStreakModal.js';
import { initTelegramWebApp, syncTelegramBackButton } from './telegram/telegramWebApp.js';

export function App() {
  const queryClient = useQueryClient();
  const { profile, isLoading, error, isNotInTelegram, refetch } = useProfile();
  const { sessionToken, setProfile } = useStore();
  const { startRun, isStarting } = useGameRun();
  const { dailyStatus, startDaily, isStartingDaily } = useDailyChallenge(sessionToken);
  const { streakStatus, refetchStreakStatus } = useStreakStatus(sessionToken);
  const { proStatus, isPro, refetchProStatus } = useProStatus(sessionToken);
  const { activeBattles, refetchActiveBattles } = useActiveBattles(sessionToken);

  const [screen, setScreen] = useState<AppScreenName>('profile');
  const [runMode, setRunMode] = useState<'practice' | 'daily' | 'challenge' | 'custom'>('practice');
  const [activeTab, setActiveTab] = useState<NavTab>('play');
  const [activeRole, setActiveRole] = useState<'challenger' | 'opponent' | null>(null);
  const [leaderboardMode, setLeaderboardMode] = useState<'global' | 'daily'>('global');
  const [currentRun, setCurrentRun] = useState<StartRunResponse | null>(null);
  const [lastResult, setLastResult] = useState<FinishRunResponse | null>(null);
  const [activeChallengeId, setActiveChallengeId] = useState<string | null>(null);
  const [activeChallengeInfo, setActiveChallengeInfo] = useState<ChallengeInfoResponse | null>(
    null,
  );
  const [isStartingChallenge, setIsStartingChallenge] = useState(false);
  const [isAcceptingChallenge, setIsAcceptingChallenge] = useState(false);
  const [isStartingRematch, setIsStartingRematch] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const [activeBattleId, setActiveBattleId] = useState<string | null>(null);
  const [activeBattleInfo, setActiveBattleInfo] = useState<BattleInfoResponse | null>(null);
  const [activeBattleStart, setActiveBattleStart] = useState<BattleStartPayload | null>(null);
  const [activeBattleFinished, setActiveBattleFinished] = useState<BattleFinishedPayload | null>(
    null,
  );
  const [isStartingBattle, setIsStartingBattle] = useState(false);
  const [lastBattleConfig, setLastBattleConfig] = useState<CreateBattleOptions | undefined>(
    undefined,
  );
  const [isStartingGroupBattle, setIsStartingGroupBattle] = useState(false);
  const [isStreakModalOpen, setIsStreakModalOpen] = useState(false);
  const [streakForceReset, setStreakForceReset] = useState(false);
  const autoShownStreakKeyRef = useRef<string | null>(null);

  const {
    isConnecting: isBattleSocketConnecting,
    isReconnecting: isBattleSocketReconnecting,
    bothPlayersPresent: isBattleBothPresent,
    opponentJoined: battleOpponentJoined,
    isReady: isBattleReady,
    challengerReady: isBattleChallengerReady,
    opponentReady: isBattleOpponentReady,
    countdown: battleCountdown,
    startPayload: battleStartPayload,
    opponentProgress: battleOpponentProgress,
    finishedPayload: battleFinishedPayload,
    groupRankings: battleGroupRankings,
    groupPodium: battleGroupPodium,
    groupParticipants: battleGroupParticipants,
    error: battleSocketError,
    sendReady: sendBattleReady,
    submitAnswer: submitBattleAnswer,
    startGroupBattle,
    leaveGroupLobby,
  } = useBattleSocket({
    sessionToken,
    battleId: activeBattleId,
    onBattleStart: (payload) => {
      setActiveBattleStart(payload);
      setScreen('battle_live');
    },
    onBattleFinished: (payload) => {
      setActiveBattleFinished(payload);
      setScreen('battle_result');
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      void queryClient.invalidateQueries({ queryKey: ['streak-status'] });
    },
    onGroupBattleFinished: () => {
      setScreen('battle_result');
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      void queryClient.invalidateQueries({ queryKey: ['streak-status'] });
    },
  });

  const handleBattleFallbackCompleted = useCallback(
    (info: BattleInfoResponse, finishedPayload?: BattleFinishedPayload) => {
      setActiveBattleInfo(info);
      if (finishedPayload) {
        setActiveBattleFinished(finishedPayload);
      }
      setScreen('battle_result');
    },
    [],
  );

  const { checkBattleFinishedFallback } = useBattleFallbackPoller({
    isActive: screen === 'battle_live',
    sessionToken,
    battleId: activeBattleId,
    onCompleted: handleBattleFallbackCompleted,
  });

  const handleBattleDeepLinkResolved = useCallback(
    (payload: {
      battleId: string;
      info: BattleInfoResponse;
      screen: 'battle_lobby' | 'battle_live' | 'battle_result';
      startPayload?: BattleStartPayload;
    }) => {
      setActiveBattleId(payload.battleId);
      setActiveBattleInfo(payload.info);
      if (payload.startPayload) {
        setActiveBattleStart(payload.startPayload);
      }
      setScreen(payload.screen);
    },
    [],
  );

  const handleChallengeDeepLinkResolved = useCallback(
    (payload: {
      challengeId: string;
      info: ChallengeInfoResponse;
      screen: 'challenge_landing' | 'head_to_head';
    }) => {
      setActiveChallengeId(payload.challengeId);
      setActiveChallengeInfo(payload.info);
      setScreen(payload.screen);
    },
    [],
  );

  const { isLoadingChallengeInfo, isLoadingBattleInfo } = useDeepLinkLoader({
    sessionToken,
    profile,
    onBattleResolved: handleBattleDeepLinkResolved,
    onChallengeResolved: handleChallengeDeepLinkResolved,
    onError: setStartError,
  });

  const handleStartPractice = async (
    rawOptions?:
      | {
          continent?: string;
          flagCount?: number;
          durationSeconds?: number;
        }
      | unknown,
  ) => {
    if (!sessionToken) return;
    setStartError(null);

    const isOptionsObject =
      rawOptions &&
      typeof rawOptions === 'object' &&
      !('nativeEvent' in (rawOptions as Record<string, unknown>)) &&
      !('target' in (rawOptions as Record<string, unknown>));

    const options = isOptionsObject
      ? (rawOptions as { continent?: string; flagCount?: number; durationSeconds?: number })
      : undefined;

    try {
      const run = await startRun(sessionToken, options);
      setRunMode(
        options?.continent || options?.flagCount || options?.durationSeconds
          ? 'custom'
          : 'practice',
      );
      setCurrentRun(run);
      setScreen('playing');
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Failed to start run');
    }
  };

  const handleStartDaily = async () => {
    if (!sessionToken) return;
    setStartError(null);
    try {
      const run = await startDaily();
      setRunMode('daily');
      setCurrentRun(run);
      setScreen('playing');
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Failed to start daily challenge');
    }
  };

  const handleStartChallenge = async () => {
    if (!sessionToken) return;
    setStartError(null);
    setIsStartingChallenge(true);
    try {
      const response = await createChallenge(sessionToken);
      setActiveChallengeId(response.challengeId);
      setActiveRole('challenger');
      setRunMode('challenge');
      setCurrentRun(response);
      setScreen('playing');
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Failed to start challenge');
    } finally {
      setIsStartingChallenge(false);
    }
  };

  const handleAcceptChallenge = async () => {
    if (!sessionToken || !activeChallengeId) return;
    setStartError(null);
    setIsAcceptingChallenge(true);
    try {
      const response = await acceptChallenge(sessionToken, activeChallengeId);
      setActiveRole('opponent');
      setRunMode('challenge');
      setCurrentRun(response);
      setScreen('playing');
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Failed to accept challenge');
    } finally {
      setIsAcceptingChallenge(false);
    }
  };

  const handleRematch = async () => {
    if (!sessionToken || !activeChallengeId) return;
    setStartError(null);
    setIsStartingRematch(true);
    try {
      const response = await rematchChallenge(sessionToken, activeChallengeId);
      setActiveChallengeId(response.challengeId);
      setActiveRole('challenger');
      setRunMode('challenge');
      setCurrentRun(response);
      setScreen('playing');
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Failed to create rematch');
    } finally {
      setIsStartingRematch(false);
    }
  };

  const handleShareChallenge = () => {
    if (!activeChallengeId || !lastResult) return;
    shareChallenge(activeChallengeId, lastResult.totalScore, undefined, sessionToken);
  };

  const handleFinishGame = async (result: FinishRunResponse) => {
    setLastResult(result);
    void queryClient.invalidateQueries({ queryKey: ['profile'] });
    void queryClient.invalidateQueries({ queryKey: ['leaderboard'] });
    void queryClient.invalidateQueries({ queryKey: ['daily', 'status'] });
    void queryClient.invalidateQueries({ queryKey: ['badges', 'me'] });
    void queryClient.invalidateQueries({ queryKey: ['streak-status'] });

    if (runMode === 'challenge' && activeChallengeId && activeRole === 'opponent' && sessionToken) {
      try {
        const updatedInfo = await getChallengeInfo(sessionToken, activeChallengeId);
        setActiveChallengeInfo(updatedInfo);
        setScreen('head_to_head');
        return;
      } catch {
        void 0;
      }
    }

    setScreen('results');
  };

  const launchBattleLobby = async (config?: CreateBattleOptions, resetResultState = false) => {
    if (!sessionToken) return;
    setStartError(null);
    setIsStartingBattle(true);
    if (resetResultState) {
      setActiveBattleStart(null);
      setActiveBattleFinished(null);
    } else {
      setLastBattleConfig(config);
    }
    try {
      const response = await createBattle(sessionToken, config);
      setActiveBattleId(response.battleId);
      const info = await getBattleInfo(sessionToken, response.battleId);
      setActiveBattleInfo(info);
      refetchActiveBattles();
      setScreen('battle_lobby');
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Failed to create battle');
    } finally {
      setIsStartingBattle(false);
    }
  };

  const handleStartGroupBattle = async (config?: GroupBattleCustomConfig | number) => {
    if (!sessionToken) return;
    setStartError(null);
    setIsStartingGroupBattle(true);
    try {
      const response = await createGroupBattle(sessionToken, config);
      setActiveBattleId(response.battleId);
      const info = await getBattleInfo(sessionToken, response.battleId);
      setActiveBattleInfo(info);
      refetchActiveBattles();
      setScreen('battle_lobby');
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Failed to create group battle');
    } finally {
      setIsStartingGroupBattle(false);
    }
  };

  const handleOpenBattleById = async (battleId: string) => {
    if (!sessionToken || !profile) return;
    setStartError(null);
    try {
      let info = await getBattleInfo(sessionToken, battleId);
      if (info.status === 'expired') {
        toast.info('This match has expired');
        refetchActiveBattles();
        return;
      }

      const isGroup = Boolean(info.isGroupBattle);
      const isParticipant = isGroup
        ? Boolean(info.participants?.some((p) => p.userId === profile.telegramUserId))
        : Boolean(info.isChallenger || info.opponentUserId === profile.telegramUserId);

      if (info.status === 'completed') {
        setActiveBattleId(info.battleId);
        setActiveBattleInfo(info);
        setActiveBattleFinished(null);
        setScreen('battle_result');
        return;
      }

      if (info.status === 'in_progress' && isParticipant && info.flags && info.flags.length > 0) {
        setActiveBattleId(info.battleId);
        setActiveBattleInfo(info);
        setActiveBattleStart({
          battleId: info.battleId,
          startedAt:
            typeof info.startedAt === 'string'
              ? info.startedAt
              : info.startedAt
                ? new Date(info.startedAt).toISOString()
                : new Date().toISOString(),
          runDurationMs: (info.durationSeconds ?? 60) * 1000,
          flags: info.flags,
          challengerRunId: info.myRunId || '',
          opponentRunId: '',
        });
        setScreen('battle_live');
        return;
      }

      if (info.isJoinable && !isParticipant) {
        if (isGroup) {
          await joinGroupBattle(sessionToken, info.battleId);
        } else {
          await joinBattle(sessionToken, info.battleId);
        }
        info = await getBattleInfo(sessionToken, info.battleId);
      }

      setActiveBattleId(info.battleId);
      setActiveBattleInfo(info);
      setActiveBattleStart(null);
      setActiveBattleFinished(null);
      setScreen('battle_lobby');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to open battle');
      refetchActiveBattles();
    }
  };

  const handleCancelActiveBattle = async (battleId: string) => {
    if (!sessionToken) return;
    try {
      await cancelBattle(sessionToken, battleId);
      toast.success('Battle canceled');
      refetchActiveBattles();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to cancel battle');
    }
  };

  const handleBackToProfile = () => {
    setScreen('profile');
    setActiveTab('play');
    setCurrentRun(null);
    setLastResult(null);
    setStartError(null);
    setActiveChallengeId(null);
    setActiveChallengeInfo(null);
    setActiveRole(null);
    setActiveBattleId(null);
    setActiveBattleInfo(null);
    setActiveBattleStart(null);
    setActiveBattleFinished(null);
    refetchActiveBattles();
  };

  const handleOpenLeaderboardTab = (mode: 'global' | 'daily') => {
    setLeaderboardMode(mode);
    setActiveTab('leaderboard');
    setScreen('profile');
  };

  useEffect(() => {
    initTelegramWebApp();
  }, []);

  useEffect(() => {
    return syncTelegramBackButton(screen !== 'profile' || activeTab !== 'play', () => {
      if (
        screen === 'battle_lobby' &&
        activeBattleInfo?.isGroupBattle &&
        activeBattleInfo.hostUserId !== profile?.telegramUserId
      ) {
        void leaveGroupLobby().finally(handleBackToProfile);
      } else {
        handleBackToProfile();
      }
    });
  }, [screen, activeTab, activeBattleInfo, profile?.telegramUserId, leaveGroupLobby]);

  useEffect(() => {
    if (
      !profile ||
      !streakStatus ||
      !sessionToken ||
      isLoading ||
      isLoadingChallengeInfo ||
      isLoadingBattleInfo ||
      screen !== 'profile'
    ) {
      return;
    }

    const sessionKey = `${profile.telegramUserId}:${getUtcDateString()}`;
    const hasPendingClaim = Boolean(streakStatus.canClaimToday ?? !streakStatus.hasClaimedToday);
    if (!hasPendingClaim) return;

    const daysMissed = streakStatus.daysSinceLastPlayed ?? 0;
    if (streakStatus.isAtRisk && daysMissed === 2) return;
    if (autoShownStreakKeyRef.current === sessionKey) return;

    autoShownStreakKeyRef.current = sessionKey;
    setStreakForceReset(Boolean(streakStatus.isAtRisk && daysMissed > 2));
    setIsStreakModalOpen(true);
  }, [
    profile,
    streakStatus,
    sessionToken,
    isLoading,
    isLoadingChallengeInfo,
    isLoadingBattleInfo,
    screen,
  ]);

  const handleClaimDailyStreak = useCallback(async () => {
    if (!sessionToken) return;
    try {
      const res = await claimDailyStreak(sessionToken, { forceReset: streakForceReset });
      if (profile) {
        setProfile({
          ...profile,
          pins: res.pins,
          currentStreak: res.currentStreak,
          longestStreak: res.longestStreak,
          lastPlayedDate: res.lastPlayedDate,
          lastStreakClaimDate: res.lastStreakClaimDate,
          weeklyStreakDays: res.weeklyStreakDays,
        });
      }
      if (res.claimed && res.pinsEarned > 0) {
        toast.success(`+${res.pinsEarned} Pins! ${res.currentStreak}-day streak!`);
      }
      setStreakForceReset(false);
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      void queryClient.invalidateQueries({ queryKey: ['streak-status'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to claim daily streak');
    }
  }, [sessionToken, streakForceReset, profile, setProfile, queryClient]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-start bg-tg-secondary-bg text-tg-text pl-[max(0.875rem,calc(var(--app-safe-left,0px)+0.875rem))] pr-[max(0.875rem,calc(var(--app-safe-right,0px)+0.875rem))] sm:px-4 pt-[calc(var(--app-safe-top,0px)+1.25rem)] pb-[calc(var(--app-safe-bottom,0px)+5.5rem)]">
      <ToastContainer />
      {isLoading && <PlaySkeleton />}
      {isLoadingChallengeInfo && <CardSkeleton message="Loading challenge..." />}
      {isLoadingBattleInfo && <CardSkeleton message="Loading live battle..." />}

      {!isLoading && isNotInTelegram && (
        <NonTelegramFallback
          onEnterBrowserMode={() => {
            if (typeof window !== 'undefined') {
              window.localStorage.setItem('flagora_browser_mode', 'true');
            }
            refetch();
          }}
        />
      )}

      {!isLoading && !isNotInTelegram && error && (
        <ErrorState title="Authentication Error" message={error} onRetry={refetch} />
      )}

      {!isLoading && !error && startError && (
        <div className="mb-4 w-full max-w-md mx-auto">
          <ErrorState
            title="Unable to Start Game"
            message={startError}
            onRetry={
              runMode === 'daily'
                ? handleStartDaily
                : runMode === 'challenge'
                  ? handleStartChallenge
                  : () => void handleStartPractice()
            }
          />
        </div>
      )}

      {!isLoading &&
        !isLoadingChallengeInfo &&
        !isLoadingBattleInfo &&
        !error &&
        screen === 'profile' &&
        profile && (
          <>
            {activeTab === 'play' && (
              <PlayScreen
                profile={profile}
                dailyStatus={dailyStatus}
                streakStatus={streakStatus}
                activeBattles={activeBattles}
                sessionToken={sessionToken}
                onPlayPractice={() => void handleStartPractice()}
                onStartCustomGame={handleStartPractice}
                onStartDaily={handleStartDaily}
                onChallengeFriend={handleStartChallenge}
                onBattleFriend={(cfg) => void launchBattleLobby(cfg, false)}
                onStartGroupBattle={handleStartGroupBattle}
                onRejoinBattle={(battleId) => void handleOpenBattleById(battleId)}
                onCancelActiveBattle={handleCancelActiveBattle}
                onViewDailyLeaderboard={() => handleOpenLeaderboardTab('daily')}
                onNavigateToProfile={() => setActiveTab('profile')}
                isPro={isPro}
                onRefetchProfile={refetch}
                onRefetchStreakStatus={refetchStreakStatus}
                onOpenStreakModal={() => {
                  setStreakForceReset(false);
                  setIsStreakModalOpen(true);
                }}
                onStartFreshStreak={() => {
                  setStreakForceReset(true);
                  setIsStreakModalOpen(true);
                }}
                isStarting={isStarting}
                isStartingDaily={isStartingDaily}
                isStartingChallenge={isStartingChallenge}
                isStartingBattle={isStartingBattle}
                isStartingGroupBattle={isStartingGroupBattle}
              />
            )}

            {activeTab === 'leaderboard' && sessionToken && (
              <div className="w-full max-w-md mx-auto pb-28">
                <LeaderboardScreen
                  sessionToken={sessionToken}
                  currentUserId={profile.telegramUserId}
                  initialMode={leaderboardMode}
                  onBack={() => setActiveTab('play')}
                  onPlay={handleStartPractice}
                  onPlayDaily={handleStartDaily}
                  isStarting={isStarting || isStartingDaily}
                  dailyAttempted={Boolean(dailyStatus?.attempted)}
                />
              </div>
            )}

            {activeTab === 'history' && sessionToken && (
              <HistoryScreen
                sessionToken={sessionToken}
                activeBattles={activeBattles}
                onRejoinBattle={(battleId) => void handleOpenBattleById(battleId)}
                onCancelBattle={handleCancelActiveBattle}
                onOpenBattleResult={(battleId) => void handleOpenBattleById(battleId)}
              />
            )}

            {activeTab === 'profile' && (
              <div className="w-full max-w-md mx-auto pb-28">
                <ProfileCard
                  profile={profile}
                  dailyStatus={dailyStatus}
                  streakStatus={streakStatus}
                  proStatus={proStatus}
                  sessionToken={sessionToken}
                  onRefetchProfile={refetch}
                  onRefetchStreakStatus={refetchStreakStatus}
                  onRefetchProStatus={refetchProStatus}
                  onOpenStreakModal={() => {
                    setStreakForceReset(false);
                    setIsStreakModalOpen(true);
                  }}
                  onStartFreshStreak={() => {
                    setStreakForceReset(true);
                    setIsStreakModalOpen(true);
                  }}
                  showGameActions={false}
                />
              </div>
            )}

            <BottomNav activeTab={activeTab} onTabChange={setActiveTab} />
          </>
        )}

      {!isLoading &&
        !isLoadingChallengeInfo &&
        !error &&
        screen === 'challenge_landing' &&
        activeChallengeInfo && (
          <ChallengeLandingScreen
            challengeInfo={activeChallengeInfo}
            onAccept={handleAcceptChallenge}
            onDismiss={handleBackToProfile}
            onShareChallenge={handleShareChallenge}
            isAccepting={isAcceptingChallenge}
          />
        )}

      {!isLoading &&
        !isLoadingChallengeInfo &&
        !error &&
        screen === 'head_to_head' &&
        activeChallengeInfo &&
        profile && (
          <HeadToHeadResultScreen
            challengeInfo={activeChallengeInfo}
            currentUserId={profile.telegramUserId}
            onRematch={handleRematch}
            onBackToProfile={handleBackToProfile}
            isStartingRematch={isStartingRematch}
          />
        )}

      {!isLoading &&
        !isLoadingBattleInfo &&
        screen === 'battle_lobby' &&
        activeBattleId &&
        profile && (
          <BattleLobbyScreen
            battleId={activeBattleId}
            sessionToken={sessionToken}
            battleInfo={activeBattleInfo}
            currentUserId={profile.telegramUserId}
            bothPlayersPresent={
              isBattleBothPresent ||
              Boolean(activeBattleInfo?.opponentUserId && activeBattleInfo.status !== 'waiting')
            }
            opponentJoinedPayload={battleOpponentJoined}
            isReady={isBattleReady}
            challengerReady={isBattleChallengerReady || Boolean(activeBattleInfo?.challengerReady)}
            opponentReady={isBattleOpponentReady || Boolean(activeBattleInfo?.opponentReady)}
            countdown={battleCountdown}
            onReady={sendBattleReady}
            onBack={handleBackToProfile}
            isConnecting={isBattleSocketConnecting}
            error={battleSocketError}
            isGroupBattle={Boolean(activeBattleInfo?.isGroupBattle)}
            groupParticipants={
              battleGroupParticipants.length > 0
                ? battleGroupParticipants
                : (activeBattleInfo?.participants ?? [])
            }
            onStartGroupBattle={startGroupBattle}
            onLeaveGroupLobby={async () => {
              await leaveGroupLobby();
              handleBackToProfile();
            }}
            onCancelGroupLobby={async () => {
              if (activeBattleId && sessionToken) {
                try {
                  await cancelBattle(sessionToken, activeBattleId);
                  toast.success('Battle canceled');
                } catch {
                  void 0;
                }
              }
              handleBackToProfile();
            }}
          />
        )}

      {screen === 'battle_live' && (activeBattleStart || battleStartPayload) && profile && (
        <LiveBattleScreen
          battleStart={activeBattleStart || battleStartPayload!}
          opponentDisplayName={
            activeBattleInfo?.challengerUserId === profile.telegramUserId
              ? battleOpponentJoined?.opponentDisplayName ||
                activeBattleInfo?.opponentDisplayName ||
                'Opponent'
              : activeBattleInfo?.challengerDisplayName || 'Host'
          }
          opponentProgress={battleOpponentProgress}
          isReconnecting={isBattleSocketReconnecting}
          onSubmitAnswer={submitBattleAnswer}
          onCheckFinished={checkBattleFinishedFallback}
          onForfeit={handleBackToProfile}
          isGroupBattle={Boolean(activeBattleInfo?.isGroupBattle)}
          groupRankings={battleGroupRankings}
          currentUserId={profile.telegramUserId}
          initialFlagIndex={activeBattleInfo?.myAnsweredCount ?? 0}
          initialScore={activeBattleInfo?.myCurrentScore ?? 0}
          initialCombo={activeBattleInfo?.myComboCount ?? 0}
        />
      )}

      {screen === 'battle_result' && activeBattleId && profile && (
        <BattleResultScreen
          battleId={activeBattleId}
          sessionToken={sessionToken}
          finishedPayload={activeBattleFinished || battleFinishedPayload}
          battleInfo={activeBattleInfo}
          currentUserId={profile.telegramUserId}
          onBattleAgain={() => void launchBattleLobby(lastBattleConfig, true)}
          onBackToProfile={handleBackToProfile}
          isStartingBattleAgain={isStartingBattle}
          groupPodium={battleGroupPodium || activeBattleInfo?.podium}
        />
      )}

      {!isLoading && !error && screen === 'playing' && currentRun && sessionToken && (
        <GameScreen run={currentRun} sessionToken={sessionToken} onFinish={handleFinishGame} />
      )}

      {!isLoading && !error && screen === 'results' && lastResult && (
        <ResultsScreen
          result={lastResult}
          mode={runMode}
          onPlayAgain={() => void handleStartPractice()}
          onBackToProfile={handleBackToProfile}
          onViewLeaderboard={() =>
            handleOpenLeaderboardTab(runMode === 'daily' ? 'daily' : 'global')
          }
          onShareChallenge={handleShareChallenge}
          isStartingAgain={isStarting}
        />
      )}

      {!isLoading && !error && screen === 'leaderboard' && profile && sessionToken && (
        <LeaderboardScreen
          sessionToken={sessionToken}
          currentUserId={profile.telegramUserId}
          initialMode={leaderboardMode}
          onBack={() => setScreen('profile')}
          onPlay={handleStartPractice}
          onPlayDaily={handleStartDaily}
          isStarting={isStarting || isStartingDaily}
          dailyAttempted={Boolean(dailyStatus?.attempted)}
        />
      )}

      {profile && (
        <DailyStreakModal
          isOpen={isStreakModalOpen}
          firstName={profile.firstName}
          currentStreak={streakStatus?.currentStreak ?? profile.currentStreak}
          lastPlayedDate={streakStatus?.lastPlayedDate ?? profile.lastPlayedDate}
          streakStatus={streakStatus}
          forceReset={streakForceReset}
          onClaim={handleClaimDailyStreak}
          onClose={() => {
            setIsStreakModalOpen(false);
            setStreakForceReset(false);
          }}
        />
      )}
    </main>
  );
}
