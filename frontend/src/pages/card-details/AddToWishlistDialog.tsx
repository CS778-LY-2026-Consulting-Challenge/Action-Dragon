import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { addToWishlist, findWishlistItem } from '../../api/wishlist';
import { Icon, type IconName } from '../../components/Icons';
import type { CardPrinting, WishlistItem } from '../../types/api';
import { printingLabel, printingShort } from './printings';

const MAX_WANTED = 99;

type Choice = 'any' | 'specific';
type Problem = 'signIn' | 'limit' | 'failed' | null;

export interface SavedWishlistItem {
  item: WishlistItem;
  /** True when the quantity was added to a row that already existed. */
  merged: boolean;
  printing: CardPrinting | null;
}

/**
 * "Add to wishlist": any printing or the selected one, plus how many.
 * If the same choice is already on the wishlist, asks whether to add more.
 */
export function AddToWishlistDialog({
  open,
  onClose,
  onSaved,
  oracleId,
  name,
  printingCount,
  printing,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (saved: SavedWishlistItem) => void;
  oracleId: string;
  name: string;
  printingCount: string;
  printing: CardPrinting;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [choice, setChoice] = useState<Choice>('any');
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const [existing, setExisting] = useState<WishlistItem | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setChoice('any');
      setQuantity(1);
      setBusy(false);
      setProblem(null);
      setExisting(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const cardId = choice === 'specific' ? printing.id : null;
  const choiceLabel = choice === 'any' ? 'any printing' : printingShort(printing);

  async function save(addToExisting: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      if (!addToExisting) {
        let match: WishlistItem | null = null;
        try {
          match = await findWishlistItem(oracleId, cardId);
        } catch (error) {
          // Not signed in is shown below; other lookup failures just skip the check,
          // because the server adds to an existing row anyway.
          if (error instanceof ApiError && error.status === 401) throw error;
        }
        if (match) {
          setExisting(match);
          return;
        }
      }
      const item = await addToWishlist(cardId ? { cardId, quantity } : { oracleId, quantity });
      onSaved({ item, merged: addToExisting, printing: cardId ? printing : null });
      onClose();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setProblem('signIn');
      else if (error instanceof ApiError && error.status === 409) setProblem('limit');
      else setProblem('failed');
    } finally {
      setBusy(false);
    }
  }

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
      <div className="max-h-[85vh] overflow-y-auto p-5 sm:p-6">
        <div
          className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25 sm:hidden"
          aria-hidden="true"
        />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="font-display text-xl font-bold">
              {existing ? 'Already on your wishlist' : 'Add to wishlist'}
            </h2>
            <p className="text-sm text-muted">{name}</p>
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

        {existing ? (
          <div className="mt-4">
            <p className="text-muted">
              You already want {existing.quantity} × {name} ({choiceLabel}). Add {quantity} more, or
              keep {existing.quantity}?
            </p>
            {existing.quantity + quantity > MAX_WANTED && (
              <p className="mt-3 text-sm text-danger">
                That would be more than {MAX_WANTED}. Lower the number to add more.
              </p>
            )}
            <ProblemMessage problem={problem} />
            <div className="mt-6 grid gap-2">
              <button
                type="button"
                className="button button-primary"
                disabled={busy || existing.quantity + quantity > MAX_WANTED}
                onClick={() => void save(true)}
              >
                {busy && <Icon name="spinner" className="h-4 w-4 animate-spin" />}
                Add {quantity} more
              </button>
              <button type="button" className="button button-secondary" onClick={onClose}>
                Keep {existing.quantity}
              </button>
              <button
                type="button"
                className="button text-violet-bright"
                onClick={() => setExisting(null)}
              >
                Back
              </button>
            </div>
          </div>
        ) : (
          <form
            className="mt-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save(false);
            }}
          >
            <fieldset>
              <legend className="font-semibold">Which printing do you want?</legend>
              <div className="mt-3 grid gap-3">
                <ChoiceCard
                  icon="layers"
                  checked={choice === 'any'}
                  onSelect={() => setChoice('any')}
                  title="Any printing"
                  note={`Matches all ${printingCount} printings`}
                >
                  Any version of {name} counts. Best if you just need it to play.
                </ChoiceCard>
                <ChoiceCard
                  icon="target"
                  checked={choice === 'specific'}
                  onSelect={() => setChoice('specific')}
                  title="Specific printing"
                  note="Change it on the card page"
                >
                  Only {printingLabel(printing)}. Best for collectors or a particular look.
                </ChoiceCard>
              </div>
            </fieldset>

            <div className="mt-5 flex items-center justify-between gap-4">
              <span id={`${titleId}-qty`}>How many do you want?</span>
              <div
                role="group"
                aria-labelledby={`${titleId}-qty`}
                className="flex items-center gap-1 rounded-full border border-line bg-white/5 p-1"
              >
                <button
                  type="button"
                  aria-label="Fewer"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((n) => Math.max(1, n - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40"
                >
                  <Icon name="minus" className="h-4 w-4" />
                </button>
                <output aria-live="polite" className="w-10 text-center font-semibold">
                  {quantity}
                </output>
                <button
                  type="button"
                  aria-label="More"
                  disabled={quantity >= MAX_WANTED}
                  onClick={() => setQuantity((n) => Math.min(MAX_WANTED, n + 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40"
                >
                  <Icon name="plus" className="h-4 w-4" />
                </button>
              </div>
            </div>
            <p className="mt-3 text-sm text-subtle">
              {choice === 'any'
                ? `Saved as Any printing: offers of any ${name} will match.`
                : `Saved as Specific printing: only offers of ${printingShort(printing)} will match.`}
            </p>

            <ProblemMessage problem={problem} />

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="button text-violet-bright" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="button button-primary" disabled={busy}>
                <Icon
                  name={busy ? 'spinner' : 'heart'}
                  className={busy ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
                />
                Add to wishlist
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}

function ChoiceCard({
  icon,
  checked,
  onSelect,
  title,
  note,
  children,
}: {
  icon: IconName;
  checked: boolean;
  onSelect: () => void;
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <label
      className={`flex cursor-pointer gap-3 rounded-2xl border p-4 transition ${checked ? 'border-violet bg-[rgba(141,122,255,.14)] shadow-[0_0_0_1px_var(--violet)]' : 'border-line bg-white/[.04] hover:border-line-strong'}`}
    >
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${checked ? 'bg-[rgba(141,122,255,.25)] text-violet-bright' : 'bg-white/10 text-muted'}`}
      >
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="mt-0.5 block text-sm text-muted">{children}</span>
        <span className="mt-1 block font-mono text-xs text-violet-bright">{note}</span>
      </span>
      <input
        type="radio"
        name="wishlist-printing"
        checked={checked}
        onChange={onSelect}
        className="mt-1 h-5 w-5 shrink-0 accent-[#8d7aff]"
      />
    </label>
  );
}

function ProblemMessage({ problem }: { problem: Problem }) {
  if (!problem) return null;
  return (
    <p
      role="alert"
      className="mt-4 rounded-xl border border-[rgba(255,107,122,.3)] bg-[rgba(255,107,122,.08)] px-3 py-2 text-sm text-[#ffb3bb]"
    >
      {problem === 'signIn' && (
        <>
          Sign in with your account to save cards to your wishlist.{' '}
          <Link to="/login" className="font-semibold underline">
            Sign in
          </Link>
        </>
      )}
      {problem === 'limit' && `You can want at most ${MAX_WANTED} copies of one card.`}
      {problem === 'failed' &&
        'Couldn’t save to your wishlist. Check your connection and try again.'}
    </p>
  );
}
