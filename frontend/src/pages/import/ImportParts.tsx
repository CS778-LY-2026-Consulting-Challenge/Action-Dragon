import { forwardRef, type ReactNode } from 'react';
import { Icon, type IconName } from '../../components/Icons';

export const STEPS = ['Paste', 'Review', 'Destination', 'Result'] as const;

/** Paste → Review → Destination → Result, with the finished steps ticked. */
export function ImportStepper({ current }: { current: number }) {
  return (
    <ol aria-label="Import steps" className="flex items-start">
      {STEPS.map((label, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li
            key={label}
            aria-current={active ? 'step' : undefined}
            className="relative flex flex-1 flex-col items-center gap-1.5 text-center"
          >
            {index > 0 && (
              <span
                aria-hidden="true"
                className={`absolute right-[calc(50%+18px)] top-[13px] h-0.5 w-[calc(100%-36px)] rounded ${index <= current ? 'bg-violet' : 'bg-white/15'}`}
              />
            )}
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold ${
                done
                  ? 'border-violet bg-violet text-white'
                  : active
                    ? 'border-violet-bright bg-[rgba(139,120,255,.2)] text-white shadow-[0_0_0_4px_rgba(139,120,255,.14)]'
                    : 'border-white/20 text-subtle'
              }`}
            >
              {done ? <Icon name="check" className="h-4 w-4" /> : index + 1}
            </span>
            <span className={`text-xs ${active ? 'font-semibold text-ink' : 'text-muted'}`}>
              {label}
              {done && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The step heading; focused when the step changes so screen readers announce it. */
export const StepHeading = forwardRef<HTMLHeadingElement, { title: string; children: ReactNode }>(
  function StepHeading({ title, children }, ref) {
    return (
      <div className="mt-6">
        <h1 ref={ref} tabIndex={-1} className="!mb-1 !text-[1.75rem] focus:outline-none">
          {title}
        </h1>
        <p className="text-muted">{children}</p>
      </div>
    );
  },
);

const statTones = {
  good: 'border-[rgba(74,222,128,.22)] bg-[rgba(34,197,94,.09)]',
  neutral: 'border-line bg-white/[.04]',
  warn: 'border-[rgba(250,204,21,.28)] bg-[rgba(250,204,21,.09)]',
};

export function Stat({
  icon,
  value,
  label,
  tone = 'neutral',
}: {
  icon: IconName;
  value: number;
  label: string;
  tone?: keyof typeof statTones;
}) {
  return (
    <div className={`rounded-2xl border p-3 ${statTones[tone]}`}>
      <Icon
        name={icon}
        className={`h-4 w-4 ${tone === 'warn' ? 'text-[#facc15]' : tone === 'good' ? 'text-emerald-300' : 'text-muted'}`}
      />
      <p className="mt-1.5 font-display text-3xl font-extrabold leading-none">{value}</p>
      <p className="mt-1 text-sm text-muted">{label}</p>
    </div>
  );
}

const bannerTones = {
  warn: { box: 'border-[rgba(250,204,21,.3)] bg-[rgba(250,204,21,.08)]', icon: 'text-[#facc15]' },
  info: { box: 'border-[rgba(90,174,255,.28)] bg-[rgba(90,174,255,.08)]', icon: 'text-[#7cc0ff]' },
  error: { box: 'border-[rgba(255,107,122,.3)] bg-[rgba(255,107,122,.08)]', icon: 'text-danger' },
  success: {
    box: 'border-[rgba(74,222,128,.25)] bg-[rgba(34,197,94,.09)]',
    icon: 'text-emerald-300',
  },
};

export function Banner({
  tone,
  children,
}: {
  tone: keyof typeof bannerTones;
  children: ReactNode;
}) {
  const icon: IconName = tone === 'info' ? 'info' : tone === 'success' ? 'checkCircle' : 'alert';
  return (
    <div
      className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${bannerTones[tone].box}`}
    >
      <Icon name={icon} className={`mt-0.5 h-4 w-4 shrink-0 ${bannerTones[tone].icon}`} />
      <div className="text-ink">{children}</div>
    </div>
  );
}

/** "Specific printing" or "Any printing", as on the wishlist. */
export function PrintingTag({ specific }: { specific: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs ${
        specific
          ? 'border-[rgba(143,124,255,.26)] bg-[rgba(139,120,255,.13)] text-[#c6bdff]'
          : 'border-[rgba(90,174,255,.28)] bg-[rgba(90,174,255,.12)] text-[#9fd0ff]'
      }`}
    >
      <Icon name={specific ? 'target' : 'layers'} className="h-3 w-3" />
      {specific ? 'Specific printing' : 'Any printing'}
    </span>
  );
}

/** Buttons for the step, kept in view at the bottom of the screen. */
export function ActionBar({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return (
    <div className="bottom-bar sticky bottom-0 z-20 -mx-4 mt-8 border-t border-line bg-[rgba(11,12,17,.86)] px-4 pb-4 pt-3 backdrop-blur-xl sm:mx-0 sm:rounded-t-2xl sm:border-x">
      {note && <p className="mb-3 text-sm text-muted">{note}</p>}
      <div className="flex gap-3 [&>*]:flex-1">{children}</div>
    </div>
  );
}

export function SectionTitle({ id, title, count }: { id: string; title: string; count: number }) {
  return (
    <h2 id={id} className="mt-8 font-display text-lg font-bold">
      {title} <span className="ml-1 font-mono text-sm font-medium text-subtle">{count}</span>
    </h2>
  );
}
