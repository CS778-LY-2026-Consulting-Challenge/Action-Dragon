import { useEffect, type ReactNode } from 'react';
import { Icon, type IconName } from './Icons';

const tones: Record<'success' | 'info' | 'error', { icon: IconName; colour: string }> = {
  success: { icon: 'checkCircle', colour: 'text-emerald-400' },
  info: { icon: 'info', colour: 'text-violet-bright' },
  error: { icon: 'alert', colour: 'text-[#ff9a83]' },
};

/** Short message at the bottom of the screen; closes itself after `duration` ms. */
export function Toast({
  title,
  detail,
  action,
  onClose,
  tone = 'success',
  duration = 4000,
}: {
  title: string;
  detail?: string;
  action?: ReactNode;
  onClose: () => void;
  tone?: keyof typeof tones;
  duration?: number;
}) {
  useEffect(() => {
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [onClose, duration]);

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="glass-panel fixed inset-x-4 bottom-28 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl px-4 py-3 lg:bottom-8"
    >
      <Icon name={tones[tone].icon} className={`h-5 w-5 shrink-0 ${tones[tone].colour}`} />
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
