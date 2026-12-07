import type { CardPrinting } from '../../types/api';

/** One search result per card: all printings that share an oracleId. */
export interface CardGroup {
  oracleId: string;
  name: string;
  typeLine: string | null;
  manaCost: string | null;
  imageUrl: string | null;
  printings: number;
  /** True when more printings of this card may be on a page not loaded yet. */
  partial?: boolean;
}

/** Groups printings by oracleId, keeping the API's name order. */
export function groupPrintings(rows: CardPrinting[]): CardGroup[] {
  const groups = new Map<string, { group: CardGroup; imageDate: string }>();
  for (const row of rows) {
    let entry = groups.get(row.oracleId);
    if (!entry) {
      entry = {
        group: {
          oracleId: row.oracleId,
          name: row.name,
          typeLine: null,
          manaCost: null,
          imageUrl: null,
          printings: 0,
        },
        imageDate: '',
      };
      groups.set(row.oracleId, entry);
    }
    const group = entry.group;
    group.printings += 1;
    group.typeLine ??= row.typeLine ?? null;
    group.manaCost ??= row.manaCost ?? null;
    // Show the newest printing's picture when release dates are known.
    const released = row.releasedAt ?? '';
    if (row.imageUrl && (!group.imageUrl || released > entry.imageDate)) {
      group.imageUrl = row.imageUrl;
      entry.imageDate = released;
    }
  }
  return [...groups.values()].map((entry) => entry.group);
}

/**
 * Cards whose printings are all loaded. Pages are sorted by name, so while
 * another page exists the cards named like the last row may continue there.
 * If that would hide everything (one card fills the page), show them as partial.
 */
export function completeGroups(rows: CardPrinting[], hasMore: boolean): CardGroup[] {
  const groups = groupPrintings(rows);
  if (!hasMore || !rows.length) return groups;
  const lastName = rows[rows.length - 1].name;
  const complete = groups.filter((group) => group.name !== lastName);
  return complete.length ? complete : groups.map((group) => ({ ...group, partial: true }));
}

/** Suggestions: names starting with the typed text first, then the rest in name order. */
export function rankSuggestions(groups: CardGroup[], term: string): CardGroup[] {
  const prefix = term.toLowerCase();
  const starts = (group: CardGroup) => (group.name.toLowerCase().startsWith(prefix) ? 0 : 1);
  return [...groups].sort((a, b) => starts(a) - starts(b));
}
