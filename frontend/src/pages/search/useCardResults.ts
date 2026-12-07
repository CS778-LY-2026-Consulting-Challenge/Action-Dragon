import { useCallback, useEffect, useRef, useState } from 'react';
import { searchCards } from '../../api/cards';
import type { CardPrinting } from '../../types/api';
import { completeGroups } from './cardGroups';

const PAGE_SIZE = 100;
const CARDS_PER_BATCH = 20;
// Stop after this many requests per batch, even if few cards are complete yet.
const MAX_PAGES_PER_BATCH = 5;

interface State {
  status: 'idle' | 'loading' | 'ready' | 'error';
  rows: CardPrinting[];
  cursor: string | null;
  loadingMore: boolean;
  loadMoreFailed: boolean;
}

const idle: State = {
  status: 'idle',
  rows: [],
  cursor: null,
  loadingMore: false,
  loadMoreFailed: false,
};

/**
 * Full results for a submitted search, one entry per card. Loads printings
 * page by page until about 20 cards are complete; loadMore fetches the next 20.
 */
export function useCardResults(query: string) {
  const [state, setState] = useState<State>(idle);
  const [attempt, setAttempt] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (rows: CardPrinting[], cursor: string | null, target: number) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const more = rows.length > 0;
      setState((previous) =>
        more
          ? { ...previous, loadingMore: true, loadMoreFailed: false }
          : { ...idle, status: 'loading' },
      );
      try {
        let pages = 0;
        do {
          const page = await searchCards(
            { q: query, limit: PAGE_SIZE, cursor: cursor ?? undefined },
            controller.signal,
          );
          rows = rows.concat(page.items);
          cursor = page.nextCursor;
          pages += 1;
        } while (
          cursor &&
          pages < MAX_PAGES_PER_BATCH &&
          completeGroups(rows, true).filter((group) => !group.partial).length < target
        );
        if (controller.signal.aborted) return;
        setState({ status: 'ready', rows, cursor, loadingMore: false, loadMoreFailed: false });
      } catch {
        if (controller.signal.aborted) return;
        setState((previous) =>
          more
            ? { ...previous, loadingMore: false, loadMoreFailed: true }
            : { ...idle, status: 'error' },
        );
      }
    },
    [query],
  );

  useEffect(() => {
    if (!query) {
      controllerRef.current?.abort();
      setState(idle);
      return;
    }
    void load([], null, CARDS_PER_BATCH);
    return () => controllerRef.current?.abort();
  }, [query, attempt, load]);

  const hasMore = state.cursor !== null;
  const groups = completeGroups(state.rows, hasMore);

  return {
    status: state.status,
    groups,
    hasMore,
    loadingMore: state.loadingMore,
    loadMoreFailed: state.loadMoreFailed,
    loadMore: () => void load(state.rows, state.cursor, groups.length + CARDS_PER_BATCH),
    retry: () => setAttempt((n) => n + 1),
  };
}
