import { useEffect, useRef, useState, type FormEvent } from 'react';
import { DISPLAY_NAME_MAX, getSession, type SessionUser } from '../../api/auth';
import {
  getArea,
  getLocation,
  getTradeStats,
  updateDisplayName,
  updateLocation,
  uploadAvatar,
  removeAvatar,
  type LocationSettings,
} from '../../api/profile';
import { ApiError } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { FormError, problemText } from '../../auth/AuthUi';
import { Icon } from '../../components/Icons';
import { AvatarDialog } from './AvatarDialog';
import { AreaPicker } from './AreaPicker';

const panel = 'glass-panel min-w-0 rounded-[22px] p-5 sm:p-6';
const heading = 'font-display text-xl font-bold tracking-tight';

function ProfileAvatar({ user, large = false }: { user: SessionUser; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const size = (large ? 'h-36 w-36' : 'h-16 w-16') + ' shrink-0 rounded-full';
  return user.avatarUrl && !failed ? (
    <img
      className={size + ' object-cover'}
      src={user.avatarUrl}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  ) : (
    <span
      aria-hidden="true"
      translate="no"
      className={
        size +
        ' grid place-items-center bg-gradient-to-br from-[#9483ff] to-[#6654d9] font-display font-bold text-white ' +
        (large ? 'text-5xl' : 'text-2xl')
      }
    >
      {Array.from(user.displayName.trim() || user.email)[0]?.toUpperCase() ?? '?'}
    </span>
  );
}

export function ProfilePage() {
  const { user } = useAuth();
  // RequireAuth handles session loading, errors and the sign-in redirect.
  return user ? <ProfileForm key={user.id} user={user} /> : null;
}

function ProfileForm({ user }: { user: SessionUser }) {
  const { signedIn, signOut, retry } = useAuth();
  const [name, setName] = useState(user.displayName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSaved, setNameSaved] = useState(false);
  const [noShowCount, setNoShowCount] = useState<number | 'unavailable' | null>(null);
  const [settings, setSettings] = useState<LocationSettings | null>(null);
  const [sharing, setSharing] = useState(false);
  const [area, setArea] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<'name' | 'save' | 'logout' | 'avatar' | 'area' | null>(null);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarSaved, setAvatarSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function loadStats() {
      try {
        const stats = await getTradeStats(signal);
        if (signal.aborted) return;
        if (stats.userId === user.id) setNoShowCount(stats.noShowCount);
        else retry();
      } catch (problem) {
        if (signal.aborted) return;
        if (problem instanceof ApiError && problem.status === 401) retry();
        else setNoShowCount('unavailable');
      }
    }
    void loadStats();
    async function load() {
      // Location has no owner field. Verify the cookie before displaying it with this account.
      const [session, current] = await Promise.all([getSession(signal), getLocation(signal)]);
      if (signal.aborted) return;
      if (session.id !== user.id) {
        retry();
        return;
      }
      setSettings(current);
      setSharing(current.locationOptIn);
      if (!current.areaId) return;
      try {
        const detail = await getArea(current.areaId, signal);
        if (!signal.aborted) setArea(detail.name + ', ' + detail.city);
      } catch (problem) {
        if (signal.aborted) return;
        if (problem instanceof ApiError && problem.status === 401) retry();
        else setArea('Area name unavailable');
      }
    }
    load().catch((problem: unknown) => {
      if (signal.aborted) return;
      if (problem instanceof ApiError && problem.status === 401) retry();
      else setLoadError(true);
    });
    window.addEventListener('focus', loadStats);
    return () => {
      window.removeEventListener('focus', loadStats);
      controller.abort();
      pending.current?.abort();
    };
  }, [user.id, attempt, retry]);

  const trimmedName = name.trim();
  const length = Array.from(trimmedName).length;
  const invalid = !trimmedName
    ? 'Enter a display name.'
    : length > DISPLAY_NAME_MAX
      ? `Use no more than ${DISPLAY_NAME_MAX} characters.`
      : '';
  const leaving = busy === 'logout';
  const changed = settings && sharing !== settings.locationOptIn;
  const canSave = changed && !busy && (!sharing || !!settings.areaId);

  const canSaveName = !invalid && trimmedName !== user.displayName && !busy;

  function editName(value: string) {
    setName(value);
    setNameError(null);
    setNameSaved(false);
  }

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSaveName || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setBusy('name');
    setNameError(null);
    setNameSaved(false);
    try {
      const session = await getSession(signal);
      if (signal.aborted) return;
      if (session.id !== user.id) {
        retry();
        return;
      }
      const updated = await updateDisplayName(trimmedName, signal);
      if (signal.aborted) return;
      if (updated.id !== user.id) {
        retry();
        return;
      }
      if (updated.displayName !== trimmedName) {
        setNameError('Could not confirm the new display name. Please try again.');
        return;
      }
      signedIn(updated);
      setName(updated.displayName);
      setNameSaved(true);
    } catch (problem) {
      if (signal.aborted) return;
      if (problem instanceof ApiError && problem.status === 401) retry();
      else setNameError(problemText(problem));
    } finally {
      pending.current = null;
      if (!signal.aborted) setBusy(null);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || !settings || pending.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setBusy('save');
    setSaved(false);
    setError(null);
    try {
      // The session cookie may have changed in another tab. The location response has no user id.
      const session = await getSession(signal);
      if (signal.aborted) return;
      if (session.id !== user.id) {
        retry();
        return;
      }
      const result = await updateLocation({ locationOptIn: sharing }, signal);
      if (signal.aborted) return;
      if (result.locationOptIn !== sharing) {
        setError('Could not confirm the change. Please try again.');
        return;
      }
      setSettings(result);
      setSaved(true);
      if (result.areaId !== settings.areaId) {
        setSettings(null);
        setArea(null);
        setAttempt((value) => value + 1);
      }
    } catch (problem) {
      if (signal.aborted) return;
      if (problem instanceof ApiError && problem.status === 401) retry();
      else setError(problemText(problem));
    } finally {
      pending.current = null;
      if (!signal.aborted) setBusy(null);
    }
  }

  async function updateAvatar(action: (signal: AbortSignal) => Promise<SessionUser>) {
    if (busy || pending.current) return false;
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setBusy('avatar');
    setAvatarError(null);
    setAvatarSaved(false);
    try {
      const session = await getSession(signal);
      if (signal.aborted) return false;
      if (session.id !== user.id) {
        retry();
        return false;
      }
      const updated = await action(signal);
      if (signal.aborted) return false;
      if (updated.id !== user.id) {
        retry();
        return false;
      }
      signedIn(updated);
      setAvatarSaved(true);
      return true;
    } catch (problem) {
      if (signal.aborted) return false;
      if (problem instanceof ApiError && problem.status === 401) retry();
      else setAvatarError(problemText(problem));
      return false;
    } finally {
      pending.current = null;
      if (!signal.aborted) setBusy(null);
    }
  }

  async function saveArea(areaId: string) {
    if (busy || pending.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setBusy('area');
    setSaved(false);
    setError(null);
    try {
      // Same check as save(): the location response has no user id.
      // 和 save() 一样先确认身份：位置接口的返回里没有用户 id。
      const session = await getSession(signal);
      if (signal.aborted) return;
      if (session.id !== user.id) {
        retry();
        return;
      }
      const result = await updateLocation({ areaId }, signal);
      if (signal.aborted) return;
      if (result.areaId !== areaId) {
        setError('Could not confirm the new area. Please try again.');
        return;
      }
      // Reload so the area name and the sharing switch come from the server.
      // 重新加载，区域名和共享开关都以服务器为准。
      setSettings(null);
      setArea(null);
      setAttempt((value) => value + 1);
    } catch (problem) {
      if (signal.aborted) return;
      if (problem instanceof ApiError && problem.status === 401) retry();
      else setError(problemText(problem));
    } finally {
      pending.current = null;
      if (!signal.aborted) setBusy(null);
    }
  }

  async function changeAvatar(image: Blob) {
    if (await updateAvatar((signal) => uploadAvatar(image, signal))) setAvatarOpen(false);
  }

  async function deleteAvatar() {
    if (await updateAvatar((signal) => removeAvatar(signal))) setAvatarOpen(false);
  }

  function openAvatarDialog() {
    setAvatarError(null);
    setAvatarSaved(false);
    setAvatarOpen(true);
  }

  async function logout() {
    if (busy || pending.current) return;
    pending.current = new AbortController();
    setBusy('logout');
    setLogoutError(null);
    try {
      await signOut();
    } catch (problem) {
      pending.current = null;
      setLogoutError(problemText(problem));
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-[1040px]">
      <h1>Profile</h1>
      <div className="mt-6 grid items-start gap-5 xl:grid-cols-[1.1fr_1fr]">
        <form className={panel} aria-labelledby="personal-title" onSubmit={saveName} noValidate>
          <h2 id="personal-title" className={heading}>
            Personal Information
          </h2>
          <div className="my-6 flex items-center gap-4 border-b border-line pb-6">
            <button
              type="button"
              onClick={openAvatarDialog}
              disabled={!!busy}
              aria-label="Change profile photo"
              className="relative shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-bright disabled:cursor-not-allowed disabled:opacity-60"
            >
              <ProfileAvatar key={user.avatarUrl} user={user} />
              <span
                aria-hidden="true"
                className="absolute -bottom-1 -right-1 grid h-7 w-7 place-items-center rounded-full border-2 border-[#0b0c11] bg-[#7058e5] text-white"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </span>
            </button>
            <div className="min-w-0">
              <p translate="no" className="break-words text-lg font-bold">
                {user.displayName}
              </p>
              <p translate="no" className="mt-1 break-all text-sm text-muted">
                {user.email}
              </p>
              <p className="mt-1 text-sm text-muted">
                Reported no-shows: {noShowCount ?? 'Loading…'}
              </p>
              <div role="status" className="text-sm text-violet-bright">
                {avatarSaved && !avatarOpen && <span className="mt-1 block">Photo updated.</span>}
              </div>
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <label className="text-sm font-semibold" htmlFor="profile-name">
              Display name
            </label>
            <span translate="no" className="text-xs tabular-nums text-muted">
              {length} / {DISPLAY_NAME_MAX}
            </span>
          </div>
          <input
            id="profile-name"
            name="displayName"
            autoComplete="nickname"
            required
            aria-invalid={!!invalid}
            aria-describedby="profile-hint profile-validation name-status"
            className="field mt-2 h-12 w-full rounded-xl px-4 aria-invalid:border-danger"
            value={name}
            disabled={!!busy}
            onChange={(event) => editName(event.target.value)}
          />
          <p id="profile-validation" aria-live="polite" className="text-sm text-danger">
            {invalid && (
              <span key={invalid} className="mt-2 block">
                {invalid}
              </span>
            )}
          </p>
          <p id="profile-hint" className="mt-2 text-sm leading-relaxed text-muted">
            Other players see this name in trades and chats.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!canSaveName}
              className="button button-primary disabled:cursor-not-allowed"
            >
              <span key={busy === 'name' ? 'saving' : 'idle'}>
                {busy === 'name' ? 'Saving…' : 'Save display name'}
              </span>
            </button>
            {name !== user.displayName && (
              <button
                type="button"
                disabled={!!busy}
                className="button button-secondary"
                onClick={() => editName(user.displayName)}
              >
                Discard draft
              </button>
            )}
          </div>
          <div id="name-status" role="status" className="text-sm text-violet-bright">
            {nameSaved && <span className="mt-3 block">Display name saved.</span>}
          </div>
          {nameError && (
            <div className="mt-4">
              <FormError>
                <span key={nameError}>{nameError}</span>
              </FormError>
            </div>
          )}
        </form>
        <div className="grid min-w-0 gap-5">
          <form onSubmit={save} className={panel} aria-labelledby="location-title">
            <h2 id="location-title" className={heading}>
              Location &amp; Privacy
            </h2>
            {loadError ? (
              <div className="mt-4" role="alert">
                <p>Couldn’t load your location settings.</p>
                <button
                  type="button"
                  className="button button-secondary mt-3"
                  onClick={() => {
                    setLoadError(false);
                    setAttempt((value) => value + 1);
                  }}
                >
                  Try again
                </button>
              </div>
            ) : !settings ? (
              <p role="status" className="mt-4 text-muted">
                Loading location settings…
              </p>
            ) : (
              <>
                <div className="mt-5 flex items-center gap-3">
                  <Icon name="mapPin" className="h-5 w-5 shrink-0 text-violet-bright" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold">Your area</h3>
                    <p className="mt-1 break-words text-sm">
                      <span key={area ?? settings.areaId ?? 'none'}>
                        {settings.areaId ? (area ?? 'Loading area…') : 'No area selected'}
                      </span>
                    </p>
                    <AreaPicker currentId={settings.areaId} busy={!!busy} save={saveArea} />
                  </div>
                </div>
                <div className="mb-3 mt-5 flex items-center justify-between gap-3 border-t border-line pt-5">
                  <h3 id="sharing-label" className="text-sm font-semibold">
                    Location sharing
                  </h3>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={sharing}
                    aria-labelledby="sharing-label"
                    aria-describedby="privacy-note"
                    disabled={!!busy || (!settings.areaId && !sharing)}
                    onClick={() => {
                      setSharing(!sharing);
                      setError(null);
                      setSaved(false);
                    }}
                    className="flex min-h-11 shrink-0 items-center gap-3 rounded-xl disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span key={String(sharing)} className="text-sm font-semibold">
                      {sharing ? 'On' : 'Off'}
                    </span>
                    <span
                      aria-hidden="true"
                      className={
                        'flex h-7 w-12 items-center rounded-full p-1 ' +
                        (sharing ? 'justify-end bg-[#7058e5]' : 'bg-white/30')
                      }
                    >
                      <span className="h-5 w-5 rounded-full bg-white" />
                    </span>
                  </button>
                </div>
                <p id="privacy-note" className="text-sm leading-relaxed text-muted">
                  {!settings.areaId && (
                    <span className="mb-2 block text-ink">
                      Choose an area before turning on sharing.
                    </span>
                  )}
                  <span>
                    Nearby players can see your area and an approximate distance when you share.
                    Your home address isn’t needed.
                  </span>
                </p>
                {settings.areaId && (
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={!canSave}
                      className="button button-primary disabled:cursor-not-allowed"
                    >
                      <span key={busy === 'save' ? 'saving' : 'save'}>
                        {busy === 'save' ? 'Saving…' : 'Save sharing settings'}
                      </span>
                    </button>
                    {changed && (
                      <button
                        type="button"
                        disabled={!!busy}
                        className="button button-secondary"
                        onClick={() => {
                          setSharing(settings.locationOptIn);
                          setError(null);
                        }}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                )}
                <div role="status" className="text-sm text-violet-bright">
                  {saved && <span className="mt-3 block">Location sharing saved.</span>}
                  {changed && !busy && !error && (
                    <span className="mt-3 block">Unsaved sharing change</span>
                  )}
                </div>
                {error && (
                  <div className="mt-4">
                    <FormError>
                      <span key={error}>{error}</span>
                    </FormError>
                  </div>
                )}
              </>
            )}
          </form>
          <section className={panel} aria-labelledby="account-title">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 id="account-title" className={heading}>
                  Account
                </h2>
                <p className="mt-1 text-sm text-muted">Sign out on this device.</p>
              </div>
              <button
                type="button"
                onClick={logout}
                disabled={!!busy}
                className="button button-secondary"
              >
                <span key={leaving ? 'leaving' : 'logout'}>
                  {leaving ? 'Signing out…' : 'Sign out'}
                </span>
              </button>
            </div>
            {logoutError && (
              <div className="mt-4">
                <FormError>
                  <span key={logoutError}>{logoutError}</span>
                </FormError>
              </div>
            )}
          </section>
        </div>
      </div>
      <AvatarDialog
        open={avatarOpen}
        onClose={() => setAvatarOpen(false)}
        current={<ProfileAvatar key={user.avatarUrl} user={user} large />}
        hasPhoto={!!user.avatarUrl}
        busy={busy === 'avatar'}
        error={avatarError}
        onUpload={(image) => void changeAvatar(image)}
        onRemove={() => void deleteAvatar()}
      />
    </div>
  );
}
