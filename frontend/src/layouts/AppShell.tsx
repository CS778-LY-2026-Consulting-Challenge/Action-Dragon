import { useRef } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { useHealth } from '../hooks/useHealth';
import { LoadingState, ErrorState } from '../components/States';
import { useAuth } from '../auth/AuthContext';
import { AccountMenu } from '../auth/AccountMenu';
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
  const health = useHealth();
  const auth = useAuth();
  const mainRef = useRef<HTMLElement>(null);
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
          <AccountMenu />
        </div>
      </header>
      <div className="frame">
        <nav aria-label="Main navigation">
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
    </div>
  );
}
