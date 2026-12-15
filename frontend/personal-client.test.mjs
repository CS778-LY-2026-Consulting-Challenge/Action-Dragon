import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

test('Collection and Trades clients preserve the paged envelope and direction cursor', async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    logLevel: 'silent',
  });
  try {
    const { getItems } = await server.ssrLoadModule('/src/api/client.ts');
    const { listTradeRequests, requestTrade, tradeCardNames } =
      await server.ssrLoadModule('/src/api/trades.ts');
    const signal = new AbortController().signal;
    const inventory = {
      items: [{ id: 'item-1', printingConfirmed: true, inDeck: false }],
      nextCursor: null,
    };
    const trades = { items: [{ id: 'trade-1', status: 'PENDING' }], nextCursor: 'another' };
    const fetch = t.mock.method(globalThis, 'fetch', async (url) =>
      Response.json({ message: 'ok', data: url === '/api/items' ? inventory : trades }),
    );
    assert.deepEqual(await getItems(signal), inventory);
    assert.deepEqual(await listTradeRequests('incoming', null, signal), trades);
    assert.deepEqual(await listTradeRequests('outgoing', 'x+y', signal), trades);
    assert.deepEqual(await listTradeRequests('incoming', 'next', signal, 'ACCEPTED'), trades);
    assert.deepEqual(
      fetch.mock.calls.map((call) => call.arguments[0]),
      [
        '/api/items',
        '/api/trades/requests?direction=incoming',
        '/api/trades/requests?direction=outgoing&cursor=x%2By',
        '/api/trades/requests?direction=incoming&status=ACCEPTED&cursor=next',
      ],
    );
    for (const {
      arguments: [, options],
    } of fetch.mock.calls) {
      assert.equal(options.credentials, 'include');
      assert.equal(options.signal, signal);
    }
    const lines = [
      { itemId: 'a', quantity: 2 },
      { itemId: 'b', quantity: 1 },
    ];
    await requestTrade(lines);
    const submit = fetch.mock.calls.at(-1).arguments;
    assert.equal(submit[0], '/api/trades/requests');
    assert.equal(submit[1].method, 'POST');
    assert.deepEqual(JSON.parse(submit[1].body), { items: lines });
    assert.equal(
      tradeCardNames({
        cardName: 'Island',
        items: [
          { ...lines[0], cardName: 'Island' },
          { ...lines[1], cardName: 'Forest' },
        ],
      }),
      'Island ×2, Forest ×1',
    );
  } finally {
    await server.close();
  }
});

test('personal calls use the shared transport and preserve the card client contract', async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    logLevel: 'silent',
  });
  try {
    const { getDashboard, getChatHistory, sendMessage } =
      await server.ssrLoadModule('/src/api/personal.ts');
    const { searchCards } = await server.ssrLoadModule('/src/api/cards.ts');
    const { request, ApiError } = await server.ssrLoadModule('/src/api/client.ts');
    let next = () => Response.json({ data: { ok: true }, message: 'ok' });
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => next());
    const signal = new AbortController().signal;
    assert.deepEqual(await getDashboard(signal), { ok: true });
    await getChatHistory('trade/one', { limit: 2, before: 'a+b' }, signal);
    await sendMessage('trade/one', 'hello', signal);
    await searchCards({ oracleId: 'some-id' }, signal);
    const calls = fetchMock.mock.calls.map((call) => call.arguments);
    assert.deepEqual(
      calls.map(([url]) => url),
      [
        '/api/dashboard/summary',
        '/api/trades/requests/trade%2Fone/messages?before=a%2Bb&limit=2',
        '/api/trades/requests/trade%2Fone/messages',
        '/api/cards/search?oracleId=some-id',
      ],
    );
    assert.ok(calls.every(([, init]) => init.credentials === 'include' && init.signal === signal));
    assert.equal(calls[2][1].method, 'POST');
    assert.deepEqual(JSON.parse(calls[2][1].body), { content: 'hello' });
    next = () => new Response(null, { status: 204 });
    assert.equal(await request('/wishlist/id', { method: 'DELETE' }), undefined);
    next = () => Response.json({ message: ['invalid sender', 'invalid content'] }, { status: 400 });
    await assert.rejects(
      getDashboard(),
      (e) =>
        e instanceof ApiError &&
        e.status === 400 &&
        e.message === 'invalid sender · invalid content',
    );
    next = () => new Response('gateway error', { status: 502, statusText: 'Bad Gateway' });
    await assert.rejects(
      getDashboard(),
      (e) => e instanceof ApiError && e.status === 502 && e.message === 'Bad Gateway',
    );
    next = () => Response.json({ status: 'ok' });
    await assert.rejects(
      getDashboard(),
      (e) => e instanceof ApiError && e.message === 'Invalid API response',
    );
  } finally {
    await server.close();
  }
});
