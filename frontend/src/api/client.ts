import type { HealthResponse, ApiErrorBody, ApiResponse, CollectionItem } from '../types/api';
const base = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(base + path, { ...options, credentials: 'include' });
  if (!response.ok) {
    const error: Partial<ApiErrorBody> = await response.json().catch(() => ({}));
    throw new ApiError(response.status, [error.message || response.statusText].flat().join(' · '));
  }
  if (response.status === 204) return undefined as T;
  const envelope: ApiResponse<T> = await response.json();
  if (
    !envelope ||
    typeof envelope !== 'object' ||
    !('data' in envelope) ||
    typeof envelope.message !== 'string'
  )
    throw new ApiError(response.status, 'Invalid API response');
  return envelope.data;
}
export const getHealth = (signal: AbortSignal) => request<HealthResponse>('/health', { signal });
// GET/api/items the signed-in user's collection,newest first
export const getItems = (signal: AbortSignal) => request<CollectionItem[]>('/items', { signal });
