import { useEffect, useId, useRef } from 'react';
import { Icon } from '../../components/Icons';
import type { WishlistItem } from '../../types/api';
import { choiceLabel } from './labels';

/** "Remove from wishlist?" — names the card and printing rule before deleting. */
export function RemoveDialog({
  item,
  onConfirm,
  onClose,
}: {
  item: WishlistItem | null;
  onConfirm: (item: WishlistItem) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (item && !dialog.open) {
      dialog.showModal();
      // Start on Cancel so Enter or a quick tap does not delete by accident.
      cancelRef.current?.focus();
    }
    if (!item && dialog.open) dialog.close();
  }, [item]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-[400px] rounded-[28px] border border-line-strong bg-[linear-gradient(160deg,rgba(40,42,54,.97),rgba(20,21,28,.98))] p-6 text-center text-ink shadow-[0_30px_80px_rgba(0,0,0,.55)] backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      {item && (
        <>
          <span className="mx-auto flex h-[52px] w-[52px] items-center justify-center rounded-full bg-[rgba(255,112,91,.12)] text-[#ff9a83]">
            <Icon name="trash" className="h-6 w-6" />
          </span>
          <h2 id={titleId} className="mt-4 font-display text-xl font-bold">
            Remove from wishlist?
          </h2>
          <p className="mt-2 text-muted">
            {item.card.name} ({choiceLabel(item)}, want {item.quantity}) will be removed. You can
            add it again later.
          </p>
          <div className="mt-6 grid gap-2">
            <button
              type="button"
              className="button border border-[rgba(255,107,122,.35)] bg-[rgba(200,73,89,.22)] text-[#ffb3bb] hover:bg-[rgba(200,73,89,.32)]"
              onClick={() => onConfirm(item)}
            >
              Remove
            </button>
            <button
              ref={cancelRef}
              type="button"
              className="button text-violet-bright"
              onClick={onClose}
            >
              Cancel
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
