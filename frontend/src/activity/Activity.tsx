import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { ApiError, request } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import type { Activity } from './client';

const Context = createContext<{
  data?: Activity;
  stale: boolean;
  subscribe: (ids: string) => void;
}>({ stale: false, subscribe: () => {} });

export function useActivity(ids = '') {
  const value = useContext(Context);
  const { subscribe } = value;
  useEffect(() => {
    if (!ids) return;
    subscribe(ids);
    return () => subscribe('');
  }, [ids, subscribe]);
  return value;
}

export function ActivityProvider({ children }: { children: ReactNode }) {
  const { user, retry } = useAuth();
  const { pathname, search } = useLocation();
  const [ids, subscribe] = useState('');
  const [data, setData] = useState<Activity>();
  const [stale, setStale] = useState(false);
  const viewer = user?.id;
  const preview = import.meta.env.DEV && new URLSearchParams(search).get('preview') === '1';
  useEffect(() => {
    if (!viewer || preview) return;
    const ctrl = new AbortController();
    const { signal } = ctrl;
    let channel: BroadcastChannel | undefined;
    try {
      if (typeof BroadcastChannel === 'function') channel = new BroadcastChannel('ad:activity');
    } catch {
      /* Fall back to polling and focus. */
    }
    let busy = false,
      dirty = false;
    let timer: number | undefined;
    let delay = 0;
    async function refresh() {
      window.clearTimeout(timer);
      if (signal.aborted || document.hidden) return;
      if (busy) {
        dirty = true;
        return;
      }
      busy = true;
      try {
        const next = await request<Activity>(
          '/dashboard/activity' + (ids ? '?tradeIds=' + encodeURIComponent(ids) : ''),
          { signal, cache: 'no-store' },
        );
        if (signal.aborted) return;
        if (next.viewerId !== viewer) {
          setData(undefined);
          retry();
          return;
        }
        setData(next);
        setStale(false);
        delay = 0;
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) {
          setData(undefined);
          retry();
          return;
        }
        setStale(true);
        delay = Math.min(60000, delay ? delay * 2 : 15000);
      } finally {
        busy = false;
        if (!signal.aborted && !document.hidden)
          timer = window.setTimeout(refresh, dirty ? 0 : delay || (ids ? 7000 : 15000));
        dirty = false;
      }
    }
    if (channel) channel.onmessage = refresh;
    const triggers = ['focus', 'online', 'ad:activity'];
    triggers.forEach((name) => window.addEventListener(name, refresh));
    document.addEventListener('visibilitychange', refresh);
    void refresh();
    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
      channel?.close();
      triggers.forEach((name) => window.removeEventListener(name, refresh));
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [viewer, retry, ids, pathname, preview]);

  return (
    <Context.Provider
      value={{ data: !preview && data?.viewerId === viewer ? data : undefined, stale, subscribe }}
    >
      {children}
    </Context.Provider>
  );
}

export function Badge({ count, label }: { count?: number; label: string }) {
  if (!count) return null;
  return (
    <span className="ml-1 inline-flex min-w-5 justify-center rounded-full bg-violet-bright px-1.5 text-xs font-bold leading-5 text-black">
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">
        {count} {label}
      </span>
    </span>
  );
}
