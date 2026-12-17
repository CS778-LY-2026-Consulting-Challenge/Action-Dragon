import { TradeSafetySummary } from './TradeSafetySummary';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import {
  updateTrade,
  type TradeUpdate,
  getTradeRequest,
  type TradeDetails,
} from '../../api/trades';
import { VenuePicker } from './VenuePicker';
import { tradeDisplayStatus, TradeStatusBadge, TradeTime } from '../../components/TradeDisplay';

export function TradeDetailsPage() {
  const { id = '' } = useParams();
  return <Details key={id} id={id} />;
}

type Result = { trade: TradeDetails } | { error: number } | null;

function Details({ id }: { id: string }) {
  const { user } = useAuth();
  const { state } = useLocation();
  const [pendingChange, setPendingChange] = useState<TradeUpdate | null>(null);
  const busy = pendingChange !== null;
  const [error, setError] = useState('');
  async function save(change: TradeUpdate) {
    setPendingChange(change);
    setError('');
    try {
      setResult({ trade: await updateTrade(id, change) });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not confirm the update.');
      setResult(null);
      setAttempt((n) => n + 1);
    } finally {
      setPendingChange(null);
    }
  }
  const [result, setResult] = useState<Result>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getTradeRequest(id, controller.signal).then(
      (trade) => {
        if (!controller.signal.aborted) setResult({ trade });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult({ error: error instanceof ApiError ? error.status : 0 });
      },
    );
    return () => controller.abort();
  }, [id, attempt]);

  const current = result && 'trade' in result ? result.trade : null;
  const refreshOpenTrade =
    (current?.status === 'PENDING' || current?.status === 'ACCEPTED') && !busy;
  useEffect(() => {
    if (!refreshOpenTrade) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const trade = await getTradeRequest(id, controller.signal);
        if (controller.signal.aborted) return;
        setResult({ trade });
        if (trade.status !== 'PENDING' && trade.status !== 'ACCEPTED') return;
      } catch (e) {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
          setResult({ error: e.status });
          return;
        }
      }
      timer = setTimeout(refresh, 3000);
    }
    timer = setTimeout(refresh, 3000);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, refreshOpenTrade]);

  function renderPage(content: ReactNode) {
    const direction =
      current && user
        ? current.requester.id === user.id
          ? 'outgoing'
          : 'incoming'
        : state?.direction;
    return (
      <section className="max-w-3xl space-y-5">
        {(direction || result) && (
          <Link
            to={
              state?.filter
                ? '/trades?' +
                  new URLSearchParams({ direction: direction ?? 'incoming', status: state.filter })
                : direction === 'outgoing'
                  ? '/trades?direction=outgoing'
                  : '/trades'
            }
            className="text-sm text-muted underline"
          >
            Back to trade requests
          </Link>
        )}
        <h1>Trade Details</h1>
        {content}
      </section>
    );
  }

  if (!result) return renderPage(<p role="status">Loading trade details…</p>);
  if ('error' in result) {
    const code = result.error;
    const message =
      code === 401
        ? 'Sign in with a database account to view this request.'
        : code === 400
          ? 'Invalid trade request ID.'
          : code === 404 || code === 403
            ? 'Trade request not found.'
            : 'Couldn’t load trade details.';
    return renderPage(
      <div role="alert" className="glass-panel space-y-4 p-6">
        <p>{message}</p>
        {code === 401 && (
          <Link className="button button-primary" to="/login">
            Sign in
          </Link>
        )}
        {![400, 401, 403, 404].includes(code) && (
          <button
            className="button button-secondary"
            onClick={() => {
              setResult(null);
              setAttempt((n) => n + 1);
            }}
          >
            Retry
          </button>
        )}
      </div>,
    );
  }

  const { trade } = result;
  const displayStatus = tradeDisplayStatus(trade);
  const review = trade.printingReview;
  const bothReviewed = review?.ownerReviewed && review.requesterReviewed;
  const viewerReviewed =
    user?.id === trade.owner.id ? review?.ownerReviewed : review?.requesterReviewed;
  const participant = user && (user.id === trade.owner.id || user.id === trade.requester.id);
  return renderPage(
    <article className="glass-panel space-y-6 p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Trust and Safety</h2>
        <div role="status">
          <div role="status">
            <TradeStatusBadge status={displayStatus} />
          </div>
        </div>
      </div>
      {trade.items?.length ? (
        <TradeSafetySummary items={trade.items} />
      ) : (
        <p>
          {trade.cardName} ×{trade.quantity}
        </p>
      )}
      <dl className="grid gap-5 border-y border-white/10 py-5 sm:grid-cols-2">
        <Field label="Requester">{trade.requester.displayName}</Field>
        <Field label="Card owner">{trade.owner.displayName}</Field>
        <Field label="Requested">
          <TradeTime value={trade.createdAt} />
        </Field>
        <Field label="Meeting venue">
          <div className="space-y-2">
            <p>{trade.venue ? `${trade.venue.name} — ${trade.venue.address}` : 'Not selected'}</p>
            {trade.canSelectVenue && participant && (
              <VenuePicker
                currentId={trade.venue?.id}
                busy={busy}
                save={(venueId) => save({ venueId })}
              />
            )}
          </div>
        </Field>
        {trade.respondedAt && (
          <Field label="Responded">
            <TradeTime value={trade.respondedAt} />
          </Field>
        )}
        {displayStatus === 'WAITING_FOR_PARTNER' && trade.viewerCompletedAt && (
          <Field label="You confirmed receipt">
            <TradeTime value={trade.viewerCompletedAt} />
          </Field>
        )}
        {trade.completedAt && (
          <Field label="Completed">
            <TradeTime value={trade.completedAt} />
          </Field>
        )}
      </dl>
      {review && (
        <section
          aria-label="Printing review"
          className="space-y-2 rounded-xl border border-amber-300/40 p-4"
        >
          <h3 className="font-semibold">Review the changed printing</h3>
          <p>Both players must check the updated card details before the owner can accept.</p>
          <p>
            Owner: {review.ownerReviewed ? 'Reviewed' : 'Awaiting review'} · Requester:{' '}
            {review.requesterReviewed ? 'Reviewed' : 'Awaiting review'}
          </p>
          {!viewerReviewed && !trade.itemUnavailable && participant && (
            <button
              type="button"
              className="button button-primary"
              disabled={busy}
              onClick={() => save({ reviewRevision: review.revision })}
            >
              I reviewed the updated printing
            </button>
          )}
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      {participant && trade.noShowReportedByYou && <p role="status">You reported a no-show.</p>}
      {participant && trade.status === 'ACCEPTED' && !trade.noShowReportedByYou && (
        <button
          type="button"
          className="button button-secondary"
          disabled={busy}
          onClick={() => {
            const partner = user.id === trade.owner.id ? trade.requester : trade.owner;
            if (window.confirm(`Mark ${partner.displayName} as a no-show for this trade?`))
              void save({ noShow: true });
          }}
        >
          Mark as no-show
        </button>
      )}
      {trade.status === 'ACCEPTED' && trade.viewerStatus !== 'COMPLETED' && participant && (
        <div className="flex flex-wrap gap-3" aria-busy={busy}>
          <button
            className="button button-primary"
            disabled={busy}
            onClick={() => save({ status: 'COMPLETED' })}
          >
            {pendingChange && 'status' in pendingChange && pendingChange.status === 'COMPLETED'
              ? 'Confirming…'
              : 'Received'}
          </button>
          {trade.canCancel && (
            <button
              className="button button-secondary"
              disabled={busy}
              onClick={() => save({ status: 'CANCELLED' })}
            >
              Cancel trade
            </button>
          )}
        </div>
      )}
      {trade.status === 'PENDING' && user && (
        <div className="flex flex-wrap gap-3" aria-busy={busy}>
          {user.id === trade.owner.id && (
            <>
              {displayStatus === 'PENDING' && (!review || bothReviewed) && (
                <button
                  className="button button-primary"
                  disabled={busy}
                  onClick={() => save({ status: 'ACCEPTED' })}
                >
                  Accept
                </button>
              )}
              <button
                className="button button-secondary"
                disabled={busy}
                onClick={() => save({ status: 'DECLINED' })}
              >
                Decline
              </button>
            </>
          )}
          {trade.canCancel && (
            <button
              className="button button-secondary"
              disabled={busy}
              onClick={() => save({ status: 'CANCELLED' })}
            >
              Cancel request
            </button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="break-all text-xs text-muted">
          Request ID · <span className="select-all">{trade.id}</span>
        </p>
        <Link
          className="button button-primary"
          to={'/trades/' + encodeURIComponent(trade.id) + '/chat'}
        >
          Open trade chat
        </Link>
      </div>
    </article>,
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="break-words font-medium">{children}</dd>
    </div>
  );
}
