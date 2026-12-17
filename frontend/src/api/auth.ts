import { request } from './client';

/** The signed-in account, as /auth/me and every sign-in endpoint return it. */
export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
}

/** A code was asked for (202). The same reply whether or not the address is registered. */
export interface CodeSent {
  message: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

export interface SignupInput {
  email: string;
  code: string;
  displayName: string;
  password: string;
  /** The user ticked "I'm 18 or older". The API refuses anything but true. */
  ageConfirmed: boolean;
}

export interface PasswordResetInput {
  email: string;
  code: string;
  password: string;
}

/** Same limits as the backend DTOs (backend/src/modules/auth/dto/auth.dto.ts). */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const DISPLAY_NAME_MAX = 80;
export const CODE_LENGTH = 6;

function post<T>(path: string, body?: unknown) {
  return request<T>(path, {
    method: 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** GET /auth/me: restores the session from the cookie. 401 when signed out. */
export const getSession = (signal?: AbortSignal) => request<SessionUser>('/auth/me', { signal });

/** POST /auth/login. 401 "Email or password is incorrect", 429 after 10 failures. */
export const signInWithPassword = (email: string, password: string) =>
  post<SessionUser>('/auth/login', { email, password });

/**
 * POST /auth/google with the ID token from the Sign in with Google button.
 * 403 when this would create an account: ask for the age, then send ageConfirmed.
 */
export const signInWithGoogle = (credential: string, ageConfirmed?: boolean) =>
  post<SessionUser>('/auth/google', { credential, ageConfirmed });

/** POST /auth/signup/start: emails a 6-digit code to a non-Gmail address. */
export const startSignup = (email: string) => post<CodeSent>('/auth/signup/start', { email });

/** POST /auth/signup/complete: checks the code, creates the account and signs it in. */
export const completeSignup = (input: SignupInput) =>
  post<SessionUser>('/auth/signup/complete', input);

/** POST /auth/password/start: emails a 6-digit code for setting a new password. */
export const startPasswordReset = (email: string) =>
  post<CodeSent>('/auth/password/start', { email });

/** POST /auth/password/complete: checks the code, saves the password and signs in. */
export const completePasswordReset = (input: PasswordResetInput) =>
  post<SessionUser>('/auth/password/complete', input);

/** POST /auth/logout: clears the session cookie. */
export const signOut = () => post<{ ok: true }>('/auth/logout');

/** Gmail addresses use Google sign-in, not an email code (same rule as the backend). */
export function isGmail(email: string) {
  const domain = email.trim().toLowerCase().split('@').pop();
  return domain === 'gmail.com' || domain === 'googlemail.com';
}
