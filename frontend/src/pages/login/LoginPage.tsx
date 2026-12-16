import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { signInWithPassword, type SessionUser } from '../../api/auth';
import { ApiError } from '../../api/client';
import { authPath, safeNext, useAuth } from '../../auth/AuthContext';
import { AuthCard, Divider, Field, FormError, PasswordField, problemText } from '../../auth/AuthUi';
import { GoogleButton } from '../../auth/GoogleButton';

/** /login: Google, or email and password for accounts made with an email code. */
export function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = safeNext(params.get('next'));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; wrongPassword: boolean } | null>(null);

  if (auth.status === 'signedIn') return <Navigate to={asked ?? auth.returnPath()} replace />;

  function finish(user: SessionUser) {
    const next = asked ?? auth.returnPath();
    auth.signedIn(user);
    navigate(next, { replace: true });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      finish(await signInWithPassword(email.trim(), password));
    } catch (error) {
      setProblem({
        text: problemText(error),
        wrongPassword: error instanceof ApiError && error.status === 401,
      });
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle={
        asked
          ? 'Sign in to continue. You’ll go straight back to where you were.'
          : 'Welcome back. Pick up your collection, wishlist and trades.'
      }
      footer={
        <>
          New to Action Dragon?{' '}
          <Link
            to={authPath('/signup', asked)}
            className="font-semibold text-violet-bright underline-offset-4 hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      <GoogleButton text="signin_with" onSignedIn={finish} />
      <Divider>or with email</Divider>
      <form onSubmit={submit} className="grid gap-4">
        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Link
          to={authPath('/forgot-password', asked)}
          state={{ email: email.trim() }}
          className="-mt-1 justify-self-end text-sm font-semibold text-violet-bright underline-offset-4 hover:underline"
        >
          Forgot password?
        </Link>
        {problem && (
          <FormError>
            {problem.text}
            {problem.wrongPassword && (
              <span className="mt-1 block text-[#ffccd1]/80">
                Signed up with Google? Use the Google button above instead.
              </span>
            )}
          </FormError>
        )}
        <button type="submit" disabled={busy} className="button button-primary mt-1 h-12 w-full">
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthCard>
  );
}
