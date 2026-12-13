import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CardThumb } from '../../components/CardThumb';
import { Icon, type IconName } from '../../components/Icons';
import { ManaCost } from '../../components/ManaCost';
import type { CardGroup } from './cardGroups';
import { addRecent, readRecent, saveRecent } from './recentSearches';
import { useCardResults } from './useCardResults';
import { MIN_CHARS, useCardSuggestions } from './useCardSuggestions';

/** Card details (printings, add to wishlist) lives on its own page. */
const cardPath = (oracleId: string) => '/cards/' + oracleId;

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const query = (params.get('q') ?? '').trim();
  const [text, setText] = useState(query);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState(readRecent);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const navigate = useNavigate();

  const term = text.trim();
  const listOpen = open && focused && term.length >= MIN_CHARS;
  const suggestions = useCardSuggestions(term, listOpen);
  const results = useCardResults(query.length >= MIN_CHARS ? query : '');
  // The last option is "See all results".
  const optionCount = suggestions.items.length + 1;
  const activeIndex = listOpen && active < optionCount ? active : -1;

  // Back/forward and recent chips change ?q=; keep the field in step.
  useEffect(() => setText(query), [query]);

  function remember(value: string) {
    const next = addRecent(recent, value);
    setRecent(next);
    saveRecent(next);
  }

  function runSearch(value: string) {
    const next = value.trim();
    if (next.length < MIN_CHARS) return;
    setText(next);
    setOpen(false);
    setActive(-1);
    remember(next);
    setParams({ q: next });
  }

  function openCard(card: CardGroup) {
    remember(card.name);
    setOpen(false);
    navigate(cardPath(card.oracleId), { state: { query: term } });
  }

  function clearSearch() {
    setText('');
    setOpen(false);
    setActive(-1);
    setParams({});
    inputRef.current?.focus();
  }

  function clearRecent() {
    setRecent([]);
    saveRecent([]);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!listOpen) {
      if (event.key === 'ArrowDown' && term.length >= MIN_CHARS) {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((activeIndex + 1) % optionCount);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(activeIndex <= 0 ? optionCount - 1 : activeIndex - 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    } else if (
      event.key === 'Enter' &&
      activeIndex >= 0 &&
      activeIndex < suggestions.items.length
    ) {
      event.preventDefault();
      openCard(suggestions.items[activeIndex]);
    }
    // Enter on "See all results" or with nothing highlighted submits the form.
  }

  const showingResults = query.length >= MIN_CHARS;
  const summary =
    showingResults && results.status === 'ready' && results.groups.length > 0 ? (
      <p role="status" className="text-sm text-muted">
        <strong className="font-semibold text-ink">
          {results.groups.length}
          {results.hasMore ? '+' : ''} {plural(results.groups.length, 'card', results.hasMore)}
        </strong>{' '}
        · one result per card
      </p>
    ) : null;

  return (
    <section className="max-w-[1080px]">
      <h1>Card Search</h1>
      <p className="-mt-1 text-muted">
        Find any card by name. Choose the exact printing on the card page.
      </p>

      <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center md:gap-4">
        <form
          role="search"
          className="relative w-full md:max-w-[640px]"
          onSubmit={(event) => {
            event.preventDefault();
            if (activeIndex === suggestions.items.length || activeIndex < 0) runSearch(text);
          }}
        >
          <label htmlFor="card-search" className="sr-only">
            Search cards by name
          </label>
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-subtle">
            <Icon name="search" />
          </span>
          <input
            id="card-search"
            ref={inputRef}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={listOpen}
            aria-controls={listId}
            aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
            aria-describedby={`${listId}-hint`}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={100}
            placeholder="Search cards by name"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={onKeyDown}
            className="field h-[52px] w-full rounded-[17px] pl-12 pr-12 text-base outline-none"
          />
          {text && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={clearSearch}
              className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-subtle hover:bg-white/10 hover:text-white"
            >
              <Icon name="close" className="h-4 w-4" />
            </button>
          )}

          {listOpen && (
            <div className="absolute inset-x-0 top-full z-20 mt-2 rounded-2xl border border-line-strong bg-[linear-gradient(145deg,rgba(42,44,55,.94),rgba(21,23,30,.96))] p-2 shadow-[inset_0_1px_rgba(255,255,255,.14),0_30px_70px_rgba(0,0,0,.48)] backdrop-blur-[35px]">
              {suggestions.items.length === 0 && (
                <p className="px-3 py-2 text-sm text-muted">
                  {suggestions.status === 'error'
                    ? 'Suggestions are unavailable. Press Enter to search.'
                    : suggestions.status === 'ready'
                      ? 'No card names match yet.'
                      : 'Finding cards…'}
                </p>
              )}
              <ul id={listId} role="listbox" aria-label="Card suggestions">
                {suggestions.items.map((card, i) => (
                  <li
                    key={card.oracleId}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === activeIndex}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => openCard(card)}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-2 py-2 transition ${i === activeIndex ? activeOption : 'border-transparent'}`}
                  >
                    <CardThumb
                      key={card.imageUrl}
                      url={card.imageUrl}
                      name={card.name}
                      className="h-11 w-8 shrink-0"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">
                        <Highlight text={card.name} term={term} />
                      </span>
                      {card.typeLine && (
                        <span className="block truncate text-sm text-muted">{card.typeLine}</span>
                      )}
                    </span>
                    <Icon name="arrowRight" className="h-4 w-4 shrink-0 text-subtle" />
                  </li>
                ))}
                <li
                  id={`${listId}-${suggestions.items.length}`}
                  role="option"
                  aria-selected={activeIndex === suggestions.items.length}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(suggestions.items.length)}
                  onClick={() => runSearch(text)}
                  className={`mt-1 flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm font-medium text-violet-bright transition ${activeIndex === suggestions.items.length ? activeOption : 'border-transparent'}`}
                >
                  <Icon name="search" className="h-4 w-4" />
                  See all results for “{term}”
                </li>
              </ul>
            </div>
          )}
        </form>
        {summary}
      </div>

      <p
        id={`${listId}-hint`}
        className={`mt-3 flex items-center gap-2 text-sm text-muted ${focused && term.length > 0 && term.length < MIN_CHARS ? '' : 'sr-only'}`}
      >
        <Icon name="info" className="h-4 w-4" />
        Type at least {MIN_CHARS} letters to see suggestions.
      </p>

      {showingResults ? (
        <SearchResults query={query} results={results} onClear={clearSearch} />
      ) : (
        <Landing recent={recent} onPick={runSearch} onClearRecent={clearRecent} />
      )}
    </section>
  );
}

function plural(count: number, word: string, more = false) {
  return count === 1 && !more ? word : word + 's';
}

/** Bolds the part of the name that matches what was typed. */
function Highlight({ text, term }: { text: string; term: string }) {
  const start = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  if (start < 0) return <>{text}</>;
  const end = start + term.length;
  return (
    <>
      {text.slice(0, start)}
      <strong className="font-semibold">{text.slice(start, end)}</strong>
      {text.slice(end)}
    </>
  );
}

function Landing({
  recent,
  onPick,
  onClearRecent,
}: {
  recent: string[];
  onPick: (term: string) => void;
  onClearRecent: () => void;
}) {
  return (
    <div className="mt-6 grid max-w-[640px] gap-6">
      {recent.length > 0 && (
        <section aria-labelledby="recent-searches">
          <div className="flex items-center gap-4">
            <h2 id="recent-searches" className="font-display text-lg font-bold">
              Recent searches
            </h2>
            <button
              type="button"
              onClick={onClearRecent}
              className="text-sm font-medium text-violet-bright underline-offset-2 hover:underline"
            >
              Clear
            </button>
          </div>
          <ul className="mt-3 flex flex-wrap gap-2">
            {recent.map((term) => (
              <li key={term}>
                <button
                  type="button"
                  onClick={() => onPick(term)}
                  className="flex items-center gap-1.5 rounded-full border border-line bg-white/5 px-3 py-1.5 text-sm text-ink transition hover:border-line-strong hover:bg-white/10"
                >
                  <Icon name="history" className="h-4 w-4 text-subtle" />
                  {term}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <aside className="glass-panel flex gap-3 rounded-2xl p-4">
        <Icon name="layers" className="mt-0.5 h-5 w-5 shrink-0 text-violet-bright" />
        <div>
          <p className="font-display font-bold">One result per card</p>
          <p className="mt-1 text-sm text-muted">
            Reprints are grouped. Pick the exact set and collector number on the card page.
          </p>
        </div>
      </aside>
    </div>
  );
}

function SearchResults({
  query,
  results,
  onClear,
}: {
  query: string;
  results: ReturnType<typeof useCardResults>;
  onClear: () => void;
}) {
  if (results.status === 'loading' || results.status === 'idle') {
    return (
      <div className="mt-6">
        <p role="status" className="flex items-center gap-2 text-sm text-muted">
          <Icon name="spinner" className="h-4 w-4 animate-spin" />
          Searching…
        </p>
        <ul
          aria-busy="true"
          aria-label="Loading results"
          className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2"
        >
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="glass-panel flex gap-4 rounded-[17px] p-3">
              <div className="skeleton h-[78px] w-14 rounded-md" />
              <div className="flex-1 space-y-2 py-1">
                <div className="skeleton h-4 w-1/2 rounded" />
                <div className="skeleton h-3 w-1/3 rounded" />
                <div className="skeleton h-3 w-1/4 rounded" />
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (results.status === 'error') {
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    return (
      <StatusMessage
        icon="alert"
        tone="error"
        title={offline ? 'You’re offline' : 'Search isn’t working right now'}
        body={
          offline
            ? 'Card search needs a connection. Reconnect and try again.'
            : 'We couldn’t reach the card catalogue. Check your connection and try again.'
        }
        action={
          <button type="button" onClick={results.retry} className={secondaryButton}>
            <Icon name="refresh" className="h-4 w-4" />
            Try again
          </button>
        }
      />
    );
  }

  if (results.groups.length === 0) {
    const shorter = query.length > 5 ? `, e.g. “${query.slice(0, 5)}”` : '';
    return (
      <StatusMessage
        icon="search"
        title={`No cards match “${query}”`}
        body={`Check the spelling or try fewer letters${shorter}.`}
        action={
          <button type="button" onClick={onClear} className={secondaryButton}>
            <Icon name="close" className="h-4 w-4" />
            Clear search
          </button>
        }
      />
    );
  }

  return (
    <div className="mt-6">
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {results.groups.map((card) => (
          <li key={card.oracleId}>
            <ResultRow card={card} query={query} />
          </li>
        ))}
      </ul>
      {results.hasMore && (
        <div className="mt-6 flex flex-col items-start gap-2">
          <button
            type="button"
            onClick={results.loadMore}
            disabled={results.loadingMore}
            className={secondaryButton}
          >
            {results.loadingMore && <Icon name="spinner" className="h-4 w-4 animate-spin" />}
            {results.loadingMore ? 'Loading…' : 'Load more cards'}
          </button>
          {results.loadMoreFailed && (
            <p role="alert" className="text-sm text-danger">
              Couldn’t load more cards. Try again.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ResultRow({ card, query }: { card: CardGroup; query: string }) {
  return (
    <Link
      to={cardPath(card.oracleId)}
      state={{ query }}
      className="group flex h-full items-center gap-4 rounded-[17px] border border-line bg-[linear-gradient(145deg,rgba(255,255,255,.065),rgba(255,255,255,.018))] p-3 shadow-[inset_0_1px_rgba(255,255,255,.09),0_10px_26px_rgba(0,0,0,.13)] transition duration-300 hover:-translate-y-1 hover:border-[rgba(169,155,255,.35)] hover:shadow-[inset_0_1px_rgba(255,255,255,.12),0_22px_44px_rgba(0,0,0,.29)]"
    >
      <CardThumb
        key={card.imageUrl}
        url={card.imageUrl}
        name={card.name}
        className="h-[78px] w-14 shrink-0"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-lg font-bold text-ink">{card.name}</p>
        {(card.typeLine || card.manaCost) && (
          <p className="mt-0.5 flex min-w-0 items-center gap-2 text-sm text-muted">
            {card.typeLine && <span className="truncate">{card.typeLine}</span>}
            <ManaCost cost={card.manaCost} />
          </p>
        )}
        <p className="mt-1 flex items-center gap-1.5 font-mono text-xs text-subtle">
          <Icon name="layers" className="h-3.5 w-3.5" />
          {card.printings}
          {card.partial ? '+' : ''} {plural(card.printings, 'printing', card.partial)}
        </p>
      </div>
      <Icon
        name="chevronRight"
        className="h-5 w-5 shrink-0 text-subtle transition group-hover:translate-x-0.5 group-hover:text-violet-bright"
      />
    </Link>
  );
}

const secondaryButton = 'button button-secondary';
// The border is what shows keyboard users which suggestion Enter opens, so it needs 3:1.
const activeOption =
  'border-[rgba(174,159,255,.6)] bg-[linear-gradient(100deg,rgba(154,137,255,.16),rgba(255,255,255,.025))]';

function StatusMessage({
  icon,
  tone = 'neutral',
  title,
  body,
  action,
}: {
  icon: IconName;
  tone?: 'neutral' | 'error';
  title: string;
  body: string;
  action: ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="mt-8 flex min-h-[330px] max-w-[640px] flex-col items-center justify-center rounded-[18px] border border-dashed border-line-strong px-6 text-center"
    >
      <span
        className={`flex h-[52px] w-[52px] items-center justify-center rounded-[17px] ${tone === 'error' ? 'bg-[rgba(255,112,91,.1)] text-[#ff9a83]' : 'bg-[rgba(139,120,255,.12)] text-[#a89aff]'}`}
      >
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <h2 className="mt-4 font-display text-xl font-bold text-ink">{title}</h2>
      <p className="mt-2 max-w-sm text-muted">{body}</p>
      <div className="mt-5">{action}</div>
    </div>
  );
}
