import type {
  AnswerRunResponse,
  DailyChallengeStatusResponse,
  DailyLeaderboardResponse,
  FinishRunResponse,
  LeaderboardEntry,
  LeaderboardMeResponse,
  StartRunResponse,
} from '@flagora/core';
import { TimeExpiredApiError, requestJson } from './httpClient.js';

export interface StartRunOptions {
  continent?: string;
  flagCount?: number;
  durationSeconds?: number;
}

export async function startRun(
  sessionToken: string,
  options?: StartRunOptions,
): Promise<StartRunResponse> {
  const isOptionsValid =
    options &&
    typeof options === 'object' &&
    !('nativeEvent' in (options as unknown as Record<string, unknown>)) &&
    !('target' in (options as unknown as Record<string, unknown>));

  const cleanPayload = isOptionsValid
    ? {
        ...(options.continent && typeof options.continent === 'string'
          ? { continent: options.continent }
          : {}),
        ...(typeof options.flagCount === 'number' ? { flagCount: options.flagCount } : {}),
        ...(typeof options.durationSeconds === 'number'
          ? { durationSeconds: options.durationSeconds }
          : {}),
      }
    : undefined;

  const hasPayload = Boolean(cleanPayload && Object.keys(cleanPayload).length > 0);

  return requestJson<StartRunResponse>('/api/runs/start', {
    method: 'POST',
    sessionToken,
    headers: { 'Content-Type': 'application/json' },
    body: hasPayload ? cleanPayload : undefined,
    errorMessage: (status) => `Start run failed with status ${status}`,
  });
}

export async function answerRun(
  sessionToken: string,
  runId: string,
  flagIndex: number,
  selectedIsoCode: string,
): Promise<AnswerRunResponse> {
  return requestJson<AnswerRunResponse>(`/api/runs/${runId}/answer`, {
    method: 'POST',
    sessionToken,
    body: { flagIndex, selectedIsoCode },
    errorMessage: (status) => `Answer failed with status ${status}`,
    onError: (_status, body, message) => {
      if (body?.timeExpired) {
        throw new TimeExpiredApiError(message);
      }
    },
  });
}

export async function finishRun(sessionToken: string, runId: string): Promise<FinishRunResponse> {
  return requestJson<FinishRunResponse>(`/api/runs/${runId}/finish`, {
    method: 'POST',
    sessionToken,
    headers: { 'Content-Type': 'application/json' },
    errorMessage: (status) => `Finish run failed with status ${status}`,
  });
}

export async function getLeaderboardTop(
  sessionToken: string,
  limit = 50,
): Promise<LeaderboardEntry[]> {
  return requestJson<LeaderboardEntry[]>(`/api/leaderboard/top?limit=${limit}`, {
    method: 'GET',
    sessionToken,
    errorMessage: (status) => `Failed to fetch leaderboard: status ${status}`,
  });
}

export async function getLeaderboardMe(sessionToken: string): Promise<LeaderboardMeResponse> {
  return requestJson<LeaderboardMeResponse>('/api/leaderboard/me', {
    method: 'GET',
    sessionToken,
    errorMessage: (status) => `Failed to fetch player rank: status ${status}`,
  });
}

export async function startDailyRun(sessionToken: string): Promise<StartRunResponse> {
  return requestJson<StartRunResponse>('/api/daily/start', {
    method: 'POST',
    sessionToken,
    errorMessage: (status) => `Failed to start daily challenge: status ${status}`,
  });
}

export async function getDailyStatus(sessionToken: string): Promise<DailyChallengeStatusResponse> {
  return requestJson<DailyChallengeStatusResponse>('/api/daily/status', {
    method: 'GET',
    sessionToken,
    errorMessage: (status) => `Failed to fetch daily challenge status: status ${status}`,
  });
}

export async function getDailyLeaderboard(
  sessionToken: string,
  limit = 50,
): Promise<DailyLeaderboardResponse> {
  return requestJson<DailyLeaderboardResponse>(`/api/daily/leaderboard?limit=${limit}`, {
    method: 'GET',
    sessionToken,
    errorMessage: (status) => `Failed to fetch daily leaderboard: status ${status}`,
  });
}
