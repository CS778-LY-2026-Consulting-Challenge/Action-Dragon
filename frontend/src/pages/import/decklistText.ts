import type { DecklistPreviewLine } from '../../types/api';

/** Six lines from the design: four match, one has a typo and one an unknown set. */
export const EXAMPLE_DECKLIST = [
  '4 Lightning Bolt (2X2) 117',
  '2 Counterspell',
  '1 Sol Ring',
  '2 Lightning Helix (MKM) 218',
  '4 Lightening Bolt',
  '1 Brainstorm (XYZ) 12',
].join('\n');

const HEADERS =
  /^(\/\/\s*)?(about|deck|main|main ?deck|mainboard|sideboard|commanders?|companion|maybeboard|considering):?(\s*\(\d+\))?$/i;

/**
 * A rough count for the paste box ("6 lines · 14 cards"). The server's parser
 * decides what each line really is; this only skips blank lines, comments and
 * section headers.
 */
export function countDecklist(text: string) {
  let lines = 0;
  let cards = 0;
  for (const raw of splitLines(text)) {
    const line = raw.trim().replace(/^SB:\s*/i, '');
    if (!line || line.startsWith('//') || line.startsWith('#') || HEADERS.test(line)) continue;
    lines += 1;
    const quantity = /^(\d+)\s*[xX]?\s/.exec(line);
    cards += quantity ? Number(quantity[1]) : 1;
  }
  return { lines, cards };
}

/** The pasted text of a 1-based line number, as the server counts lines. */
export function lineText(text: string, line: number) {
  return (splitLines(text)[line - 1] ?? '').trim();
}

/** Character offsets of a 1-based line, for selecting it in the textarea. */
export function lineRange(text: string, line: number) {
  const lines = splitLines(text);
  let start = 0;
  for (let i = 0; i < line - 1 && i < lines.length; i += 1) {
    start += lines[i].length + 1;
  }
  return { start, end: start + (lines[line - 1]?.length ?? 0) };
}

function splitLines(text: string) {
  return text.split(/\r\n|\r|\n/);
}

/** "2X2 · #117" for a specific printing; null for any printing. */
export function printingCode(line: Pick<DecklistPreviewLine, 'setCode' | 'collectorNumber'>) {
  if (!line.setCode) return null;
  const set = line.setCode.toUpperCase();
  return line.collectorNumber ? `${set} · #${line.collectorNumber}` : set;
}

export const plural = (count: number, one: string, many = one + 's') =>
  `${count} ${count === 1 ? one : many}`;
