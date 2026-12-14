import { Link } from 'react-router-dom';

export function RequestTradeButton({
  activeRequestId,
  busy,
  onRequest,
}: {
  activeRequestId?: string | null;
  busy: boolean;
  onRequest: () => void;
}) {
  if (activeRequestId)
    return (
      <p role="status">
        Request sent.{' '}
        <Link
          className="underline"
          to={'/trades/' + encodeURIComponent(activeRequestId)}
          state={{ direction: 'outgoing' }}
        >
          View details
        </Link>
      </p>
    );
  return (
    <button type="button" className="button button-primary" disabled={busy} onClick={onRequest}>
      {busy ? 'Sending…' : 'Request trade'}
    </button>
  );
}
