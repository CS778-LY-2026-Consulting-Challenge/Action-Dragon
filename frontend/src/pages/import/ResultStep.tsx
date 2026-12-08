import { useEffect, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../../components/Icons';
import type { DecklistImportResult, DecklistPreviewLine, ImportedRow } from '../../types/api';
import { lineText, plural, printingCode } from './decklistText';
import { ActionBar, PrintingTag, Stat, StepHeading } from './ImportParts';

interface LeftOutLine {
  line: number;
  text: string;
  reason: string;
}

/**
 * Figma 5.11 and 5.14: what the import did. Lines are counted as new to the
 * wishlist, merged into a card that was already on it, or still unresolved;
 * merged cards show how their quantity changed, and unresolved lines (left by
 * the server or skipped on the review step) are ready to fix and import again.
 */
export function ResultStep({
  headingRef,
  result,
  lines,
  text,
  skippedOnReview,
  onImportAnother,
  onFix,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  result: DecklistImportResult;
  /** The last preview, for each line's printing. */
  lines: DecklistPreviewLine[];
  /** The text that was imported. */
  text: string;
  /** Lines skipped on the review step, by line number, with their text. */
  skippedOnReview: Record<number, string>;
  onImportAnother: () => void;
  onFix: (text: string) => void;
}) {
  const merged = result.rows.filter((r) => r.status === 'merged');
  const newLines = countLines(result.rows.filter((r) => r.status === 'new'));
  const mergedLines = countLines(merged);
  const added = result.addedCount;

  const leftOut: LeftOutLine[] = [
    ...result.skipped.map((s) => ({ ...s, text: lineText(text, s.line) })),
    ...Object.entries(skippedOnReview).map(([line, original]) => ({
      line: Number(line),
      text: original,
      reason: 'You skipped this line on the review step.',
    })),
  ].sort((a, b) => a.line - b.line);
  const unresolved = leftOut.length;

  const summary = importedSummary(newLines, mergedLines);
  const leftOutNote =
    unresolved === 0
      ? ''
      : ` ${plural(unresolved, 'line')} ${unresolved === 1 ? 'wasn’t' : 'weren’t'} imported.`;
  const outcome: { icon: IconName; badge: string; title: string; body: string } =
    added === 0
      ? {
          icon: 'alert',
          badge: 'bg-[rgba(250,204,21,.12)] text-[#facc15]',
          title: 'No cards added',
          body: 'None of the lines could be imported. Fix them below and try again.',
        }
      : unresolved === 0
        ? {
            icon: 'checkCircle',
            badge: 'bg-[rgba(34,197,94,.14)] text-emerald-300',
            title: `${plural(added, 'card')} added to your wishlist`,
            body: summary,
          }
        : {
            icon: 'info',
            badge: 'bg-[rgba(90,174,255,.14)] text-[#7cc0ff]',
            title: `${plural(added, 'card')} added · ${plural(unresolved, 'line')} unresolved`,
            body: summary + leftOutNote,
          };

  return (
    <>
      <div className="mt-8 flex flex-col items-center text-center">
        <span
          className={`flex h-[72px] w-[72px] items-center justify-center rounded-full ${outcome.badge}`}
        >
          <Icon name={outcome.icon} className="h-8 w-8" />
        </span>
        <div role="status">
          <StepHeading ref={headingRef} title={outcome.title}>
            {outcome.body}
          </StepHeading>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
        <Stat icon="plus" value={newLines} label="New to wishlist" tone="good" />
        <Stat icon="layers" value={mergedLines} label="Merged into existing" />
        <Stat
          icon="alert"
          value={unresolved}
          label="Unresolved"
          tone={unresolved > 0 ? 'warn' : 'neutral'}
        />
      </div>

      {merged.length > 0 && (
        <section aria-labelledby="merged-rows" className="glass-panel mt-5 rounded-[18px] p-4">
          <h2
            id="merged-rows"
            className="text-[11px] font-bold uppercase tracking-[.12em] text-subtle"
          >
            Merged into your wishlist
          </h2>
          <p className="mt-1 text-sm text-muted">
            {merged.length === 1 ? 'This card was' : 'These cards were'} already on your wishlist,
            so the quantity went up instead of adding a second row.
          </p>
          <ul className="mt-2 divide-y divide-white/10">
            {merged.map((row) => (
              <MergedRow
                key={`${row.oracleId}:${row.cardId ?? 'any'}`}
                row={row}
                line={lines.find((l) => l.line === row.lines[0])}
              />
            ))}
          </ul>
        </section>
      )}

      {unresolved > 0 && (
        <section aria-labelledby="unresolved-lines" className="glass-panel mt-5 rounded-[18px] p-4">
          <h2
            id="unresolved-lines"
            className="text-[11px] font-bold uppercase tracking-[.12em] text-subtle"
          >
            Still unresolved
          </h2>
          <ul className="mt-1 divide-y divide-white/10">
            {leftOut.map((l) => (
              <LeftOutRow key={l.line} {...l} onFix={onFix} />
            ))}
          </ul>
          {unresolved > 1 && (
            <button
              type="button"
              onClick={() => onFix(leftOut.map((l) => l.text).join('\n'))}
              className="button button-secondary mt-3"
            >
              <Icon name="pencil" className="h-4 w-4" />
              Fix all {unresolved} and import
            </button>
          )}
        </section>
      )}

      <ActionBar>
        <button type="button" onClick={onImportAnother} className="button button-secondary">
          Import another
        </button>
        <Link to="/wishlist" className="button button-primary">
          <Icon name="heart" className="h-4 w-4" />
          View wishlist
        </Link>
      </ActionBar>
    </>
  );
}

const countLines = (rows: ImportedRow[]) => rows.reduce((sum, r) => sum + r.lines.length, 0);

function importedSummary(newLines: number, mergedLines: number) {
  const imported = plural(newLines + mergedLines, 'line');
  if (mergedLines === 0) return `${imported} imported, all new to your wishlist.`;
  if (newLines === 0) return `${imported} imported, all merged into cards you already wanted.`;
  return `${imported} imported: ${newLines} new to your wishlist, ${mergedLines} merged into cards you already wanted.`;
}

function MergedRow({ row, line }: { row: ImportedRow; line: DecklistPreviewLine | undefined }) {
  const code = line ? printingCode(line) : null;
  const before = row.quantity - row.added;
  return (
    <li className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-ink">{row.name}</p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="font-mono">
            {row.lines.length === 1 ? 'Line' : 'Lines'} {row.lines.join(', ')}
          </span>
          {code && <span className="font-mono">{code}</span>}
          <PrintingTag specific={row.cardId !== null} />
        </p>
      </div>
      <p className="shrink-0 font-mono text-sm">
        <span aria-hidden="true">
          <span className="text-muted">{before}</span>
          {' → '}
          <span className="font-semibold text-ink">{row.quantity}</span>
        </span>
        <span className="sr-only">
          {before} wanted before, {row.quantity} now
        </span>
      </p>
    </li>
  );
}

function LeftOutRow({
  line,
  text,
  reason,
  onFix,
}: LeftOutLine & { onFix: (text: string) => void }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Clipboard access can be refused; the line is still on screen to copy by hand.
    }
  }

  return (
    <li className="py-3">
      <p className="font-mono text-xs text-subtle">Line {line}</p>
      <p className="mt-1 break-words font-mono text-ink">{text}</p>
      <p className="mt-1 text-sm text-muted">{reason}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onFix(text)}
          aria-label={`Fix and import line ${line}`}
          className="button button-secondary min-h-[40px] px-3"
        >
          <Icon name="pencil" className="h-4 w-4" />
          Fix and import
        </button>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={copied ? `Copied line ${line}` : `Copy line ${line}`}
          className="button min-h-[40px] px-3 text-violet-bright hover:bg-white/5"
        >
          <Icon name={copied ? 'check' : 'copy'} className="h-4 w-4" />
          {copied ? 'Copied' : 'Copy line'}
        </button>
      </div>
    </li>
  );
}
