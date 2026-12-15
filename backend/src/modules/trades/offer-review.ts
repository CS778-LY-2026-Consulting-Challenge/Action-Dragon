import { createHash } from 'node:crypto';

interface ReviewedCard {
  itemId: string;
  cardId: string;
  cardName: string;
  setCode: string | null;
  setName: string | null;
  collectorNumber: string | null;
  finish: string;
  condition: string;
  language: string | null;
  printingConfirmed: boolean;
  unitPriceUsd: string | null;
}

// Compare the terms shown in Nearby with the snapshot actually stored for this lot.
export function offerReviewKey(ownerId: string, line: ReviewedCard) {
  const terms = [
    ownerId,
    line.itemId,
    line.cardId,
    line.cardName,
    line.setCode,
    line.setName,
    line.collectorNumber,
    line.finish,
    line.condition,
    line.language,
    line.printingConfirmed,
    line.unitPriceUsd,
  ];
  return createHash('sha256').update(JSON.stringify(terms)).digest('hex');
}
