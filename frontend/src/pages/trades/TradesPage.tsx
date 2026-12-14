import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { listTradeRequests, type Direction, type TradeRequest } from '../../api/trades';
import { TradeLookup } from '../../components/TradeLookup';
import { tradeDisplayStatus, TradeStatusBadge, TradeTime } from '../../components/TradeDisplay';
import type { Page } from '../../types/api';

const labels = { incoming: 'Incoming', outgoing: 'Outgoing' } as const;

export function TradesPage() {
  const [params] = useSearchParams();
  const direction = params.get('direction') === 'outgoing' ? 'outgoing' : 'incoming';
  const preview = import.meta.env.DEV && params.get('preview') === '1';

  return (
    <section className="max-w-4xl space-y-6">
      <h1>Trade Requests</h1>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="navigation"
          aria-label="Request direction"
          className="glass-panel inline-flex gap-1 p-1"
        >
          {(['incoming', 'outgoing'] as const).map((value) => (
            <Link
              key={value}
              to={'?direction=' + value + (preview ? '&preview=1' : '')}
              aria-current={direction === value ? 'page' : undefined}
              className={'button ' + (direction === value ? 'button-primary' : 'text-muted')}
            >
              {labels[value]}
            </Link>
          ))}
        </div>
        {import.meta.env.DEV && (
          <Link
            className="text-sm text-muted underline"
            to={'?direction=' + direction + (preview ? '' : '&preview=1')}
          >
            {preview ? 'Back to my requests' : 'Preview sample requests'}
          </Link>
        )}
      </div>
      {preview ? (
        <>
          <p role="status" className="text-sm text-amber-200">
            Sample data · Development preview. Sample IDs cannot open trade details.
          </p>
          <Rows direction={direction} items={samples(direction)} preview />
        </>
      ) : (
        <RequestList key={direction} direction={direction} />
      )}
      <details className="border-t border-white/10 pt-5">
        <summary className="cursor-pointer text-muted">Open a request by ID</summary>
        <TradeLookup />
      </details>
    </section>
  );
}

function RequestList({ direction }: { direction: Direction }) {
  const [page, setPage] = useState<Page<TradeRequest>>({ items: [], nextCursor: null });
  const [query, setQuery] = useState<{ cursor: string | null }>({ cursor: null });
  const [status, setStatus] = useState<'loading' | 'ready' | 'login' | 'error'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    let pending = true;
    function refreshWhenVisible() {
      if (document.hidden || (pending && query.cursor === null)) return;
      load(null);
    }
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    listTradeRequests(direction, query.cursor, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setPage((previous) =>
          query.cursor ? { ...result, items: [...previous.items, ...result.items] } : result,
        );
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) {
          setPage({ items: [], nextCursor: null });
          setStatus('login');
        } else setStatus('error');
      })
      .finally(() => {
        pending = false;
      });
    return () => {
      controller.abort();
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [direction, query]);

  function load(cursor: string | null) {
    setStatus('loading');
    setQuery({ cursor });
  }

  return (
    <div aria-label={labels[direction] + ' requests'} role="region" className="space-y-4">
      <button
        className="button button-secondary"
        disabled={status === 'loading' && query.cursor === null}
        onClick={() => load(null)}
      >
        Refresh
      </button>
      {page.items.length > 0 && <Rows direction={direction} items={page.items} />}
      {status === 'ready' && page.nextCursor && (
        <button className="button button-secondary" onClick={() => load(page.nextCursor)}>
          Load more
        </button>
      )}
      {status === 'ready' && !page.items.length && (
        <p role="status" className="glass-panel p-8 text-center text-muted">
          {direction === 'incoming'
            ? 'You haven’t received any trade requests yet.'
            : 'You haven’t sent any trade requests yet.'}
        </p>
      )}
      {status === 'loading' && (
        <p role="status" className="text-muted">
          Loading {direction} requests…
        </p>
      )}
      {(status === 'error' || status === 'login') && (
        <div role="alert" className="glass-panel space-y-4 p-6">
          <p>
            {status === 'login'
              ? 'Sign in with a database account to see your trade requests.'
              : 'Couldn’t load ' + (query.cursor ? 'more ' : '') + direction + ' requests.'}
          </p>
          {status === 'login' && (
            <Link to="/login" className="button button-primary mr-3">
              Sign in
            </Link>
          )}
          <button
            className="button button-secondary"
            onClick={() => load(status === 'login' ? null : query.cursor)}
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

function Rows({
  direction,
  items,
  preview = false,
}: {
  direction: Direction;
  items: TradeRequest[];
  preview?: boolean;
}) {
  return (
    <ul className="space-y-3">
      {items.map((trade) => (
        <li key={trade.id} className="glass-panel space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="min-w-0 break-words text-lg font-semibold">
              {trade.cardName} <span className="text-sm text-muted">×{trade.quantity}</span>
            </h2>
            <TradeStatusBadge status={tradeDisplayStatus(trade)} />
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span className="min-w-0 break-words">
              {direction === 'incoming'
                ? 'From ' + trade.requester.displayName
                : 'To ' + trade.owner.displayName}
            </span>
            <span className="text-muted">
              <TradeTime value={trade.createdAt} />
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="break-all text-xs text-muted">
              Request ID · <span className="select-all">{trade.id}</span>
            </p>
            {!preview && (
              <Link
                className="text-sm underline"
                state={{ direction }}
                to={'/trades/' + encodeURIComponent(trade.id)}
              >
                View details
              </Link>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function samples(direction: Direction): TradeRequest[] {
  const incoming = direction === 'incoming';
  return (incoming ? ['Lightning Bolt', 'Sol Ring'] : ['Counterspell', 'Birds of Paradise']).map(
    (cardName, i) => {
      const status = i === 0 ? 'PENDING' : incoming ? 'ACCEPTED' : 'COMPLETED';
      return {
        id: 'sample-' + direction + '-' + (i + 1),
        cardName,
        quantity: 1,
        requester: { displayName: incoming ? ['Ari', 'Mia'][i] : 'You' },
        owner: { displayName: incoming ? 'You' : ['Sam', 'Kai'][i] },
        status,
        viewerStatus: status,
        awaitingYourReceipt: false,
        createdAt: i === 0 ? '2026-12-03T22:00:00Z' : '2026-12-02T22:00:00Z',
      };
    },
  );
}
