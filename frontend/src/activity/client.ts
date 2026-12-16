import { request } from '../api/client';

export interface Activity {
  viewerId: string;
  unreadMessages: number;
  incomingPendingRequests: number;
  outgoingPendingRequests: number;
  unreadTradeEvents: number;
  openRequests: number;
  conversations: {
    tradeRequestId: string;
    unreadCount: number;
    firstUnreadMessageId: string | null;
  }[];
}

export const titles = {
  MESSAGE_RECEIVED: 'New message',
  TRADE_REQUESTED: 'New trade request',
  TRADE_ACCEPTED: 'Trade accepted',
  TRADE_DECLINED: 'Trade declined',
  TRADE_CANCELLED: 'Trade cancelled',
  REVIEW_RECEIVED: 'New trade review',
  TRADE_COMPLETED: 'Trade completed',
};

export interface InboxItem {
  id: string;
  type: keyof typeof titles;
  tradeRequestId: string;
  messageId: string | null;
  createdAt: string;
  readAt: string | null;
  actor: { displayName: string };
  tradeRequest: { cardName: string };
}

export type Inbox = {
  items: InboxItem[];
  viewerId: string;
  nextCursor: string | null;
  unreadTotal: number;
  unreadTradeEvents: number;
};

export function mark(path: string, viewer: string, signal: AbortSignal, messageIds?: string[]) {
  return request<unknown>(path, {
    method: 'PATCH',
    signal,
    headers: { 'Content-Type': 'application/json', 'X-Expected-User-Id': viewer },
    body: JSON.stringify(messageIds ? { messageIds } : {}),
  });
}

export function changed() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event('ad:activity'));
  try {
    if (typeof BroadcastChannel !== 'function') return;
    const channel = new BroadcastChannel('ad:activity');
    channel.postMessage('refresh');
    channel.close();
  } catch {
    /* Other tabs still refresh on focus. */
  }
}
