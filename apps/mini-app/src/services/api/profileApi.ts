import type {
  CreateInvoiceLinkResponse,
  PlayerProfile,
  ProfileResponse,
  ProStatusResponse,
  SessionResponse,
  StreakClaimResponse,
  StreakSaveSuccessResponse,
  StreakStatusResponse,
} from '@flagora/core';
import { RewardCapReachedApiError, StreakNotAtRiskApiError, requestJson } from './httpClient.js';

export async function exchangeSession(initData: string): Promise<SessionResponse> {
  return requestJson<SessionResponse>('/api/session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Telegram-Init-Data': initData,
    },
    errorMessage: (status) => `Session exchange failed with status ${status}`,
  });
}

export async function fetchProfile(sessionToken: string): Promise<PlayerProfile> {
  const data = await requestJson<ProfileResponse>('/api/profile/me', {
    sessionToken,
    errorMessage: (status) => `Profile fetch failed with status ${status}`,
  });
  return data.profile;
}

export async function getStreakStatus(sessionToken: string): Promise<StreakStatusResponse> {
  return requestJson<StreakStatusResponse>('/api/streak/status', {
    method: 'GET',
    sessionToken,
    errorMessage: (status) => `Failed to get streak status: status ${status}`,
  });
}

export async function saveStreak(sessionToken: string): Promise<StreakSaveSuccessResponse> {
  return requestJson<StreakSaveSuccessResponse>('/api/streak/save', {
    method: 'POST',
    sessionToken,
    headers: { 'Content-Type': 'application/json' },
    errorMessage: (status) => `Failed to save streak: status ${status}`,
    onError: (status, body, message) => {
      if (status === 429) {
        throw new RewardCapReachedApiError(
          message,
          body?.dailyCap ?? 1,
          body?.usedCount ?? 1,
          body?.resetAtUtc,
        );
      }
      if (
        status === 400 &&
        (message.includes('not at risk') || body?.error === 'Streak not at risk')
      ) {
        throw new StreakNotAtRiskApiError(message);
      }
    },
  });
}

export async function claimDailyStreak(
  sessionToken: string,
  options?: { forceReset?: boolean },
): Promise<StreakClaimResponse> {
  return requestJson<StreakClaimResponse>('/api/streak/claim', {
    method: 'POST',
    sessionToken,
    body: { forceReset: Boolean(options?.forceReset) },
    errorMessage: (status) => `Failed to claim daily streak: status ${status}`,
  });
}

export async function createProInvoiceLink(
  sessionToken: string,
): Promise<CreateInvoiceLinkResponse> {
  return requestJson<CreateInvoiceLinkResponse>('/api/pro/create-invoice-link', {
    method: 'POST',
    sessionToken,
    headers: { 'Content-Type': 'application/json' },
    includeErrorField: true,
    errorMessage: (status) => `Failed to create invoice link: status ${status}`,
  });
}

export async function fetchProStatus(sessionToken: string): Promise<ProStatusResponse> {
  return requestJson<ProStatusResponse>('/api/pro/status', {
    sessionToken,
    includeErrorField: true,
    errorMessage: (status) => `Failed to fetch pro status: status ${status}`,
  });
}
