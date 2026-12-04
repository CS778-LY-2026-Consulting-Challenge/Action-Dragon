import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { authPath, useAuth } from './AuthContext';

/**
 * Route wrapper for pages that only make sense with an account. Signed-out
 * visitors go to /login?next=<this page> and come back here after signing in.
 */
export function RequireAuth() {
  const auth = useAuth();
  const location = useLocation();

  if (auth.status === 'signedIn') return <Outlet />;
  if (auth.status === 'signedOut') {
    const here = location.pathname + location.search + location.hash;
    return <Navigate to={authPath('/login', here)} replace />;
  }
  if (auth.status === 'error') {
    return (
      <section role="alert" className="glass-panel mx-auto max-w-md rounded-[22px] p-6 text-center">
        <h1 className="text-2xl">We couldn’t check your sign-in</h1>
        <p className="mt-2 text-muted">
          The service didn’t answer. Check that it is running, then try again.
        </p>
        <button type="button" onClick={auth.retry} className="button button-primary mt-5">
          Try again
        </button>
      </section>
    );
  }
  return (
    <p role="status" className="text-muted">
      Checking your sign-in…
    </p>
  );
}
