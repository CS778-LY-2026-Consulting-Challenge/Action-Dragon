import { useEffect, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../../components/Icons';
import type { DecklistImportResult, DecklistPreviewLine } from '../../types/api';
import { lineText, plural } from './decklistText';
import { ActionBar, Stat, StepHeading } from './ImportParts';

/**
 * Figma 5.11 and 5.14: what was added, and the lines that were left out with
 * the server's reason, ready to fix and import again.
 */
export function ResultStep({
  headingRef,
  result,
  lines,
  text,
  onImportAnother,
  onFix,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  result: DecklistImportResult;
  lines: DecklistPreviewLine[];
  text: string;
  onImportAnother: () => void;
  onFix: (text: string) => void;
}) {
  const skippedLines = new Set(result.skipped.map((s) => s.line));
  const imported = lines.filter((l) => l.oracleId && !l.reason && !skippedLines.has(l.line));
  const specific = imported.filter((l) => l.cardId).length;
  const added = result.addedCount;
  const skipped = result.skipped.length;

  const outcome: { icon: IconName; badge: string; title: string; body: string } =
    added === 0
      ? {
          icon: 'alert',
          badge: 'bg-[rgba(250,204,21,.12)] text-[#facc15]',
          title: 'No cards added',
          body: 'None of the lines could be imported. Fix them below and try again.',
        }
      : skipped === 0
        ? {
            icon: 'checkCircle',
            badge: 'bg-[rgba(34,197,94,.14)] text-emerald-300',
            title: `${plural(added, 'card')} added to your wishlist`,
            body: `${plural(imported.length, 'line')} imported: ${specific} as Specific printing, ${imported.length - specific} as Any printing.`,
          }
        : {
            icon: 'info',
            badge: 'bg-[rgba(90,174,255,.14)] text-[#7cc0ff]',
            title: `${plural(added, 'card')} added · ${plural(skipped, 'line')} skipped`,
            body: `${skipped === 1 ? 'This line wasn’t' : 'These lines weren’t'} imported. Everything else is on your wishlist.`,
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
        <Stat icon="checkCircle" value={imported.length} label="Lines imported" tone="good" />
        <Stat icon="layers" value={added} label="Cards added" />
        <Stat
          icon="alert"
          value={skipped}
          label="Skipped"
          tone={skipped > 0 ? 'warn' : 'neutral'}
        />
      </div>

      {skipped > 0 && (
        <section aria-labelledby="skipped-lines" className="glass-panel mt-5 rounded-[18px] p-4">
          <h2
            id="skipped-lines"
            className="text-[11px] font-bold uppercase tracking-[.12em] text-subtle"
          >
            {skipped === 1 ? 'Skipped line' : 'Skipped lines'}
          </h2>
          <ul className="mt-1 divide-y divide-white/10">
            {result.skipped.map((s) => (
              <SkippedRow
                key={s.line}
                line={s.line}
                text={lineText(text, s.line)}
                reason={s.reason}
                onFix={onFix}
              />
            ))}
          </ul>
          {skipped > 1 && (
            <button
              type="button"
              onClick={() => onFix(result.skipped.map((s) => lineText(text, s.line)).join('\n'))}
              className="button button-secondary mt-3"
            >
              <Icon name="pencil" className="h-4 w-4" />
              Fix all {skipped} and import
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

function SkippedRow({
  line,
  text,
  reason,
  onFix,
}: {
  line: number;
  text: string;
  reason: string;
  onFix: (text: string) => void;
}) {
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
