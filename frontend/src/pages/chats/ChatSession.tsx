import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Icon } from '../../components/Icons';
import { ErrorState, LoadingState } from '../../components/States';
import { httpStatus, liveChat, type ChatSource, type TradeStatus } from './chatSource';
import type { PublicUser } from '../../types/personal';

export const surface = 'glass-panel rounded-[22px]';
export const dateTime = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });
export function Avatar({ user }: { user: PublicUser }) {
  const [failed, setFailed] = useState(false);
  const initials = user.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('');
  const colors = [
    'bg-violet/15 text-violet-bright',
    'bg-sky-400/10 text-sky-200',
    'bg-rose-400/10 text-rose-200',
    'bg-teal-400/10 text-teal-200',
  ];
  const color = colors[(user.displayName.codePointAt(0) ?? 0) % colors.length];
  const frame =
    'grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-line text-sm font-semibold ';
  return user.avatarUrl && !failed ? (
    <img
      alt=""
      className={frame + 'object-cover'}
      src={user.avatarUrl}
      onError={() => setFailed(true)}
    />
  ) : (
    <span aria-hidden="true" className={frame + color}>
      {initials || '·'}
    </span>
  );
}
const tones: Record<TradeStatus, string> = {
  ACCEPTED: 'text-emerald-200 bg-emerald-400/10',
  PENDING: 'text-amber-200 bg-amber-400/10',
  COMPLETED: 'text-sky-200 bg-sky-400/10',
  DECLINED: 'text-rose-200 bg-rose-400/10',
  CANCELLED: 'text-muted bg-white/5',
};
export function Status({ status }: { status: TradeStatus }) {
  return (
    <span
      className={
        'inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs font-medium ' +
        tones[status]
      }
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status[0] + status.slice(1).toLowerCase()}
    </span>
  );
}
export function Problem({
  code,
  retry,
  preview = false,
}: {
  code: number;
  retry: () => void;
  preview?: boolean;
}) {
  return (
    <div className={surface + ' space-y-4 p-6'}>
      <h2 className="text-lg font-semibold">
        {code === 401
          ? 'Sign in to see your conversations'
          : code === 404
            ? 'Conversation unavailable'
            : 'Could not load conversations'}
      </h2>
      {code === 401 ? (
        <Link to="/login" className="button button-primary">
          Sign in
        </Link>
      ) : code === 404 ? (
        <Link
          to={'/chats' + (import.meta.env.DEV && preview ? '?preview=1' : '')}
          className="text-violet-bright underline"
        >
          Back to chats
        </Link>
      ) : (
        <ErrorState retry={retry} />
      )}
      {import.meta.env.DEV && !preview && (
        <div>
          <Link className="text-sm text-violet-bright underline" to="/chats?preview=1">
            Open developer preview
          </Link>
        </div>
      )}
    </div>
  );
}

export interface Session {
  source: ChatSource;
  userId: string;
  preview: boolean;
  verify: (signal: AbortSignal) => Promise<void>;
}
type Gate =
  | { kind: 'loading' }
  | { kind: 'error'; code: number }
  | { kind: 'ready'; userId: string; source: ChatSource };
type Body = (session: Session) => ReactNode;
function GateView({
  preview,
  children,
  list,
}: {
  preview: boolean;
  children: Body;
  list: boolean;
}) {
  const { user, retry: refreshAuth } = useAuth();
  const [gate, setGate] = useState<Gate>({ kind: 'loading' });
  // Stop global activity polling when the chat detects an expired cookie first.
  useEffect(() => {
    if (!preview && user && gate.kind === 'error' && gate.code === 401) refreshAuth();
  }, [gate, preview, user, refreshAuth]);
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setGate({ kind: 'loading' });
    setAttempt((x) => x + 1);
  };
  useEffect(() => {
    const ctrl = new AbortController();
    async function start() {
      const source =
        import.meta.env.DEV && preview ? (await import('./preview')).previewChat : liveChat;
      const { id } = await source.account(ctrl.signal);
      if (!ctrl.signal.aborted) setGate({ kind: 'ready', userId: id, source });
    }
    start().catch((error) => {
      if (!ctrl.signal.aborted) setGate({ kind: 'error', code: httpStatus(error) });
    });
    return () => ctrl.abort();
  }, [attempt, preview]);
  const verify = useCallback(
    async (signal: AbortSignal) => {
      if (gate.kind !== 'ready') throw new Error('Session unavailable');
      try {
        const { id } = await gate.source.account(signal);
        signal.throwIfAborted();
        if (id !== gate.userId) {
          setGate({ kind: 'ready', source: gate.source, userId: id });
          throw new Error('Account changed');
        }
      } catch (error) {
        if (!signal.aborted && httpStatus(error) === 401) setGate({ kind: 'error', code: 401 });
        throw error;
      }
    },
    [gate],
  );
  useEffect(() => {
    if (gate.kind !== 'ready' || preview) return;
    const ctrl = new AbortController();
    let busy = false;
    const check = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        await verify(ctrl.signal);
      } catch {
        /* A failed check retries on focus or the next tick. */
      } finally {
        busy = false;
      }
    };
    window.addEventListener('focus', check);
    const timer = list ? window.setInterval(check, 3000) : undefined;
    return () => {
      ctrl.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, [gate, preview, verify, list]);
  return (
    <>
      {import.meta.env.DEV && preview && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 text-sm">
          <span className="inline-flex items-center gap-2 text-violet-bright">
            <Icon name="info" className="h-4 w-4" />
            Developer preview · Sample data
          </span>
          <Link to="/chats" className="text-muted underline">
            Exit preview
          </Link>
        </div>
      )}
      {gate.kind === 'loading' ? (
        <LoadingState />
      ) : gate.kind === 'error' ? (
        <Problem code={gate.code} retry={retry} preview={preview} />
      ) : (
        <div key={gate.userId}>
          {children({ source: gate.source, userId: gate.userId, preview, verify })}
        </div>
      )}
    </>
  );
}
export function ChatSession({ children, list = false }: { children: Body; list?: boolean }) {
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const preview = import.meta.env.DEV && params.get('preview') === '1';
  return (
    <GateView key={pathname + String(preview)} list={list} preview={preview}>
      {children}
    </GateView>
  );
}
