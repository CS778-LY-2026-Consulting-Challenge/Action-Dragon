import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useAuth } from '../auth/AuthContext';
import { ApiError } from '../api/client';
import { mark, changed } from './client';
import { visiblePoint, readyIds } from './visibility';
import type { Message } from '../types/personal';

export function useVisibleMessages(
  ref: RefObject<HTMLDivElement | null>,
  tradeId: string,
  viewer: string,
  messages: Message[],
  preview: boolean,
) {
  const { user, retry } = useAuth();
  const enabled = !preview && user?.id === viewer;
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState(false);
  const busy = useRef<AbortController | null>(null);
  useEffect(() => () => busy.current?.abort(), []);
  const confirm = useCallback(
    async (ids: string[]) => {
      if (!enabled || busy.current || !ids.length || document.hidden || !document.hasFocus())
        return;
      const ctrl = new AbortController();
      busy.current = ctrl;
      try {
        await mark('/trades/requests/' + tradeId + '/messages/read', viewer, ctrl.signal, ids);
        if (!ctrl.signal.aborted) {
          setSeen((old) => new Set([...old, ...ids]));
          setFailed(false);
          changed();
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (e instanceof ApiError && [401, 409].includes(e.status)) return retry();
        setFailed(true);
      } finally {
        busy.current = null;
      }
    },
    [enabled, viewer, retry, tradeId],
  );

  useEffect(() => {
    const box = ref.current;
    if (!enabled || !box || failed || !('IntersectionObserver' in window)) return;
    const candidates = new Set<HTMLElement>();
    const since = new Map<string, number>();
    let timer: number | undefined;
    function check() {
      if (
        !box ||
        !document.hasFocus() ||
        document.hidden ||
        document.querySelector('dialog[open], [aria-modal="true"]')
      ) {
        since.clear();
        return;
      }
      const visible = new Set<string>();
      const region = box.getBoundingClientRect();
      for (const el of candidates) {
        const id = el.dataset.unread;
        if (!id || seen.has(id) || !box.contains(el)) continue;
        const point = visiblePoint(
          el.getBoundingClientRect(),
          region,
          window.innerWidth,
          window.innerHeight,
        );
        if (point && el.contains(document.elementFromPoint(point.x, point.y))) visible.add(id);
      }
      const ready = readyIds(since, visible, performance.now());
      if (ready.length) void confirm(ready);
    }
    function restart() {
      window.clearInterval(timer);
      since.clear();
      if (candidates.size && !document.hidden && document.hasFocus()) {
        check();
        timer = window.setInterval(check, 100);
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          if (entry.isIntersecting) candidates.add(el);
          else candidates.delete(el);
        }
        restart();
      },
      { threshold: [0, 0.5] },
    );
    box.querySelectorAll('[data-unread]').forEach((el) => observer.observe(el));
    window.addEventListener('focus', restart);
    window.addEventListener('blur', restart);
    document.addEventListener('visibilitychange', restart);
    return () => {
      window.clearInterval(timer);
      observer.disconnect();
      window.removeEventListener('focus', restart);
      window.removeEventListener('blur', restart);
      document.removeEventListener('visibilitychange', restart);
    };
  }, [enabled, messages, ref, seen, confirm, failed]);
  return { seen, failed, confirm, enabled, retryRead: () => setFailed(false) };
}
