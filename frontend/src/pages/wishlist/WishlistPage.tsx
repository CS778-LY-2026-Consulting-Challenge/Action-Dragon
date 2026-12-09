import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { addToWishlist, removeWishlistItem, wishlistInput } from '../../api/wishlist';
import { CardThumb } from '../../components/CardThumb';
import { Icon, type IconName } from '../../components/Icons';
import { Toast } from '../../components/Toast';
import type { WishlistItem } from '../../types/api';
import { cardLink, printingOf } from './labels';
import { RemoveDialog } from './RemoveDialog';
import { sampleNearby, sampleWishlist } from './sampleWishlist';
import { useNearbyCounts, type NearbyCounts } from './useNearbyCounts';
import { useWishlist } from './useWishlist';

type Notice =
  | { kind: 'removed'; item: WishlistItem; index: number; focusUndo: boolean }
  | { kind: 'error'; text: string };

/** True when the focused control was reached or used with the keyboard. */
const keyboardFocus = () => !!document.activeElement?.matches(':focus-visible');

/** Focuses the card at this index (or the last card), or the fallback when none are left. */
function focusRow(list: HTMLElement | null, index: number, fallback: HTMLElement | null) {
  const links = list?.querySelectorAll<HTMLElement>('h3 a') ?? [];
  (links[Math.min(index, links.length - 1)] ?? fallback)?.focus();
}

/** What a card shows about nearby traders; null shows nothing. */
type RowNearby =
  { status: 'loading' } | { status: 'ready'; count: number; radiusKm: number } | null;

