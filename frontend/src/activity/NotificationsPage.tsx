import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, request } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { changed, mark, titles, type Inbox, type InboxItem } from './client';
import { useActivity } from './Activity';

function destination(item: InboxItem) {
  return (
    '/trades/' +
    encodeURIComponent(item.tradeRequestId) +
    (item.type === 'MESSAGE_RECEIVED' ? '/chat' : '')
  );
}

export function NotificationsPage() {
  const { user, retry } = useAuth();
  const viewer = user?.id;
  const navigate = useNavigate();
  const { data } = useActivity();
  const [cursors, setCursors] = useState<string[]>([]);
  const [page, setPage] = useState<Inbox>();
  const [attempt, refresh] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const write = useRef<AbortController | null>(null);
  const cursor = cursors.at(-1);
  useEffect(() => () => write.current?.abort(), []);
  useEffect(() => {
    if (!viewer) return;
    const ctrl = new AbortController();
    const query = cursor ? '?cursor=' + encodeURIComponent(cursor) : '';
    request<Inbox>('/notifications' + query, { signal: ctrl.signal, cache: 'no-store' })
      .then((next) => {
        if (ctrl.signal.aborted) return;
        if (next.viewerId !== viewer) return retry();
        setError((prev) => (prev === 'Could not refresh notifications.' ? '' : prev));
        setPage(next);
      })
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) return retry();
        setError('Could not refresh notifications.');
      });
    return () => ctrl.abort();
  }, [viewer, cursor, attempt, retry, data]);
  async function read(item?: InboxItem, open = false) {
    if (!viewer || write.current) return;
    const ctrl = new AbortController();
    write.current = ctrl;
    setBusy(true);
    setError('');
    try {
      await mark('/notifications/' + (item ? item.id + '/read' : 'read-all'), viewer, ctrl.signal);
      if (ctrl.signal.aborted) return;
      changed();
      if (item && open) navigate(destination(item));
      else refresh((n) => n + 1);
    } catch (e) {
      if (ctrl.signal.aborted) return;
      if (e instanceof ApiError && [401, 409].includes(e.status)) return retry();
      setError('Could not mark notifications as read. Try again.');
    } finally {
      write.current = null;
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }
  function move(next: string[]) {
    setPage(undefined);
    setError('');
    setCursors(next);
    refresh((n) => n + 1);
  }
  return (
    <section className="mx-auto max-w-3xl space-y-4">
      <h1>Notifications</h1>
      {error && (
        <p role="alert">
          {error}{' '}
          <button className="underline" onClick={() => move([])}>
            Retry
          </button>
        </p>
      )}
      {!page && !error && <p role="status">Loading…</p>}
      {page && page.viewerId === viewer && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">
              {page.unreadTotal} unread · {page.unreadTradeEvents} trade updates
            </p>
            <button
              className="button button-secondary"
              disabled={busy || !page.unreadTotal}
              onClick={() => void read()}
            >
              Mark all notifications as read
            </button>
          </div>
          <p className="text-sm text-muted">
            Marking notifications as read leaves unread chat messages and pending requests
            unchanged.
          </p>
          {!page.items.length && <p className="glass-panel p-6">No notifications yet.</p>}
          <ul className="glass-panel divide-y divide-line">
            {page.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 p-4">
                <Link
                  className="min-w-0 flex-1 break-words hover:underline"
                  to={destination(item)}
                  onClick={(e) => {
                    if (item.readAt || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    void read(item, true);
                  }}
                >
                  <strong className={item.readAt ? 'text-muted' : 'text-violet-bright'}>
                    {titles[item.type]}
                    {!item.readAt && <span className="sr-only"> · Unread</span>}
                  </strong>
                  <p className="text-sm">
                    {item.actor.displayName} · {item.tradeRequest.cardName}
                  </p>
                  <time dateTime={item.createdAt} className="text-xs text-muted">
                    {new Date(item.createdAt).toLocaleString()}
                  </time>
                </Link>
                {!item.readAt && (
                  <button
                    className="text-sm underline"
                    disabled={busy}
                    onClick={() => void read(item)}
                  >
                    Mark as read
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="flex justify-between">
            <button
              className="button button-secondary"
              disabled={!cursors.length || busy}
              onClick={() => move(cursors.slice(0, -1))}
            >
              Previous
            </button>
            <button
              className="button button-secondary"
              disabled={!page.nextCursor || busy}
              onClick={() => page.nextCursor && move([...cursors, page.nextCursor])}
            >
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}
