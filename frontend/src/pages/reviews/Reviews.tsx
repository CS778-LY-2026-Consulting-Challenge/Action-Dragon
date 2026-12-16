import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, request } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { changed } from '../../activity/client';

type Review = {
  id: string;
  tradeId: string;
  score: number;
  comment: string | null;
  createdAt: string;
};
type Pair = {
  viewerId: string;
  mine: Review | null;
  received: Review | null;
  contactBlocked: boolean;
};
type Summary = {
  viewerId: string;
  average: number | null;
  count: number;
  items: (Review & { reviewer: { displayName: string } })[];
  page: number;
};

function useReviews<T extends { viewerId: string }>(url: string, viewer: string) {
  const { retry } = useAuth();
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  function reload() {
    setData(undefined);
    setFailed(false);
    setVersion((n) => n + 1);
  }
  useEffect(() => {
    let current: AbortController | undefined;
    function fetchPage() {
      current?.abort();
      const ctrl = new AbortController();
      current = ctrl;
      request<T>(url, { signal: ctrl.signal, cache: 'no-store' })
        .then((next) => {
          if (ctrl.signal.aborted) return;
          if (next.viewerId !== viewer) return retry();
          setData(next);
          setFailed(false);
        })
        .catch((e) => {
          if (ctrl.signal.aborted) return;
          if (e instanceof ApiError && e.status === 401) return retry();
          setFailed(true);
        });
    }
    fetchPage();
    window.addEventListener('focus', fetchPage);
    return () => {
      current?.abort();
      window.removeEventListener('focus', fetchPage);
    };
  }, [url, viewer, version, retry]);
  const status = failed ? (
    <p role="alert">
      Could not load reviews.{' '}
      <button type="button" className="underline" onClick={reload}>
        Retry
      </button>
    </p>
  ) : !data ? (
    <p role="status">Loading reviews…</p>
  ) : null;
  return { data, status, reload };
}
function ReviewText({ review }: { review: Review }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <span
          aria-label={review.score + ' out of 5 stars'}
          role="img"
          className="tracking-widest text-amber-300"
        >
          {'★'.repeat(review.score)}
          <span className="text-muted">{'☆'.repeat(5 - review.score)}</span>
        </span>
        <time className="text-xs text-muted" dateTime={review.createdAt}>
          {new Date(review.createdAt).toLocaleDateString()}
        </time>
      </div>
      {review.comment && (
        <p className="whitespace-pre-wrap break-words" dir="auto">
          {review.comment}
        </p>
      )}
    </div>
  );
}

