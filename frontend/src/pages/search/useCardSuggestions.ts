import { useEffect, useState } from 'react';
import { searchCards } from '../../api/cards';
import { groupPrintings, rankSuggestions, type CardGroup } from './cardGroups';

// GET /api/cards/search rejects a name query shorter than 3 characters.
export const MIN_CHARS = 3;
const DEBOUNCE_MS = 250;
const MAX_SUGGESTIONS = 4;
// One request of printings; enough to find four different card names in practice.
const PRINTINGS_PER_REQUEST = 100;

export interface Suggestions {
  status: 'idle' | 'loading' | 'ready' | 'error';
  items: CardGroup[];
}

/**
 * Up to four card names for the typed text, 250 ms after typing stops.
 * Older requests are cancelled so a slow answer never replaces a newer one.
 */
export function useCardSuggestions(term: string, enabled: boolean): Suggestions {
  const [state, setState] = useState<Suggestions>({ status: 'idle', items: [] });

  useEffect(() => {
    if (!enabled || term.length < MIN_CHARS) {
      setState({ status: 'idle', items: [] });
      return;
    }
    // Keep the previous suggestions on screen while the next ones load.
    setState((previous) => ({ ...previous, status: 'loading' }));
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchCards({ q: term, limit: PRINTINGS_PER_REQUEST }, controller.signal).then(
        (page) => {
          if (controller.signal.aborted) return;
          const items = rankSuggestions(groupPrintings(page.items), term);
          setState({ status: 'ready', items: items.slice(0, MAX_SUGGESTIONS) });
        },
        () => {
          if (!controller.signal.aborted) setState({ status: 'error', items: [] });
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, enabled]);

  return state;
}
