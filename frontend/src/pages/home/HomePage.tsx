import { useActivity } from '../../activity/Activity';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CardThumb } from '../../components/CardThumb';
import { Icon, type IconName } from '../../components/Icons';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { Toast } from '../../components/Toast';
import type { Dashboard } from '../../types/personal';
import { previewDashboard } from './previewDashboard';
import { useDashboard } from './useDashboard';
import './home.css';

const actions: { label: string; path: string; icon: IconName; color: string }[] = [
  { label: 'Search', path: '/search', icon: 'search', color: 'text-violet-bright' },
  { label: 'Collection', path: '/collection', icon: 'layers', color: 'text-sky-300' },
  { label: 'Wishlist', path: '/wishlist', icon: 'heart', color: 'text-rose-300' },
  { label: 'Nearby', path: '/nearby', icon: 'mapPin', color: 'text-emerald-300' },
  { label: 'Trades', path: '/trades', icon: 'refresh', color: 'text-amber-200' },
  { label: 'Chats', path: '/chats', icon: 'history', color: 'text-indigo-300' },
];
const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });
const sectionTitle = 'font-display text-xl font-bold tracking-tight';
const panel = 'glass-panel rounded-[22px] p-5 sm:p-6';

function QuickActions() {
  return (
    <section aria-labelledby="home-actions" className={panel}>
      <h2 id="home-actions" className={sectionTitle}>
        Quick Actions
      </h2>
      <ul className="mt-5 grid grid-cols-2 gap-2.5">
        {actions.map(({ label, path, icon, color }) => (
          <li key={path}>
            <Link
              to={path}
              className="group flex h-full flex-col items-start gap-3 rounded-2xl border border-line bg-white/[.025] p-3.5 transition hover:border-line-strong hover:bg-white/[.07]"
            >
              <span className="flex w-full items-center justify-between">
                <Icon name={icon} className={'h-5 w-5 ' + color} />
                <Icon
                  name="chevronRight"
                  className="h-3.5 w-3.5 text-subtle group-hover:text-ink"
                />
              </span>
              <span className="text-sm font-semibold">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Avatar({ user }: { user: Dashboard['user'] }) {
  const [failed, setFailed] = useState(false);
  const frame =
    'grid h-12 w-12 shrink-0 place-items-center rounded-full border border-violet/40 bg-violet/15 font-display font-bold text-violet-bright';
  const initials = user.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('');
  return user.avatarUrl && !failed ? (
    <img
      className={frame + ' object-cover'}
      onError={() => setFailed(true)}
      src={user.avatarUrl}
      alt=""
    />
  ) : (
    <span aria-hidden="true" className={frame}>
      {initials || <Icon name="sparkle" />}
    </span>
  );
}

function Welcome({ user }: { user?: Dashboard['user'] }) {
  return (
    <div className="home-welcome glass-panel flex min-h-36 items-center rounded-[22px] px-5 py-6 sm:min-h-40 sm:px-8">
      <div className="min-w-0 max-w-[77%] sm:max-w-[70%]">
        {user && <Avatar key={user.avatarUrl} user={user} />}
        <h1 className="mb-0 mt-3 break-words">
          {user ? 'Welcome back, ' + user.displayName : 'Welcome to Action Dragon'}
        </h1>
      </div>
      <div className="home-deck" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  icon,
  color,
}: {
  label: string;
  value: number;
  icon: IconName;
  color: string;
}) {
  return (
    <div className="glass-panel flex items-start justify-between gap-1 rounded-[20px] p-4 sm:p-6">
      <div>
        <dt className="text-sm font-medium text-muted">{label}</dt>
        <dd className="mt-2 font-display text-3xl font-bold tabular-nums tracking-tight sm:text-4xl">
          {value.toLocaleString()}
        </dd>
      </div>
      <span className={'rounded-xl bg-white/5 p-2 ' + color}>
        <Icon name={icon} className="h-4 w-4 sm:h-5 sm:w-5" />
      </span>
    </div>
  );
}

function Overview({ data, live = false }: { data: Dashboard; live?: boolean }) {
  const { data: activity, stale } = useActivity();
  const current = live && activity?.viewerId === data.user.id ? activity : undefined;
  return (
    <>
      <Welcome user={data.user} />
      <dl className="grid grid-cols-2 gap-3 sm:gap-4">
        <Stat
          label="Total Cards"
          value={data.totalCards}
          icon="layers"
          color="text-violet-bright"
        />
        <Stat
          label="Open Trades"
          value={current?.openRequests ?? data.openRequests}
          icon="refresh"
          color="text-emerald-300"
        />
      </dl>
      {live && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Link
            to="/trades?direction=incoming&status=PENDING"
            className="glass-panel rounded-[20px] p-4 hover:bg-white/5 sm:p-6"
          >
            <span className="block text-sm text-muted">Pending Requests</span>
            <strong className="text-2xl text-amber-200">
              {current?.incomingPendingRequests ?? '—'}
            </strong>
          </Link>
          <Link to="/chats" className="glass-panel rounded-[20px] p-4 hover:bg-white/5 sm:p-6">
            <span className="block text-sm text-muted">Unread Messages</span>
            <strong className="text-2xl text-violet-bright">
              {current?.unreadMessages ?? '—'}
            </strong>
          </Link>
        </div>
      )}
      {live && stale && <p role="status">Activity counts may be out of date.</p>}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <QuickActions />
        <section aria-labelledby="home-recent" className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="home-recent" className={sectionTitle}>
              Recent Additions
            </h2>
            <Link
              to="/collection"
              className="inline-flex items-center gap-1 text-sm font-medium text-violet-bright"
            >
              Collection <Icon name="arrowRight" className="h-4 w-4" />
            </Link>
          </div>
          {data.recentItems.length === 0 ? (
            <div className="mt-5">
              <EmptyState>Your collection has no recent additions.</EmptyState>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {data.recentItems.slice(0, 5).map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-2.5">
                  <CardThumb
                    key={item.imageUrl}
                    url={item.imageUrl}
                    name={item.cardName}
                    className="h-12 w-9 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-semibold">{item.cardName}</p>
                    <time className="text-xs text-muted" dateTime={item.createdAt}>
                      {date.format(new Date(item.createdAt))}
                    </time>
                  </div>
                  <span
                    aria-label={'Quantity ' + item.quantity}
                    className="rounded-lg border border-line bg-white/[.035] px-2 py-1 font-mono text-xs text-muted"
                  >
                    ×{item.quantity}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function LiveHome() {
  const { result, retry, refreshed, dismiss } = useDashboard();
  if (result.state === 'ready')
    return (
      <>
        <Overview data={result.data} live />
        {refreshed && <Toast title="Dashboard refreshed" onClose={dismiss} />}
      </>
    );
  return (
    <>
      <Welcome />
      <section className={panel} aria-label="Dashboard status">
        {result.state === 'loading' ? (
          <LoadingState />
        ) : (
          <>
            <h2 className={sectionTitle}>
              {result.state === 'signedOut'
                ? 'Sign in to see your dashboard'
                : 'Your dashboard could not load'}
            </h2>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {result.state === 'signedOut' ? (
                <Link className="button button-primary" to="/login">
                  Sign in
                </Link>
              ) : (
                <ErrorState retry={retry} />
              )}
              {import.meta.env.DEV && (
                <Link className="button button-secondary" to="/?preview=1">
                  Open developer preview
                </Link>
              )}
            </div>
          </>
        )}
      </section>
      <QuickActions />
    </>
  );
}

export function HomePage() {
  const [params] = useSearchParams();
  const preview = import.meta.env.DEV && params.get('preview') === '1';
  return (
    <div className="mx-auto grid max-w-[1120px] gap-4">
      {preview ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 text-sm">
            <span className="inline-flex items-center gap-2 text-violet-bright">
              <Icon name="info" className="h-4 w-4" />
              Developer preview · Sample data
            </span>
            <Link to="/" className="text-muted underline hover:text-ink">
              Exit preview
            </Link>
          </div>
          <Overview data={previewDashboard} />
        </>
      ) : (
        <LiveHome />
      )}
    </div>
  );
}
