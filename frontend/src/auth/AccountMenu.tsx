import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { SessionUser } from '../api/auth';
import { Icon } from '../components/Icons';
import { authPath, useAuth } from './AuthContext';
import { problemText } from './AuthUi';

/** Header corner: "Sign in" when signed out, the account menu when signed in. */
export function AccountMenu() {
  const auth = useAuth();
  const location = useLocation();
  if (auth.status === 'loading') {
    return <span className="skeleton block h-[34px] w-28 rounded-full" aria-hidden="true" />;
  }
  if (!auth.user) {
    if (location.pathname === '/login' || location.pathname === '/signup') return null;
    return (
      <Link
        to={authPath('/login', location.pathname + location.search)}
        className="button button-secondary min-h-[34px] px-4 text-sm"
      >
        Sign in
      </Link>
    );
  }
  return <SignedInMenu user={auth.user} />;
}

function SignedInMenu({ user }: { user: SessionUser }) {
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  // Close on Escape (focus back to the button) or a click outside.
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    }
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  async function signOut() {
    setBusy(true);
    setProblem(null);
    try {
      await auth.signOut(); // this menu unmounts once the account is gone
    } catch (error) {
      setProblem(problemText(error));
      setBusy(false);
    }
  }

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-2 rounded-full border border-line bg-white/[.04] py-0.5 pl-0.5 pr-2.5 text-sm font-semibold text-ink transition-colors hover:border-line-strong hover:bg-white/[.07]"
      >
        <Avatar user={user} />
        <span className="hidden max-w-[10rem] truncate sm:inline">{user.displayName}</span>
        <span className="sr-only sm:hidden">Account: {user.displayName}</span>
        <Icon
          name="chevronDown"
          className={`h-4 w-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <div
          id={panelId}
          className="glass-panel absolute right-0 top-[calc(100%+0.5rem)] z-40 w-[17rem] rounded-2xl p-2"
          // Solid: inside the blurred header, a glass panel can't blur the page behind it.
          style={{ background: '#15161d', backdropFilter: 'none', WebkitBackdropFilter: 'none' }}
        >
          <div className="flex items-center gap-3 border-b border-line px-2.5 pb-3 pt-2">
            <Avatar user={user} large />
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{user.displayName}</p>
              <p className="truncate text-xs text-muted">{user.email}</p>
            </div>
          </div>
          <div className="grid gap-0.5 pt-2">
            <Link
              to="/profile"
              onClick={() => setOpen(false)}
              className="rounded-xl px-2.5 py-2 text-sm text-[#dedfe5] hover:bg-white/[.06] hover:text-white"
            >
              Profile
            </Link>
            <button
              type="button"
              onClick={signOut}
              disabled={busy}
              className="rounded-xl px-2.5 py-2 text-left text-sm text-[#dedfe5] hover:bg-white/[.06] hover:text-white disabled:opacity-60"
            >
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
            {problem && (
              <p role="alert" className="px-2.5 pb-1 text-xs text-danger">
                {problem}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Avatar({ user, large = false }: { user: SessionUser; large?: boolean }) {
  const [broken, setBroken] = useState(false);
  const size = large ? 'h-10 w-10 text-base' : 'h-7 w-7 text-xs';
  if (user.avatarUrl && !broken) {
    return (
      <img
        src={user.avatarUrl}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={`${size} shrink-0 rounded-full object-cover`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${size} flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#9483ff] to-[#6654d9] font-bold text-white`}
    >
      {initial(user.displayName || user.email)}
    </span>
  );
}

function initial(name: string) {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?';
}
