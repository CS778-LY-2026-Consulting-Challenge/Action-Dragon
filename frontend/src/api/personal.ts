import { request } from './client';
import type { Dashboard, Message } from '../types/personal';
import type { Page } from '../types/api';

export const getDashboard = (signal?: AbortSignal) =>
  request<Dashboard>('/dashboard/summary', { signal });

export interface HistoryQuery {
  before?: string;
  includeReadState?: boolean;
  unreadOnly?: boolean;
  limit?: number;
}

function messagesPath(tradeRequestId: string) {
  return '/trades/requests/' + encodeURIComponent(tradeRequestId) + '/messages';
}

export function getChatHistory(
  tradeRequestId: string,
  query: HistoryQuery = {},
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (query.before !== undefined) params.set('before', query.before);
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.includeReadState) params.set('includeReadState', 'true');
  if (query.unreadOnly) params.set('unreadOnly', 'true');
  const suffix = params.size ? '?' + params.toString() : '';
  return request<Page<Message>>(messagesPath(tradeRequestId) + suffix, { signal });
}

export function sendMessage(tradeRequestId: string, content: string, signal?: AbortSignal) {
  return request<Message>(messagesPath(tradeRequestId), {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  });
}
