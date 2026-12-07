import { useEffect, useState } from 'react';
import { getItems } from '../../api/client';
import type { CollectionItem } from '../../types/api';

/**
 * My collection, four states, matching the figma screens
 * loading, error, empty, and the list itself
 */

export function CollectionPage() {
  const [items, setItems] = useState<CollectionItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setItems(null);
    setFailed(false);

    getItems(controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) setItems(page.items);
      },
      () => {
        if (!controller.signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [attempt]);

  // Error: the request failed. Nothing is lost — the cards are still saved.
  if (failed) {
    return (
      <section>
        <h1>My collection</h1>
        <p>We could not load your cards.</p>
        <button onClick={() => setAttempt((n) => n + 1)}>Try again</button>
      </section>
    );
  }

  // loading
  if (items == null) {
    return (
      <section>
        <h1>My collection</h1>
        <p role="status">Loading your collection....</p>
      </section>
    );
  }

  // empty, a new user has nothing yet, Invite them in, do not just say 'empty'
  if (items.length === 0) {
    return (
      <section>
        <h1>My colection</h1>
        <p>
          Your collection is empty, Add what you own, then mark the spares you are happy to
          trade{' '}
        </p>
      </section>
    );
  }

  // the list
  const totalCards = items.reduce((sum, item) => sum + item.quantity, 0);
  const totalTradeable = items.reduce((sum, item) => sum + item.tradeQuantity, 0);

  return (
    <section>
      <h1>My collection</h1>
      <p>
        {totalCards} cards | {totalTradeable} tradeable
      </p>

      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <strong>{item.card.name}</strong>
            <span>
              {item.card.setCode} | #{item.card.collectorNumber}
            </span>
            <span>
              {item.finish} | {item.condition}
            </span>
            <span>
              X{item.quantity} | {item.tradeQuantity} tradeable
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
