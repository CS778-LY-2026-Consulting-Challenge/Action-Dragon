import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { getSession, signOut as postSignOut, type SessionUser } from '../api/auth';
import { AUTH_PAGES, AuthContext, type AuthContextValue, type AuthStatus } from './AuthContext';

/**
 * Holds the signed-in account for the whole app. On start it asks GET /auth/me
 * whether the cookie is still a valid session; pages read the result with useAuth().
 * Must sit inside <BrowserRouter>.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ status: AuthStatus; user: SessionUser | null }>({
    status: 'loading',
    user: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getSession(controller.signal).then(
      (user) => {
        if (!controller.signal.aborted) setState({ status: 'signedIn', user });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const signedOut = error instanceof ApiError && error.status === 401;
        setState({ status: signedOut ? 'signedOut' : 'error', user: null });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  // Remember where the user was, so "Sign in" can bring them back there.
  const location = useLocation();
  const lastPage = useRef('/');
  useEffect(() => {
    if (!AUTH_PAGES.includes(location.pathname)) {
      lastPage.current = location.pathname + location.search + location.hash;
    }
  }, [location]);

  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  });

  // React Router navigates inside a transition. Changing the account in a
  // transition too means the new account and the new page render together;
  // otherwise the old page would briefly see the new account (e.g. a protected
  // page would redirect to /login while signing out).
  const signedIn = useCallback(
    (user: SessionUser) => startTransition(() => setState({ status: 'signedIn', user })),
    [],
  );
  const signOut = useCallback(async () => {
    await postSignOut();
    startTransition(() => {
      setState({ status: 'signedOut', user: null });
      navigateRef.current('/', { replace: true });
    });
  }, []);
  const retry = useCallback(() => {
    setState({ status: 'loading', user: null });
    setAttempt((value) => value + 1);
  }, []);
  const returnPath = useCallback(() => lastPage.current, []);

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, signedIn, signOut, retry, returnPath }),
    [state, signedIn, signOut, retry, returnPath],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
