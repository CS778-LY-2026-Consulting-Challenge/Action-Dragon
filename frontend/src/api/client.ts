import type { HealthResponse, ApiResponse, CollectionItem, Page } from '../types/api';
const base = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(base + path, { ...options, credentials: 'include' });
  if (response.status === 204) return undefined as T;
  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'message' in payload ? payload.message : undefined;
    const detail = Array.isArray(message)
      ? message.filter((part) => typeof part === 'string').join(' · ')
      : message;
    throw new ApiError(
      response.status,
      typeof detail === 'string' && detail ? detail : response.statusText || 'Request failed',
    );
  }
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('data' in payload) ||
    !('message' in payload) ||
    typeof payload.message !== 'string'
  ) {
    throw new ApiError(response.status, 'Invalid API response');
  }
  return (payload as ApiResponse<T>).data;
}
export const getHealth = (signal?: AbortSignal) => request<HealthResponse>('/health', { signal });

/**
 * GET /api/items — the signed-in user's collection, newest first.
 * GET /api/items —— 当前登录用户的收藏，最新的排前面。
 */
export const getItems = (signal?: AbortSignal) =>
  request<Page<CollectionItem>>('/items', { signal });
