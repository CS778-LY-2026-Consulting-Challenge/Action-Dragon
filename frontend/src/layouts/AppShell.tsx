import { NavLink, Outlet, Link } from 'react-router-dom';
import { useHealth } from '../hooks/useHealth';
import { LoadingState, ErrorState } from '../components/States';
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
    links: [
      ['Profile', '/profile'],
      ['Login', '/login'],
    ],
  },
];
export function AppShell() {
  const health = useHealth();
  return (
    <div className="app">
      <header>
        <Link to="/" className="brand">
          Action Dragon
        </Link>
        <div className="service">
          {health.state === 'loading' ? (
            <LoadingState />
          ) : health.state === 'ready' ? (
            <span role="status">Service connected</span>
          ) : (
            <ErrorState retry={health.retry} />
          )}
        </div>
      </header>
      <div className="frame">
        <nav aria-label="Main navigation">
          {groups.map((group) => (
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
        <main>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
