import { PrismaService } from '@/prisma/prisma.service';
import { CardResolver } from './card-resolver';
import { parseDecklist } from './decklist-parser';

const BOLT = 'a1000000-0000-4000-8000-000000000001';
const EMERITUS = 'a1000000-0000-4000-8000-000000000002';
const GIANT = 'a1000000-0000-4000-8000-000000000003';
const BOLT_TOKEN = 'a1000000-0000-4000-8000-000000000004';

const printing = (
  id: string,
  oracleId: string,
  name: string,
  setCode: string,
  collectorNumber: string,
  layout = 'normal',
) => ({
  id,
  oracleId,
  name,
  setCode,
  collectorNumber,
  layout,
  setName: `Set ${setCode.toUpperCase()}`,
  imageUrl: `https://cards.example/${id}.jpg`,
});

const catalog = [
  printing('p-bolt-m10', BOLT, 'Lightning Bolt', 'm10', '146'),
  printing('p-bolt-2x2-a', BOLT, 'Lightning Bolt', '2x2', '117'),
  printing('p-bolt-2x2-b', BOLT, 'Lightning Bolt', '2x2', '9'),
  printing('p-bolt-sld', BOLT, 'Lightning Bolt', 'sld', '15a'),
  printing(
    'p-emeritus',
    EMERITUS,
    'Emeritus of Conflict // Lightning Bolt',
    'sos',
    '1',
    'modal_dfc',
  ),
  printing('p-giant', GIANT, 'Bonecrusher Giant // Stomp', 'eld', '115', 'adventure'),
  printing('p-bolt-token', BOLT_TOKEN, 'Lightning Bolt', 'tsld', '1', 'token'),
];

/** A tiny stand-in for the two findMany queries the resolver sends. */
function makeDb() {
  const findMany = jest.fn(
    ({
      where,
    }: {
      where: { name?: { in: string[] }; OR?: { name: { startsWith: string } }[] };
    }) => {
      if (where.name) {
        const names = where.name.in.map((n) => n.toLowerCase());
        return Promise.resolve(catalog.filter((p) => names.includes(p.name.toLowerCase())));
      }
      const prefixes = (where.OR ?? []).map((o) => o.name.startsWith.toLowerCase());
      return Promise.resolve(
        catalog.filter((p) => prefixes.some((pre) => p.name.toLowerCase().startsWith(pre))),
      );
    },
  );
  return { cardCatalog: { findMany } };
}

describe('CardResolver', () => {
  let db: ReturnType<typeof makeDb>;
  let resolver: CardResolver;
  const resolve = (text: string) => resolver.resolve(parseDecklist(text).cards);

  beforeEach(() => {
    db = makeDb();
    resolver = new CardResolver(db as unknown as PrismaService);
  });

  it('matches a name without a set code to any printing, ignoring case and tokens', async () => {
    const [match] = await resolve('4 lightning BOLT');
    // Any printing: no set details, and the picture of the lowest set code (2X2 #117).
    expect(match).toEqual({
      found: true,
      oracleId: BOLT,
      cardId: null,
      name: 'Lightning Bolt',
      setCode: null,
      setName: null,
      collectorNumber: null,
      imageUrl: 'https://cards.example/p-bolt-2x2-a.jpg',
    });
  });

  it('prefers an exact name over a back face with the same name', async () => {
    const [match] = await resolve('1 Lightning Bolt');
    expect(match).toMatchObject({ found: true, oracleId: BOLT });
    // The exact query found it, so no front-face query was needed.
    expect(db.cardCatalog.findMany).toHaveBeenCalledTimes(1);
  });

  it('matches a front-face name to its adventure or double-faced card', async () => {
    const [match] = await resolve('1 Bonecrusher Giant');
    expect(match).toMatchObject({
      found: true,
      oracleId: GIANT,
      cardId: null,
      name: 'Bonecrusher Giant // Stomp',
    });
  });

  it('matches a set code and collector number to that printing', async () => {
    const [match] = await resolve('1 Lightning Bolt (2X2) 117');
    expect(match).toEqual({
      found: true,
      oracleId: BOLT,
      cardId: 'p-bolt-2x2-a',
      name: 'Lightning Bolt',
      setCode: '2x2',
      setName: 'Set 2X2',
      collectorNumber: '117',
      imageUrl: 'https://cards.example/p-bolt-2x2-a.jpg',
    });
  });

  it('uses the lowest collector number when a set has several printings and no number is given', async () => {
    const [match] = await resolve('1 Lightning Bolt [2X2]');
    expect(match).toMatchObject({ found: true, cardId: 'p-bolt-2x2-b' });
  });

  it('compares collector numbers without case', async () => {
    const [match] = await resolve('1 Lightning Bolt (SLD) 15A');
    expect(match).toMatchObject({ found: true, cardId: 'p-bolt-sld' });
  });

  it('reports unknown names and printings that do not exist', async () => {
    const matches = await resolve(
      '1 Lightnig Bolt\n1 Lightning Bolt (XYZ)\n1 Lightning Bolt (M10) 999',
    );
    expect(matches).toEqual([
      { found: false, reason: 'No card named "Lightnig Bolt"' },
      { found: false, reason: 'No printing of "Lightning Bolt" in XYZ' },
      { found: false, reason: 'No printing of "Lightning Bolt" in M10 #999' },
    ]);
  });

  it('asks for a set code when two different cards share a name', async () => {
    catalog.push(
      printing('p-other', 'a1000000-0000-4000-8000-000000000009', 'Lightning Bolt', 'unf', '1'),
    );
    try {
      const [match] = await resolve('1 Lightning Bolt');
      expect(match).toEqual({
        found: false,
        reason: 'Several different cards are named "Lightning Bolt"; add a set code',
      });
    } finally {
      catalog.pop();
    }
  });

  it('sends two queries at most, however many lines there are', async () => {
    const matches = await resolve(
      '4 Lightning Bolt\n4 Bonecrusher Giant\n2 Nope\n1 Lightning Bolt (M10)',
    );
    expect(matches.map((m) => m.found)).toEqual([true, true, false, true]);
    expect(db.cardCatalog.findMany).toHaveBeenCalledTimes(2);
  });

  it('does not query for an empty list', async () => {
    await expect(resolver.resolve([])).resolves.toEqual([]);
    expect(db.cardCatalog.findMany).not.toHaveBeenCalled();
  });
});
