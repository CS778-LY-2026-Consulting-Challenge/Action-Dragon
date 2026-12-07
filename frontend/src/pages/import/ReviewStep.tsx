import type { RefObject } from 'react';
import { CardThumb } from '../../components/CardThumb';
import { Icon } from '../../components/Icons';
import type { DecklistPreviewLine } from '../../types/api';
import { lineText, plural, printingCode } from './decklistText';
import { ActionBar, Banner, SectionTitle, Stat, StepHeading } from './ImportParts';

const sectionLabels: Record<string, string> = {
  sideboard: 'Sideboard',
  commander: 'Commander',
  companion: 'Companion',
  maybeboard: 'Maybeboard',
};

/**
 * Figma 5.4: how each line matched. Matched lines show the card and whether
 * it is a specific printing; unresolved lines show why. Lines that only give
 * a name are never shown as a confirmed printing.
 */
export function ReviewStep({
  headingRef,
  lines,
  text,
  onBack,
  onContinue,
  onEditLine,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  lines: DecklistPreviewLine[];
  text: string;
  onBack: () => void;
  onContinue: () => void;
  onEditLine: (line: number) => void;
}) {
  const matched = lines.filter((l) => l.oracleId && !l.reason);
  const unresolved = lines.filter((l) => l.reason);
  const cards = matched.reduce((sum, l) => sum + (l.quantity ?? 0), 0);

  const note =
    matched.length === 0
      ? 'There is nothing to import yet. Edit the decklist and preview it again.'
      : unresolved.length === 0
        ? `All ${plural(matched.length, 'line')} will be imported.`
        : `${plural(matched.length, 'line')} will be imported. Fix the ${plural(unresolved.length, 'unresolved line')} to include ${unresolved.length === 1 ? 'it' : 'them'}.`;

  return (
    <>
      <StepHeading ref={headingRef} title={`Review ${plural(lines.length, 'line')}`}>
        Check the matches. Fix the lines we couldn’t read, or continue without them.
      </StepHeading>

      <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
        <Stat icon="checkCircle" value={matched.length} label="Matched lines" tone="good" />
        <Stat icon="layers" value={cards} label="Cards matched" />
        <Stat
          icon="alert"
          value={unresolved.length}
          label="Need attention"
          tone={unresolved.length > 0 ? 'warn' : 'neutral'}
        />
      </div>

      {unresolved.length > 0 && matched.length > 0 && (
        <div className="mt-4">
          <Banner tone="warn">
            {plural(unresolved.length, 'line')} {unresolved.length === 1 ? 'needs' : 'need'}{' '}
            attention. Fix {unresolved.length === 1 ? 'it' : 'them'}, or continue and{' '}
            {unresolved.length === 1 ? 'it' : 'they'} won’t be imported.
          </Banner>
        </div>
      )}
      {matched.length === 0 && (
        <div className="mt-4">
          <Banner tone="error">
            None of these lines matched a card. Check the spelling, or use the format “4 Lightning
            Bolt”.
          </Banner>
        </div>
      )}

      {matched.length > 0 && (
        <section aria-labelledby="matched-lines">
          <SectionTitle id="matched-lines" title="Successfully matched" count={matched.length} />
          <ul className="mt-3 grid gap-2">
            {matched.map((line) => (
              <li key={line.line}>
                <MatchedRow line={line} text={lineText(text, line.line)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {unresolved.length > 0 && (
        <section aria-labelledby="unresolved-lines">
          <SectionTitle id="unresolved-lines" title="Unresolved lines" count={unresolved.length} />
          <ul className="mt-3 grid gap-3">
            {unresolved.map((line) => (
              <li key={line.line}>
                <UnresolvedRow
                  line={line}
                  text={lineText(text, line.line)}
                  onEdit={() => onEditLine(line.line)}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <ActionBar note={note}>
        <button type="button" onClick={onBack} className="button button-secondary">
          Back
        </button>
        <button
          type="button"
          onClick={onContinue}
          disabled={matched.length === 0}
          className="button button-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon name="arrowRight" className="h-4 w-4" />
          Continue
        </button>
      </ActionBar>
    </>
  );
}

function MatchedRow({ line, text }: { line: DecklistPreviewLine; text: string }) {
  const name = line.name ?? '';
  const code = printingCode(line);
  const section = line.section ? sectionLabels[line.section] : undefined;
  return (
    <article className="flex items-center gap-3 rounded-[17px] border border-line bg-[linear-gradient(145deg,rgba(255,255,255,.065),rgba(255,255,255,.018))] p-3">
      <span className="flex h-9 min-w-[40px] items-center justify-center rounded-lg bg-white/[.07] font-mono text-sm text-muted">
        {line.quantity}×
      </span>
      <CardThumb
        key={line.imageUrl}
        url={line.imageUrl}
        name={name}
        className="h-[60px] w-[43px] shrink-0"
      />
      <div className="min-w-0 flex-1">
        <h3 className="flex flex-wrap items-center gap-x-2 font-display font-bold">
          <span className="truncate">{name}</span>
          {section && (
            <span className="rounded border border-line px-1.5 text-[11px] font-medium text-muted">
              {section}
            </span>
          )}
        </h3>
        {code ? (
          <p className="mt-0.5 flex items-start gap-1.5 text-sm text-muted">
            <Icon name="checkCircle" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
            <span>{[line.setName, code].filter(Boolean).join(' · ')}</span>
          </p>
        ) : (
          <p className="mt-0.5 flex items-start gap-1.5 text-sm text-muted">
            <Icon name="layers" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7cc0ff]" />
            <span>Printing not specified · any printing</span>
          </p>
        )}
        <p className="mt-0.5 truncate font-mono text-xs text-subtle">
          L{line.line}
          <span className="ml-2">{text}</span>
        </p>
      </div>
    </article>
  );
}

function UnresolvedRow({
  line,
  text,
  onEdit,
}: {
  line: DecklistPreviewLine;
  text: string;
  onEdit: () => void;
}) {
  return (
    <article className="rounded-[17px] border border-[rgba(250,204,21,.45)] bg-[rgba(250,204,21,.05)] p-4">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 font-mono text-muted">
          <Icon name="alert" className="h-4 w-4 text-[#facc15]" />
          Line {line.line}
        </span>
        <span className="font-medium text-[#facc15]">Needs attention</span>
      </div>
      <p className="mt-3 break-words font-mono text-ink">{text}</p>
      <p className="mt-2 text-sm text-muted">{line.reason}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit line ${line.line}`}
          className="button min-h-[40px] px-3 text-violet-bright hover:bg-white/5"
        >
          <Icon name="pencil" className="h-4 w-4" />
          Edit line
        </button>
      </div>
    </article>
  );
}
