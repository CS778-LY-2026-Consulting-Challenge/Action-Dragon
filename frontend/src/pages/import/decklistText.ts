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

/**
 * The text with one 1-based line replaced. Every other line, and so every line
 * number, stays the same; an empty replacement leaves a blank line, which the
 * server ignores.
 */
export function replaceLine(text: string, line: number, replacement: string) {
  // Splitting on a captured group keeps the line breaks at the odd indexes.
  const parts = text.split(/(\r\n|\r|\n)/);
  const index = (line - 1) * 2;
  if (line < 1 || index >= parts.length) return text;
  parts[index] = replacement;
  return parts.join('');
}

/**
 * "4 Lightning Bolt": a line's quantity with another card name and no set
 * code, so it imports as any printing. An MTGO "SB:" prefix is kept, so the
 * line stays in the sideboard.
 */
export function rewriteLine(raw: string, quantity: number | null, name: string) {
  const sideboard = /^\s*SB:/i.test(raw) ? 'SB: ' : '';
  return `${sideboard}${quantity ?? 1} ${name}`;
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
