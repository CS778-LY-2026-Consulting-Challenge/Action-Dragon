import { MAX_NAME_LENGTH, SKIP_REASONS, normaliseName, parseDecklist } from './decklist-parser';

describe('parseDecklist', () => {
  it('reads plain "quantity name" lines with their line numbers', () => {
    const { cards, skipped } = parseDecklist('4 Lightning Bolt\n2 Counterspell');
    expect(skipped).toEqual([]);
    expect(cards).toEqual([
      {
        line: 1,
        quantity: 4,
        name: 'Lightning Bolt',
        setCode: null,
        collectorNumber: null,
        finish: null,
        section: 'main',
      },
      {
        line: 2,
        quantity: 2,
        name: 'Counterspell',
        setCode: null,
        collectorNumber: null,
        finish: null,
        section: 'main',
      },
    ]);
  });

  it('accepts 4x, 4 x and 4X, and a bare name as one copy', () => {
    const { cards } = parseDecklist('4x Opt\n3 x Duress\n2X Shock\nBrainstorm');
    expect(cards.map((c) => [c.quantity, c.name])).toEqual([
      [4, 'Opt'],
      [3, 'Duress'],
      [2, 'Shock'],
      [1, 'Brainstorm'],
    ]);
  });

  it('reads Arena set codes and collector numbers, lowercasing the set', () => {
    const { cards } = parseDecklist(
      '1 Lightning Bolt (M10) 146\n1 Thoughtseize [THS]\n1 Path to Exile (PLST) MM3-17\n1 Bolt Promo (SLD) 15★\n1 Delver of Secrets (ISD) 51a',
    );
    expect(cards.map((c) => [c.name, c.setCode, c.collectorNumber])).toEqual([
      ['Lightning Bolt', 'm10', '146'],
      ['Thoughtseize', 'ths', null],
      ['Path to Exile', 'plst', 'MM3-17'],
      ['Bolt Promo', 'sld', '15★'],
      ['Delver of Secrets', 'isd', '51a'],
    ]);
  });

  it('reads Moxfield finish markers and drops its tags', () => {
    const { cards } = parseDecklist(
      '1 Lightning Bolt (2X2) 117 *F*\n1 Sol Ring (CMM) 464 *E*\n1 Swords to Plowshares #Removal #!Favourite',
    );
    expect(cards.map((c) => [c.name, c.setCode, c.collectorNumber, c.finish])).toEqual([
      ['Lightning Bolt', '2x2', '117', 'foil'],
      ['Sol Ring', 'cmm', '464', 'etched'],
      ['Swords to Plowshares', null, null, null],
    ]);
  });

  it('does not mistake words in brackets inside a name for a set code', () => {
    const { cards } = parseDecklist('1 B.F.M. (Big Furry Monster)');
    expect(cards[0]).toMatchObject({ name: 'B.F.M. (Big Furry Monster)', setCode: null });
  });

  it('follows section headers in their common spellings', () => {
    const text = [
      'Commander',
      "1 Atraxa, Praetors' Voice",
      '',
      'Deck',
      '4 Lightning Bolt',
      'Sideboard:',
      '2 Duress',
      '// Maybeboard',
      '1 Opt',
      'COMPANION (1)',
      '1 Lurrus of the Dream-Den',
      'Mainboard',
      '1 Shock',
    ].join('\n');
    const { cards, skipped } = parseDecklist(text);
    expect(skipped).toEqual([]);
    expect(cards.map((c) => [c.line, c.name, c.section])).toEqual([
      [2, "Atraxa, Praetors' Voice", 'commander'],
      [5, 'Lightning Bolt', 'main'],
      [7, 'Duress', 'sideboard'],
      [9, 'Opt', 'maybeboard'],
      [11, 'Lurrus of the Dream-Den', 'companion'],
      [13, 'Shock', 'main'],
    ]);
  });

  it('puts MTGO "SB:" lines in the sideboard without changing the section after them', () => {
    const { cards } = parseDecklist('4 Lightning Bolt\nSB: 2 Duress\n4 Opt');
    expect(cards.map((c) => [c.name, c.quantity, c.section])).toEqual([
      ['Lightning Bolt', 4, 'main'],
      ['Duress', 2, 'sideboard'],
      ['Opt', 4, 'main'],
    ]);
  });

  it('ignores the Arena "About" block, comments and blank lines', () => {
    const text =
      'About\nName Mono Red Burn\n\nDeck\n// burn spells\n# notes\n   \n4 Lightning Bolt';
    const { cards, skipped } = parseDecklist(text);
    expect(skipped).toEqual([]);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ line: 8, name: 'Lightning Bolt', quantity: 4 });
  });

  it('handles Windows and old Mac line endings, a byte-order mark, tabs and extra spaces', () => {
    const { cards } = parseDecklist(
      String.fromCharCode(0xfeff) + '4  Lightning\tBolt  \r\n2 Opt\r1 Shock',
    );
    expect(cards.map((c) => [c.line, c.quantity, c.name])).toEqual([
      [1, 4, 'Lightning Bolt'],
      [2, 2, 'Opt'],
      [3, 1, 'Shock'],
    ]);
  });

  it('skips quantities outside 1 to 99 and lines with no name, keeping the rest', () => {
    const text = '0 Lightning Bolt\n100 Island\n4\n3x\n2 Opt\nSB:';
    const { cards, skipped } = parseDecklist(text);
    expect(cards.map((c) => c.name)).toEqual(['Opt']);
    expect(skipped).toEqual([
      { line: 1, reason: SKIP_REASONS.quantity },
      { line: 2, reason: SKIP_REASONS.quantity },
      { line: 3, reason: SKIP_REASONS.noName },
      { line: 4, reason: SKIP_REASONS.noName },
      { line: 6, reason: SKIP_REASONS.noName },
    ]);
  });

  it('skips names that are too long to be a card', () => {
    const { cards, skipped } = parseDecklist(`1 ${'a'.repeat(MAX_NAME_LENGTH + 1)}`);
    expect(cards).toEqual([]);
    expect(skipped).toEqual([{ line: 1, reason: SKIP_REASONS.nameTooLong }]);
  });

  it('keeps repeated cards as separate lines so each keeps its own line number', () => {
    const { cards } = parseDecklist('2 Opt\n2 Opt');
    expect(cards.map((c) => [c.line, c.quantity])).toEqual([
      [1, 2],
      [2, 2],
    ]);
  });

  it('returns nothing for empty text', () => {
    expect(parseDecklist('')).toEqual({ cards: [], skipped: [] });
    expect(parseDecklist('\n \n\t\n')).toEqual({ cards: [], skipped: [] });
  });
});

describe('normaliseName', () => {
  it('writes split and double-faced names the way Scryfall does', () => {
    expect(normaliseName('Fire/Ice')).toBe('Fire // Ice');
    expect(normaliseName('Fire // Ice')).toBe('Fire // Ice');
    expect(normaliseName('Delver of Secrets//Insectile Aberration')).toBe(
      'Delver of Secrets // Insectile Aberration',
    );
  });

  it('straightens curly apostrophes and collapses spaces', () => {
    expect(normaliseName('Urza’s   Saga')).toBe("Urza's Saga");
    expect(normaliseName('  Jace,  the Mind Sculptor ')).toBe('Jace, the Mind Sculptor');
  });
});
