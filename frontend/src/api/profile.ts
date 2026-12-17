import type { SessionUser } from './auth';
import { request } from './client';

export interface LocationSettings {
  areaId: string | null;
  locationOptIn: boolean;
}

export interface Area {
  id: string;
  name: string;
  city: string;
  latitude: number;
  longitude: number;
}

export const updateDisplayName = (displayName: string, signal?: AbortSignal) =>
  request<SessionUser>('/users/me', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName: displayName.trim() }),
    signal,
  });

const locationPath = '/users/me/location';

export const getTradeStats = (signal: AbortSignal) =>
  request<{ userId: string; noShowCount: number }>('/users/me/trade-stats', { signal });

export const getLocation = (signal?: AbortSignal) =>
  request<LocationSettings>(locationPath, { signal });

export const updateLocation = (changes: Partial<LocationSettings>, signal?: AbortSignal) =>
  request<LocationSettings>(locationPath, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
    signal,
  });

export const getArea = (id: string, signal?: AbortSignal) =>
  request<Area>('/areas/' + encodeURIComponent(id), { signal });

// PR #175 returns an array, not a cursor page. This is the integration point for AreaPicker.
export function getAreas(query: { q?: string; limit?: number } = {}, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (query.q?.trim()) params.set('q', query.q.trim());
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  return request<Area[]>('/areas' + (params.size ? '?' + params : ''), { signal });
}

export const uploadAvatar = (image: Blob, signal?: AbortSignal) => {
  const body = new FormData();
  body.append('file', image, 'avatar.webp');
  return request<SessionUser>('/users/me/avatar', { method: 'POST', body, signal });
};

export const removeAvatar = (signal?: AbortSignal) =>
  request<SessionUser>('/users/me/avatar', { method: 'DELETE', signal });