export function WishlistPage() {
  const wishlist = useWishlist();
  // Development only: sample rows for checking the layout without real data.
  const [preview, setPreview] = useState(false);
  const [previewItems, setPreviewItems] = useState<WishlistItem[]>([]);
  const [removing, setRemoving] = useState<WishlistItem | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  // Undo must wait for the delete, or the re-add would merge into the old row.
  const pendingDeletes = useRef(new Map<string, Promise<unknown>>());
  const liveNearby = useNearbyCounts(!preview && wishlist.status === 'ready');
  // Keyboard focus: a removed card takes its buttons with it, so focus moves to
  // Undo, then back to the list where the card was.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const removedAt = useRef(0);
  const focusAfterRender = useRef<number | null>(null);

  const items = preview ? previewItems : wishlist.items;
  const nearby = preview ? sampleNearby : liveNearby.state;
  const setItems = preview ? setPreviewItems : wishlist.setItems;
  const status = preview ? 'ready' : wishlist.status;
  const hasMore = !preview && wishlist.hasMore;
  const closeNotice = useCallback(() => {
    // Closing the toast from the keyboard would otherwise leave focus on the page body.
    if (document.activeElement?.closest('[data-toast]') && keyboardFocus())
      focusRow(listRef.current, removedAt.current, headingRef.current);
    setNotice(null);
  }, []);
  const closeRemove = useCallback(() => setRemoving(null), []);

  useEffect(() => {
    if (notice?.kind === 'removed' && notice.focusUndo) undoRef.current?.focus();
  }, [notice]);

  // After Undo puts a card back, focus it once it is in the list.
  useEffect(() => {
    if (focusAfterRender.current === null) return;
    focusRow(listRef.current, focusAfterRender.current, headingRef.current);
    focusAfterRender.current = null;
  }, [items]);

  function insertAt(item: WishlistItem, index: number) {
    setItems((list) => [...list.slice(0, index), item, ...list.slice(index)]);
  }

  function remove(item: WishlistItem) {
    const focusUndo = keyboardFocus();
    setRemoving(null);
    const index = items.findIndex((row) => row.id === item.id);
    removedAt.current = index;
    setItems((list) => list.filter((row) => row.id !== item.id));
    setNotice({ kind: 'removed', item, index, focusUndo });
    if (preview) return;
    const request = removeWishlistItem(item.id).catch((error: unknown) => {
      // 404: already gone (removed in another tab), which is what we wanted.
      if (error instanceof ApiError && error.status === 404) return;
      insertAt(item, index);
      setNotice({ kind: 'error', text: `Couldn’t remove ${item.card.name}. Try again.` });
      throw error;
    });
    pendingDeletes.current.set(item.id, request);
    void request.catch(() => undefined).finally(() => pendingDeletes.current.delete(item.id));
  }

  async function undo(item: WishlistItem, index: number) {
    const refocus = keyboardFocus();
    setNotice(null);
    if (preview) {
      insertAt(item, index);
      if (refocus) focusAfterRender.current = index;
      return;
    }
    try {
      await pendingDeletes.current.get(item.id);
    } catch {
      return; // The delete failed, so the row is already back.
    }
    try {
      insertAt(await addToWishlist(wishlistInput(item)), index);
      if (refocus) focusAfterRender.current = index;
      // The re-added row may have a new id, which the counts do not know yet.
      liveNearby.refresh();
    } catch {
      if (refocus) focusRow(listRef.current, index, headingRef.current);
      setNotice({
        kind: 'error',
        text: `Couldn’t put ${item.card.name} back. Add it again from its card page.`,
      });
    }
  }

  function startPreview() {
    setPreviewItems(sampleWishlist());
    setPreview(true);
  }

  function nearbyFor(item: WishlistItem): RowNearby {
    if (nearby.status === 'loading') return { status: 'loading' };
    if (nearby.status !== 'ready') return null;
    return { status: 'ready', count: nearby.counts[item.id] ?? 0, radiusKm: nearby.radiusKm };
  }
  const matchedCount =
    nearby.status === 'ready' ? items.filter((item) => nearby.counts[item.id]).length : 0;

  const countText =
    status === 'ready'
      ? `${items.length}${hasMore ? '+' : ''} ${items.length === 1 && !hasMore ? 'card' : 'cards'}`
      : status === 'loading'
        ? 'Loading…'
        : null;

  return (
    <section className="max-w-[1080px]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 ref={headingRef} tabIndex={-1} className="!mb-1 focus:outline-none">
            Wishlist
          </h1>
          {countText && (
            <p role="status" className="text-muted">
              {countText}
            </p>
          )}
        </div>
        {status === 'ready' && (
          <Link to="/import" className="button button-secondary">
            <Icon name="clipboard" className="h-4 w-4" />
            Import decklist
          </Link>
        )}
      </div>

      {preview && (
        <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-[rgba(174,159,255,.35)] bg-[rgba(139,120,255,.08)] px-4 py-3 text-sm">
          <Icon name="info" className="h-4 w-4 shrink-0 text-violet-bright" />
          <span className="flex-1 text-muted">
            Sample wishlist for development. Changes here are not saved.
          </span>
          <button
            type="button"
            onClick={() => setPreview(false)}
            className="font-semibold text-violet-bright hover:underline"
          >
            Exit preview
          </button>
        </div>
      )}

      {status === 'loading' && <LoadingList />}

      {status === 'error' && (
        <Message
          icon="alert"
          tone="error"
          title="Couldn’t load your wishlist"
          body="Something went wrong on our side. Your saved cards are safe."
        >
          <button type="button" onClick={wishlist.retry} className="button button-secondary">
            <Icon name="refresh" className="h-4 w-4" />
            Try again
          </button>
        </Message>
      )}

      {status === 'signedOut' && (
        <Message
          icon="heart"
          title="Sign in to see your wishlist"
          body="Your wishlist is saved to your account, so you can pick it up on any device."
        >
          <Link to="/login" className="button button-primary">
            Sign in
          </Link>
          {import.meta.env.DEV && (
            <button type="button" onClick={startPreview} className="button button-secondary">
              Preview with sample cards
            </button>
          )}
        </Message>
      )}

      {status === 'ready' && items.length === 0 && (
        <Message
          icon="heart"
          title="Your wishlist is empty"
          body="Search for a card and tap Add to wishlist, or import a decklist."
        >
          <Link to="/search" className="button button-primary">
            <Icon name="search" className="h-4 w-4" />
            Search cards
          </Link>
          <Link to="/import" className="button text-violet-bright">
            <Icon name="clipboard" className="h-4 w-4" />
            Import a decklist
          </Link>
        </Message>
      )}

      {status === 'ready' && items.length > 0 && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
          <FindNearby
            className="lg:sticky lg:top-24 lg:order-2"
            nearby={nearby}
            matched={matchedCount}
            partial={hasMore}
          />
          <section aria-labelledby="your-cards" className="min-w-0 lg:order-1">
            <h2 id="your-cards" className="font-display text-lg font-bold">
              Your cards{' '}
              <span className="ml-1 font-mono text-sm font-medium text-subtle">
                {items.length}
                {hasMore ? '+' : ''}
              </span>
            </h2>
            <ul ref={listRef} className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              {items.map((item) => (
                <li key={item.id}>
                  <WishlistRow
                    item={item}
                    nearby={nearbyFor(item)}
                    onRemove={() => setRemoving(item)}
                  />
                </li>
              ))}
            </ul>
            {hasMore && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={wishlist.loadMore}
                  disabled={wishlist.loadingMore}
                  className="button button-secondary"
                >
                  {wishlist.loadingMore && <Icon name="spinner" className="h-4 w-4 animate-spin" />}
                  {wishlist.loadingMore ? 'Loading…' : 'Load more cards'}
                </button>
                {wishlist.loadMoreFailed && (
                  <p role="alert" className="mt-2 text-sm text-danger">
                    Couldn’t load more cards. Try again.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      <RemoveDialog item={removing} onConfirm={remove} onClose={closeRemove} />

      {notice?.kind === 'removed' && (
        <Toast
          key={notice.item.id}
          tone="info"
          duration={6000}
          title="Removed from wishlist"
          detail={`${notice.item.card.name} · ${printingOf(notice.item) ?? 'Any printing'} · Want ${notice.item.quantity}`}
          action={
            <button
              ref={undoRef}
              type="button"
              onClick={() => void undo(notice.item, notice.index)}
              className="text-sm font-semibold text-violet-bright hover:underline"
            >
              Undo
            </button>
          }
          onClose={closeNotice}
        />
      )}
      {notice?.kind === 'error' && (
        <Toast tone="error" duration={6000} title={notice.text} onClose={closeNotice} />
      )}
    </section>
  );
}

function WishlistRow({
  item,
  nearby,
  onRemove,
}: {
  item: WishlistItem;
  nearby: RowNearby;
  onRemove: () => void;
}) {
  const printing = printingOf(item);
  return (
    <article className="relative flex h-full gap-3 rounded-[17px] border border-line bg-[linear-gradient(145deg,rgba(255,255,255,.065),rgba(255,255,255,.018))] p-3 shadow-[inset_0_1px_rgba(255,255,255,.09),0_10px_26px_rgba(0,0,0,.13)] transition hover:border-[rgba(169,155,255,.35)]">
      <CardThumb
        key={item.card.imageUrl}
        url={item.card.imageUrl}
        name={item.card.name}
        className="h-[84px] w-[60px] shrink-0"
      />
      <div className="min-w-0 flex-1 pr-10">
        <h3 className="truncate font-display text-lg font-bold">
          {/* The whole card opens Card details; the remove button sits above the link. */}
          <Link to={cardLink(item)} className="after:absolute after:inset-0 after:rounded-[17px]">
            {item.card.name}
          </Link>
        </h3>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs ${printing ? 'border-[rgba(143,124,255,.26)] bg-[rgba(139,120,255,.13)] text-[#c6bdff]' : 'border-[rgba(90,174,255,.28)] bg-[rgba(90,174,255,.12)] text-[#9fd0ff]'}`}
          >
            <Icon name={printing ? 'target' : 'layers'} className="h-3 w-3" />
            {printing ? 'Specific printing' : 'Any printing'}
          </span>
          <span className="text-ink">Want {item.quantity}</span>
        </p>
        {printing && <p className="mt-1 font-mono text-xs text-muted">{printing}</p>}
        {nearby && <NearbyBadge item={item} nearby={nearby} />}
      </div>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${item.card.name} from wishlist`}
        className="absolute right-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-xl text-subtle hover:bg-white/10 hover:text-[#ffb3bb]"
      >
        <Icon name="trash" className="h-5 w-5" />
      </button>
    </article>
  );
}

/** Per card: how many nearby traders have it, linking to Nearby Matching for this card. */
function NearbyBadge({ item, nearby }: { item: WishlistItem; nearby: NonNullable<RowNearby> }) {
  if (nearby.status === 'loading')
    return <span aria-hidden="true" className="skeleton mt-2 block h-8 w-28 rounded-full" />;
  if (nearby.count === 0)
    return <p className="mt-2 text-xs text-subtle">None within {nearby.radiusKm} km yet</p>;
  return (
    <Link
      to={'/nearby?' + new URLSearchParams({ wishlistItemId: item.id })}
      className="relative z-10 mt-2 inline-flex h-8 items-center gap-1.5 rounded-full border border-[rgba(74,222,128,.25)] bg-[rgba(34,197,94,.09)] pl-2.5 pr-2 text-xs font-semibold text-[#86efac] transition hover:border-[rgba(74,222,128,.45)] hover:bg-[rgba(34,197,94,.16)]"
    >
      <Icon name="mapPin" className="h-3.5 w-3.5" />
      {nearby.count} nearby
      <span className="sr-only">
        : find {item.card.name} within {nearby.radiusKm} km
      </span>
      <Icon name="chevronRight" className="h-3.5 w-3.5" />
    </Link>
  );
}

function FindNearby({
  className,
  nearby,
  matched,
  partial,
}: {
  className: string;
  nearby: NearbyCounts;
  /** Cards shown on the page that have at least one match. */
  matched: number;
  /** More wishlist pages are not loaded yet, so matched may grow. */
  partial: boolean;
}) {
  let summary: ReactNode = 'Opens Nearby Matching for your whole wishlist.';
  if (nearby.status === 'loading') summary = 'Checking who nearby has your cards…';
  if (nearby.status === 'off')
    summary = 'Choose your area and turn on location sharing to see who nearby has your cards.';
  if (nearby.status === 'error') summary = 'Couldn’t check nearby traders right now.';
  if (nearby.status === 'ready')
    summary =
      matched > 0 ? (
        <>
          <span className="font-semibold text-[#86efac]">
            {matched}
            {partial ? '+' : ''} {matched === 1 && !partial ? 'card' : 'cards'}
          </span>{' '}
          on your list {matched === 1 && !partial ? 'is' : 'are'} available within {nearby.radiusKm}{' '}
          km.
        </>
      ) : (
        `No one within ${nearby.radiusKm} km has these cards up for trade yet.`
      );

  return (
    <aside aria-labelledby="find-nearby" className={`glass-panel rounded-[22px] p-5 ${className}`}>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[rgba(139,120,255,.16)] text-violet-bright">
          <Icon name="mapPin" className="h-5 w-5" />
        </span>
        <div>
          <h2 id="find-nearby" className="font-semibold">
            Find traders near you
          </h2>
          <p className="text-sm text-muted">See who nearby has the cards you want.</p>
        </div>
      </div>
      <Link to="/nearby" className="button button-primary mt-4 w-full">
        <Icon name="mapPin" className="h-4 w-4" />
        Find nearby
      </Link>
      <p role="status" className="mt-3 text-sm text-muted">
        {summary}
      </p>
    </aside>
  );
}

function LoadingList() {
  return (
    <ul aria-busy="true" aria-label="Loading wishlist" className="mt-6 grid gap-3 md:grid-cols-2">
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className="glass-panel flex gap-3 rounded-[17px] p-3">
          <div className="skeleton h-[84px] w-[60px] rounded-md" />
          <div className="flex-1 space-y-2 py-1">
            <div className="skeleton h-4 w-1/2 rounded" />
            <div className="skeleton h-3 w-1/3 rounded" />
            <div className="skeleton h-3 w-1/4 rounded" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Message({
  icon,
  tone = 'neutral',
  title,
  body,
  children,
}: {
  icon: IconName;
  tone?: 'neutral' | 'error';
  title: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className="mt-8 flex min-h-[330px] max-w-[640px] flex-col items-center justify-center rounded-[18px] border border-dashed border-line-strong px-6 text-center"
    >
      <span
        className={`flex h-[52px] w-[52px] items-center justify-center rounded-full ${tone === 'error' ? 'bg-[rgba(255,112,91,.1)] text-[#ff9a83]' : 'bg-[rgba(139,120,255,.12)] text-[#a89aff]'}`}
      >
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <h2 className="mt-4 font-display text-xl font-bold">{title}</h2>
      <p className="mt-2 max-w-sm text-muted">{body}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>
    </div>
  );
}
