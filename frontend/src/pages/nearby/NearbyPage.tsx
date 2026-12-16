import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { getLocation } from '../../api/profile';
import {
  listMatches,
  requestTrade,
  type RequestedLot,
  type Match,
  type TradeCard,
} from '../../api/trades';
import { TradeSafetySummary } from '../trade-details/TradeSafetySummary';
import { useAuth } from '../../auth/AuthContext';
import { printingLabel } from '../card-details/printings';
import { CONDITIONS, finishLabel } from '../collection/ItemFields';
import { RequestTradeButton } from '../../components/RequestTradeButton';
import type { Page } from '../../types/api';

function focusReview(node: HTMLHeadingElement | null) {
  node?.focus();
}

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
  // Set on 403: which setting stops matching. 'unknown' until Profile settings load.
  // 403 时记下是哪个设置挡住了匹配；查到之前是 'unknown'。
  const [blocked, setBlocked] = useState<'area' | 'sharing' | 'unknown' | null>(null);

  const [selected, setSelected] = useState<RequestedLot[]>([]);
  const [sent, setSent] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [requestError, setRequestError] = useState('');
  const [review, setReview] = useState<{ ownerName: string; cards: TradeCard[] } | null>(null);

  async function send(lines: RequestedLot[]) {
    setSending(true);
    setRequestError('');
    try {
      const trade = await requestTrade(lines);
      setSent((previous) => ({
        ...previous,
        ...Object.fromEntries(lines.map((line) => [line.itemId, trade.id])),
      }));
      setSelected([]);
      setReview(null);
    } catch (error) {
      if (error instanceof ApiError && [404, 409].includes(error.status)) {
        setReview(null);
        setSelected([]);
        setPage(undefined);
        setError('');
        setLoading(true);
        setQuery({ cursor: null });
      }
      setRequestError(
        error instanceof ApiError
          ? error.message
          : 'Could not confirm whether the request was sent.',
      );
    } finally {
      setSending(false);
    }
  }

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
        if (e instanceof ApiError && e.status === 403) {
          setBlocked('unknown');
          getLocation(controller.signal).then(
            (settings) => {
              if (!controller.signal.aborted) setBlocked(settings.areaId ? 'sharing' : 'area');
            },
            // keep the server's message if the setting can't be read.
            () => {},
          );
        }
      },
    );
    return () => controller.abort();
  }, [query, wishlistItemId]);

  const matches = page?.items.filter((m) => m.owner.id !== userId && m.tradeQuantity > 0);
  const owner = matches?.find((match) => match.itemId === selected[0]?.itemId)?.owner;
  const copies = selected.reduce((sum, line) => sum + line.quantity, 0);
  // Every match for one wishlist item is the same card, so any row names it.
  const cardName = matches?.find((m) => m.cardName)?.cardName;
  function openReview(lines: RequestedLot[]) {
    const cards = lines.map((line) => {
      const match = matches!.find((row) => row.itemId === line.itemId)!;
      return {
        ...match,
        quantity: line.quantity,
        cardName: match.cardName ?? match.cardId,
        printingChanged: false,
        catalogLanguage: null,
      };
    });
    setSelected(lines);
    setRequestError('');
    setReview({ ownerName: cards[0].owner.displayName, cards });
  }
  const failure = requestError && (
    <p role="alert">
      {requestError}{' '}
      <Link className="underline" to="/trades?direction=outgoing">
        Check outgoing requests
      </Link>
    </p>
  );
  if (review)
    return (
      <section className="glass-panel max-w-3xl space-y-5 p-5 sm:p-7">
        <h2 tabIndex={-1} ref={focusReview} className="text-xl font-semibold">
          Review your request to {review.ownerName}
        </h2>
        <TradeSafetySummary items={review.cards} />
        {failure}
        <div className="flex flex-wrap gap-3">
          <button
            className="button button-primary"
            disabled={sending}
            onClick={() =>
              void send(
                review.cards.map(({ itemId, quantity, reviewKey }) => ({
                  itemId,
                  quantity,
                  reviewKey,
                })),
              )
            }
          >
            {sending ? 'Sending…' : 'Send trade request'}
          </button>
          <button
            className="button button-secondary"
            disabled={sending}
            onClick={() => {
              setReview(null);
              setRequestError('');
            }}
          >
            Edit selection
          </button>
        </div>
      </section>
    );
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
      {matches?.map((m) => {
        const line = selected.find((line) => line.itemId === m.itemId);
        const description = [
          printingLabel(m),
          finishLabel(m.finish),
          CONDITIONS.find((c) => c.value === m.condition)?.label,
          m.language?.toUpperCase(),
        ]
          .filter(Boolean)
          .join(' · ');
        const active = m.activeRequestId ?? sent[m.itemId];
        return (
          <article
            key={m.itemId}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4"
          >
            <div>
              <h2 className="break-all">{m.cardName ?? 'Card ' + m.cardId}</h2>
              <p className="text-sm">{description}</p>
              <p className="text-sm text-muted">
                {m.unitPriceUsd == null
                  ? 'No reference price'
                  : `Scryfall · USD ${m.unitPriceUsd} per card`}
              </p>
              {!m.printingConfirmed && (
                <p className="text-sm text-amber-200">Printing unconfirmed</p>
              )}
              <p>
                {m.owner.displayName} · {m.areaName} · {m.distanceBand} · {m.tradeQuantity}{' '}
                available
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              {!active && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    aria-label={`Add ${m.cardName ?? 'card'} to trade · ${description}`}
                    checked={!!line}
                    disabled={sending || (!!owner && m.owner.id !== owner.id)}
                    onChange={(event) => {
                      setRequestError('');
                      setSelected(
                        event.target.checked
                          ? [...selected, { itemId: m.itemId, quantity: 1 }]
                          : selected.filter((row) => row.itemId !== m.itemId),
                      );
                    }}
                  />
                  Add {m.cardName ?? 'card'} to trade
                </label>
              )}
              {line && (
                <label className="flex items-center gap-2">
                  Copies
                  <input
                    type="number"
                    form="multi-card-request"
                    required
                    min={1}
                    max={m.tradeQuantity}
                    step={1}
                    value={line.quantity || ''}
                    disabled={sending}
                    className="w-20 rounded border p-1"
                    aria-label={'Copies of ' + (m.cardName ?? 'card')}
                    onChange={(event) => {
                      const quantity = event.target.valueAsNumber;
                      setSelected(
                        selected.map((row) =>
                          row.itemId === m.itemId
                            ? { ...row, quantity: Number.isFinite(quantity) ? quantity : 0 }
                            : row,
                        ),
                      );
                    }}
                  />
                </label>
              )}
              {(active || !owner) && (
                <RequestTradeButton
                  activeRequestId={active}
                  busy={sending}
                  onRequest={() => openReview([{ itemId: m.itemId, quantity: 1 }])}
                />
              )}
            </div>
          </article>
        );
      })}
      {owner && (
        <form
          id="multi-card-request"
          className="glass-panel flex flex-wrap items-center justify-between gap-4 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            openReview(selected);
          }}
        >
          <span>
            {copies} {copies === 1 ? 'card' : 'cards'} from {owner.displayName}
          </span>
          <button type="submit" className="button button-primary" disabled={sending}>
            Review selected cards
          </button>
        </form>
      )}
      {failure}
      {loading && <p role="status">Loading matches...</p>}
      {error && (
        <p role="alert">
          {blocked === 'area'
            ? 'Choose your area on Profile to see nearby matches.'
            : blocked === 'sharing'
              ? 'Turn on location sharing on Profile to see nearby matches.'
              : error}
          {blocked && (
            <>
              {' '}
              <Link to="/profile" className="font-semibold text-violet-bright hover:underline">
                Go to Profile
              </Link>
            </>
          )}
        </p>
      )}
      {!loading && !error && !matches?.length && !page?.nextCursor && (
        <p>
          {wishlistItemId
            ? 'No one within 25 km has this card available right now.'
            : 'No cards from your wishlist are available within 25 km.'}
        </p>
      )}
      {!loading && ((error && !blocked) || page?.nextCursor) && (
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
