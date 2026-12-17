import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CODE_LENGTH,
  PASSWORD_MAX,
  PASSWORD_MIN,
  completePasswordReset,
  isGmail,
  startPasswordReset,
} from '../../api/auth';
import { ApiError } from '../../api/client';
import { authPath, safeNext, useAuth } from '../../auth/AuthContext';
import { AuthCard, Field, FormError, PasswordField, problemText } from '../../auth/AuthUi';
import { Icon } from '../../components/Icons';
import { useSecondsUntil } from '../../hooks/useSecondsUntil';

/**
 * /forgot-password: ask for an emailed code, then set a new password with it.
 * The API never says whether the address has an account, so this page doesn't
 * either; an address without a password gets an email that explains what to do.
 */
export function ForgotPasswordPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const asked = safeNext(params.get('next'));

  // The sign-in page passes along the address already typed there.
  const [email, setEmail] = useState(
    () => (location.state as { email?: string } | null)?.email ?? '',
  );
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const sent = resendAt !== null;
  const waitSeconds = useSecondsUntil(resendAt);

  const codeInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (sent) codeInput.current?.focus();
  }, [sent]);

  if (auth.status === 'signedIn') return <Navigate to={asked ?? auth.returnPath()} replace />;

  const address = email.trim().toLowerCase();
  const gmail = address.includes('@') && isGmail(address);

  async function sendCode(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy || gmail) return;
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      const started = await startPasswordReset(address);
      setResendAt(Date.now() + started.resendAfterSeconds * 1000);
      setCode('');
      if (sent) setNotice('We sent a new code. Only the newest code works.');
    } catch (error) {
      setProblem(problemText(error));
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      const user = await completePasswordReset({ email: address, code, password });
      const next = asked ?? auth.returnPath();
      auth.signedIn(user);
      navigate(next, { replace: true });
    } catch (error) {
      setProblem(problemText(error));
      // Wrong, expired or used up: the new password stays typed in.
      if (error instanceof ApiError && error.status === 400) {
        setCode('');
        codeInput.current?.focus();
      }
      setBusy(false);
    }
  }

  const signInLink = (
    <Link
      to={authPath('/login', asked)}
      className="font-semibold text-violet-bright underline-offset-4 hover:underline"
    >
      Sign in
    </Link>
  );

  if (!sent) {
    return (
      <AuthCard
        title="Reset your password"
        subtitle="Enter the email you signed up with and we’ll send you a code."
        footer={<>Remembered it? {signInLink}</>}
      >
        <form onSubmit={sendCode} className="grid gap-4">
          <Field
            label="Email"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          {gmail && (
            <p
              role="status"
              className="flex gap-2.5 rounded-xl border border-[rgba(174,159,255,.25)] bg-[rgba(139,120,255,.1)] px-3 py-2.5 text-sm text-[#d6d0ff]"
            >
              <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Gmail addresses sign in with Google, so there’s no password to reset. {signInLink}
              </span>
            </p>
          )}
          {problem && <FormError>{problem}</FormError>}
          <button
            type="submit"
            disabled={busy || gmail}
            className="button button-primary mt-1 h-12 w-full"
          >
            {busy ? 'Sending code…' : 'Send code'}
          </button>
        </form>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Set a new password"
      subtitle={
        <>
          If <strong className="break-all text-ink">{address}</strong> has a password, we sent a
          6-digit code to it. It works for 10 minutes.
        </>
      }
      footer={<>Remembered it? {signInLink}</>}
    >
      <form onSubmit={savePassword} className="grid gap-4">
        {/* Lets password managers update the password saved for this email. */}
        <input
          type="email"
          name="username"
          autoComplete="username"
          value={address}
          readOnly
          hidden
        />
        <Field
          inputRef={codeInput}
          label="6-digit code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={CODE_LENGTH}
          required
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
          inputClassName="h-14 text-center font-mono text-2xl tracking-[0.45em]"
          hint="Can’t see it? Check spam. If you signed up with Google, the email says so instead."
        />
        <PasswordField
          label="New password"
          name="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          hint={`At least ${PASSWORD_MIN} characters.`}
        />
        {problem && <FormError>{problem}</FormError>}
        {notice && (
          <p role="status" className="flex items-center gap-2 text-sm text-emerald-400">
            <Icon name="checkCircle" className="h-4 w-4 shrink-0" />
            {notice}
          </p>
        )}
        <button type="submit" disabled={busy} className="button button-primary mt-1 h-12 w-full">
          {busy ? 'Saving…' : 'Save and sign in'}
        </button>
      </form>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <button
          type="button"
          onClick={() => {
            setResendAt(null);
            setCode('');
            setProblem(null);
            setNotice(null);
          }}
          className="inline-flex items-center gap-1 font-semibold text-muted hover:text-ink"
        >
          <Icon name="chevronLeft" className="h-4 w-4" />
          Use a different email
        </button>
        <button
          type="button"
          onClick={() => void sendCode()}
          disabled={busy || waitSeconds > 0}
          className="font-semibold text-violet-bright hover:underline disabled:text-subtle disabled:no-underline"
        >
          {waitSeconds > 0 ? `Resend code in ${waitSeconds}s` : 'Resend code'}
        </button>
      </div>
    </AuthCard>
  );
}
