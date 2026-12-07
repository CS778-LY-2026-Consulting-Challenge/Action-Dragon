import type { DecklistImportResult, DecklistPreviewLine } from '../types/api';
import { request } from './client';

function post<T>(path: string, text: string, signal?: AbortSignal) {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal,
  });
}

/** POST /api/import/decklist/preview: how each line would be imported. Saves nothing. */
export function previewDecklist(text: string, signal?: AbortSignal) {
  return post<{ lines: DecklistPreviewLine[] }>('/import/decklist/preview', text, signal);
}

/** POST /api/import/decklist: adds every matched line to the signed-in user's wishlist. */
export function importDecklist(text: string) {
  return post<DecklistImportResult>('/import/decklist', text);
}
