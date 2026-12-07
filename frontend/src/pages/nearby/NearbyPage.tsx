import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { listMatches, type Match } from '../../api/trades';
import { useAuth } from '../../auth/AuthContext';
import { RequestTradeButton } from '../../components/RequestTradeButton';
import type { Page } from '../../types/api';

export function NearbyPage() {
  const { user } = useAuth();
  return (
    <section className="space-y-5">
      <h1>Nearby Matching</h1>
      {user ? (
        <Matches key={user.id} userId={user.id} />
      ) : (
        <Link to="/login">Sign in to see matches</Link>
      )}
    </section>
  );
}

function Matches({ userId }: { userId: string }) {
  const [query, setQuery] = useState<{ cursor: string | null }>({ cursor: null });
  const [page, setPage] = useState<Page<Match>>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    listMatches(query.cursor, controller.signal).then(
      (next) => {
        if (controller.signal.aborted) return;
        setPage((prev) => ({ ...next, items: [...(prev?.items ?? []), ...next.items] }));
        setLoading(false);
      },
      (e) => {
        if (controller.signal.aborted) return;
        setError(
          e instanceof ApiError && [404, 501].includes(e.status)
            ? 'Nearby matching is not available yet.'
            : e instanceof ApiError && e.status === 403
              ? e.message
              : 'Could not load nearby matches.',
        );
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [query]);

  const matches = page?.items.filter((m) => m.owner.id !== userId && m.tradeQuantity > 0);
  return (
    <>
      {matches?.map((m) => (
        <article
          key={m.itemId}
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4"
        >
          <div>
            <h2 className="break-all">{m.cardName ?? 'Card ' + m.cardId}</h2>
            <p>
              {m.owner.displayName} · {m.areaName} · {m.distanceBand} · {m.tradeQuantity} available
            </p>
          </div>
          <RequestTradeButton itemId={m.itemId} activeRequestId={m.activeRequestId} />
        </article>
      ))}
      {loading && <p role="status">Loading matches…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && !matches?.length && !page?.nextCursor && (
        <p>No cards from your wishlist are available within 25 km.</p>
      )}
      {!loading && (error || page?.nextCursor) && (
        <button
          className="button button-secondary"
          onClick={() => {
            setError('');
            setLoading(true);
            setQuery({ cursor: page?.nextCursor ?? null });
          }}
        >
          {error ? 'Retry' : 'Load more'}
        </button>
      )}
    </>
  );
}
