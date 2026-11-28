export const API_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || 'http://localhost:3001';

export class TimeExpiredApiError extends Error {
  constructor(message = 'Time has expired for this run') {
    super(message);
    this.name = 'TimeExpiredApiError';
  }
}

export class RewardCapReachedApiError extends Error {
  readonly dailyCap: number;
  readonly usedCount: number;
  readonly resetAtUtc?: string;

  constructor(message: string, dailyCap: number, usedCount: number, resetAtUtc?: string) {
    super(message);
    this.name = 'RewardCapReachedApiError';
    this.dailyCap = dailyCap;
    this.usedCount = usedCount;
    this.resetAtUtc = resetAtUtc;
  }
}

export class StreakNotAtRiskApiError extends Error {
  constructor(message = 'Streak is not at risk') {
    super(message);
    this.name = 'StreakNotAtRiskApiError';
  }
}

export interface ApiErrorBody {
  error?: string;
  message?: string;
  timeExpired?: boolean;
  dailyCap?: number;
  usedCount?: number;
  resetAtUtc?: string;
}

export async function parseErrorBody(response: Response): Promise<ApiErrorBody | null> {
  try {
    return (await response.json()) as ApiErrorBody;
  } catch {
    return null;
  }
}

export async function requestJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    sessionToken?: string;
    headers?: Record<string, string>;
    body?: unknown;
    errorMessage: (status: number) => string;
    includeErrorField?: boolean;
    onError?: (status: number, body: ApiErrorBody | null, message: string) => never | void;
  },
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    ...(options.sessionToken ? { Authorization: `Bearer ${options.sessionToken}` } : {}),
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers ?? {}),
  };

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  if (!response.ok) {
    const body = await parseErrorBody(response);
    let message = options.errorMessage(response.status);
    if (body?.message) {
      message = body.message;
    } else if (options.includeErrorField && body?.error) {
      message = body.error;
    }

    if (options.onError) {
      options.onError(response.status, body, message);
    }

    throw new Error(message);
  }

  return response.json() as Promise<T>;
}
