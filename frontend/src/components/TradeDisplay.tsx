import type { TradeRequest } from '../api/trades';

const colors = {
  PENDING: 'bg-amber-400/10 text-amber-200',
  ACCEPTED: 'bg-sky-400/10 text-sky-200',
  DECLINED: 'bg-rose-400/10 text-rose-200',
  COMPLETED: 'bg-emerald-400/10 text-emerald-200',
  CANCELLED: 'bg-white/10 text-muted',
  PRINTING_REVIEW: 'bg-amber-400/10 text-amber-200',
  UNAVAILABLE: 'bg-white/10 text-muted',
  WAITING_FOR_PARTNER: 'bg-sky-400/10 text-sky-200',
  AWAITING_YOUR_RECEIPT: 'bg-amber-400/10 text-amber-200',
};
const date = new Intl.DateTimeFormat('en-NZ', { dateStyle: 'medium', timeStyle: 'short' });

export function tradeDisplayStatus({
  status,
  viewerStatus,
  itemUnavailable,
  printingReview,
  awaitingYourReceipt,
}: TradeRequest) {
  if (status === 'PENDING' && itemUnavailable) return 'UNAVAILABLE';
  if (
    status === 'PENDING' &&
    printingReview &&
    !(printingReview.ownerReviewed && printingReview.requesterReviewed)
  )
    return 'PRINTING_REVIEW';
  if (status === 'ACCEPTED' && viewerStatus === 'COMPLETED') return 'WAITING_FOR_PARTNER';
  if (status === 'ACCEPTED' && awaitingYourReceipt) return 'AWAITING_YOUR_RECEIPT';
  return status;
}

const labels = {
  PENDING: 'Pending',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  PRINTING_REVIEW: 'Printing review needed',
  UNAVAILABLE: 'Card unavailable',
  WAITING_FOR_PARTNER: 'Receipt confirmed · Waiting for the other player',
  AWAITING_YOUR_RECEIPT: 'Other player confirmed · Confirm when you receive your card',
};

export function TradeStatusBadge({ status }: { status: ReturnType<typeof tradeDisplayStatus> }) {
  return (
    <span className={'rounded-full px-3 py-1 text-xs font-semibold ' + colors[status]}>
      {labels[status]}
    </span>
  );
}

export function TradeTime({ value }: { value: string }) {
  return <time dateTime={value}>{date.format(new Date(value))}</time>;
}
