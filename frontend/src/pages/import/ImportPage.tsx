import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { importDecklist, previewDecklist } from '../../api/import';
import { Icon } from '../../components/Icons';
import type { DecklistImportResult, DecklistPreviewLine } from '../../types/api';
import { DestinationStep } from './DestinationStep';
import { EXAMPLE_DECKLIST, countDecklist, lineRange, plural } from './decklistText';
import { ActionBar, Banner, ImportStepper, StepHeading } from './ImportParts';
import { ResultStep } from './ResultStep';
import { ReviewStep } from './ReviewStep';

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
  const previewAbort = useRef<AbortController | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const firstRender = useRef(true);
  // Set by "Edit line": the line to select once the paste step is back.
  const pendingLine = useRef<number | null>(null);
  const countId = useId();

  const counts = useMemo(() => countDecklist(text), [text]);
  const matched = useMemo(() => lines.filter((l) => l.oracleId && !l.reason), [lines]);
  const matchedCards = matched.reduce((sum, l) => sum + (l.quantity ?? 0), 0);

  // Move focus to the new step's heading, so keyboard and screen reader users start
  // there; after "Edit line", select that line in the box instead.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const line = pendingLine.current;
    pendingLine.current = null;
    const box = textareaRef.current;
    if (stage.step === 'paste' && line !== null && box) {
      const { start, end } = lineRange(box.value, line);
      box.focus();
      box.setSelectionRange(start, end);
      return;
    }
    headingRef.current?.focus();
  }, [stage.step]);

  useEffect(() => () => previewAbort.current?.abort(), []);

  async function preview() {
    previewAbort.current?.abort();
    const controller = new AbortController();
    previewAbort.current = controller;
    setProblem(null);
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

  function editLine(line: number) {
    pendingLine.current = line;
    setStage({ step: 'paste' });
  }

  function startOver(nextText = '') {
    setText(nextText);
    setLines([]);
    setPreviewedText('');
    setProblem(null);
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
          onBack={() => setStage({ step: 'paste' })}
          onContinue={() => setStage({ step: 'destination' })}
          onEditLine={editLine}
        />
      )}

      {stage.step === 'destination' && (
        <DestinationStep
          headingRef={headingRef}
          lines={lines}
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

function describe(error: unknown, fallback: string) {
  if (error instanceof ApiError && error.status === 401) {
    return { message: 'Your session has ended.', signedOut: true };
  }
  if (error instanceof ApiError && error.status === 400) {
    return { message: error.message, signedOut: false };
  }
  return { message: fallback, signedOut: false };
}
