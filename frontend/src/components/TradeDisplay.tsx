import type { TradeRequest } from '../api/trades';

const colors = {
  PENDING: 'bg-amber-400/10 text-amber-200',
  ACCEPTED: 'bg-sky-400/10 text-sky-200',
  DECLINED: 'bg-rose-400/10 text-rose-200',
  COMPLETED: 'bg-emerald-400/10 text-emerald-200',
  CANCELLED: 'bg-white/10 text-muted',
};
const date = new Intl.DateTimeFormat('en-NZ', { dateStyle: 'medium', timeStyle: 'short' });

export function TradeStatusBadge({
  status,
  label,
}: {
  status: TradeRequest['status'];
  label?: string;
}) {
  return (
    <span className={'rounded-full px-3 py-1 text-xs font-semibold ' + colors[status]}>
      {label ?? status[0] + status.slice(1).toLowerCase()}
    </span>
  );
}

export function TradeTime({ value }: { value: string }) {
  return <time dateTime={value}>{date.format(new Date(value))}</time>;
}
