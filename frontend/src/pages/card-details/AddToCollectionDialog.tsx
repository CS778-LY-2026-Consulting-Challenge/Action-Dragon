import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { addToCollection } from '../../api/items';
import { Icon } from '../../components/Icons';
import type { CardPrinting, CollectionItem } from '../../types/api';
import { finishesOf, ItemFields } from '../collection/ItemFields';
import type { ItemFieldValues } from '../collection/ItemFields';
import { printingLabel } from './printings';

type Problems = { kind: 'signIn' } | { kind: 'failed'; text: string };

/** ManaBox's defaults: one copy, none offered, Near Mint, English, the printing's first finish.
 *ManaBox 的默认值：1 张、不换、Near Mint、English、这个印次的第一种工艺。
 */
function startValues(printing: CardPrinting): ItemFieldValues {
  return {
    quantity: 1,
    tradeQuantity: 0,
    condition: 'NM',
    finish: finishesOf(printing.finishes)[0] ?? 'UNKNOWN',
    language: 'en',
  };
}

/**
 * "Add to collection" for the printing chosen on the card page.
 * 把卡片详情页上选中的那个印次加进收藏。
 */
export function AddToCollectionDialog({
  open,
  onClose,
  onSaved,
  name,
  printing,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (item: CollectionItem) => void;
  name: string;
  printing: CardPrinting;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [values, setValues] = useState(() => startValues(printing));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problems | null>(null);

  // Every opening starts from the defaults for the printing chosen now.
  // 每次打开都按当前选中的印次，从默认值重新开始。
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setValues(startValues(printing));
      setBusy(false);
      setProblem(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, printing]);

  async function save() {
    setBusy(true);
    setProblem(null);
    try {
      // Chosen on the card page, so the printing counts as confirmed, as in ManaBox.
      // 印次是用户在详情页选的，所以算「已确认」，和 ManaBox 一样。
      const item = await addToCollection({
        cardId: printing.id,
        ...values,
        printingConfirmed: true,
      });
      onSaved(item);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setProblem({ kind: 'signIn' });
      } else if (e instanceof ApiError && e.status === 400) {
        setProblem({ kind: 'failed', text: e.message });
      } else {
        setProblem({
          kind: 'failed',
          text: 'Could not save to your collection. Check your connection, please try again',
        });
      }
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
      className="m-0 mt-auto w-full max-w-none rounded-t-[28px] border
  border-line-strong
  bg-[linear-gradient(160deg,rgba(40,42,54,.97),rgba(20,21,28,.98))] p-0
  text-ink shadow-[0_30px_80px_rgba(0,0,0,.55)] backdrop:bg-black/60
  backdrop:backdrop-blur-sm sm:m-auto sm:max-w-[520px] sm:rounded-[28px]"
    >
      <div className="max-h-[85vh] overflow-y-auto p-5 sm:p-6">
        <div
          className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25 sm:hidden"
          aria-hidden="true"
        />
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-xl font-bold">
              Add to collection
            </h2>
            <p className="text-sm text-muted">{name}</p>
            <p className="mt-0.5 truncate font-mono text-xs text-subtle">
              {printingLabel(printing)}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center
  rounded-full border border-line text-muted hover:bg-white/10 hover:text-white"
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        <form
          className="mt-5"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <ItemFields
            values={values}
            onChange={setValues}
            finishes={finishesOf(printing.finishes)}
          />

          {problem && (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-[rgba(255,107,122,.3)]
  bg-[rgba(255,107,122,.08)] px-3 py-2 text-sm text-[#ffb3bb]"
            >
              {problem.kind === 'signIn' ? (
                <>
                  Sign in to save cards to your collection.{' '}
                  <Link to="/login" className="font-semibold underline">
                    Sign in
                  </Link>
                </>
              ) : (
                problem.text
              )}
            </p>
          )}

          <div
            className="mt-6 flex flex-col-reverse gap-2 sm:flex-row
  sm:justify-end"
          >
            <button type="button" className="button text-violet-bright" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button button-primary" disabled={busy}>
              <Icon
                name={busy ? 'spinner' : 'layers'}
                className={busy ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
              />
              Add to collection
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
