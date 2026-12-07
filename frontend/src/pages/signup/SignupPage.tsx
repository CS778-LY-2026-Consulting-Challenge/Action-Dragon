import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CODE_LENGTH,
  DISPLAY_NAME_MAX,
  PASSWORD_MAX,
  PASSWORD_MIN,
  completeSignup,
  isGmail,
  startSignup,
  type SessionUser,
} from '../../api/auth';
import { ApiError } from '../../api/client';
import { authPath, safeNext, useAuth } from '../../auth/AuthContext';
import { AuthCard, Divider, Field, FormError, PasswordField, problemText } from '../../auth/AuthUi';
import { GoogleButton } from '../../auth/GoogleButton';
import { Icon } from '../../components/Icons';

type Step = 'email' | 'code' | 'profile';
const STEPS: { step: Step; label: string }[] = [
  { step: 'email', label: 'Email' },
  { step: 'code', label: 'Code' },
  { step: 'profile', label: 'Profile' },
];

interface Problem {
  step: Step;
  text: string;
  /** 409: the address already has an account. */
  exists?: boolean;
}

/**
 * /signup in three steps. Gmail addresses use Google instead (the backend
 * refuses them too). The code is only checked when the account is created,
 * so a wrong code sends the user back to step 2 with their name and password kept.
 */
export function SignupPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = safeNext(params.get('next'));

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState<{ email: string; resendAt: number; expiresAt: number } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const waitSeconds = useSecondsUntil(step === 'code' ? (sent?.resendAt ?? null) : null);

  // Put the cursor in the new step's first field (not on first load).
  const firstInput = useRef<HTMLInputElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    firstInput.current?.focus();
  }, [step]);

  if (auth.status === 'signedIn') return <Navigate to={asked ?? auth.returnPath()} replace />;

  const address = email.trim().toLowerCase();
  const gmail = address.includes('@') && isGmail(address);

  function go(next: Step, keep?: Problem) {
    setProblem(keep ?? null);
    setNotice(null);
    setStep(next);
  }

  function finish(user: SessionUser) {
    const next = asked ?? auth.returnPath();
    auth.signedIn(user);
    navigate(next, { replace: true });
  }

  async function sendCode(resend: boolean) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      const started = await startSignup(address);
      const now = Date.now();
      setSent({
        email: address,
        resendAt: now + started.resendAfterSeconds * 1000,
        expiresAt: now + started.expiresInSeconds * 1000,
      });
      setCode('');
      if (resend) setNotice('We sent a new code. Only the newest code works.');
      else go('code');
    } catch (error) {
      setProblem({ step, text: problemText(error) });
    } finally {
      setBusy(false);
    }
  }

  function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (gmail) return;
    // Came back from step 2 without changing the address: the code still works.
    if (sent && sent.email === address && Date.now() < sent.expiresAt) go('code');
    else void sendCode(false);
  }

  function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (code.length === CODE_LENGTH) go('profile');
  }

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      finish(
        await completeSignup({
          email: address,
          code,
          displayName: displayName.trim(),
          password,
        }),
      );
    } catch (error) {
      const text = problemText(error);
      // Every code problem (wrong, expired, used, too many tries) is a 400 that mentions the code.
      if (error instanceof ApiError && error.status === 400 && /code/i.test(error.message)) {
        setCode('');
        go('code', { step: 'code', text });
      } else {
        setProblem({
          step: 'profile',
          text,
          exists: error instanceof ApiError && error.status === 409,
        });
      }
      setBusy(false);
    }
  }

  const stepProblem = problem?.step === step ? problem : null;
  const signInLink = (
    <Link
      to={authPath('/login', asked)}
      className="font-semibold text-violet-bright underline-offset-4 hover:underline"
    >
      Sign in
    </Link>
  );

  if (step === 'email') {
    return (
      <AuthCard
        eyebrow={<Progress step={step} />}
        title="Create your account"
        subtitle="Keep your collection and wishlist in one place and trade with players near you."
        footer={<>Already have an account? {signInLink}</>}
      >
        <GoogleButton text="signup_with" onSignedIn={finish} />
        <Divider>or with email</Divider>
        <form onSubmit={submitEmail} className="grid gap-4">
          <Field
            inputRef={firstInput}
            label="Email"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            hint={gmail ? undefined : 'We’ll email you a 6-digit code to confirm it’s yours.'}
          />
          {gmail && (
            <p
              role="status"
              className="flex gap-2.5 rounded-xl border border-[rgba(174,159,255,.25)] bg-[rgba(139,120,255,.1)] px-3 py-2.5 text-sm text-[#d6d0ff]"
            >
              <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
              Gmail addresses sign up with Google. Use the Google button above.
            </p>
          )}
          {stepProblem && <FormError>{stepProblem.text}</FormError>}
          <button
            type="submit"
            disabled={busy || gmail}
            className="button button-primary mt-1 h-12 w-full"
          >
            {busy ? 'Sending code…' : 'Continue'}
          </button>
        </form>
      </AuthCard>
    );
  }

  if (step === 'code') {
    return (
      <AuthCard
        eyebrow={<Progress step={step} />}
        title="Check your email"
        subtitle={
          <>
            We sent a 6-digit code to <strong className="break-all text-ink">{address}</strong>. It
            works for 10 minutes.
          </>
        }
        footer={<>Already have an account? {signInLink}</>}
      >
        <form onSubmit={submitCode} className="grid gap-4">
          <Field
            inputRef={firstInput}
            label="6-digit code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={CODE_LENGTH}
            required
            value={code}
            onChange={(event) =>
              setCode(event.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))
            }
            inputClassName="h-14 text-center font-mono text-2xl tracking-[0.45em]"
            hint="Can’t see it? Check spam. If this address already has an account, we emailed a sign-in reminder instead."
          />
          {stepProblem && <FormError>{stepProblem.text}</FormError>}
          {notice && (
            <p role="status" className="flex items-center gap-2 text-sm text-emerald-400">
              <Icon name="checkCircle" className="h-4 w-4 shrink-0" />
              {notice}
            </p>
          )}
          <button
            type="submit"
            disabled={code.length !== CODE_LENGTH}
            className="button button-primary mt-1 h-12 w-full"
          >
            Continue
          </button>
        </form>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <button
            type="button"
            onClick={() => go('email')}
            className="inline-flex items-center gap-1 font-semibold text-muted hover:text-ink"
          >
            <Icon name="chevronLeft" className="h-4 w-4" />
            Use a different email
          </button>
          <button
            type="button"
            onClick={() => void sendCode(true)}
            disabled={busy || waitSeconds > 0}
            className="font-semibold text-violet-bright hover:underline disabled:text-subtle disabled:no-underline"
          >
            {busy ? 'Sending…' : waitSeconds > 0 ? `Resend code in ${waitSeconds}s` : 'Resend code'}
          </button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      eyebrow={<Progress step={step} />}
      title="Set up your profile"
      subtitle={
        <>
          Last step for <strong className="break-all text-ink">{address}</strong>.
        </>
      }
      footer={<>Already have an account? {signInLink}</>}
    >
      <form onSubmit={submitProfile} className="grid gap-4">
        {/* Lets password managers save the new password against this email. */}
        <input
          type="email"
          name="username"
          autoComplete="username"
          value={address}
          readOnly
          hidden
        />
        <Field
          inputRef={firstInput}
          label="Display name"
          name="displayName"
          autoComplete="nickname"
          required
          maxLength={DISPLAY_NAME_MAX}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          hint="Other players see this name on trades and in chat."
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          hint={`At least ${PASSWORD_MIN} characters. You’ll sign in with this email and password.`}
        />
        {stepProblem && (
          <FormError>
            {stepProblem.text}
            {stepProblem.exists && <> {signInLink}</>}
          </FormError>
        )}
        <button type="submit" disabled={busy} className="button button-primary mt-1 h-12 w-full">
          {busy ? 'Creating your account…' : 'Create account'}
        </button>
      </form>
      <button
        type="button"
        onClick={() => go('code')}
        className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"
      >
        <Icon name="chevronLeft" className="h-4 w-4" />
        Back to the code
      </button>
    </AuthCard>
  );
}

