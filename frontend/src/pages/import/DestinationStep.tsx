import type { ReactNode, RefObject } from 'react';
import { Icon, type IconName } from '../../components/Icons';
import type { DecklistPreviewLine } from '../../types/api';
import { plural, printingCode } from './decklistText';
import { ActionBar, Banner, PrintingTag, StepHeading } from './ImportParts';

/**
 * Figma 5.8: where the cards go, and how each line will be saved. Only the
 * wishlist is available for now; the collection needs an exact printing for
 * every line and waits for the collection import.
 */
export function DestinationStep({
  headingRef,
  lines,
  skipped,
  onBack,
  onImport,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  lines: DecklistPreviewLine[];
  /** Lines skipped on the review step; they are no longer in `lines`. */
  skipped: number;
  onBack: () => void;
  onImport: () => void;
}) {
  const matched = lines.filter((l) => l.oracleId && !l.reason);
  const unresolved = lines.length - matched.length;
  const cards = matched.reduce((sum, l) => sum + (l.quantity ?? 0), 0);
  const specific = matched.filter((l) => l.cardId).length;

  return (
    <>
      <StepHeading ref={headingRef} title="Where should these cards go?">
        Choose one destination for all {plural(matched.length, 'line')}.
      </StepHeading>

      <fieldset className="mt-5 grid gap-3">
        <legend className="sr-only">Destination</legend>
        <Option
          icon="layers"
          title="My collection"
          disabled
          detail="Not available yet. Collection import needs an exact printing for every line."
        >
          Cards you own.
        </Option>
        <Option
          icon="heart"
          title="Wishlist"
          detail={`${specific} Specific · ${matched.length - specific} Any printing`}
        >
          Cards you want. Lines with a set code become Specific printing; name-only lines become Any
          printing.
        </Option>
      </fieldset>

      <section aria-labelledby="how-saved" className="glass-panel mt-5 rounded-[18px] p-4">
        <h2 id="how-saved" className="text-[11px] font-bold uppercase tracking-[.12em] text-subtle">
          How each line is saved
        </h2>
        <ul className="mt-3 grid grid-cols-1 gap-2.5">
          {matched.map((line) => {
            const code = printingCode(line);
            return (
              <li key={line.line} className="flex items-center gap-2 text-sm">
                {/* On phones the set code goes under the name, so the name has room. */}
                <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-2">
                  <span className="block truncate sm:min-w-0 sm:flex-1">
                    {line.quantity}× {line.name}
                  </span>
                  {code && <span className="block font-mono text-xs text-muted">{code}</span>}
                </span>
                <PrintingTag specific={line.cardId !== null} />
              </li>
            );
          })}
        </ul>
      </section>

      <div className="mt-4">
        <Banner tone="info">
          Cards already on your wishlist get their quantity increased instead of a second row. No
          card goes above 99 copies.
        </Banner>
      </div>

      <section aria-labelledby="import-summary" className="glass-panel mt-4 rounded-[18px] p-4">
        <h2
          id="import-summary"
          className="text-[11px] font-bold uppercase tracking-[.12em] text-subtle"
        >
          Summary
        </h2>
        <dl className="mt-2 divide-y divide-white/10 text-sm">
          <Row term="Matched lines">{matched.length}</Row>
          <Row term="Total cards">{cards}</Row>
          <Row term="Unresolved">
            {unresolved > 0
              ? `${unresolved} (won’t be imported)`
              : skipped > 0
                ? '0'
                : '0 (nothing skipped)'}
          </Row>
          {skipped > 0 && <Row term="Skipped">{skipped} (won’t be imported)</Row>}
          <Row term="Destination">Wishlist</Row>
        </dl>
      </section>

      <ActionBar note="Nothing is saved until you tap Import.">
        <button type="button" onClick={onBack} className="button button-secondary">
          Back
        </button>
        <button type="button" onClick={onImport} className="button button-primary">
          Import {plural(cards, 'card')}
        </button>
      </ActionBar>
    </>
  );
}

function Option({
  icon,
  title,
  detail,
  disabled = false,
  children,
}: {
  icon: IconName;
  title: string;
  detail: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className={`flex items-start gap-3 rounded-[18px] border p-4 ${
        disabled
          ? // Dimmed only so far that the reason it is unavailable stays readable (4.5:1).
            'cursor-not-allowed border-line bg-white/[.03] opacity-80'
          : 'cursor-pointer border-[rgba(166,151,255,.7)] bg-[rgba(139,120,255,.12)] shadow-[0_0_0_3px_rgba(139,120,255,.12)]'
      }`}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[.08] text-ink">
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg font-bold">{title}</span>
        <span className="mt-0.5 block text-sm text-muted">{children}</span>
        <span className="mt-1 block font-mono text-xs text-violet-bright">{detail}</span>
      </span>
      <input
        type="radio"
        name="destination"
        value={title}
        checked={!disabled}
        disabled={disabled}
        readOnly
        className="mt-1 h-5 w-5 accent-[#8d7aff]"
      />
    </label>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex gap-4 py-2.5">
      <dt className="w-32 shrink-0 text-muted">{term}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}
