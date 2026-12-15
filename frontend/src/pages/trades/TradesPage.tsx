import { tradeCardNames } from '../../api/trades';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { listTradeRequests, type Direction, type TradeRequest } from '../../api/trades';
import { TradeLookup } from '../../components/TradeLookup';
import { tradeDisplayStatus, TradeStatusBadge, TradeTime } from '../../components/TradeDisplay';
import type { Page } from '../../types/api';

const labels = { incoming: 'Incoming', outgoing: 'Outgoing' } as const;
const statuses = ['PENDING', 'ACCEPTED', 'COMPLETED', 'DECLINED', 'CANCELLED'] as const;

export function TradesPage() {
  const [params, setParams] = useSearchParams();
  const direction = params.get('direction') === 'outgoing' ? 'outgoing' : 'incoming';
  const filter = statuses.find((value) => value === params.get('status'));
  const filterQuery = filter ? '&status=' + filter : '';
  const preview = import.meta.env.DEV && params.get('preview') === '1';
  const examples = samples(direction).filter((trade) => !filter || trade.status === filter);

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
              to={'?direction=' + value + filterQuery + (preview ? '&preview=1' : '')}
              aria-current={direction === value ? 'page' : undefined}
              className={'button ' + (direction === value ? 'button-primary' : 'text-muted')}
            >
              {labels[value]}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor="trade-status">Status</label>
          <select
            id="trade-status"
            className="field rounded-lg px-3 py-2"
            value={filter ?? ''}
            onChange={(event) => {
              const next = new URLSearchParams(params);
              if (event.target.value) next.set('status', event.target.value);
              else next.delete('status');
              setParams(next);
            }}
          >
            <option value="">All statuses</option>
            {statuses.map((value) => (
              <option key={value} value={value}>
                {value[0] + value.slice(1).toLowerCase()}
              </option>
            ))}
          </select>
        </div>
        {import.meta.env.DEV && (
          <Link
            className="text-sm text-muted underline"
            to={'?direction=' + direction + filterQuery + (preview ? '' : '&preview=1')}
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
          {examples.length ? (
            <Rows direction={direction} items={examples} preview />
          ) : (
            <p role="status">No sample requests match this status.</p>
          )}
        </>
      ) : (
        <RequestList key={direction + filterQuery} direction={direction} filter={filter} />
      )}
      <details className="border-t border-white/10 pt-5">
        <summary className="cursor-pointer text-muted">Open a request by ID</summary>
        <TradeLookup />
      </details>
    </section>
  );
}

function RequestList({
  direction,
  filter,
}: {
  direction: Direction;
  filter?: TradeRequest['status'];
}) {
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
    listTradeRequests(direction, query.cursor, controller.signal, filter)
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
  }, [direction, query, filter]);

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
      {page.items.length > 0 && <Rows direction={direction} items={page.items} filter={filter} />}
      {status === 'ready' && page.nextCursor && (
        <button className="button button-secondary" onClick={() => load(page.nextCursor)}>
          Load more
        </button>
      )}
      {status === 'ready' && !page.items.length && (
        <p role="status" className="glass-panel p-8 text-center text-muted">
          {filter
            ? `No ${direction} requests with status “${filter.toLowerCase()}”.`
            : direction === 'incoming'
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
  filter,
}: {
  direction: Direction;
  items: TradeRequest[];
  preview?: boolean;
  filter?: TradeRequest['status'];
}) {
  return (
    <ul className="space-y-3">
      {items.map((trade) => (
        <li key={trade.id} className="glass-panel space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="min-w-0 break-words text-lg font-semibold">{tradeCardNames(trade)}</h2>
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
                state={{ direction, filter }}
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
