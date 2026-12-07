/**
 * Turns a pasted decklist into card lines, without touching the database.
 * POST /api/import/decklist resolves each parsed line against card_catalog
 * afterwards; anything this parser cannot read is returned as skipped, with
 * its 1-based line number, so the Import screen can point at it.
 *
 * Accepted line shapes (the formats Arena, MTGO, Moxfield and most deck sites
 * export):
 *   4 Lightning Bolt
 *   4x Lightning Bolt
 *   Lightning Bolt                      quantity 1
 *   1 Lightning Bolt (M10) 146          set code and collector number
 *   1 Lightning Bolt [M10]              set code only
 *   1 Lightning Bolt (2X2) 117 *F*      Moxfield foil (*F*) or etched (*E*) marker
 *   SB: 2 Duress                        MTGO sideboard prefix
 * Section headers (Deck, Sideboard, Commander, Companion, Maybeboard, with or
 * without a colon or a leading //), blank lines and // or # comments are
 * skipped silently. Lines under an Arena "About" header are ignored.
 */

export const MAX_QUANTITY = 99;
export const MAX_NAME_LENGTH = 200;

export type DeckSection = 'main' | 'sideboard' | 'commander' | 'companion' | 'maybeboard';
export type DeckFinish = 'foil' | 'etched';

export interface ParsedDeckLine {
  /** 1-based line number in the pasted text. */
  line: number;
  quantity: number;
  /** Card name, normalised (single spaces, straight apostrophes, " // " between faces). */
  name: string;
  /** Lowercase set code, as card_catalog stores it, or null when none was given. */
  setCode: string | null;
  collectorNumber: string | null;
  finish: DeckFinish | null;
  section: DeckSection;
}

export interface SkippedDeckLine {
  line: number;
  reason: string;
}

export interface ParsedDecklist {
  cards: ParsedDeckLine[];
  skipped: SkippedDeckLine[];
}

export const SKIP_REASONS = {
  quantity: `Quantity must be between 1 and ${MAX_QUANTITY}`,
  noName: 'No card name',
  nameTooLong: `Card name is longer than ${MAX_NAME_LENGTH} characters`,
} as const;

const SECTION_HEADERS: Record<string, DeckSection | 'about'> = {
  about: 'about',
  deck: 'main',
  main: 'main',
  maindeck: 'main',
  mainboard: 'main',
  sideboard: 'sideboard',
  commander: 'commander',
  commanders: 'commander',
  companion: 'companion',
  maybeboard: 'maybeboard',
  considering: 'maybeboard',
};

// "4 ", "4x ", "4 x ", "4X ". The quantity must be followed by whitespace, so a
// name that starts with a digit is only split when a space follows the number.
const QUANTITY = /^(\d+)\s*(?:[xX](?=\s))?\s+(.*)$/;
// Trailing "(M10) 146", "[M10]", "(PLST) SOM-123", "(SLD) 15★". A set code is 2
// to 6 letters or digits, so names such as "B.F.M. (Big Furry Monster)" survive.
const SET_SUFFIX = /^(.*?)\s*[([]([A-Za-z0-9]{2,6})[)\]](?:\s+(\S+))?$/;
// Moxfield's finish markers at the end of a line.
const FINISH_SUFFIX = /\s+\*([FE])\*$/i;
// Moxfield appends tags such as "#Removal" or "#!Favourite"; no card name has a "#".
const TAGS = /\s+#.*$/;

// A byte-order mark that some editors put at the start of pasted text.
const BYTE_ORDER_MARK = new RegExp('^' + String.fromCharCode(0xfeff));

export function parseDecklist(text: string): ParsedDecklist {
  const cards: ParsedDeckLine[] = [];
  const skipped: SkippedDeckLine[] = [];
  let section: DeckSection | 'about' = 'main';

  const lines = text.replace(BYTE_ORDER_MARK, '').split(/\r\n|\r|\n/);

  lines.forEach((rawLine, index) => {
    const line = index + 1;
    let rest = rawLine.replace(/\s+/g, ' ').trim();
    if (rest === '') return;

    const header = sectionHeader(rest);
    if (header) {
      section = header;
      return;
    }
    if (rest.startsWith('//') || rest.startsWith('#')) return;
    if (section === 'about') return;

    let lineSection: DeckSection = section;
    const sideboardPrefix = /^SB:\s*/i.exec(rest);
    if (sideboardPrefix) {
      lineSection = 'sideboard';
      rest = rest.slice(sideboardPrefix[0].length);
    }

    // "4" or "4x" on its own: a quantity with nothing to count.
    if (/^\d+\s*[xX]?$/.test(rest)) {
      skipped.push({ line, reason: SKIP_REASONS.noName });
      return;
    }

    let quantity = 1;
    const quantityMatch = QUANTITY.exec(rest);
    if (quantityMatch) {
      quantity = Number(quantityMatch[1]);
      rest = quantityMatch[2];
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      skipped.push({ line, reason: SKIP_REASONS.quantity });
      return;
    }

    rest = rest.replace(TAGS, '');

    let finish: DeckFinish | null = null;
    const finishMatch = FINISH_SUFFIX.exec(rest);
    if (finishMatch) {
      finish = finishMatch[1].toUpperCase() === 'F' ? 'foil' : 'etched';
      rest = rest.slice(0, finishMatch.index);
    }

    let setCode: string | null = null;
    let collectorNumber: string | null = null;
    const setMatch = SET_SUFFIX.exec(rest);
    if (setMatch && setMatch[1].trim() !== '') {
      rest = setMatch[1];
      setCode = setMatch[2].toLowerCase();
      collectorNumber = setMatch[3] ?? null;
    }

    const name = normaliseName(rest);
    if (name === '') {
      skipped.push({ line, reason: SKIP_REASONS.noName });
      return;
    }
    if (name.length > MAX_NAME_LENGTH) {
      skipped.push({ line, reason: SKIP_REASONS.nameTooLong });
      return;
    }

    cards.push({ line, quantity, name, setCode, collectorNumber, finish, section: lineSection });
  });

  return { cards, skipped };
}

/** "Sideboard", "Sideboard:", "// Sideboard", "SIDEBOARD (15)" → the section; otherwise null. */
function sectionHeader(line: string): DeckSection | 'about' | null {
  const word = line
    .replace(/^\/\/\s*/, '')
    .replace(/\s*\(\d+\)$/, '')
    .replace(/:$/, '')
    .replace(/\s+/g, '')
    .toLowerCase();
  return SECTION_HEADERS[word] ?? null;
}

/**
 * Normalises a card name the way card_catalog stores it: single spaces,
 * straight apostrophes and quotes, and " // " between the faces of split,
 * adventure and double-faced cards ("Fire/Ice" and "Fire // Ice" both become
 * "Fire // Ice").
 */
export function normaliseName(name: string): string {
  return name
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s*\/\/?\s*/g, ' // ')
    .replace(/\s+/g, ' ')
    .trim();
}
