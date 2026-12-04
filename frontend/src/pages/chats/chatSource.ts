import { ApiError, request } from '../../api/client';
import { getChatHistory, sendMessage } from '../../api/personal';
import type { Page } from '../../types/api';
import type { Message, PublicUser } from '../../types/personal';

export type TradeStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'COMPLETED' | 'CANCELLED';
export interface ChatTrade {
  id: string;
  requester: PublicUser;
  owner: PublicUser;
  cardName: string;
  status: TradeStatus;
  createdAt: string;
}

export interface ChatSource {
  account(signal: AbortSignal): Promise<{ id: string }>;
  trades(cursor: string | null, limit: number, signal: AbortSignal): Promise<Page<ChatTrade>>;
  history(id: string, before: string | null, signal: AbortSignal): Promise<Page<Message>>;
  send(id: string, content: string, signal: AbortSignal): Promise<Message>;
}
export const liveChat: ChatSource = {
  account: (signal) => request('/auth/me', { signal }),
  trades: (cursor, limit, signal) => {
    const query = new URLSearchParams({ limit: String(limit) });
    if (cursor) query.set('cursor', cursor);
    return request('/trades/requests?' + query, { signal });
  },
  history: (id, before, signal) =>
    getChatHistory(id, { before: before ?? undefined, limit: 30 }, signal),
  send: sendMessage,
};

export function partner(trade: ChatTrade, userId: string) {
  if (trade.requester.id === userId) return trade.owner;
  if (trade.owner.id === userId) return trade.requester;
  throw new ApiError(404, 'Conversation unavailable');
}

// A detail endpoint is planned. Follow the existing participant-filtered list for deep links.
export async function findTrade(source: ChatSource, id: string, signal: AbortSignal) {
  let cursor: string | null = null;
  const seen = new Set<string>();
  do {
    const page: Page<ChatTrade> = await source.trades(cursor, 100, signal);
    const trade = page.items.find((item) => item.id === id);
    if (trade) return trade;
    cursor = page.nextCursor;
    if (cursor && seen.has(cursor)) throw new Error('Repeated trade cursor');
    if (cursor) seen.add(cursor);
  } while (cursor && !signal.aborted);
  throw new ApiError(404, 'Conversation unavailable');
}
export function httpStatus(error: unknown) {
  return error instanceof ApiError ? error.status : 0;
}
