import { useAuth } from '../../auth/AuthContext';
import { useEffect, useRef, useState } from 'react';
import { httpStatus, partner, type ChatTrade, type PlayerSafety } from '../chats/chatSource';
import type { Session } from '../chats/ChatSession';
import type { Message } from '../../types/personal';

function merge(current: Message[], batch: Message[]) {
  const known = new Map(current.map((row) => [row.id, row]));
  let changed = false;
  for (const row of batch) {
    const previous = known.get(row.id);
    if (!previous || (previous.unread && row.unread === false)) {
      known.set(row.id, row);
      changed = true;
    }
  }
  if (!changed) return current;
  return [...known.values()].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

interface Actions {
  applySafety: (safety: PlayerSafety) => void;
  older: () => void;
  send: (content: string) => Promise<boolean>;
  refresh: () => void;
}
export function useConversation(id: string, { source, verify, userId }: Session) {
  const { retry: refreshAuth } = useAuth();
  const [trade, setTrade] = useState<ChatTrade | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [fatal, setFatal] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [syncError, setSyncError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const actions = useRef<Actions | null>(null);
  useEffect(() => {
    const ctrl = new AbortController(),
      signal = ctrl.signal;
    let head: string | null = null,
      cursor: string | null = null,
      current: ChatTrade | null = null;
    let syncing = false,
      paging = false,
      posting = false,
      readOnly = false,
      metadataAt = 0;
    let version = 0;
    function active() {
      return !signal.aborted;
    }
    function fail(error: unknown) {
      if (!active()) return true;
      const status = httpStatus(error);
      if (status !== 401 && status !== 404) return false;
      if (status === 401) refreshAuth();
      setFatal(status);
      ctrl.abort();
      return true;
    }
    async function metadata() {
      const stamp = ++version;
      const data = await source.trade(id, signal);
      partner(data, userId);
      if (!active() || stamp !== version) return;
      metadataAt = Date.now();
      current = data;
      readOnly = !!data.safety?.contactBlocked;
      setBlocked(readOnly);
      setTrade(data);
    }
    function append(batch: Message[]) {
      if (active() && batch.length)
        setMessages((rows) =>
          merge(
            rows,
            batch.filter((row) => row.tradeRequestId === id),
          ),
        );
    }
    async function sync() {
      if (!active() || syncing || document.hidden) return;
      syncing = true;
      try {
        const first = !initialized;
        if (first || Date.now() - metadataAt >= 30000) {
          await verify(signal);
          await metadata();
        }
        // History is participant-scoped. Verify once before displaying the fetched batch.
        const latest = await source.history(id, null, signal);
        const batch = [...latest.items];
        let page = latest;
        // Only a completed poll advances head. A locally posted message cannot hide a gap.
        const cursors = new Set<string>();
        while (!first && page.nextCursor && !page.items.some((row) => row.id === head)) {
          if (cursors.has(page.nextCursor)) throw new Error('Repeated history cursor');
          cursors.add(page.nextCursor);
          page = await source.history(id, page.nextCursor, signal);
          batch.push(...page.items);
        }
        await verify(signal);
        if (!active()) return;
        if (first) {
          cursor = latest.nextCursor;
          setHasOlder(!!cursor);
        }
        initialized = true;
        append(batch);
        const newest = latest.items.at(-1);
        if (!first && newest?.unread && newest.id !== head)
          window.dispatchEvent(new Event('ad:activity'));
        head = newest?.id ?? head;
        setSyncError(false);
        setLoaded(true);
      } catch (error) {
        if (!fail(error)) {
          if (!initialized) {
            setFatal(httpStatus(error));
            ctrl.abort();
          } else setSyncError(true);
        }
      } finally {
        syncing = false;
      }
    }
    let initialized = false;
    async function older() {
      if (!active() || paging || !cursor) return;
      paging = true;
      setLoadingOlder(true);
      try {
        const page = await source.history(id, cursor, signal);
        await verify(signal);
        if (!active()) return;
        append(page.items);
        cursor = page.nextCursor;
        setHasOlder(!!cursor);
      } catch (error) {
        if (!fail(error)) setNotice('Could not load earlier messages. Try again.');
      } finally {
        paging = false;
        if (active()) setLoadingOlder(false);
      }
    }
    async function send(content: string) {
      if (!active() || posting || readOnly || current?.status !== 'ACCEPTED') return false;
      posting = true;
      setSending(true);
      try {
        await verify(signal);
        const row = await source.send(id, content, signal);
        await verify(signal);
        if (!active()) return false;
        append([row]);
        return true;
      } catch (error) {
        if (fail(error)) return false;
        if (httpStatus(error) === 409) {
          readOnly = true;
          setBlocked(true);
          metadataAt = 0;
          setNotice('This chat is read-only. Your draft has been kept.');
          try {
            await metadata();
          } catch (cause) {
            fail(cause);
          }
        } else
          setNotice('Send could not be confirmed. Check the conversation before trying again.');
        return false;
      } finally {
        posting = false;
        if (active()) setSending(false);
      }
    }
    actions.current = {
      older,
      send,
      refresh: sync,
      applySafety(safety) {
        if (!current || !active()) return;
        version++;
        current = { ...current, safety };
        readOnly = safety.contactBlocked;
        setBlocked(readOnly);
        setTrade(current);
      },
    };
    const timer = window.setInterval(sync, 3000);
    document.addEventListener('visibilitychange', sync);
    signal.addEventListener(
      'abort',
      () => {
        window.clearInterval(timer);
        document.removeEventListener('visibilitychange', sync);
      },
      { once: true },
    );
    void sync();
    return () => {
      ctrl.abort();
      actions.current = null;
    };
  }, [id, source, verify, userId, refreshAuth]);
  return {
    trade,
    messages,
    loaded,
    hasOlder,
    loadingOlder,
    sending,
    blocked,
    fatal,
    notice,
    setNotice,
    syncError,
    actions,
  };
}
