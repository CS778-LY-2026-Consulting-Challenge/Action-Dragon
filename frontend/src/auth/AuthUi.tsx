import { useId, useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { ApiError } from '../api/client';
import { Icon } from '../components/Icons';

/** The centred glass card that the sign-in and sign-up pages sit in. */
export function AuthCard({
  title,
  subtitle,
  eyebrow,
  footer,
  headingRef,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  footer?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  return (
    <section className="mx-auto w-full max-w-[440px] pt-[3vh]">
      <div className="glass-panel rounded-[22px] p-6 sm:p-8">
        {eyebrow}
        <h1 ref={headingRef} tabIndex={-1} className="mb-0 text-[1.9rem] outline-none">
          {title}
        </h1>
        {subtitle && <p className="mt-2 text-[0.95rem] leading-relaxed text-muted">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
      {footer && <p className="mt-5 text-center text-sm text-muted">{footer}</p>}
    </section>
  );
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'className'>;

/** Label, input and an optional hint, wired together for screen readers. */
export function Field({
  label,
  hint,
  trailing,
  inputRef,
  inputClassName = '',
  ...input
}: InputProps & {
  label: string;
  hint?: ReactNode;
  trailing?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
  inputClassName?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-[#dedfe5]">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          ref={inputRef}
          aria-describedby={hint ? id + '-hint' : undefined}
          className={`field h-12 w-full rounded-xl px-4 text-[0.95rem] outline-none ${trailing ? 'pr-20' : ''} ${inputClassName}`}
          {...input}
        />
        {trailing && (
          <div className="absolute inset-y-0 right-1.5 flex items-center">{trailing}</div>
        )}
      </div>
      {hint && (
        <p id={id + '-hint'} className="mt-1.5 text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Password input with a Show/Hide toggle instead of a "confirm password" field. */
export function PasswordField(props: InputProps & { label: string; hint?: ReactNode }) {
  const [visible, setVisible] = useState(false);
  return (
    <Field
      {...props}
      type={visible ? 'text' : 'password'}
      spellCheck={false}
      autoCapitalize="off"
      trailing={
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="rounded-lg px-3 py-1.5 text-xs font-semibold text-muted hover:bg-white/5 hover:text-ink"
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      }
    />
  );
}

/** The 18+ confirmation every new account needs (the API refuses to create one without it). */
export function AgeCheckbox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex gap-3">
      <input
        id={id}
        type="checkbox"
        name="ageConfirmed"
        required
        aria-describedby={id + '-hint'}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 accent-violet"
      />
      <div>
        <label htmlFor={id} className="text-sm font-semibold text-[#dedfe5]">
          I’m 18 or older
        </label>
        <p id={id + '-hint'} className="mt-0.5 text-xs text-muted">
          Trades happen in person, so Action Dragon is for adults only.
        </p>
      </div>
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex gap-2.5 rounded-xl border border-[rgba(255,107,122,.3)] bg-[rgba(255,107,122,.08)] px-3 py-2.5 text-sm text-[#ffb3bb]"
    >
      <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Divider({ children }: { children: ReactNode }) {
  return (
    <div className="my-6 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.12em] text-subtle">
      <span className="h-px flex-1 bg-white/10" />
      {children}
      <span className="h-px flex-1 bg-white/10" />
    </div>
  );
}

/** The server's message for an ApiError; a plain sentence for network failures. */
export function problemText(error: unknown) {
  if (error instanceof ApiError) {
    // 503 carries a useful reason, e.g. "Google sign-in is not set up on this server".
    if (error.status >= 500 && error.status !== 503) {
      return 'Something went wrong on our side. Try again in a moment.';
    }
    return error.message;
  }
  return 'Couldn’t reach Action Dragon. Check your connection and try again.';
}
