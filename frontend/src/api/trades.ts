import { request } from './client';
import type { Page } from '../types/api';

export type Direction = 'incoming' | 'outgoing';

export interface TradeRequest {
  id: string;
  cardName: string;
  quantity: number;
  requester: { displayName: string };
  owner: { displayName: string };
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'COMPLETED' | 'CANCELLED';
  createdAt: string;
}

export interface TradeDetails extends TradeRequest {
  venue: { id: string; name: string } | null;
  respondedAt: string | null;
  completedAt: string | null;
}

export function getTradeRequest(id: string, signal: AbortSignal) {
  return request<TradeDetails>('/trades/requests/' + encodeURIComponent(id), { signal });
}

export function listTradeRequests(
  direction: Direction,
  cursor: string | null,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ direction });
  if (cursor) query.set('cursor', cursor);
  return request<Page<TradeRequest>>('/trades/requests?' + query, { signal });
}
