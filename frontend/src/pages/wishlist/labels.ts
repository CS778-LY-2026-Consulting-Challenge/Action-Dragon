import type { WishlistItem } from '../../types/api';

/** "2X2 · #117" for a specific printing, null for any printing. */
export function printingOf(item: WishlistItem) {
  if (!item.cardId || !item.card.setCode) return null;
  return `${item.card.setCode.toUpperCase()} · #${item.card.collectorNumber}`;
}

/** "Specific printing · 2X2 · #117" or "Any printing". */
export function choiceLabel(item: WishlistItem) {
  const printing = printingOf(item);
  return printing ? `Specific printing · ${printing}` : 'Any printing';
}

/** Card details link; a specific printing opens with that printing selected. */
export function cardLink(item: WishlistItem) {
  const path = '/cards/' + item.oracleId;
  return item.cardId ? `${path}?printing=${item.cardId}` : path;
}
