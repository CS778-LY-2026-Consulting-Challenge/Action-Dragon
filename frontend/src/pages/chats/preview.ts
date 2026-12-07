import { ApiError } from '../../api/client';
import type { Message } from '../../types/personal';
import type { ChatSource, ChatTrade, TradeStatus } from './chatSource';

const me = { id: 'sample-self', displayName: 'River', avatarUrl: null };
const entries: [string, string, TradeStatus][] = [
  ['Mika Chen', 'Brainstorm', 'ACCEPTED'],
  ['Rowan Ellis', 'Chain Lightning', 'PENDING'],
  ['Jules Park', 'Counterspell', 'COMPLETED'],
  ['Nina Vale', 'Auroral Procession', 'ACCEPTED'],
  ['Alex Moreno', 'Jaddi Offshoot', 'DECLINED'],
  ['Sam Reed', 'Boros Reckoner', 'CANCELLED'],
];
const trades = entries.map(([displayName, cardName, status], i): ChatTrade => {
  const other = { id: 'sample-user-' + i, displayName, avatarUrl: null };
  return {
    id: 'sample-trade-' + (i + 1),
    requester: i % 2 ? other : me,
    owner: i % 2 ? me : other,
    cardName,
    status,
    createdAt: new Date(Date.UTC(2026, 10, 28 - i, 10, 30)).toISOString(),
  };
});
const lines = [
  'Hi River! Are you still looking for Brainstorm?',
  'Yes! This is the printing I was hoping to find.',
  'Perfect. I have a copy in a sleeve for you.',
  'Would the campus card club work for the trade?',
  'Absolutely. I can bring it to the next meetup.',
  'Sounds good. See you there!',
];
const history = new Map<string, Message[]>(
  trades.map((trade, i) => {
    const dialog =
      i === 0
        ? lines
        : ['Hi! I wanted to check in about ' + trade.cardName + '.', 'Thanks for reaching out.'];
    const other = trade.owner.id === me.id ? trade.requester : trade.owner;
    return [
      trade.id,
      dialog.map((content, j) => ({
        id: trade.id + '-' + j,
        tradeRequestId: trade.id,
        senderId: j % 2 ? me.id : other.id,
        content,
        createdAt: new Date(Date.parse(trade.createdAt) + j * 150000).toISOString(),
      })),
    ];
  }),
);

// Only the DEV branch imports this module. Preview writes live in this tab's memory.
export const previewChat: ChatSource = {
  async account() {
    return me;
  },
  async trade(id, signal) {
    signal.throwIfAborted();
    const trade = trades.find((row) => row.id === id);
    if (!trade) throw new ApiError(404, 'Conversation unavailable');
    return trade;
  },
  async trades(cursor, limit) {
    const start = Number(cursor ?? 0);
    const end = start + Math.min(limit, 5);
    return {
      items: trades.slice(start, end),
      nextCursor: end < trades.length ? String(end) : null,
    };
  },
  async history(id, before) {
    const rows = history.get(id);
    if (!rows) throw new ApiError(404, 'Conversation unavailable');
    const end = before === null ? rows.length : rows.findIndex((row) => row.id === before);
    if (end < 0) throw new ApiError(400, 'Invalid cursor');
    const start = Math.max(0, end - 4);
    return { items: rows.slice(start, end), nextCursor: start ? rows[start].id : null };
  },
  async send(id, content, signal) {
    signal.throwIfAborted();
    const trade = trades.find((row) => row.id === id);
    if (!trade) throw new ApiError(404, 'Conversation unavailable');
    if (trade.status !== 'ACCEPTED') throw new ApiError(409, 'Read-only conversation');
    const row = {
      id: crypto.randomUUID(),
      tradeRequestId: id,
      senderId: me.id,
      content,
      createdAt: new Date().toISOString(),
    };
    history.get(id)!.push(row);
    return row;
  },
};
