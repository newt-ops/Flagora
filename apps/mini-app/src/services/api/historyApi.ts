import type { ActivityHistoryResponse, HistoryFilterType } from '@flagora/core';
import { requestJson } from './httpClient.js';

export async function fetchActivityHistory(
  sessionToken: string,
  options?: {
    filter?: HistoryFilterType;
    page?: number;
    limit?: number;
  },
): Promise<ActivityHistoryResponse> {
  const params = new URLSearchParams();
  if (options?.filter) params.set('filter', options.filter);
  if (options?.page) params.set('page', String(options.page));
  if (options?.limit) params.set('limit', String(options.limit));
  const query = params.toString();

  return requestJson<ActivityHistoryResponse>(`/api/history${query ? `?${query}` : ''}`, {
    method: 'GET',
    sessionToken,
    errorMessage: (status) => `Failed to fetch activity history: status ${status}`,
  });
}
