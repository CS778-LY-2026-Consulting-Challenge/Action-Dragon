import { useEffect, useRef, useState } from 'react';
import { getChatHistory } from '../api/personal';
import type { Message } from '../types/personal';
import type { Session } from '../pages/chats/ChatSession';
import { useVisibleMessages } from './useVisibleMessages';
import { useActivity } from './Activity';

export function UnreadMessages({ id, session }: { id: string; session: Session }) {
  const { userId, preview, verify } = session;
  const { data } = useActivity(preview ? '' : id);
  const count =
    data?.viewerId === userId
      ? data.conversations.find((c) => c.tradeRequestId === id)?.unreadCount
      : undefined;
  const [messages, setMessages] = useState<Message[]>([]);
  const [before, setBefore] = useState<string>();
  const [next, setNext] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, refresh] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const read = useVisibleMessages(box, id, userId, messages, preview || !open);
  useEffect(() => {
    if (!open || preview) return;
    const ctrl = new AbortController();
    async function load() {
      const result = await getChatHistory(id, { limit: 30, unreadOnly: true, before }, ctrl.signal);
      await verify(ctrl.signal);
      if (!ctrl.signal.aborted) {
        setMessages(result.items);
        setNext(result.nextCursor);
        setError(false);
        if (box.current) box.current.scrollTop = 0;
      }
    }
    load().catch(() => {
      if (!ctrl.signal.aborted) setError(true);
    });
    return () => ctrl.abort();
  }, [open, before, attempt, id, preview, verify]);
  if (preview || (!count && !open)) return null;
  return (
    <section className="border-b border-line p-3 text-sm">
      <button
        className="text-violet-bright underline"
        aria-expanded={open}
        onClick={() => {
          setMessages([]);
          setError(false);
          setNext(null);
          setBefore(undefined);
          setOpen(!open);
        }}
      >
        {open ? 'Close unread messages' : 'View unread messages (' + count + ')'}
      </button>
      {open && (
        <>
          <div ref={box} className="max-h-48 space-y-2 overflow-y-auto py-2" tabIndex={0}>
            {messages.map((m) => (
              <div key={m.id}>
                <time className="text-xs text-muted">{new Date(m.createdAt).toLocaleString()}</time>
                <p
                  className="whitespace-pre-wrap break-words"
                  data-unread={read.seen.has(m.id) ? undefined : m.id}
                >
                  {m.content}
                </p>
              </div>
            ))}
            {!count && !messages.length && !error && <p>No unread messages.</p>}
          </div>
          {next && (
            <button
              type="button"
              className="underline mr-4"
              disabled={next === before}
              onClick={() => {
                setMessages([]);
                setBefore(next);
              }}
            >
              Earlier unread messages
            </button>
          )}
          {error && <p role="alert">Could not load unread messages.</p>}
          {read.failed && <p role="alert">Could not save read status.</p>}
          <button
            className="underline"
            onClick={() => {
              read.retryRead();
              setBefore(undefined);
              refresh((n) => n + 1);
            }}
          >
            Refresh remaining unread messages
          </button>
        </>
      )}
    </section>
  );
}