/** "Email · Code · Profile" progress, with the current step marked for screen readers. */
function Progress({ step }: { step: Step }) {
  const current = STEPS.findIndex((item) => item.step === step);
  return (
    <ol className="mb-5 flex flex-wrap items-center gap-2 text-xs font-semibold">
      <li className="sr-only">
        Step {current + 1} of {STEPS.length}
      </li>
      {STEPS.map((item, index) => (
        <li
          key={item.step}
          aria-current={index === current ? 'step' : undefined}
          className="flex items-center gap-2"
          aria-hidden={index !== current ? true : undefined}
        >
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-full border ${
              index < current
                ? 'border-transparent bg-violet text-white'
                : index === current
                  ? 'border-[rgba(174,159,255,.6)] bg-[rgba(139,120,255,.16)] text-violet-bright'
                  : 'border-line text-subtle'
            }`}
          >
            {index < current ? <Icon name="check" className="h-3.5 w-3.5" /> : index + 1}
          </span>
          <span className={index === current ? 'text-ink' : 'text-subtle'}>{item.label}</span>
          {index < STEPS.length - 1 && <span className="h-px w-5 bg-white/15" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

/** Whole seconds left until `until` (ms timestamp), ticking once a second. */
function useSecondsUntil(until: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    setNow(Date.now());
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= until) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}
