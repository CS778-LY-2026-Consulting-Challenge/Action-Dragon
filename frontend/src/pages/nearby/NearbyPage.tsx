import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { listMatches, type Match } from '../../api/trades';
import { useAuth } from '../../auth/AuthContext';
import { RequestTradeButton } from '../../components/RequestTradeButton';
import type { Page } from '../../types/api';

export function NearbyPage() {
  const { user } = useAuth();
  // Set by a card's "nearby" badge on the Wishlist page.
  const wishlistItemId = useSearchParams()[0].get('wishlistItemId');
  return (
    <section className="space-y-5">
      <h1>Nearby Matching</h1>
      {user ? (
        <Matches
          key={user.id + (wishlistItemId ?? '')}
          userId={user.id}
          wishlistItemId={wishlistItemId}
        />
      ) : (
        <Link to="/login">Sign in to see matches</Link>
      )}
    </section>
  );
}

function Matches({ userId, wishlistItemId }: { userId: string; wishlistItemId: string | null }) {
  const [query, setQuery] = useState<{ cursor: string | null }>({ cursor: null });
  const [page, setPage] = useState<Page<Match>>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    listMatches(query.cursor, controller.signal, wishlistItemId).then(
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
  }, [query, wishlistItemId]);

  const matches = page?.items.filter((m) => m.owner.id !== userId && m.tradeQuantity > 0);
  // Every match for one wishlist item is the same card, so any row names it.
  const cardName = matches?.find((m) => m.cardName)?.cardName;
  return (
    <>
      {wishlistItemId && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
          <span>
            Showing matches for{' '}
            {cardName ? <strong className="text-ink">{cardName}</strong> : 'one wishlist card'}
          </span>
          <Link to="/nearby" className="font-semibold text-violet-bright hover:underline">
            Show my whole wishlist
          </Link>
          <Link to="/wishlist" className="font-semibold text-violet-bright hover:underline">
            Back to wishlist
          </Link>
        </p>
      )}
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
        <p>
          {wishlistItemId
            ? 'No one within 25 km has this card available right now.'
            : 'No cards from your wishlist are available within 25 km.'}
        </p>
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
