import type { CardPrinting } from '../../types/api';

export const setLabel = (printing: CardPrinting) =>
  printing.setName || printing.setCode.toUpperCase();

/** "Double Masters 2022 · 2X2 · #117" */
export function printingLabel(
  printing: Pick<CardPrinting, 'setName' | 'setCode' | 'collectorNumber'>,
) {
  const name = printing.setName ? printing.setName + ' · ' : '';
  return `${name}${printing.setCode.toUpperCase()} · #${printing.collectorNumber}`;
}

/** "2X2 #117", for short places such as messages. */
export const printingShort = (printing: CardPrinting) =>
  `${printing.setCode.toUpperCase()} #${printing.collectorNumber}`;

const finishNames: Record<string, string> = {
  nonfoil: 'Non-foil',
  foil: 'Foil',
  etched: 'Etched',
  glossy: 'Glossy',
};
export const finishName = (finish: string) => finishNames[finish] ?? finish;

export function releaseDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-NZ', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export const capitalise = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

const usdFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** "1.55" -> "$1.55". Returns null when there is no usable price. */
export function usd(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? usdFormat.format(n) : null;
}
