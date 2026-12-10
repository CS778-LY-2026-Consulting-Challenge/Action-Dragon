import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { CardThumb } from '../../components/CardThumb';
import { Icon } from '../../components/Icons';
import type { DecklistPreviewLine } from '../../types/api';
import { lineText, plural, printingCode } from './decklistText';
import { FixLineSheet } from './FixLineSheet';
import { ActionBar, Banner, SectionTitle, Stat, StepHeading } from './ImportParts';

const sectionLabels: Record<string, string> = {
  sideboard: 'Sideboard',
  commander: 'Commander',
  companion: 'Companion',
  maybeboard: 'Maybeboard',
};

/** How a line was changed on this step; its matched row shows the original line. */
export interface LineFix {
  original: string;
  note: string;
}

/** A change to one line: each one rewrites that line and checks the list again. */
export type LineChange =
  | { kind: 'use' | 'pick'; name: string }
  | { kind: 'edit'; text: string }
  | { kind: 'skip' }
  | { kind: 'undo' };

/**
 * What became of the line: it matched, left the list, or the check failed.
 * 'unresolved' means the fix didn't make it match, so nothing changed and the
 * problem says why; after an undo, the restored line still needs attention.
 */
export type LineOutcome = 'matched' | 'unresolved' | 'removed' | 'failed';

export interface FixProblem {
  line: number;
  message: string;
  signedOut: boolean;
  /** The check worked, but the fixed line still doesn't match a card. */
  unmatched?: boolean;
}

type FocusTarget = { line: number } | 'next';

/**
 * Figma 5.4 to 5.7: how each line matched. Matched lines show the card and
 * whether it is a specific printing; unresolved lines show why, a suggestion
 * when a card is close, and ways to fix them here: edit the line, search for
 * the card, or skip it. Lines that only give a name are never shown as a
 * confirmed printing.
 */
