import { useEffect, useRef, useState } from 'react';
import { signInWithGoogle, type SessionUser } from '../api/auth';
import { FormError, problemText } from './AuthUi';

/**
 * "Sign in with Google" (Google Identity Services). Google renders the button
 * itself; clicking it opens Google's popup, which hands back an ID token
 * (credential). We post that to POST /api/auth/google, which checks it and
 * sets the session cookie. No client secret or redirect URI is involved.
 *
 * Needs VITE_GOOGLE_CLIENT_ID in frontend/.env.local (the same Web client ID
 * as GOOGLE_CLIENT_ID in backend/.env), and the page's origin
 * (http://localhost:5173 locally) listed under Authorised JavaScript origins.
 */

interface GoogleIdentity {
  initialize(config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    ux_mode?: 'popup' | 'redirect';
    auto_select?: boolean;
  }): void;
  renderButton(
    parent: HTMLElement,
    options: {
      type?: 'standard' | 'icon';
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: ButtonText;
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      logo_alignment?: 'left' | 'center';
      width?: number;
      locale?: string;
    },
  ): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } };
  }
}

type ButtonText = 'signin_with' | 'signup_with' | 'continue_with';

const SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || '';

let scriptLoad: Promise<void> | null = null;
function loadScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  scriptLoad ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      scriptLoad = null; // let Retry try again
      reject(new Error('Google script failed to load'));
    };
    document.head.appendChild(script);
  });
  return scriptLoad;
}

// Google allows one initialize() per page, so the callback forwards to
// whichever button is on screen now.
let initialised = false;
let onCredential: ((credential: string) => void) | null = null;

export function GoogleButton({
  text,
  onSignedIn,
}: {
  text: ButtonText;
  onSignedIn: (user: SessionUser) => void;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const [load, setLoad] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef(onSignedIn);
  useEffect(() => {
    latest.current = onSignedIn;
  });

  useEffect(() => {
    if (!clientId) return;
    let active = true;

    onCredential = async (credential) => {
      setBusy(true);
      setProblem(null);
      try {
        latest.current(await signInWithGoogle(credential));
      } catch (error) {
        if (active) setProblem(problemText(error));
      } finally {
        if (active) setBusy(false);
      }
    };

    loadScript().then(
      () => {
        const google = window.google?.accounts.id;
        if (!active || !slot.current || !google) return;
        if (!initialised) {
          google.initialize({
            client_id: clientId,
            ux_mode: 'popup',
            auto_select: false,
            callback: ({ credential }) => {
              if (credential) onCredential?.(credential);
            },
          });
          initialised = true;
        }
        slot.current.replaceChildren();
        google.renderButton(slot.current, {
          type: 'standard',
          theme: 'filled_black',
          size: 'large',
          shape: 'pill',
          text,
          logo_alignment: 'center',
          // Google accepts 200–400 px.
          width: Math.max(200, Math.min(400, Math.floor(slot.current.offsetWidth))),
          locale: 'en',
        });
        setLoad('ready');
      },
      () => {
        if (active) setLoad('failed');
      },
    );

    return () => {
      active = false;
      onCredential = null;
    };
  }, [text, attempt]);

  if (!clientId) {
    return (
      <p className="rounded-xl border border-line bg-white/[.03] px-3 py-2.5 text-sm text-muted">
        {import.meta.env.DEV
          ? 'Google sign-in is off: add VITE_GOOGLE_CLIENT_ID to frontend/.env.local, then restart npm run dev.'
          : 'Google sign-in isn’t available right now.'}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {load === 'failed' ? (
        <FormError>
          Google sign-in couldn’t load. Check your connection or ad blocker.{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              setLoad('loading');
              setAttempt((value) => value + 1);
            }}
          >
            Try again
          </button>
        </FormError>
      ) : (
        <div className="relative min-h-[40px]" aria-busy={load === 'loading' || busy}>
          {/* color-scheme light: otherwise the browser paints a white box behind
              Google's iframe, because the app itself is color-scheme dark. */}
          <div
            ref={slot}
            style={{ colorScheme: 'light' }}
            className={`flex justify-center ${busy ? 'pointer-events-none opacity-40' : ''}`}
          />
          {load === 'loading' && (
            <div className="skeleton absolute inset-0 rounded-full" aria-hidden="true" />
          )}
        </div>
      )}
      {busy && (
        <p role="status" className="text-center text-sm text-muted">
          Signing in with Google…
        </p>
      )}
      {problem && <FormError>{problem}</FormError>}
    </div>
  );
}
