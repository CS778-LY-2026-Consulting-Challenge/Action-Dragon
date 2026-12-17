import { Badge, useActivity } from '../../activity/Activity';
import { tradeCardNames } from '../../api/trades';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/Icons';
import { EmptyState, LoadingState } from '../../components/States';
import type { Page } from '../../types/api';
import {
  Avatar,
  ChatSession,
  dateTime,
  Problem,
  Status,
  surface,
  type Session,
} from './ChatSession';
import { httpStatus, partner, type ChatTrade } from './chatSource';

function TradeList({ source, userId, preview, verify }: Session) {
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [result, setResult] = useState<Page<ChatTrade> | null>(null);
  const [error, setError] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { data, stale } = useActivity(
    preview ? '' : result?.items.map((item) => item.id).join(','),
  );
  const activity = !preview && data?.viewerId === userId ? data : undefined;
  const cursor = cursors[cursors.length - 1];
  useEffect(() => {
    const ctrl = new AbortController();
    async function read() {
      const page = await source.trades(cursor, 12, ctrl.signal);
      await verify(ctrl.signal);
      page.items.forEach((t) => partner(t, userId));
      if (!ctrl.signal.aborted) setResult(page);
    }
    read().catch((e) => {
      if (!ctrl.signal.aborted) setError(httpStatus(e));
    });
    return () => ctrl.abort();
  }, [source, cursor, attempt, verify, userId]);
  function change(next: (string | null)[]) {
    setResult(null);
    setError(null);
    setCursors(next);
  }
  if (error !== null)
    return (
      <Problem
        code={error}
        preview={preview}
        retry={() => {
          setError(null);
          setAttempt((x) => x + 1);
        }}
      />
    );
  if (!result) return <LoadingState />;
  if (!result.items.length)
    return (
      <section className={surface + ' flex flex-col items-start gap-4 p-6'}>
        <Icon name="layers" className="h-7 w-7 text-violet-bright" />
        <EmptyState>
          Your trade conversations will appear here when you have a trade request.
        </EmptyState>
        <Link className="text-sm text-violet-bright underline" to="/trades">
          View trade requests
        </Link>
      </section>
    );
  return (
    <section aria-label="Trade conversations" className={surface + ' overflow-hidden'}>
      <div className="flex items-center gap-3 border-b border-line px-5 py-5 sm:px-6">
        <span className="rounded-xl bg-violet/10 p-2 text-violet-bright">
          <Icon name="layers" />
        </span>
        <h2 className="font-display text-xl font-bold tracking-tight">Trade conversations</h2>
      </div>
      {stale && !preview && (
        <p role="status" className="p-3 text-muted">
          Unread counts may be out of date.
        </p>
      )}
      <ul className="divide-y divide-line">
        {result.items.map((trade) => {
          const other = partner(trade, userId);
          return (
            <li key={trade.id}>
              <Link
                to={
                  '/trades/' +
                  encodeURIComponent(trade.id) +
                  '/chat' +
                  (import.meta.env.DEV && preview ? '?preview=1' : '')
                }
                className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-4 transition hover:bg-white/5 sm:gap-x-4 sm:px-6"
              >
                <Avatar key={other.avatarUrl} user={other} />
                <div className="min-w-0">
                  <p className="break-words font-semibold">{other.displayName}</p>
                  <p className="mt-1 flex items-start gap-1.5 text-sm text-muted">
                    <Icon name="layers" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="break-words">{tradeCardNames(trade)}</span>
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <div>
                    <Status status={trade.status} />
                    <Badge
                      count={
                        activity?.conversations.find((c) => c.tradeRequestId === trade.id)
                          ?.unreadCount
                      }
                      label="unread messages"
                    />
                  </div>
                  <Icon
                    name="chevronRight"
                    className="hidden h-4 w-4 text-subtle group-hover:text-ink sm:block"
                  />
                </div>
                <time
                  dateTime={trade.createdAt}
                  className="col-span-2 col-start-2 text-xs text-muted"
                >
                  Created {dateTime.format(new Date(trade.createdAt))}
                </time>
              </Link>
            </li>
          );
        })}
      </ul>
      {(cursors.length > 1 || result.nextCursor) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-muted">
          <p>Page {cursors.length}</p>
          <div className="flex gap-2">
            <button
              className="button button-secondary"
              disabled={cursors.length === 1}
              onClick={() => change(cursors.slice(0, -1))}
            >
              Previous
            </button>
            <button
              className="button button-secondary"
              disabled={!result.nextCursor}
              onClick={() => change([...cursors, result.nextCursor])}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
export function ChatsPage() {
  return (
    <section className="mx-auto max-w-[1040px]">
      <h1>Chats</h1>
      <ChatSession list>{(session) => <TradeList {...session} />}</ChatSession>
    </section>
  );
}
