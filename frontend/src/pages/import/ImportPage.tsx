import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { importDecklist, previewDecklist } from '../../api/import';
import { Icon } from '../../components/Icons';
import type { DecklistImportResult, DecklistPreviewLine } from '../../types/api';
import { DestinationStep } from './DestinationStep';
import {
  EXAMPLE_DECKLIST,
  countDecklist,
  lineText,
  plural,
  replaceLine,
  rewriteLine,
} from './decklistText';
import { ActionBar, Banner, ImportStepper, StepHeading } from './ImportParts';
import { ResultStep } from './ResultStep';
import {
  ReviewStep,
  type FixProblem,
  type LineChange,
  type LineFix,
  type LineOutcome,
} from './ReviewStep';

/** Same limit as the server (ImportDecklistDto). */
const MAX_LENGTH = 20000;

type Stage =
  | { step: 'paste' }
  | { step: 'checking' }
  | { step: 'review' }
  | { step: 'destination' }
  | { step: 'importing' }
  | { step: 'result'; result: DecklistImportResult }
  | { step: 'failed'; message: string; signedOut: boolean };

const stepIndex: Record<Stage['step'], number> = {
  paste: 0,
  checking: 0,
  review: 1,
  destination: 2,
  importing: 2,
  result: 3,
  failed: 3,
};

/**
 * Decklist import (Figma 05): paste a list, review how each line matched,
 * choose where it goes (the wishlist for now), then see what was imported.
 * The preview saves nothing; the import sends exactly the text that was
 * previewed, so it matches every line the same way.
 */
