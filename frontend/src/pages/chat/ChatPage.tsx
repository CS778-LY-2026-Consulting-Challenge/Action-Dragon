import { useVisibleMessages } from '../../activity/useVisibleMessages';
import { UnreadMessages } from '../../activity/UnreadMessages';
import { tradeCardNames } from '../../api/trades';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Icon } from '../../components/Icons';
import { EmptyState, LoadingState } from '../../components/States';
import { Toast } from '../../components/Toast';
import {
  Avatar,
  ChatSession,
  dateTime,
  Problem,
  Status,
  surface,
  type Session,
} from '../chats/ChatSession';
import { partner } from '../chats/chatSource';
import { useConversation } from './useConversation';
import { PlayerActions } from './PlayerActions';
import type { Message } from '../../types/personal';

const dayFormat = new Intl.DateTimeFormat('en', { dateStyle: 'long' });
const timeFormat = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' });

function Transcript({
  messages,
  id,
  preview,
  userId,
  name,
}: {
  messages: Message[];
  id: string;
  preview: boolean;
  userId: string;
  name: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const read = useVisibleMessages(box, id, userId, messages, preview);
  const pin = useRef(true);
  const previous = useRef<{ first: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const old = previous.current;
    const first = el.querySelector<HTMLElement>('[data-message]');
    if (old && first !== old.first && el.contains(old.first)) {
      el.scrollTop = pin.current
        ? Math.max(0, old.first.offsetTop - el.clientHeight / 2)
        : el.scrollTop + old.first.offsetTop - old.top;
      pin.current = false;
    } else if (pin.current) el.scrollTop = el.scrollHeight;
    previous.current = first ? { first, top: first.offsetTop } : null;
  }, [messages]);
  const onScroll = () => {
    const el = box.current;
    if (el) pin.current = el.scrollHeight - el.scrollTop - el.clientHeight < 44;
  };
  return (
    <div
      ref={box}
      onScroll={onScroll}
      role="region"
      aria-label="Message history"
      tabIndex={0}
      className="relative h-[clamp(230px,42dvh,460px)] overflow-y-auto overscroll-contain bg-black/10 px-4 py-4 [overflow-anchor:none] sm:px-7"
    >
      {read.failed && (
        <p role="alert">
          Could not save read status.{' '}
          <button type="button" className="underline" onClick={read.retryRead}>
            Retry
          </button>
        </p>
      )}
      {!messages.length && (
        <div className="grid h-full place-items-center text-center">
          <EmptyState>No messages in this conversation yet.</EmptyState>
        </div>
      )}
      {messages.map((message, i) => {
        const mine = message.senderId === userId,
          when = new Date(message.createdAt);
        const unread = read.enabled && !mine && message.unread && !read.seen.has(message.id);
        const day = dayFormat.format(when);
        const newDay = !i || day !== dayFormat.format(new Date(messages[i - 1].createdAt));
        return (
          <div key={message.id} data-message={message.id}>
            {newDay && (
              <div className="my-3 flex items-center gap-3 text-xs text-muted">
                <span className="h-px flex-1 bg-white/10" />
                {day}
                <span className="h-px flex-1 bg-white/10" />
              </div>
            )}
            <div className={'mb-3 flex flex-col ' + (mine ? 'items-end' : 'items-start')}>
              <p
                data-unread={unread ? message.id : undefined}
                className={
                  'max-w-[88%] whitespace-pre-wrap break-words rounded-2xl border px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[76%] ' +
                  (mine
                    ? 'rounded-br-sm border-[#ab99e7]/30 bg-[#423866]'
                    : 'rounded-bl-sm border-line bg-[#262832]')
                }
              >
                <span className="sr-only">{mine ? 'You' : name}: </span>
                {message.content}
              </p>
              {unread && (
                <button
                  className="sr-only focus:not-sr-only"
                  type="button"
                  onClick={() => void read.confirm([message.id])}
                >
                  Mark this message as read
                </button>
              )}
              <time
                className="mt-1 text-[11px] text-muted"
                title={dateTime.format(when)}
                dateTime={message.createdAt}
              >
                {timeFormat.format(when)}
              </time>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Conversation({ id, session, retry }: { id: string; session: Session; retry: () => void }) {
  const room = useConversation(id, session);
  const [draft, setDraft] = useState('');
  const composing = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const dismiss = useCallback(() => room.setNotice(''), [room.setNotice]);
  const content = draft.trim(),
    length = Array.from(content).length;
  const writable = room.trade?.status === 'ACCEPTED' && !room.blocked;
  const canSend = writable && !room.sending && length > 0 && length <= 2000;
  async function submit() {
    if (!canSend || composing.current) return;
    if (await room.actions.current?.send(content)) {
      setDraft('');
      input.current?.focus();
    }
  }
  const list = '/chats' + (import.meta.env.DEV && session.preview ? '?preview=1' : '');
  if (room.fatal !== null)
    return <Problem code={room.fatal} retry={retry} preview={session.preview} />;
  if (!room.loaded || !room.trade) return <LoadingState />;
  const other = partner(room.trade, session.userId);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link to={list} className="inline-flex items-center gap-1 text-muted hover:text-ink">
          <Icon name="chevronLeft" className="h-4 w-4" />
          Back to chats
        </Link>
        <Link
          to={'/trades/' + encodeURIComponent(id)}
          className="inline-flex items-center gap-1 text-violet-bright"
        >
          Trade details
          <Icon name="arrowRight" className="h-4 w-4" />
        </Link>
      </div>
      <section className={surface + ' overflow-hidden'}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4 sm:p-6">
          <Avatar user={other} key={other.avatarUrl} />
          <div className="min-w-0 flex-1">
            <h2 className="break-words font-display text-xl font-bold tracking-tight">
              {other.displayName}
            </h2>
            <p className="mt-1 flex items-start gap-1.5 text-sm text-muted">
              <Icon name="layers" className="mt-0.5 h-4 w-4 shrink-0" />
              {tradeCardNames(room.trade)}
            </p>
          </div>
          <Status status={room.trade.status} />
        </div>
        {!session.preview && (
          <PlayerActions
            id={id}
            name={other.displayName}
            blocked={!!room.trade.safety?.blockedByYou}
            verify={session.verify}
            onSafety={(safety) => room.actions.current?.applySafety(safety)}
          />
        )}
        {room.syncError && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 bg-amber-400/10 px-4 py-2 text-sm text-amber-200"
          >
            Messages may be out of date.
            <button onClick={() => room.actions.current?.refresh()} className="underline">
              Retry sync
            </button>
          </div>
        )}
        {room.hasOlder && (
          <div className="border-b border-line py-1.5 text-center">
            <button
              className="rounded-lg px-3 py-1 text-xs text-violet-bright hover:bg-white/5"
              disabled={room.loadingOlder}
              onClick={() => room.actions.current?.older()}
            >
              {room.loadingOlder ? 'Loading…' : 'Load earlier messages'}
            </button>
          </div>
        )}
        <UnreadMessages id={id} session={session} />
        <Transcript
          id={id}
          preview={session.preview}
          messages={room.messages}
          userId={session.userId}
          name={other.displayName}
        />
        <form
          className="space-y-2 border-t border-line p-4 sm:px-6"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {(!writable || length > 2000) && (
            <p role="status" className="text-sm text-amber-200">
              {room.trade.safety?.contactBlocked
                ? 'Read-only · Messaging between these players is unavailable.'
                : !writable
                  ? 'Read-only · Only accepted trades allow messages.'
                  : 'Messages can contain up to 2,000 characters.'}
            </p>
          )}
          <div className="flex items-end gap-2">
            <label htmlFor="chat-draft" className="sr-only">
              Message
            </label>
            <textarea
              id="chat-draft"
              rows={2}
              ref={input}
              value={draft}
              readOnly={room.sending || !writable}
              disabled={!writable && !draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={writable ? 'Write a message…' : 'This conversation is read-only'}
              onCompositionStart={() => {
                composing.current = true;
              }}
              onCompositionEnd={() => {
                composing.current = false;
              }}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing &&
                  !composing.current &&
                  event.nativeEvent.keyCode !== 229
                ) {
                  event.preventDefault();
                  if (!event.repeat) void submit();
                }
              }}
              className="field min-w-0 flex-1 resize-y rounded-xl px-3 py-2 text-sm outline-none"
            />
            <button type="submit" className="button button-primary" disabled={!canSend}>
              {room.sending ? 'Sending…' : 'Send'}
              <Icon name="arrowRight" className="h-4 w-4" />
            </button>
          </div>
          {writable && (
            <p className="text-xs text-muted">Enter to send · Shift+Enter for a new line</p>
          )}
        </form>
      </section>
      {room.notice && <Toast title={room.notice} onClose={dismiss} tone="error" />}
    </>
  );
}
export function ChatPage() {
  const { id = '' } = useParams();
  const [attempt, setAttempt] = useState(0);
  return (
    <section className="mx-auto max-w-[920px]">
      <h1>Trade chat</h1>
      <ChatSession>
        {(session) => (
          <Conversation
            key={id + ':' + session.userId + ':' + attempt}
            id={id}
            session={session}
            retry={() => setAttempt((x) => x + 1)}
          />
        )}
      </ChatSession>
    </section>
  );
}
