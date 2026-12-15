import type { TradeCard } from '../../api/trades';
import { TradeTime } from '../../components/TradeDisplay';
import { CONDITIONS, finishLabel, LANGUAGES } from '../collection/ItemFields';

export function TradeSafetySummary({ items }: { items: TradeCard[] }) {
  const total = items.reduce((sum, line) => sum + line.quantity, 0);
  return (
    <section aria-labelledby="trade-summary" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="trade-summary" className="text-lg font-semibold">
          Trade summary
        </h3>
        <span className="text-sm text-muted">
          {total} {total === 1 ? 'card' : 'cards'} total
        </span>
      </div>
      <ul className="divide-y divide-white/10 rounded-xl border border-white/10 px-4">
        {items.map((line) => {
          const language = line.language || line.catalogLanguage;
          const printing = [
            line.setName,
            line.setCode?.toUpperCase(),
            line.collectorNumber && '#' + line.collectorNumber,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <li key={line.itemId} className="space-y-2 py-4">
              <div className="flex items-baseline justify-between gap-3">
                <h4 className="break-words font-semibold">{line.cardName}</h4>
                <span aria-label={'Quantity: ' + line.quantity} className="shrink-0 font-semibold">
                  ×{line.quantity}
                </span>
              </div>
              <p className="break-words">
                {printing || 'Printing unavailable'}
                {(line.printingChanged || !line.printingConfirmed) && (
                  <span className="ml-2 text-sm text-amber-200">
                    {line.printingChanged
                      ? line.printingConfirmed
                        ? 'Printing reconfirmed'
                        : 'Printing confirmation withdrawn'
                      : 'Printing unconfirmed'}
                  </span>
                )}
              </p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
                <div>
                  <dt className="text-muted">Finish</dt>
                  <dd>{finishLabel(line.finish)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Language</dt>
                  <dd>
                    {LANGUAGES.find(([code]) => code === language)?.[1] ||
                      language?.toUpperCase() ||
                      'Unknown'}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Condition</dt>
                  <dd>{CONDITIONS.find((c) => c.value === line.condition)?.label ?? 'Unknown'}</dd>
                </div>
                <div>
                  <dt className="text-muted">Scryfall per card</dt>
                  <dd>
                    {line.unitPriceUsd == null ? (
                      'No reference price'
                    ) : (
                      <>
                        <span className="font-semibold">USD {line.unitPriceUsd}</span>
                        <span className="block text-xs text-muted">
                          {line.priceObservedAt ? (
                            <>
                              Recorded <TradeTime value={line.priceObservedAt} />
                            </>
                          ) : (
                            'Date unavailable'
                          )}
                        </span>
                      </>
                    )}
                  </dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
