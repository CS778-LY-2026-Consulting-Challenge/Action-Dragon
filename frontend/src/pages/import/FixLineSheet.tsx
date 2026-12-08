import { useEffect, useId, useRef, useState } from 'react';
import { CardThumb } from '../../components/CardThumb';
import { Icon } from '../../components/Icons';
import type { DecklistPreviewLine } from '../../types/api';
import { MIN_CHARS, useCardSuggestions } from '../search/useCardSuggestions';

/**
 * Figma 5.6: "Search card" for an unresolved line. The same card search as the
 * search screen (GET /api/cards/search), prefilled with the name as written.
 * Picking a card rewrites the line as "quantity name", so it imports as any
 * printing of that card.
 */
export function FixLineSheet({
  line,
  text,
  busy,
  problem,
  onUse,
  onClose,
}: {
  line: DecklistPreviewLine;
  /** The line as it is in the decklist. */
  text: string;
  busy: boolean;
  /** Why the last attempt to use a card failed, if it did. */
  problem: string | null;
  onUse: (name: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [term, setTerm] = useState(line.name ?? '');
  const [selected, setSelected] = useState<string | null>(null);
  const query = term.trim();
  const results = useCardSuggestions(query, true);

  // Open as a modal on mount. Unmounting removes the dialog from the page, which
  // also ends the modal, so there is no close() here to fire a second onClose.
  // showModal() focuses the first button, so the search box takes focus after it,
  // with the name selected so typing replaces it.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  // The first result is picked until another one is chosen.
  const chosen =
    results.items.find((card) => card.oracleId === selected) ?? results.items[0] ?? null;
  const quantity = line.quantity ?? 1;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-0 mt-auto w-full max-w-none rounded-t-[28px] border border-line-strong bg-[linear-gradient(160deg,rgba(40,42,54,.97),rgba(20,21,28,.98))] p-0 text-ink shadow-[0_30px_80px_rgba(0,0,0,.55)] backdrop:bg-black/60 backdrop:backdrop-blur-sm sm:m-auto sm:max-w-[520px] sm:rounded-[28px]"
    >
      <form
        className="max-h-[85vh] overflow-y-auto p-5 sm:p-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (chosen && !busy) onUse(chosen.name);
        }}
      >
        <div
          className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25 sm:hidden"
          aria-hidden="true"
        />
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-xl font-bold">
              Find the card for line {line.line}
            </h2>
            <p className="truncate font-mono text-sm text-muted">{text}</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-muted hover:bg-white/10 hover:text-white"
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        <div className="relative mt-4">
          <Icon
            name="search"
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            aria-label="Card name"
            value={term}
            ref={inputRef}
            onChange={(event) => setTerm(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            className="field w-full rounded-full py-3 pl-12 pr-4"
          />
        </div>

        <fieldset className="mt-3" aria-busy={results.status === 'loading'}>
          <legend className="sr-only">Cards</legend>
          {results.items.length > 0 ? (
            <div className="grid gap-2">
              {results.items.map((card) => {
                const checked = chosen?.oracleId === card.oracleId;
                return (
                  <label
                    key={card.oracleId}
                    className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition ${checked ? 'border-violet bg-[rgba(141,122,255,.14)] shadow-[0_0_0_1px_var(--violet)]' : 'border-line bg-white/[.04] hover:border-line-strong'}`}
                  >
                    <CardThumb
                      key={card.imageUrl}
                      url={card.imageUrl}
                      name={card.name}
                      className="h-[60px] w-[43px] shrink-0"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-display font-bold">{card.name}</span>
                      {card.typeLine && (
                        <span className="block truncate text-sm text-muted">{card.typeLine}</span>
                      )}
                    </span>
                    <input
                      type="radio"
                      name={`fix-line-${line.line}`}
                      checked={checked}
                      onChange={() => setSelected(card.oracleId)}
                      className="h-5 w-5 shrink-0 accent-[#8d7aff]"
                    />
                  </label>
                );
              })}
            </div>
          ) : (
            <p role="status" className="px-1 py-3 text-sm text-muted">
              {query.length < MIN_CHARS
                ? `Type at least ${MIN_CHARS} letters of the card name.`
                : results.status === 'error'
                  ? 'Card search isn’t available right now. Try again.'
                  : results.status === 'ready'
                    ? `No cards match “${query}”. Check the spelling.`
                    : 'Searching…'}
            </p>
          )}
        </fieldset>

        <p className="mt-3 text-sm text-subtle">
          The line keeps its quantity ({quantity}). Without a set code it imports as Any printing.
        </p>

        {problem && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-[rgba(255,107,122,.3)] bg-[rgba(255,107,122,.08)] px-3 py-2 text-sm text-[#ffb3bb]"
          >
            {problem}
          </p>
        )}

        <div className="mt-5 grid gap-2">
          <button type="submit" className="button button-primary" disabled={!chosen || busy}>
            <Icon
              name={busy ? 'spinner' : 'check'}
              className={busy ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
            />
            {chosen ? `Use ${chosen.name}` : 'Use card'}
          </button>
          <button type="button" className="button text-violet-bright" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}