export function TradeReviews({
  tradeId,
  viewer,
  name,
}: {
  tradeId: string;
  viewer: string;
  name: string;
}) {
  const url = '/trades/requests/' + encodeURIComponent(tradeId) + '/reviews';
  const { data, status, reload } = useReviews<Pair>(url, viewer);
  const { retry } = useAuth();
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function save(id?: string) {
    if (pending.current || (!id && !score)) return;
    const ctrl = new AbortController();
    pending.current = ctrl;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(id ? '/reviews/' + id : url, {
        method: id ? 'DELETE' : 'POST',
        signal: ctrl.signal,
        headers: {
          'X-Expected-User-Id': viewer,
          ...(!id ? { 'Content-Type': 'application/json' } : {}),
        },
        body: id ? undefined : JSON.stringify({ score, comment: comment.trim() || undefined }),
      });
      if (ctrl.signal.aborted) return;
      setNotice(id ? 'Review deleted.' : 'Review submitted.');
      setScore(0);
      setComment('');
      setConfirm(null);
      changed();
      reload();
    } catch (e) {
      if (ctrl.signal.aborted) return;
      if (e instanceof ApiError) {
        if (e.status === 401 || e.message === 'Account changed') return retry();
        if ([404, 409].includes(e.status)) reload();
        setError(e.message);
      } else setError('Could not save your review. Please try again.');
    } finally {
      pending.current = null;
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }
  return (
    <section aria-labelledby="review-title" className="space-y-4 border-t border-line pt-5">
      <h2 id="review-title" className="font-display text-xl font-bold">
        Trade reviews
      </h2>
      {status}
      {data?.received && (
        <div className="space-y-2 rounded-2xl bg-white/5 p-4">
          <h3 className="break-words font-semibold">From {name}</h3>
          <ReviewText review={data.received} />
        </div>
      )}
      {data &&
        (data.mine ? (
          <div className="space-y-3">
            <h3 className="break-words font-semibold">Your review of {name}</h3>
            <ReviewText review={data.mine} />
            {confirm === data.mine.id ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm">Delete your rating and comment?</p>
                <button
                  className="button button-secondary"
                  disabled={busy}
                  onClick={() => void save(confirm)}
                >
                  Confirm deletion
                </button>
                <button className="underline" disabled={busy} onClick={() => setConfirm(null)}>
                  Keep review
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirm(data.mine?.id ?? null)}
                className="text-sm text-rose-300 underline"
              >
                Delete review
              </button>
            )}
          </div>
        ) : data.contactBlocked ? (
          <p className="text-muted">New reviews are unavailable while contact is blocked.</p>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={busy}>
              <legend className="break-words font-medium">How was your trade with {name}?</legend>
              <div className="mt-2 flex flex-wrap items-center">
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} className="cursor-pointer">
                    <input
                      className="peer sr-only"
                      type="radio"
                      name="rating"
                      required
                      checked={score === n}
                      onChange={() => setScore(n)}
                      value={n}
                      aria-label={n + (n === 1 ? ' star' : ' stars')}
                    />
                    <span
                      aria-hidden="true"
                      className={
                        'grid h-11 w-10 place-items-center rounded-lg text-3xl peer-focus-visible:ring-2 peer-focus-visible:ring-violet-bright ' +
                        (n <= score ? 'text-amber-300' : 'text-muted')
                      }
                    >
                      {n <= score ? '★' : '☆'}
                    </span>
                  </label>
                ))}
                <span className="ml-2 text-sm text-muted" aria-live="polite">
                  {score ? score + ' / 5' : ''}
                </span>
              </div>
            </fieldset>
            <label className="block text-sm">
              Comment (optional)
              <textarea
                className="mt-2 block w-full rounded-xl border border-line bg-black/20 p-3 text-base focus:border-violet-bright"
                rows={3}
                maxLength={500}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                disabled={busy}
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-muted">{comment.length} / 500</span>
              <button className="button button-primary" type="submit" disabled={busy || !score}>
                {busy ? 'Saving…' : 'Submit review'}
              </button>
            </div>
          </form>
        ))}
      {error && (
        <p role="alert" className="text-rose-300">
          {error}
        </p>
      )}
      <p role="status" className="text-sm text-violet-bright">
        {notice}
      </p>
    </section>
  );
}

export function ReceivedReviews({ viewer }: { viewer: string }) {
  const [page, setPage] = useState(1);
  const { data, status } = useReviews<Summary>('/users/me/reviews?page=' + page, viewer);
  return (
    <section
      className="glass-panel min-w-0 space-y-4 rounded-[22px] p-5 sm:p-6"
      aria-labelledby="ratings-title"
    >
      <h2 id="ratings-title" className="font-display text-xl font-bold">
        Trade reputation
      </h2>
      {status}
      {data && data.page !== page && !status && <p role="status">Loading reviews…</p>}
      {data && data.page === page && (
        <>
          {data.average === null ? (
            <p className="text-muted">No ratings yet.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <strong className="text-2xl">
                <span className="text-amber-300" aria-hidden="true">
                  ★{' '}
                </span>
                {data.average.toFixed(1)} / 5
              </strong>
              <span className="text-sm text-muted">
                {data.count} {data.count === 1 ? 'review' : 'reviews'}
              </span>
            </div>
          )}
          {data.items.map((row) => (
            <div className="space-y-2 border-t border-line pt-4" key={row.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="min-w-0 break-words">{row.reviewer.displayName}</strong>
                <Link
                  className="text-sm text-violet-bright underline"
                  to={'/trades/' + row.tradeId}
                >
                  View trade
                </Link>
              </div>
              <ReviewText review={row} />
            </div>
          ))}
          {(page > 1 || data.count > 10) && (
            <div className="flex gap-3">
              <button
                className="button button-secondary"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <button
                className="button button-secondary"
                disabled={page * 10 >= data.count}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
