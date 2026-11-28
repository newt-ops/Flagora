import { useCallback, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { BattleFinishedPayload, BattleInfoResponse } from '@flagora/core';
import { getBattleInfo } from '../services/apiClient.js';

export function useBattleFallbackPoller(params: {
  isActive: boolean;
  sessionToken: string | null;
  battleId: string | null;
  onCompleted: (info: BattleInfoResponse, finishedPayload?: BattleFinishedPayload) => void;
}) {
  const { isActive, sessionToken, battleId, onCompleted } = params;
  const queryClient = useQueryClient();

  const checkBattleFinishedFallback = useCallback(async () => {
    if (!sessionToken || !battleId) return;
    try {
      const info = await getBattleInfo(sessionToken, battleId);
      if (info.status === 'completed') {
        const finishedPayload =
          info.challengerResult && info.opponentResult
            ? {
                battleId: info.battleId,
                winner: info.winner || 'tie',
                challengerScore: info.challengerScore ?? 0,
                opponentScore: info.opponentScore ?? 0,
                completedAt: String(info.completedAt || new Date().toISOString()),
                challengerResult: info.challengerResult,
                opponentResult: info.opponentResult,
              }
            : undefined;

        onCompleted(info, finishedPayload);
        void queryClient.invalidateQueries({ queryKey: ['profile'] });
        void queryClient.invalidateQueries({ queryKey: ['badges', 'me'] });
        void queryClient.invalidateQueries({ queryKey: ['streak-status'] });
      }
    } catch {
      void 0;
    }
  }, [sessionToken, battleId, onCompleted, queryClient]);

  useEffect(() => {
    if (!isActive || !battleId || !sessionToken) return;

    const fallbackTimer = setTimeout(() => {
      void checkBattleFinishedFallback();
    }, 62000);

    const interval = setInterval(() => {
      void checkBattleFinishedFallback();
    }, 3000);

    return () => {
      clearTimeout(fallbackTimer);
      clearInterval(interval);
    };
  }, [isActive, battleId, sessionToken, checkBattleFinishedFallback]);

  return { checkBattleFinishedFallback };
}
