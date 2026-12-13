import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { countMatches } from '../../api/trades';

export type NearbyCounts =
  | { status: 'idle' | 'loading' | 'error' }
  /** The user has not chosen an area or turned on location sharing (403). */
  | { status: 'off'; message: string }
  | { status: 'ready'; radiusKm: number; counts: Record<string, number> };

/**
 * How many nearby matches each wishlist item has, for the badges on the
 * Wishlist page. Counts cover the whole wishlist, so Load more needs no
 * refetch; call refresh after adding a row (Undo).
 */
export function useNearbyCounts(enabled: boolean) {
  const [state, setState] = useState<NearbyCounts>({ status: 'idle' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setState({ status: 'idle' });
      return;
    }
    const controller = new AbortController();
    // Keep the old badges while refreshing, so they do not flicker.
    setState((previous) => (previous.status === 'ready' ? previous : { status: 'loading' }));
    countMatches(controller.signal).then(
      ({ radiusKm, counts }) => {
        if (!controller.signal.aborted) setState({ status: 'ready', radiusKm, counts });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState(
          error instanceof ApiError && error.status === 403
            ? { status: 'off', message: error.message }
            : { status: 'error' },
        );
      },
    );
    return () => controller.abort();
  }, [enabled, attempt]);

  const refresh = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, refresh };
}
