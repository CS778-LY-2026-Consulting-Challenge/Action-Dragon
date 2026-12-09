import { useEffect, useState } from 'react';
import { listPublicVenues, type PublicVenue } from '../../api/trades';

interface Props {
  currentId?: string;
  busy: boolean;
  save: (venueId: string) => Promise<void>;
}

export function VenuePicker({ currentId, busy, save }: Props) {
  const [venues, setVenues] = useState<PublicVenue[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    listPublicVenues(controller.signal).then(
      (rows) => {
        if (!controller.signal.aborted) setVenues(rows);
      },
      () => {
        if (!controller.signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [attempt]);

  if (failed)
    return (
      <div role="alert">
        Couldn’t load public venues.{' '}
        <button
          className="underline"
          onClick={() => {
            setFailed(false);
            setAttempt(attempt + 1);
          }}
        >
          Retry
        </button>
      </div>
    );
  if (!venues) return <p role="status">Loading public venues…</p>;
  if (!venues.length) return <p>No public venues are available.</p>;
  const selected = draft || venues.find((venue) => venue.id === currentId)?.id || '';
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !selected || selected === currentId) return;
        await save(selected);
        setDraft('');
      }}
    >
      <select
        aria-label="Public meeting venue"
        className="max-w-full rounded-lg border border-white/20 bg-zinc-900 p-2 text-sm"
        value={selected}
        disabled={busy}
        onChange={(event) => setDraft(event.target.value)}
      >
        <option value="" disabled>
          Choose a public venue
        </option>
        {venues.map((venue) => (
          <option key={venue.id} value={venue.id}>
            {venue.name} — {venue.address}
          </option>
        ))}
      </select>
      <button
        className="button button-secondary"
        disabled={busy || !selected || selected === currentId}
      >
        Save venue
      </button>
    </form>
  );
}
