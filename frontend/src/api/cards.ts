import type { CardPrinting, Page } from '../types/api';
import { request } from './client';

export interface CardSearchParams {
  q?: string;
  oracleId?: string;
  setCode?: string;
  cursor?: string;
  limit?: number;
}

/** GET /api/cards/search. Every printing is its own item; group by oracleId for one row per card. */
export function searchCards(params: CardSearchParams, signal?: AbortSignal) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  return request<Page<CardPrinting>>('/cards/search?' + query.toString(), { signal });
}