export function ImportPage() {
  const [stage, setStage] = useState<Stage>({ step: 'paste' });
  const [text, setText] = useState('');
  const [previewedText, setPreviewedText] = useState('');
  const [lines, setLines] = useState<DecklistPreviewLine[]>([]);
  const [problem, setProblem] = useState<{ message: string; signedOut: boolean } | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  // Changes made on the review step, by line number (see ReviewStep).
  const [fixes, setFixes] = useState<Record<number, LineFix>>({});
  const [skippedLines, setSkippedLines] = useState<Record<number, string>>({});
  const [busyLine, setBusyLine] = useState<number | null>(null);
  const [fixProblem, setFixProblem] = useState<FixProblem | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const previewAbort = useRef<AbortController | null>(null);
  const fixAbort = useRef<AbortController | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const shownStep = useRef(stage.step);
  const countId = useId();

  const counts = useMemo(() => countDecklist(text), [text]);
  const matched = useMemo(() => lines.filter((l) => l.oracleId && !l.reason), [lines]);
  const matchedCards = matched.reduce((sum, l) => sum + (l.quantity ?? 0), 0);

  // Move focus to the new step's heading, so keyboard and screen reader users start there.
  // Compared with the last step rather than a "first render" flag, which StrictMode's
  // second effect run would clear, focusing the heading on page load.
  useEffect(() => {
    if (shownStep.current === stage.step) return;
    shownStep.current = stage.step;
    headingRef.current?.focus();
  }, [stage.step]);

  useEffect(
    () => () => {
      previewAbort.current?.abort();
      fixAbort.current?.abort();
    },
    [],
  );

  /** Forgets the review step's changes; a new preview may number the lines differently. */
  function resetReview() {
    fixAbort.current?.abort();
    setFixes({});
    setSkippedLines({});
    setBusyLine(null);
    setFixProblem(null);
    setAnnouncement('');
  }

  async function preview() {
    previewAbort.current?.abort();
    const controller = new AbortController();
    previewAbort.current = controller;
    setProblem(null);
    resetReview();
    setStage({ step: 'checking' });
    try {
      const result = await previewDecklist(text, controller.signal);
      setLines(result.lines);
      setPreviewedText(text);
      setStage({ step: 'review' });
    } catch (error) {
      if (controller.signal.aborted) return;
      setProblem(describe(error, 'We couldn’t check your decklist. Try again.'));
      setStage({ step: 'paste' });
    }
  }

  function cancelPreview() {
    previewAbort.current?.abort();
    setStage({ step: 'paste' });
  }

  async function runImport() {
    setStage({ step: 'importing' });
    try {
      const result = await importDecklist(previewedText);
      setStage({ step: 'result', result });
    } catch (error) {
      setStage({ step: 'failed', ...describe(error, 'Something went wrong on our side.') });
    }
  }

  /**
   * Fixes, skips or restores one line on the review step: rewrites that line of
   * the previewed text and previews the whole list again, so the server stays
   * the only judge of a match and the import sends exactly what was reviewed.
   * Line numbers never change, because a line is replaced, never removed.
   */
  async function changeLine(line: number, change: LineChange): Promise<LineOutcome> {
    const current = lineText(previewedText, line);
    const quantity = lines.find((l) => l.line === line)?.quantity ?? null;
    const replacement =
      change.kind === 'use' || change.kind === 'pick'
        ? rewriteLine(current, quantity, change.name)
        : change.kind === 'edit'
          ? change.text.trim()
          : change.kind === 'undo'
            ? (skippedLines[line] ?? '')
            : '';
    const nextText = replaceLine(previewedText, line, replacement);

    fixAbort.current?.abort();
    const controller = new AbortController();
    fixAbort.current = controller;
    setBusyLine(line);
    setFixProblem(null);
    try {
      const result = await previewDecklist(nextText, controller.signal);
      const after = result.lines.find((l) => l.line === line);

      // A fix that doesn't make the line match changes nothing: the line keeps its
      // text and its suggestion, and the row says why.
      if (after?.reason && change.kind !== 'undo') {
        setFixProblem({ line, message: after.reason, signedOut: false, unmatched: true });
        return 'unresolved';
      }

      setLines(result.lines);
      setPreviewedText(nextText);
      setText(nextText);

      if (change.kind === 'undo') {
        setSkippedLines((all) => withoutLine(all, line));
        setAnnouncement(
          `Line ${line} restored.${after?.reason ? ' It still needs attention.' : ''}`,
        );
        return !after ? 'removed' : after.reason ? 'unresolved' : 'matched';
      }
      if (!after) {
        // Skipped, or edited into a blank line or a comment: keep the old text for Undo.
        setSkippedLines((all) => ({ ...all, [line]: current }));
        setAnnouncement(`Line ${line} skipped. It won’t be imported.`);
        return 'removed';
      }

      const note =
        change.kind === 'use'
          ? `fixed to ${change.name}`
          : change.kind === 'pick'
            ? `picked ${change.name}`
            : `edited to ${replacement}`;
      // A line fixed twice still shows what was first pasted.
      setFixes((all) => ({ ...all, [line]: { original: all[line]?.original ?? current, note } }));
      setAnnouncement(`Line ${line} now matches ${after.name}.`);
      return 'matched';
    } catch (error) {
      if (controller.signal.aborted) return 'failed';
      setFixProblem({ line, ...describe(error, `We couldn’t check line ${line}. Try again.`) });
      return 'failed';
    } finally {
      if (fixAbort.current === controller) {
        fixAbort.current = null;
        setBusyLine(null);
      }
    }
  }

  function startOver(nextText = '') {
    setText(nextText);
    setLines([]);
    setPreviewedText('');
    setProblem(null);
    resetReview();
    setStage({ step: 'paste' });
  }

  return (
    <section className="max-w-[760px]">
      <ImportStepper current={stepIndex[stage.step]} />

      {stage.step === 'paste' && (
        <>
          <StepHeading ref={headingRef} title="Paste your decklist">
            We’ll match each line to a card. Nothing is saved until you confirm.
          </StepHeading>

          {problem && (
            <div className="mt-5">
              <Banner tone="error">
                {problem.message}
                {problem.signedOut && (
                  <>
                    {' '}
                    <Link
                      to="/login?next=/import"
                      className="font-semibold text-violet-bright underline"
                    >
                      Sign in again
                    </Link>
                  </>
                )}
              </Banner>
            </div>
          )}

          {(showHelp || text.trim() === '') && <FormatHelp />}

          <div className="relative mt-5">
            <textarea
              ref={textareaRef}
              aria-label="Decklist"
              aria-describedby={countId}
              value={text}
              maxLength={MAX_LENGTH}
              onChange={(event) => {
                setText(event.target.value);
                setProblem(null);
              }}
              spellCheck={false}
              autoComplete="off"
              placeholder={'4 Lightning Bolt\n2 Counterspell\n1 Sol Ring (CMM) 464'}
              className="field block min-h-[232px] w-full resize-y rounded-[18px] px-4 pb-10 pt-4 font-mono text-[15px] leading-relaxed"
            />
            <p
              id={countId}
              aria-live="polite"
              className="pointer-events-none absolute bottom-3 left-4 text-xs text-muted"
            >
              {counts.lines === 0
                ? 'One card per line'
                : `${plural(counts.lines, 'line')} · ${plural(counts.cards, 'card')}`}
            </p>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {text.trim() === '' ? (
              <button
                type="button"
                onClick={() => setText(EXAMPLE_DECKLIST)}
                className="button px-3 text-violet-bright hover:bg-white/5"
              >
                <Icon name="clipboard" className="h-4 w-4" />
                Paste an example list
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setText('');
                    setProblem(null);
                    textareaRef.current?.focus();
                  }}
                  className="button px-3 text-violet-bright hover:bg-white/5"
                >
                  <Icon name="close" className="h-4 w-4" />
                  Clear
                </button>
                <button
                  type="button"
                  aria-expanded={showHelp}
                  onClick={() => setShowHelp((open) => !open)}
                  className="button px-3 text-violet-bright hover:bg-white/5"
                >
                  <Icon name="info" className="h-4 w-4" />
                  Format help
                </button>
              </>
            )}
          </div>

          <ActionBar>
            <button
              type="button"
              onClick={() => void preview()}
              disabled={counts.lines === 0}
              className="button button-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon name="arrowRight" className="h-4 w-4" />
              {counts.lines === 0 ? 'Preview' : `Preview ${plural(counts.lines, 'line')}`}
            </button>
          </ActionBar>
        </>
      )}

      {stage.step === 'checking' && (
        <>
          <StepHeading ref={headingRef} title={`Checking ${plural(counts.lines, 'line')}…`}>
            Matching names, set codes and collector numbers.
          </StepHeading>
          <div
            role="progressbar"
            aria-label="Checking your decklist"
            className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/10"
          >
            <div className="h-full w-1/3 animate-pulse rounded-full bg-violet" />
          </div>
          <ul aria-busy="true" aria-label="Checking lines" className="mt-5 grid gap-3">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="glass-panel flex gap-3 rounded-[17px] p-3">
                <div className="skeleton h-[60px] w-[43px] rounded-md" />
                <div className="flex-1 space-y-2 py-1">
                  <div className="skeleton h-4 w-1/2 rounded" />
                  <div className="skeleton h-3 w-2/3 rounded" />
                  <div className="skeleton h-3 w-1/3 rounded" />
                </div>
              </li>
            ))}
          </ul>
          <ActionBar>
            <button type="button" onClick={cancelPreview} className="button button-secondary">
              Cancel
            </button>
          </ActionBar>
        </>
      )}

      {stage.step === 'review' && (
        <ReviewStep
          headingRef={headingRef}
          lines={lines}
          text={previewedText}
          fixes={fixes}
          skipped={skippedLines}
          busyLine={busyLine}
          problem={fixProblem}
          announcement={announcement}
          onBack={() => {
            fixAbort.current?.abort();
            setStage({ step: 'paste' });
          }}
          onContinue={() => setStage({ step: 'destination' })}
          onChange={changeLine}
        />
      )}

      {stage.step === 'destination' && (
        <DestinationStep
          headingRef={headingRef}
          lines={lines}
          skipped={Object.keys(skippedLines).length}
          onBack={() => setStage({ step: 'review' })}
          onImport={() => void runImport()}
        />
      )}

      {stage.step === 'importing' && (
        <>
          <StepHeading ref={headingRef} title={`Importing ${plural(matchedCards, 'card')}…`}>
            Saving {plural(matched.length, 'line')} to your wishlist.
          </StepHeading>
          <div
            role="progressbar"
            aria-label="Importing"
            className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/10"
          >
            <div className="h-full w-1/2 animate-pulse rounded-full bg-violet" />
          </div>
          <p role="status" className="mt-6 flex items-center gap-2 text-muted">
            <Icon name="spinner" className="h-4 w-4 animate-spin" />
            This takes a moment for long lists.
          </p>
        </>
      )}

      {stage.step === 'result' && (
        <ResultStep
          headingRef={headingRef}
          result={stage.result}
          lines={lines}
          text={previewedText}
          skippedOnReview={skippedLines}
          onImportAnother={() => startOver()}
          onFix={(fixText) => startOver(fixText)}
        />
      )}

      {stage.step === 'failed' && (
        <>
          <div className="mt-8 flex flex-col items-center text-center">
            <span className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[rgba(255,107,122,.12)] text-danger">
              <Icon name="alert" className="h-8 w-8" />
            </span>
            <StepHeading ref={headingRef} title="Import failed">
              Nothing was saved. Your decklist is still here, so you can try again.
            </StepHeading>
          </div>
          <div className="mt-6">
            <Banner tone="error">
              {stage.message}
              {stage.signedOut && (
                <>
                  {' '}
                  <Link
                    to="/login?next=/import"
                    className="font-semibold text-violet-bright underline"
                  >
                    Sign in again
                  </Link>
                </>
              )}
            </Banner>
          </div>
          <ActionBar>
            <button
              type="button"
              onClick={() => setStage({ step: 'destination' })}
              className="button button-secondary"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => void runImport()}
              className="button button-primary"
            >
              <Icon name="refresh" className="h-4 w-4" />
              Try again
            </button>
          </ActionBar>
        </>
      )}
    </section>
  );
}

function FormatHelp() {
  return (
    <div className="glass-panel mt-5 rounded-[18px] p-4">
      <p className="text-[11px] font-bold uppercase tracking-[.12em] text-subtle">
        One card per line
      </p>
      <p className="mt-2 font-mono text-[15px] text-ink">4 Lightning Bolt (2X2) 117</p>
      <p className="mt-1.5 font-mono text-xs text-muted">
        quantity · card name · (SET code) collector number
      </p>
      <p className="mt-2 text-sm text-muted">
        Set and number are optional: “2 Counterspell” works too. Exports from Arena, MTGO and
        Moxfield paste as they are; Sideboard and other headings are kept.
      </p>
    </div>
  );
}

function withoutLine<T>(record: Record<number, T>, line: number) {
  const next = { ...record };
  delete next[line];
  return next;
}

function describe(error: unknown, fallback: string) {
  if (error instanceof ApiError && error.status === 401) {
    return { message: 'Your session has ended.', signedOut: true };
  }
  if (error instanceof ApiError && error.status === 400) {
    return { message: error.message, signedOut: false };
  }
  return { message: fallback, signedOut: false };
}
