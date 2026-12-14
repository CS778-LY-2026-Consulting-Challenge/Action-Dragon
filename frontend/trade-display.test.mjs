import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('trade badges show availability and the signed-in player’s receipt progress', async () => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    logLevel: 'silent',
  });
  try {
    const { tradeDisplayStatus, TradeStatusBadge } = await server.ssrLoadModule(
      '/src/components/TradeDisplay.tsx',
    );
    const cases = [
      [{ status: 'PENDING' }, 'Pending'],
      [{ status: 'PENDING', itemUnavailable: true }, 'Card unavailable'],
      [{ status: 'ACCEPTED', viewerStatus: 'ACCEPTED' }, 'Accepted'],
      [
        { status: 'ACCEPTED', viewerStatus: 'ACCEPTED', awaitingYourReceipt: true },
        'Other player confirmed · Confirm when you receive your card',
      ],
      [
        { status: 'ACCEPTED', viewerStatus: 'COMPLETED' },
        'Receipt confirmed · Waiting for the other player',
      ],
      [{ status: 'COMPLETED', viewerStatus: 'COMPLETED' }, 'Completed'],
      [{ status: 'CANCELLED', itemUnavailable: true }, 'Cancelled'],
    ];
    for (const [trade, label] of cases) {
      const badge = createElement(TradeStatusBadge, { status: tradeDisplayStatus(trade) });
      assert.ok(renderToStaticMarkup(badge).includes('>' + label + '</span>'), label);
    }
  } finally {
    await server.close();
  }
});
