import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/client';
import { requestTrade } from '../api/trades';

export function RequestTradeButton({
  itemId,
  activeRequestId,
}: {
  itemId: string;
  activeRequestId: string | null;
}) {
  const [sentId, setSentId] = useState<string | null>(null);
  const id = activeRequestId ?? sentId;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send() {
    setBusy(true);
    setError('');
    try {
      setSentId((await requestTrade(itemId)).id);
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : 'Could not confirm whether the request was sent.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (id)
    return (
      <p role="status">
        Request sent.{' '}
        <Link
          className="underline"
          to={'/trades/' + encodeURIComponent(id)}
          state={{ direction: 'outgoing' }}
        >
          View details
        </Link>
      </p>
    );
  return (
    <div>
      <button className="button button-primary" disabled={busy} onClick={send}>
        {busy ? 'Sending…' : 'Request trade'}
      </button>
      {error && (
        <p role="alert">
          {error}{' '}
          <Link className="underline" to="/trades?direction=outgoing">
            Check outgoing requests
          </Link>
        </p>
      )}
    </div>
  );
}
