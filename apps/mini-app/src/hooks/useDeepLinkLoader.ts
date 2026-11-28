import { useEffect, useState } from 'react';
import type {
  BattleInfoResponse,
  BattleStartPayload,
  ChallengeInfoResponse,
  PlayerProfile,
} from '@flagora/core';
import {
  getBattleInfo,
  getChallengeInfo,
  joinBattle,
  joinGroupBattle,
} from '../services/apiClient.js';
import { getBattleStartParam } from '../features/battle/battleHelpers.js';
import { getChallengeStartParam } from '../features/challenge/challengeViewHelpers.js';

export type AppScreenName =
  | 'profile'
  | 'playing'
  | 'results'
  | 'leaderboard'
  | 'challenge_landing'
  | 'head_to_head'
  | 'battle_lobby'
  | 'battle_live'
  | 'battle_result';

export function useDeepLinkLoader(params: {
  sessionToken: string | null;
  profile: PlayerProfile | null;
  onBattleResolved: (payload: {
    battleId: string;
    info: BattleInfoResponse;
    screen: 'battle_lobby' | 'battle_live' | 'battle_result';
    startPayload?: BattleStartPayload;
  }) => void;
  onChallengeResolved: (payload: {
    challengeId: string;
    info: ChallengeInfoResponse;
    screen: 'challenge_landing' | 'head_to_head';
  }) => void;
  onError: (message: string) => void;
}) {
  const { sessionToken, profile, onBattleResolved, onChallengeResolved, onError } = params;
  const [isLoadingChallengeInfo, setIsLoadingChallengeInfo] = useState(false);
  const [isLoadingBattleInfo, setIsLoadingBattleInfo] = useState(false);

  useEffect(() => {
    if (!sessionToken || !profile) {
      return;
    }

    const initialBattleId = getBattleStartParam();
    if (initialBattleId) {
      let isMounted = true;
      setIsLoadingBattleInfo(true);

      getBattleInfo(sessionToken, initialBattleId)
        .then(async (info) => {
          if (!isMounted) return;

          if (info.status === 'completed') {
            onBattleResolved({ battleId: info.battleId, info, screen: 'battle_result' });
            return;
          }

          const isGroup = Boolean(info.isGroupBattle);
          const isParticipant = isGroup
            ? Boolean(info.participants?.some((p) => p.userId === profile.telegramUserId))
            : Boolean(info.isChallenger || info.opponentUserId === profile.telegramUserId);

          if (
            info.status === 'in_progress' &&
            isParticipant &&
            info.flags &&
            info.flags.length > 0
          ) {
            onBattleResolved({
              battleId: info.battleId,
              info,
              screen: 'battle_live',
              startPayload: {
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
              },
            });
            return;
          }

          let finalInfo = info;
          if (info.isJoinable && !isParticipant) {
            try {
              if (isGroup) {
                await joinGroupBattle(sessionToken, info.battleId);
              } else {
                await joinBattle(sessionToken, info.battleId);
              }
              const refreshed = await getBattleInfo(sessionToken, info.battleId);
              if (isMounted) {
                finalInfo = refreshed;
              }
            } catch (joinErr) {
              console.error('Failed to auto-join battle:', joinErr);
            }
          }

          if (isMounted) {
            onBattleResolved({ battleId: info.battleId, info: finalInfo, screen: 'battle_lobby' });
          }
        })
        .catch((err) => {
          if (!isMounted) return;
          onError(err instanceof Error ? err.message : 'Failed to load battle');
        })
        .finally(() => {
          if (isMounted) {
            setIsLoadingBattleInfo(false);
          }
        });

      return () => {
        isMounted = false;
      };
    }

    const initialChallengeId = getChallengeStartParam();
    if (!initialChallengeId) {
      return;
    }

    let isMounted = true;
    setIsLoadingChallengeInfo(true);
    getChallengeInfo(sessionToken, initialChallengeId)
      .then((info) => {
        if (!isMounted) return;
        onChallengeResolved({
          challengeId: info.challengeId,
          info,
          screen: info.status === 'completed' ? 'head_to_head' : 'challenge_landing',
        });
      })
      .catch((err) => {
        if (!isMounted) return;
        onError(err instanceof Error ? err.message : 'Failed to load challenge');
      })
      .finally(() => {
        if (isMounted) {
          setIsLoadingChallengeInfo(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [sessionToken, profile, onBattleResolved, onChallengeResolved, onError]);

  return { isLoadingChallengeInfo, isLoadingBattleInfo };
}
