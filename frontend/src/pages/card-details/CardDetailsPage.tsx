import { useCallback, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { CardThumb } from '../../components/CardThumb';
import { Icon, type IconName } from '../../components/Icons';
import { ManaCost } from '../../components/ManaCost';
import { Toast } from '../../components/Toast';
import type { CardPrinting, CollectionItem } from '../../types/api';
import { finishLabel } from '../collection/ItemFields';
import { AddToCollectionDialog } from './AddToCollectionDialog';
import { AddToWishlistDialog, type SavedWishlistItem } from './AddToWishlistDialog';
import {
  capitalise,
  finishName,
  printingLabel,
  printingShort,
  releaseDate,
  setLabel,
  usd,
} from './printings';
import { useCardPrintings } from './useCardPrintings';

/** Printings shown before "Show all". */
const FIRST_PRINTINGS = 6;

export function CardDetailsPage() {
  const { oracleId = '' } = useParams();
  // A new card starts with fresh state (selection, "Show all", dialogs).
  return <CardDetails key={oracleId} oracleId={oracleId} />;
}

function CardDetails({ oracleId }: { oracleId: string }) {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  // The search page passes its query so Back returns to the same results.
  const query = (location.state as { query?: string } | null)?.query?.trim() || '';
  const backTo = query ? '/search?q=' + encodeURIComponent(query) : '/search';
  const card = useCardPrintings(oracleId);

  // Kept in state for an instant update, and in ?printing= so reload and Back keep it.
  const [selectedId, setSelectedId] = useState(() => params.get('printing'));
  const [showAll, setShowAll] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [saved, setSaved] = useState<SavedWishlistItem | null>(null);
  const closeToast = useCallback(() => setSaved(null), []);
  const closeWishlist = useCallback(() => setWishlistOpen(false), []);
  const [collectionOpen, setCollectionOpen] = useState(false);
  const [added, setAdded] = useState<CollectionItem | null>(null);
  const closeAdded = useCallback(() => setAdded(null), []);
  const closeCollection = useCallback(() => setCollectionOpen(false), []);

  const printings = card.printings;
  const selectedIndex = Math.max(
    0,
    printings.findIndex((printing) => printing.id === selectedId),
  );
  const selected: CardPrinting | undefined = printings[selectedIndex];
  const first = printings[0];
  const name = first?.name ?? 'Card';
  // Card facts are the same on every printing; take them from any that has them.
  const typeLine = printings.find((p) => p.typeLine)?.typeLine ?? null;
  const manaCost = printings.find((p) => p.manaCost)?.manaCost ?? null;
  const oracleText = printings.find((p) => p.oracleText)?.oracleText ?? null;
  const printingCount = printings.length + (card.hasMore ? '+' : '');
  const visible =
    showAll || selectedIndex >= FIRST_PRINTINGS ? printings : printings.slice(0, FIRST_PRINTINGS);

  function select(printing: CardPrinting) {
    setSelectedId(printing.id);
    setParams({ printing: printing.id }, { replace: true, state: location.state });
  }

  const breadcrumb = (
    <nav aria-label="Breadcrumb" className="flex items-center gap-3 text-sm">
      <Link
        to={backTo}
        aria-label="Back to results"
        className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-white/5 text-ink hover:bg-white/10"
      >
        <Icon name="chevronLeft" />
      </Link>
      <ol className="flex min-w-0 items-center gap-2 text-muted">
        <li>
          <Link to="/search" className="hover:text-ink">
            Search
          </Link>
        </li>
        {query && (
          <li className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true">/</span>
            <Link to={backTo} className="truncate hover:text-ink">
              {query}
            </Link>
          </li>
        )}
        {card.status === 'ready' && (
          <li className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true">/</span>
            <span aria-current="page" className="truncate text-ink">
              {name}
            </span>
          </li>
        )}
      </ol>
    </nav>
  );

  if (card.status === 'loading') {
    return (
      <section className="max-w-[1080px]" aria-busy="true">
        {breadcrumb}
        <p role="status" className="sr-only">
          Loading card…
        </p>
        <div className="mt-6 grid gap-8 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-12">
          <div className="skeleton mx-auto aspect-[488/680] w-full max-w-[260px] rounded-[18px] lg:max-w-none" />
          <div className="space-y-4">
            <div className="skeleton h-10 w-2/3 rounded-lg" />
            <div className="skeleton h-5 w-1/3 rounded" />
            <div className="skeleton h-24 rounded-2xl" />
            <div className="grid gap-3 md:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton h-24 rounded-2xl" />
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (card.status !== 'ready' || !selected) {
    const notFound = card.status === 'notFound';
    return (
      <section className="max-w-[1080px]">
        {breadcrumb}
        <div
          role={notFound ? 'status' : 'alert'}
          className="mt-8 flex min-h-[330px] max-w-[640px] flex-col items-center justify-center rounded-[18px] border border-dashed border-line-strong px-6 text-center"
        >
          <span
            className={`flex h-[52px] w-[52px] items-center justify-center rounded-[17px] ${notFound ? 'bg-[rgba(139,120,255,.12)] text-[#a89aff]' : 'bg-[rgba(255,112,91,.1)] text-[#ff9a83]'}`}
          >
            <Icon name={notFound ? 'search' : 'alert'} className="h-6 w-6" />
          </span>
          <h1 className="mt-4 !text-2xl">
            {notFound ? 'Card not found' : 'Couldn’t load this card'}
          </h1>
          <p className="max-w-sm text-muted">
            {notFound
              ? 'This link doesn’t match a card in the catalogue. Search for it by name instead.'
              : 'The card catalogue didn’t respond. Your wishlist and collection are not affected.'}
          </p>
          <div className="mt-5 flex gap-2">
            {!notFound && (
              <button type="button" onClick={card.retry} className="button button-secondary">
                <Icon name="refresh" className="h-4 w-4" />
                Try again
              </button>
            )}
            <Link to={backTo} className="button button-secondary">
              Back to search
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1080px] pb-36 lg:pb-0">
      {breadcrumb}

      <div className="mt-6 grid gap-8 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-12">
        <figure className="mx-auto w-full max-w-[260px] lg:sticky lg:top-24 lg:max-w-none lg:self-start">
          <CardThumb
            key={selected.id}
            url={selected.imageUrl}
            name={name}
            size="large"
            alt={`${name}, ${printingLabel(selected)}`}
            className="aspect-[488/680] w-full !rounded-[18px] shadow-[0_28px_72px_rgba(0,0,0,.42)]"
          />
          {selected.imageUrl && (
            <figcaption className="mt-2 text-center text-xs text-subtle lg:text-left">
              Image: Scryfall
            </figcaption>
          )}
        </figure>

        <div className="min-w-0">
          <div className="text-center lg:text-left">
            <h1 className="!mb-2">{name}</h1>
            {(typeLine || manaCost) && (
              <p className="flex flex-wrap items-center justify-center gap-2 text-muted lg:justify-start">
                {typeLine && <span>{typeLine}</span>}
                <ManaCost cost={manaCost} />
              </p>
            )}
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-white/5 px-3 py-1 text-sm text-muted lg:hidden">
              <Icon name="layers" className="h-3.5 w-3.5" />
              {printingLabel(selected)}
            </p>
          </div>

          {oracleText && (
            <div className="glass-panel mt-6 rounded-2xl p-5">
              <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-subtle">
                Card text
              </h2>
              <p className="mt-2 whitespace-pre-line">{oracleText}</p>
            </div>
          )}

          <div className="bottom-bar-mobile fixed inset-x-0 bottom-0 z-20 border-t border-line bg-[rgba(11,12,17,.88)] px-4 py-3 backdrop-blur-xl lg:static lg:mt-6 lg:flex lg:flex-row-reverse lg:items-center lg:justify-end lg:gap-4 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
            <p className="mb-2 truncate text-sm text-muted lg:mb-0" aria-live="polite">
              Selected: {printingLabel(selected)}
            </p>
            <div className="flex gap-2 lg:gap-3">
              <button
                type="button"
                onClick={() => setCollectionOpen(true)}
                className="button button-primary flex-1 whitespace-nowrap max-lg:px-3 max-lg:text-sm lg:flex-none"
              >
                <Icon name="layers" className="h-4 w-4" />
                Add to collection
              </button>
              <button
                type="button"
                onClick={() => setWishlistOpen(true)}
                className="button button-primary flex-1 whitespace-nowrap max-lg:px-3 max-lg:text-sm lg:flex-none"
              >
                <Icon name="heart" className="h-4 w-4" />
                Add to wishlist
              </button>
            </div>
          </div>

          <dl className="mt-6 divide-y divide-line border-y border-line text-sm">
            <Fact label="Set">
              {setLabel(selected)} ({selected.setCode.toUpperCase()})
            </Fact>

            <Fact label="Collector number">#{selected.collectorNumber}</Fact>

            {selected.rarity && <Fact label="Rarity">{capitalise(selected.rarity)}</Fact>}
            {releaseDate(selected.releasedAt) && (
              <Fact label="Released">{releaseDate(selected.releasedAt)}</Fact>
            )}
            {selected.finishes && selected.finishes.length > 0 && (
              <Fact label="Finishes">{selected.finishes.map(finishName).join(', ')}</Fact>
            )}

            {(usd(selected.priceUsd) || usd(selected.priceUsdFoil)) && (
              <Fact label="Market price">
                <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                  {usd(selected.priceUsd) && (
                    <span>
                      {usd(selected.priceUsd)} <span className="text-subtle">Non-foil</span>
                    </span>
                  )}
                  {usd(selected.priceUsdFoil) && (
                    <span>
                      {usd(selected.priceUsdFoil)} <span className="text-subtle">Foil</span>
                    </span>
                  )}
                </div>
                {selected.priceUpdatedAt && (
                  <p className="mt-0.5 text-xs text-subtle">
                    USD · updated {new Date(selected.priceUpdatedAt).toLocaleDateString()}
                  </p>
                )}
              </Fact>
            )}
          </dl>

          <section className="mt-8" aria-labelledby="printings-heading">
            <div className="flex items-baseline gap-3">
              <h2 id="printings-heading" className="font-display text-lg font-bold">
                Printings{' '}
                <span className="ml-1 font-mono text-sm font-medium text-subtle">
                  {printingCount}
                </span>
              </h2>
              {visible.length < printings.length && (
                <button
                  type="button"
                  onClick={() => setShowAll(true)}
                  className="hidden text-sm font-medium text-violet-bright hover:underline lg:inline"
                >
                  Show all
                </button>
              )}
            </div>
            <p className="mt-1 text-sm text-muted">
              Choose the exact version. Set code and collector number identify each printing.
            </p>
            <div
              role="radiogroup"
              aria-labelledby="printings-heading"
              className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2"
            >
              {visible.map((printing) => (
                <PrintingOption
                  key={printing.id}
                  printing={printing}
                  name={name}
                  checked={printing.id === selected.id}
                  onSelect={() => select(printing)}
                />
              ))}
            </div>
            {visible.length < printings.length && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="button button-secondary mt-4 w-full"
              >
                <Icon name="chevronDown" className="h-4 w-4" />
                Show all {printingCount} printings
              </button>
            )}
            {visible.length === printings.length && card.hasMore && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={card.loadMore}
                  disabled={card.loadingMore}
                  className="button button-secondary w-full"
                >
                  {card.loadingMore && <Icon name="spinner" className="h-4 w-4 animate-spin" />}
                  {card.loadingMore ? 'Loading…' : 'Load more printings'}
                </button>
                {card.loadMoreFailed && (
                  <p role="alert" className="mt-2 text-sm text-danger">
                    Couldn’t load more printings. Try again.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      <AddToWishlistDialog
        open={wishlistOpen}
        onClose={closeWishlist}
        onSaved={setSaved}
        oracleId={oracleId}
        name={name}
        printingCount={printingCount}
        printing={selected}
      />
      {saved && (
        <Toast
          title={saved.merged ? 'Wishlist updated' : 'Added to wishlist'}
          detail={`${name} · ${saved.printing ? printingShort(saved.printing) : 'Any printing'} · Want ${saved.item.quantity}`}
          action={
            <Link
              to="/wishlist"
              className="text-sm font-semibold text-violet-bright hover:underline"
            >
              View
            </Link>
          }
          onClose={closeToast}
        />
      )}
      <AddToCollectionDialog
        open={collectionOpen}
        onClose={closeCollection}
        onSaved={(item) => {
          // One toast at a time at the bottom of the screen.
          setSaved(null);
          setAdded(item);
        }}
        name={name}
        printing={selected}
      />
      {added && (
        <Toast
          title="Added to collection"
          detail={`${name} · ${finishLabel(added.finish)} · ${added.condition === 'UNKNOWN' ? 'Condition not sure' : added.condition} · You have ${added.quantity}`}
          action={
            <Link
              to="/collection"
              className="text-sm font-semibold text-violet-bright hover:underline"
            >
              View
            </Link>
          }
          onClose={closeAdded}
        />
      )}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3 py-2.5">
      <dt className="text-subtle">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}

const finishIcon: Record<string, IconName | undefined> = { foil: 'sparkle', etched: 'sparkle' };

function PrintingOption({
  printing,
  name,
  checked,
  onSelect,
}: {
  printing: CardPrinting;
  name: string;
  checked: boolean;
  onSelect: () => void;
}) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition ${checked ? 'border-violet bg-[rgba(141,122,255,.14)] shadow-[0_0_0_1px_var(--violet)]' : 'border-line bg-[linear-gradient(145deg,rgba(255,255,255,.065),rgba(255,255,255,.018))] hover:border-line-strong'}`}
    >
      <CardThumb
        key={printing.imageUrl}
        url={printing.imageUrl}
        name={name}
        className="h-[60px] w-[43px] shrink-0"
      />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug">{setLabel(printing)}</span>
        <span className="mt-1 flex items-center gap-2 text-xs text-muted">
          <span className="rounded border border-line bg-white/10 px-1.5 py-0.5 font-mono text-ink">
            {printing.setCode.toUpperCase()}
          </span>
          <span className="font-mono">#{printing.collectorNumber}</span>
          {releaseDate(printing.releasedAt) && (
            <span className="truncate">{releaseDate(printing.releasedAt)}</span>
          )}
        </span>
        {printing.finishes && printing.finishes.length > 0 && (
          <span className="mt-1.5 flex flex-wrap gap-1.5">
            {printing.finishes.map((finish) => (
              <span
                key={finish}
                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] ${finishIcon[finish] ? 'border-[rgba(143,124,255,.26)] bg-[rgba(139,120,255,.13)] text-[#c6bdff]' : 'border-line bg-white/5 text-muted'}`}
              >
                {finishIcon[finish] && <Icon name="sparkle" className="h-3 w-3" />}
                {finishName(finish)}
              </span>
            ))}
          </span>
        )}
      </span>
      <input
        type="radio"
        name="printing"
        checked={checked}
        onChange={onSelect}
        aria-label={printingLabel(printing)}
        className="h-5 w-5 shrink-0 accent-[#8d7aff]"
      />
    </label>
  );
}
