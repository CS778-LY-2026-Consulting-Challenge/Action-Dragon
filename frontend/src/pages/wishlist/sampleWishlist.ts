import type { WishlistItem } from '../../types/api';
import type { NearbyCounts } from './useNearbyCounts';

const image = (path: string) => `https://cards.scryfall.io/normal/front/${path}.jpg`;

/**
 * Sample rows shown by "Preview with sample cards" in development, until real
 * sign-in lands. Real card ids from the dev seed; nothing is saved.
 */
export function sampleWishlist(): WishlistItem[] {
  const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  return [
    {
      id: 'sample-1',
      oracleId: '4457ed35-7c10-48c8-9776-456485fdf070',
      cardId: 'd0851b6b-7f60-4ef5-bc0b-4efdea657ce4',
      quantity: 4,
      createdAt: at(5),
      card: {
        name: 'Lightning Bolt',
        imageUrl: image('b/b/bba5ea18-4e58-42a8-b613-2178706476a6'),
        setCode: 'slc',
        collectorNumber: '83',
      },
    },
    {
      id: 'sample-2',
      oracleId: 'cc187110-1148-4090-bbb8-e205694a39f5',
      cardId: null,
      quantity: 2,
      createdAt: at(15),
      card: {
        name: 'Counterspell',
        imageUrl: image('7/c/7c666b4b-c4ff-40ca-9d16-c76aafebaa83'),
        setCode: null,
        collectorNumber: null,
      },
    },
    {
      id: 'sample-3',
      oracleId: '800c258a-cfc4-4a54-a667-065ea8dea69e',
      cardId: '5219cf13-c857-40dc-a28e-773e52d906ea',
      quantity: 2,
      createdAt: at(30),
      card: {
        name: 'Lightning Helix',
        imageUrl: image('5/8/58f25737-a195-4763-bc23-b3c4d38b9e58'),
        setCode: '2x2',
        collectorNumber: '243',
      },
    },
    {
      id: 'sample-4',
      oracleId: '6ad8011d-3471-4369-9d68-b264cc027487',
      cardId: null,
      quantity: 1,
      createdAt: at(60),
      card: {
        name: 'Sol Ring',
        imageUrl: image('e/0/e07f656c-97b5-4147-821a-edbb49f34e19'),
        setCode: null,
        collectorNumber: null,
      },
    },
    {
      id: 'sample-5',
      oracleId: '36cd2364-d113-47d1-b2c4-b088d9eb88dd',
      cardId: null,
      quantity: 1,
      createdAt: at(90),
      card: {
        name: 'Brainstorm',
        imageUrl: image('b/a/baeb0421-b7af-44cd-a7f6-7daaa3dcaa38'),
        setCode: null,
        collectorNumber: null,
      },
    },
  ];
}

/** Nearby badges for the sample rows: some cards nearby, some not. */
export const sampleNearby: NearbyCounts = {
  status: 'ready',
  radiusKm: 25,
  counts: { 'sample-1': 3, 'sample-3': 1 },
};
