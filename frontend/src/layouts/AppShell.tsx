import { ActivityProvider, Badge, useActivity } from '../activity/Activity';
import { Icon } from '../components/Icons';
import { useEffect, useRef } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { useHealth } from '../hooks/useHealth';
import { LoadingState, ErrorState } from '../components/States';
import { useAuth } from '../auth/AuthContext';
import { AccountMenu } from '../auth/AccountMenu';
import { SiteFooter } from '../components/SiteFooter';
const groups = [
  {
    name: 'Workspace',
    links: [
      ['Home', '/'],
      ['Card Search', '/search'],
      ['My Collection', '/collection'],
      ['Wishlist', '/wishlist'],
      ['Import', '/import'],
    ],
  },
  {
    name: 'Trading',
    links: [
      ['Nearby Matching', '/nearby'],
      ['Trade Requests', '/trades'],
      ['Chats', '/chats'],
    ],
  },
  {
    name: 'Account',
    links: [['Profile', '/profile']],
  },
];
export function AppShell() {
  const { user } = useAuth();
  return (
    <ActivityProvider key={user?.id ?? 'guest'}>
      <Shell />
    </ActivityProvider>
  );
}

function Shell() {
  const { data, stale } = useActivity();
  const health = useHealth();
  const auth = useAuth();
  const mainRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const signedIn = Boolean(auth.user);
  // On phones the links are one sideways row: bring the current page's link into view.
  // Only the row scrolls, never the page, and on wider screens nothing moves.
  // Runs again after sign-in is known, since Profile only appears in the row then.
  useEffect(() => {
    const row = navRef.current;
    const active = row?.querySelector<HTMLElement>('a.active');
    if (!row || !active || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2;
  }, [pathname, signedIn]);
  const nav = auth.user
    ? groups
    : groups.map((group) =>
        group.name === 'Account'
          ? {
              ...group,
              links: [
                ['Sign in', '/login'],
                ['Create account', '/signup'],
              ],
            }
          : group,
      );
  return (
    <div className="app">
      {/* Focuses main directly: following #main would add a history entry and drop page state. */}
      <a
        href="#main"
        className="skip-link"
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
      >
        Skip to main content
      </a>
      <header>
        <Link to="/" className="brand">
          Action Dragon
        </Link>
        <div className="flex min-h-[34px] items-center gap-4">
          <div className="service hidden sm:block">
            {health.state === 'loading' ? (
              <LoadingState />
            ) : health.state === 'ready' ? (
              <span role="status">Service connected</span>
            ) : (
              <ErrorState retry={health.retry} />
            )}
          </div>
          {signedIn && (
            <Link
              to="/notifications"
              className="inline-flex items-center rounded-xl p-1 hover:bg-white/10"
              aria-label={
                'Notifications' +
                (data ? ', ' + data.unreadTradeEvents + ' unread trade updates' : '') +
                (stale ? ', counts unavailable' : '')
              }
            >
              <Icon name="bell" className="h-5 w-5" />
              <Badge count={data?.unreadTradeEvents} label="unread trade updates" />
            </Link>
          )}
          <AccountMenu />
        </div>
      </header>
      <div className="frame">
        <nav aria-label="Main navigation" ref={navRef}>
          {nav.map((group) => (
            <div key={group.name}>
              <h2>{group.name}</h2>
              <div className="navlinks">
                {group.links.map(([name, path]) => (
                  <NavLink
                    key={path}
                    end
                    to={path}
                    className={({ isActive }) => (isActive ? 'active' : '')}
                  >
                    {name}
                    {path === '/chats' && (
                      <Badge count={data?.unreadMessages} label="unread messages" />
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        {/* A new key when the account changes, so every page reloads its data for that account. */}
        <main id="main" ref={mainRef} tabIndex={-1} key={auth.user?.id ?? 'guest'}>
          {auth.status === 'loading' ? (
            <p role="status" className="text-muted">
              Loading…
            </p>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
      <SiteFooter />
    </div>
  );
}