export function ReviewStep({
  headingRef,
  lines,
  text,
  fixes,
  skipped,
  busyLine,
  problem,
  announcement,
  onBack,
  onContinue,
  onChange,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  lines: DecklistPreviewLine[];
  text: string;
  fixes: Record<number, LineFix>;
  /** Lines skipped on this step, with the text they had. */
  skipped: Record<number, string>;
  /** The line being checked again, if any; other changes wait for it. */
  busyLine: number | null;
  problem: FixProblem | null;
  /** The result of the last change, for screen readers. */
  announcement: string;
  onBack: () => void;
  onContinue: () => void;
  onChange: (line: number, change: LineChange) => Promise<LineOutcome>;
}) {
  const [editing, setEditing] = useState<{ line: number; draft: string } | null>(null);
  const [searching, setSearching] = useState<number | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ target: FocusTarget } | null>(null);
  // A problem stops showing once its row moves on (cancel, close, another fix);
  // the next problem is a new object, so it shows again.
  const [dismissed, setDismissed] = useState<FixProblem | null>(null);
  const shownProblem = problem !== dismissed ? problem : null;
  const rowRefs = useRef(new Map<number, HTMLElement>());
  const continueRef = useRef<HTMLButtonElement>(null);

  const matched = lines.filter((l) => l.oracleId && !l.reason);
  const unresolved = lines.filter((l) => l.reason);
  const cards = matched.reduce((sum, l) => sum + (l.quantity ?? 0), 0);
  const skippedLines = Object.entries(skipped)
    .map(([line, original]) => ({ line: Number(line), original }))
    .sort((a, b) => a.line - b.line);
  const searchLine = unresolved.find((l) => l.line === searching) ?? null;

  // After a change, move focus to where the user carries on: the first line that
  // still needs attention (or Continue when none is left), or back to the same row.
  useEffect(() => {
    if (!focusTarget) return;
    const rows = rowRefs.current;
    const { target } = focusTarget;
    const row = rows.get(target === 'next' ? Math.min(...rows.keys()) : target.line);
    const fallback = continueRef.current?.disabled ? headingRef.current : continueRef.current;
    (row ?? fallback)?.focus();
  }, [focusTarget, headingRef]);

  async function change(line: number, next: LineChange) {
    const outcome = await onChange(line, next);
    if (outcome === 'failed') return outcome;
    // The fix changed nothing: stay in the editor or sheet, where the problem shows.
    if (outcome === 'unresolved' && next.kind !== 'undo') return outcome;
    if (editing?.line === line) setEditing(null);
    setFocusTarget({
      target: outcome === 'matched' || outcome === 'removed' ? 'next' : { line },
    });
    return outcome;
  }

  const note =
    matched.length === 0
      ? 'There is nothing to import yet. Fix a line, or go back and edit the decklist.'
      : unresolved.length === 0
        ? `All ${plural(matched.length, 'line')} will be imported.`
        : `${plural(matched.length, 'line')} will be imported. Fix the ${plural(unresolved.length, 'unresolved line')} to include ${unresolved.length === 1 ? 'it' : 'them'}.`;

  return (
    <>
      <StepHeading ref={headingRef} title={`Review ${plural(lines.length, 'line')}`}>
        Check the matches. Fix or skip the lines we couldn’t read.
      </StepHeading>

      <p role="status" className="sr-only">
        {announcement}
      </p>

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
            attention. Fix or skip {unresolved.length === 1 ? 'it' : 'them'}, or continue and{' '}
            {unresolved.length === 1 ? 'it' : 'they'} won’t be imported.
          </Banner>
        </div>
      )}
      {unresolved.length === 0 && matched.length > 0 && (
        <div className="mt-4">
          <Banner tone="success">
            All {plural(matched.length, 'line')} matched. {plural(cards, 'card')}{' '}
            {cards === 1 ? 'is' : 'are'} ready to import.
          </Banner>
        </div>
      )}
      {matched.length === 0 && unresolved.length > 0 && (
        <div className="mt-4">
          <Banner tone="error">
            None of these lines matched a card yet. Use a suggestion, search for the card, or check
            the format “4 Lightning Bolt”.
          </Banner>
        </div>
      )}

      {matched.length > 0 && (
        <section aria-labelledby="matched-lines">
          <SectionTitle id="matched-lines" title="Successfully matched" count={matched.length} />
          <ul className="mt-3 grid grid-cols-1 gap-2">
            {matched.map((line) => (
              <li key={line.line}>
                <MatchedRow line={line} text={lineText(text, line.line)} fix={fixes[line.line]} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {unresolved.length > 0 && (
        <section aria-labelledby="unresolved-lines">
          <SectionTitle id="unresolved-lines" title="Unresolved lines" count={unresolved.length} />
          <ul className="mt-3 grid grid-cols-1 gap-3">
            {unresolved.map((line) => {
              const rowRef = (element: HTMLElement | null) => {
                if (element) rowRefs.current.set(line.line, element);
                else rowRefs.current.delete(line.line);
              };
              const rowProblem = shownProblem?.line === line.line ? shownProblem : null;
              return (
                <li key={line.line}>
                  {editing?.line === line.line ? (
                    <EditRow
                      rowRef={rowRef}
                      line={line}
                      draft={editing.draft}
                      busy={busyLine === line.line}
                      problem={rowProblem}
                      onDraft={(draft) => setEditing({ line: line.line, draft })}
                      onCheck={() =>
                        void (editing.draft.trim() === ''
                          ? change(line.line, { kind: 'skip' })
                          : change(line.line, { kind: 'edit', text: editing.draft }))
                      }
                      onCancel={() => {
                        setEditing(null);
                        setDismissed(problem);
                        setFocusTarget({ target: { line: line.line } });
                      }}
                    />
                  ) : (
                    <UnresolvedRow
                      rowRef={rowRef}
                      line={line}
                      text={lineText(text, line.line)}
                      busy={busyLine === line.line}
                      locked={busyLine !== null}
                      problem={searching === line.line ? null : rowProblem}
                      onUse={(name) => void change(line.line, { kind: 'use', name })}
                      onEdit={() => {
                        setDismissed(problem);
                        setEditing({ line: line.line, draft: lineText(text, line.line) });
                      }}
                      onSearch={() => {
                        setDismissed(problem);
                        setSearching(line.line);
                      }}
                      onSkip={() => void change(line.line, { kind: 'skip' })}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {skippedLines.length > 0 && (
        <section aria-labelledby="skipped-review-lines">
          <SectionTitle id="skipped-review-lines" title="Skipped" count={skippedLines.length} />
          <p className="mt-1 text-sm text-muted">
            {skippedLines.length === 1 ? 'This line won’t' : 'These lines won’t'} be imported.
          </p>
          <ul className="mt-2 divide-y divide-white/10 rounded-[17px] border border-line px-4">
            {skippedLines.map(({ line, original }) => (
              <li key={line} className="flex items-center gap-3 py-2.5">
                <span className="font-mono text-xs text-subtle">L{line}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-sm text-muted line-through">
                  {original}
                </span>
                <button
                  type="button"
                  disabled={busyLine !== null}
                  onClick={() => void change(line, { kind: 'undo' })}
                  aria-label={`Undo skipping line ${line}`}
                  className="button min-h-[40px] px-3 text-violet-bright hover:bg-white/5 disabled:opacity-50"
                >
                  {busyLine === line ? (
                    <Icon name="spinner" className="h-4 w-4 animate-spin" />
                  ) : (
                    <Icon name="refresh" className="h-4 w-4" />
                  )}
                  Undo
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {searchLine && (
        <FixLineSheet
          line={searchLine}
          text={lineText(text, searchLine.line)}
          busy={busyLine === searchLine.line}
          problem={shownProblem?.line === searchLine.line ? shownProblem.message : null}
          onUse={(name) => {
            void change(searchLine.line, { kind: 'pick', name }).then((outcome) => {
              if (outcome !== 'failed') setSearching(null);
            });
          }}
          onClose={() => {
            if (searching === null) return;
            setSearching(null);
            setDismissed(problem);
            setFocusTarget({ target: { line: searchLine.line } });
          }}
        />
      )}

      <ActionBar note={note}>
        <button type="button" onClick={onBack} className="button button-secondary">
          Back
        </button>
        <button
          ref={continueRef}
          type="button"
          onClick={onContinue}
          disabled={matched.length === 0 || busyLine !== null}
          className="button button-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon name="arrowRight" className="h-4 w-4" />
          Continue
        </button>
      </ActionBar>
    </>
  );
}

function MatchedRow({
  line,
  text,
  fix,
}: {
  line: DecklistPreviewLine;
  text: string;
  fix: LineFix | undefined;
}) {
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
        <p className="mt-0.5 break-words font-mono text-xs text-subtle">
          L{line.line}
          <span className="ml-2">{fix ? fix.original : text}</span>
          {fix && <span className="text-violet-bright"> → {fix.note}</span>}
        </p>
      </div>
    </article>
  );
}

/** The question next to "Use it": a misspelt name, or a card whose set code didn't match. */
function suggestionPrompt(line: DecklistPreviewLine, suggestion: string) {
  const written = (line.name ?? '').toLowerCase();
  const sameCard =
    suggestion.toLowerCase() === written || suggestion.toLowerCase().startsWith(written + ' // ');
  return sameCard ? `Import as ${suggestion} (any printing)?` : `Did you mean ${suggestion}?`;
}

function UnresolvedRow({
  rowRef,
  line,
  text,
  busy,
  locked,
  problem,
  onUse,
  onEdit,
  onSearch,
  onSkip,
}: {
  rowRef: (element: HTMLElement | null) => void;
  line: DecklistPreviewLine;
  text: string;
  /** This line is being checked. */
  busy: boolean;
  /** Another change is being checked; wait for it. */
  locked: boolean;
  problem: FixProblem | null;
  onUse: (name: string) => void;
  onEdit: () => void;
  onSearch: () => void;
  onSkip: () => void;
}) {
  const headingId = useId();
  const suggestion = line.suggestion;
  const action =
    'button min-h-[40px] px-3 text-violet-bright hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50';
  return (
    <article
      ref={rowRef}
      tabIndex={-1}
      aria-labelledby={headingId}
      aria-busy={busy}
      className="rounded-[17px] border border-[rgba(250,204,21,.45)] bg-[rgba(250,204,21,.05)] p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-bright"
    >
      <div className="flex items-center justify-between gap-3 text-sm">
        <h3 id={headingId} className="flex items-center gap-2 font-mono font-normal text-muted">
          <Icon name="alert" className="h-4 w-4 text-[#facc15]" />
          Line {line.line}
        </h3>
        <span className="font-medium text-[#facc15]">{busy ? 'Checking…' : 'Needs attention'}</span>
      </div>
      <p className="mt-3 break-words font-mono text-ink">{text}</p>
      <p className="mt-2 text-sm text-muted">{line.reason}</p>

      {suggestion && (
        <div className="mt-3 flex items-center gap-3">
          <Icon name="sparkle" className="h-4 w-4 shrink-0 text-violet-bright" />
          <p className="min-w-0 flex-1 text-sm">{suggestionPrompt(line, suggestion)}</p>
          <button
            type="button"
            disabled={locked}
            onClick={() => onUse(suggestion)}
            aria-label={`Use it: ${suggestion}, line ${line.line}`}
            className="button button-secondary min-h-[40px] shrink-0 px-4 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon
              name={busy ? 'spinner' : 'check'}
              className={busy ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
            />
            Use it
          </button>
        </div>
      )}

      {problem && <RowProblem problem={problem} />}

      <div className="mt-3 flex flex-wrap gap-x-2 gap-y-1 border-t border-white/10 pt-2">
        <button
          type="button"
          disabled={locked}
          onClick={onEdit}
          aria-label={`Edit line ${line.line}`}
          className={action}
        >
          <Icon name="pencil" className="h-4 w-4" />
          Edit line
        </button>
        <button
          type="button"
          disabled={locked}
          onClick={onSearch}
          aria-label={`Search card for line ${line.line}`}
          className={action}
        >
          <Icon name="search" className="h-4 w-4" />
          Search card
        </button>
        <button
          type="button"
          disabled={locked}
          onClick={onSkip}
          aria-label={`Skip line ${line.line}`}
          className={action}
        >
          <Icon name="skip" className="h-4 w-4" />
          Skip
        </button>
      </div>
    </article>
  );
}

/** Figma 5.5: the row as a one-line editor; "Check line" checks the list again. */
function EditRow({
  rowRef,
  line,
  draft,
  busy,
  problem,
  onDraft,
  onCheck,
  onCancel,
}: {
  rowRef: (element: HTMLElement | null) => void;
  line: DecklistPreviewLine;
  draft: string;
  busy: boolean;
  problem: FixProblem | null;
  onDraft: (draft: string) => void;
  onCheck: () => void;
  onCancel: () => void;
}) {
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <form
      ref={rowRef}
      tabIndex={-1}
      aria-label={`Edit line ${line.line}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        onCheck();
      }}
      className="rounded-[17px] border border-[rgba(124,192,255,.55)] bg-[rgba(90,174,255,.06)] p-4 focus:outline-none"
    >
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 font-mono text-muted">
          <Icon name="pencil" className="h-4 w-4 text-[#7cc0ff]" />
          Line {line.line}
        </span>
        <span className="font-medium text-muted">{busy ? 'Checking…' : 'Editing'}</span>
      </div>
      <input
        ref={inputRef}
        aria-label={`Line ${line.line}`}
        aria-describedby={hintId}
        value={draft}
        onChange={(event) => onDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            onCancel();
          }
        }}
        spellCheck={false}
        autoComplete="off"
        maxLength={300}
        className="field mt-3 w-full rounded-xl px-3 py-3 font-mono text-[15px]"
      />
      <p id={hintId} className="mt-2 text-sm text-muted">
        Fix the line, then check it again. Format: qty name (SET) number
      </p>
      {problem && <RowProblem problem={problem} />}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="button button-primary px-4">
          <Icon
            name={busy ? 'spinner' : 'refresh'}
            className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`}
          />
          Check line
        </button>
        <button type="button" onClick={onCancel} className="button px-4 text-violet-bright">
          Cancel
        </button>
      </div>
    </form>
  );
}

function RowProblem({ problem }: { problem: FixProblem }) {
  const tone = problem.unmatched
    ? 'border-[rgba(250,204,21,.35)] bg-[rgba(250,204,21,.08)] text-[#facc15]'
    : 'border-[rgba(255,107,122,.3)] bg-[rgba(255,107,122,.08)] text-[#ffb3bb]';
  return (
    <p role="alert" className={`mt-3 rounded-xl border px-3 py-2 text-sm ${tone}`}>
      {problem.message}
      {problem.signedOut && (
        <>
          {' '}
          <Link to="/login?next=/import" className="font-semibold underline">
            Sign in again
          </Link>
        </>
      )}
    </p>
  );
}
