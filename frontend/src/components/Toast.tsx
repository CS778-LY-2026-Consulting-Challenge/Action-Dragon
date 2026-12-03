import { useEffect, type ReactNode } from 'react';
import { Icon } from './Icons';

/** Short success message at the bottom of the screen; closes itself after 4 seconds. */
export function Toast({
  title,
  detail,
  action,
  onClose,
}: {
  title: string;
  detail?: string;
  action?: ReactNode;
  onClose: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(onClose, 4000);
    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <div
      role="status"
      className="glass-panel fixed inset-x-4 bottom-28 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl px-4 py-3 lg:bottom-8"
    >
      <Icon name="checkCircle" className="h-5 w-5 shrink-0 text-emerald-400" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">{title}</p>
        {detail && <p className="truncate text-sm text-muted">{detail}</p>}
      </div>
      {action}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onClose}
        className="flex h-8 w-8 items-center justify-center rounded-lg text-subtle hover:bg-white/10 hover:text-white"
      >
        <Icon name="close" className="h-4 w-4" />
      </button>
    </div>
  );
}
