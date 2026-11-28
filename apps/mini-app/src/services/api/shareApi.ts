import { API_URL } from './httpClient.js';

export interface PrepareShareRequest {
  kind: 'battle' | 'group_battle' | 'battle_result' | 'challenge' | 'referral';
  targetId: string;
  continent?: string;
  flagCount?: number;
  durationSeconds?: number;
  maxPlayers?: number;
  score?: number;
  summaryText?: string;
}

export async function prepareTelegramShareMessage(
  sessionToken: string,
  payload: PrepareShareRequest,
): Promise<{ available: boolean; preparedMessageId?: string; deepLink?: string }> {
  const response = await fetch(`${API_URL}/api/share/prepare`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    return { available: false };
  }

  return response.json() as Promise<{
    available: boolean;
    preparedMessageId?: string;
    deepLink?: string;
  }>;
}
