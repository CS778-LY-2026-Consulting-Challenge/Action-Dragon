import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { getDashboard } from '../../api/personal';
import type { Dashboard } from '../../types/personal';

type Result = { state: 'loading' | 'signedOut' | 'error' } | { state: 'ready'; data: Dashboard };

export function useDashboard() {
  const [result, setResult] = useState<Result>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [refreshed, setRefreshed] = useState(false);
  const dismiss = useCallback(() => setRefreshed(false), []);

  useEffect(() => {
    const controller = new AbortController();
    getDashboard(controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setResult({ state: 'ready', data });
        setRefreshed(attempt > 0);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setResult({
          state: error instanceof ApiError && error.status === 401 ? 'signedOut' : 'error',
        });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  function retry() {
    setResult({ state: 'loading' });
    setAttempt((value) => value + 1);
  }
  return { result, retry, refreshed, dismiss };
}
