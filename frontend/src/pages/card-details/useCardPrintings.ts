import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { searchCards } from '../../api/cards';
import type { CardPrinting } from '../../types/api';

const PAGE_SIZE = 100;

interface State {
  status: 'loading' | 'ready' | 'notFound' | 'error';
  printings: CardPrinting[];
  cursor: string | null;
  loadingMore: boolean;
  loadMoreFailed: boolean;
}

const loading: State = {
  status: 'loading',
  printings: [],
  cursor: null,
  loadingMore: false,
  loadMoreFailed: false,
};

/** Every printing of one card (newest release first), 100 at a time. */
export function useCardPrintings(oracleId: string) {
  const [state, setState] = useState<State>(loading);
  const [attempt, setAttempt] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState(loading);
    searchCards({ oracleId, limit: PAGE_SIZE }, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setState({
          ...loading,
          status: page.items.length ? 'ready' : 'notFound',
          printings: page.items,
          cursor: page.nextCursor,
        });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        // 400 means the id in the address is not a valid card id.
        const notFound = error instanceof ApiError && error.status === 400;
        setState({ ...loading, status: notFound ? 'notFound' : 'error' });
      },
    );
    return () => controller.abort();
  }, [oracleId, attempt]);

  const loadMore = useCallback(() => {
    if (!state.cursor) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setState((previous) => ({ ...previous, loadingMore: true, loadMoreFailed: false }));
    searchCards({ oracleId, limit: PAGE_SIZE, cursor: state.cursor }, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setState((previous) => ({
          ...previous,
          printings: previous.printings.concat(page.items),
          cursor: page.nextCursor,
          loadingMore: false,
        }));
      },
      () => {
        if (controller.signal.aborted) return;
        setState((previous) => ({ ...previous, loadingMore: false, loadMoreFailed: true }));
      },
    );
  }, [oracleId, state.cursor]);

  return {
    ...state,
    hasMore: state.cursor !== null,
    loadMore,
    retry: () => setAttempt((n) => n + 1),
  };
}
