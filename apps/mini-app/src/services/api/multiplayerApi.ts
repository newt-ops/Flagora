import type {
  AcceptChallengeResponse,
  ActiveBattlesResponse,
  BattleInfoResponse,
  BattleSession,
  ChallengeInfoResponse,
  Continent,
  CreateBattleOptions,
  CreateBattleResponse,
  CreateChallengeResponse,
  JoinBattleResponse,
} from '@flagora/core';
import { requestJson } from './httpClient.js';

export async function createChallenge(sessionToken: string): Promise<CreateChallengeResponse> {
  return requestJson<CreateChallengeResponse>('/api/challenges', {
    method: 'POST',
    sessionToken,
    errorMessage: (status) => `Failed to create challenge: status ${status}`,
  });
}

export async function getChallengeInfo(
  sessionToken: string,
  challengeId: string,
): Promise<ChallengeInfoResponse> {
  return requestJson<ChallengeInfoResponse>(`/api/challenges/${encodeURIComponent(challengeId)}`, {
    method: 'GET',
    sessionToken,
    errorMessage: (status) => `Failed to fetch challenge info: status ${status}`,
  });
}

export async function acceptChallenge(
  sessionToken: string,
  challengeId: string,
): Promise<AcceptChallengeResponse> {
  return requestJson<AcceptChallengeResponse>(
    `/api/challenges/${encodeURIComponent(challengeId)}/accept`,
    {
      method: 'POST',
      sessionToken,
      errorMessage: (status) => `Failed to accept challenge: status ${status}`,
    },
  );
}

export async function rematchChallenge(
  sessionToken: string,
  challengeId: string,
): Promise<CreateChallengeResponse> {
  return requestJson<CreateChallengeResponse>(
    `/api/challenges/${encodeURIComponent(challengeId)}/rematch`,
    {
      method: 'POST',
      sessionToken,
      errorMessage: (status) => `Failed to create rematch: status ${status}`,
    },
  );
}

export async function createBattle(
  sessionToken: string,
  options?: CreateBattleOptions,
): Promise<CreateBattleResponse> {
  const payload = options
    ? {
        ...(options.continent ? { continent: options.continent } : {}),
        ...(typeof options.flagCount === 'number' ? { flagCount: options.flagCount } : {}),
        ...(typeof options.durationSeconds === 'number'
          ? { durationSeconds: options.durationSeconds }
          : {}),
      }
    : undefined;

  return requestJson<CreateBattleResponse>('/api/battles', {
    method: 'POST',
    sessionToken,
    body: payload,
    errorMessage: (status) => `Failed to create battle: status ${status}`,
  });
}

export async function getBattleInfo(
  sessionToken: string,
  battleId: string,
): Promise<BattleInfoResponse> {
  return requestJson<BattleInfoResponse>(`/api/battles/${encodeURIComponent(battleId)}`, {
    method: 'GET',
    sessionToken,
    errorMessage: (status) => `Failed to get battle: status ${status}`,
  });
}

export async function joinBattle(
  sessionToken: string,
  battleId: string,
): Promise<JoinBattleResponse> {
  return requestJson<JoinBattleResponse>(`/api/battles/${encodeURIComponent(battleId)}/join`, {
    method: 'POST',
    sessionToken,
    errorMessage: (status) => `Failed to join battle: status ${status}`,
  });
}

export async function joinGroupBattle(
  sessionToken: string,
  battleId: string,
): Promise<BattleSession> {
  return requestJson<BattleSession>(`/api/battles/${encodeURIComponent(battleId)}/group-join`, {
    method: 'POST',
    sessionToken,
    errorMessage: (status) => `Failed to join group battle: status ${status}`,
  });
}

export interface CreateGroupBattleConfig {
  maxPlayers?: number;
  continent?: Continent;
  flagCount?: number;
  durationSeconds?: number;
}

export async function createGroupBattle(
  sessionToken: string,
  options?: CreateGroupBattleConfig | number,
): Promise<BattleSession> {
  const payload =
    typeof options === 'number'
      ? { maxPlayers: options }
      : {
          maxPlayers: options?.maxPlayers ?? 5,
          continent: options?.continent ?? 'world',
          flagCount: options?.flagCount ?? 10,
          durationSeconds: options?.durationSeconds ?? 60,
        };

  return requestJson<BattleSession>('/api/battles/group', {
    method: 'POST',
    sessionToken,
    body: payload,
    errorMessage: (status) => `Failed to create group battle: status ${status}`,
  });
}

export async function cancelGroupBattle(
  sessionToken: string,
  battleId: string,
): Promise<BattleSession> {
  return requestJson<BattleSession>(`/api/battles/${encodeURIComponent(battleId)}/group-cancel`, {
    method: 'POST',
    sessionToken,
    errorMessage: (status) => `Failed to cancel group battle: status ${status}`,
  });
}

export async function fetchActiveBattles(sessionToken: string): Promise<ActiveBattlesResponse> {
  return requestJson<ActiveBattlesResponse>('/api/battles/active', {
    method: 'GET',
    sessionToken,
    errorMessage: (status) => `Failed to load active battles: status ${status}`,
  });
}

export async function cancelBattle(sessionToken: string, battleId: string): Promise<BattleSession> {
  return requestJson<BattleSession>(`/api/battles/${encodeURIComponent(battleId)}/cancel`, {
    method: 'POST',
    sessionToken,
    errorMessage: (status) => `Failed to cancel battle: status ${status}`,
  });
}
