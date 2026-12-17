import { useEffect, useRef, useState } from 'react';
import { ApiError, request } from '../../api/client';
import type { PlayerSafety } from '../chats/chatSource';

const reasons = {
  HARASSMENT: 'Harassment',
  SUSPECTED_SCAM: 'Suspected scam',
  MISREPRESENTED_CARD: 'Misrepresented card',
  INAPPROPRIATE_CONTENT: 'Inappropriate content',
};
type PlayerAction = 'report' | 'block' | 'unblock';

export function PlayerActions({
  id,
  name,
  blocked,
  verify,
  onSafety,
}: {
  id: string;
  name: string;
  blocked: boolean;
  verify: (signal: AbortSignal) => Promise<void>;
  onSafety: (safety: PlayerSafety) => void;
}) {
  const [form, setForm] = useState<PlayerAction | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const base = '/trades/requests/' + encodeURIComponent(id);

  async function submit() {
    if (!form || active.current) return;
    active.current = new AbortController();
    const { signal } = active.current;
    setBusy(true);
    setError('');
    try {
      await verify(signal);
      if (form === 'report') {
        await request(base + '/reports', {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }),
        });
        setNotice('Report submitted.');
      } else {
        const safety = await request<PlayerSafety>(base + '/block', {
          method: form === 'unblock' ? 'DELETE' : 'PUT',
          signal,
        });
        onSafety(safety);
        setNotice(safety.blockedByYou ? 'Player blocked.' : 'Your block was removed.');
      }
      setForm(null);
    } catch (err) {
      if (!signal.aborted)
        setError(
          err instanceof ApiError ? err.message : 'Could not confirm the change. Please try again.',
        );
    } finally {
      active.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }
  function open(action: PlayerAction) {
    setForm(action);
    setReason('');
    setError('');
    setNotice('');
  }
  return (
    <section
      aria-label="Player actions"
      className="space-y-2 border-b border-line px-4 py-3 text-sm sm:px-6"
    >
      {!form && (
        <div className="flex flex-wrap gap-5">
          <button className="text-muted underline" onClick={() => open('report')}>
            Report player
          </button>
          <button
            className="text-muted underline"
            onClick={() => open(blocked ? 'unblock' : 'block')}
          >
            {blocked ? 'Unblock player' : 'Block player'}
          </button>
        </div>
      )}
      {form && (
        <form
          className="space-y-3"
          aria-busy={busy}
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <h3 className="font-semibold">
            {form === 'report' ? 'Report' : form === 'unblock' ? 'Unblock' : 'Block'} {name}?
          </h3>
          {form === 'report' ? (
            <>
              <label htmlFor="report-reason">Reason for reporting</label>
              <select
                required
                id="report-reason"
                className="field block rounded-lg px-2 py-1"
                value={reason}
                disabled={busy}
                onChange={(e) => setReason(e.target.value)}
              >
                <option value="">Select a reason</option>
                {Object.entries(reasons).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <p>
              {form === 'unblock'
                ? 'Remove your block on this player?'
                : 'You will disappear from each other’s matches. New trade requests and messages between you will be disabled. Both players can still read earlier messages.'}
            </p>
          )}
          <div className="flex gap-3">
            <button
              className="button button-primary"
              disabled={busy || (form === 'report' && !reason)}
            >
              {busy
                ? 'Saving…'
                : form === 'report'
                  ? 'Submit report'
                  : form === 'unblock'
                    ? 'Confirm unblock'
                    : 'Confirm block'}
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => {
                setForm(null);
                setError('');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
