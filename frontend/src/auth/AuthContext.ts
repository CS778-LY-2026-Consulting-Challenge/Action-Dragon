import { createContext, useContext } from 'react';
import type { SessionUser } from '../api/auth';

export type AuthStatus = 'loading' | 'signedIn' | 'signedOut' | 'error';

export interface AuthContextValue {
  /** loading: checking the cookie on app start. error: the check itself failed (e.g. API down). */
  status: AuthStatus;
  user: SessionUser | null;
  /** Call with the account a sign-in or sign-up endpoint returned, then navigate. */
  signedIn(user: SessionUser): void;
  /** Clears the cookie on the server, then goes to the home page. Rejects if the request fails. */
  signOut(): Promise<void>;
  /** Checks the cookie again after an error. */
  retry(): void;
  /** The last page outside the auth pages, for "Sign in" links that do not pass ?next. */
  returnPath(): string;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}

export const AUTH_PAGES = ['/login', '/signup', '/forgot-password'];

/**
 * A ?next value that is safe to navigate to: a path inside this app.
 * Anything else (another site, //host, the auth pages themselves) gives null.
 */
export function safeNext(value: string | null | undefined) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return null;
  }
  const path = value.split(/[?#]/)[0];
  return AUTH_PAGES.includes(path) ? null : value;
}

/** /login?next=<path> (or another auth page), so the user comes back to `path` afterwards. */
export function authPath(
  page: '/login' | '/signup' | '/forgot-password',
  next: string | null | undefined,
) {
  const safe = safeNext(next);
  return safe && safe !== '/' ? `${page}?next=${encodeURIComponent(safe)}` : page;
}
