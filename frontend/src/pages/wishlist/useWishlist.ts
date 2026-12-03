import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { listWishlist } from '../../api/wishlist';
import type { WishlistItem } from '../../types/api';

export type WishlistStatus = 'loading' | 'ready' | 'signedOut' | 'error';

/** The signed-in user's wishlist, 100 rows at a time (newest first). */
export function useWishlist() {
  const [status, setStatus] = useState<WishlistStatus>('loading');
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    listWishlist(undefined, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setItems(page.items);
        setCursor(page.nextCursor);
        setStatus('ready');
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        // 401: no session, or a demo login that is not a database user yet.
        setStatus(error instanceof ApiError && error.status === 401 ? 'signedOut' : 'error');
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const loadMore = useCallback(() => {
    if (!cursor) return;
    setLoadingMore(true);
    setLoadMoreFailed(false);
    listWishlist(cursor).then(
      (page) => {
        // Skip rows already shown (one may have been re-added by Undo meanwhile).
        setItems((previous) => {
          const seen = new Set(previous.map((item) => item.id));
          return previous.concat(page.items.filter((item) => !seen.has(item.id)));
        });
        setCursor(page.nextCursor);
        setLoadingMore(false);
      },
      () => {
        setLoadingMore(false);
        setLoadMoreFailed(true);
      },
    );
  }, [cursor]);

  return {
    status,
    items,
    setItems,
    hasMore: cursor !== null,
    loadMore,
    loadingMore,
    loadMoreFailed,
    retry: () => setAttempt((n) => n + 1),
  };
}
