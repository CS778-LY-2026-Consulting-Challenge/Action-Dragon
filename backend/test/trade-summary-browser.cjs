const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

module.exports = async function verifyTradeSummary({ db, web, requester, owner }) {
  const oracleId = randomUUID();
  const observed = new Date('2026-12-14T09:30:00Z');
  const print = (setCode, collectorNumber, priceUsd, priceUsdFoil) =>
    db.cardCatalog.create({
      data: {
        oracleId,
        name: 'Island',
        setCode,
        setName: 'Test Set ' + setCode.toUpperCase(),
        collectorNumber,
        lang: 'en',
        priceUsd,
        priceUsdFoil,
        priceUpdatedAt: observed,
      },
    });
  const first = await print('tua', '021', '1.25', '6.50');
  const second = await print('tub', '087', '9.99', null);

  const specs = [
    { cardId: first.id, finish: 'NONFOIL', condition: 'NM', quantity: 2 },
    { cardId: second.id, finish: 'FOIL', condition: 'LP', quantity: 1 },
    { cardId: first.id, finish: 'FOIL', condition: 'MP', quantity: 1 },
  ];
  const items = [];
  for (const spec of specs) {
    const response = await owner.ctx.request.post(web + '/api/items', {
      data: { ...spec, printingConfirmed: true, language: 'en', tradeQuantity: spec.quantity },
    });
    assert.equal(response.status(), 201);
    items.push({ itemId: (await response.json()).data.id, quantity: spec.quantity });
  }
  const created = await requester.ctx.request.post(web + '/api/trades/requests', {
    data: { items },
  });
  assert.equal(created.status(), 201);
  const trade = (await created.json()).data;
  assert.equal(trade.status, 'PENDING');
  assert.deepEqual(
    trade.items.map((l) => l.unitPriceUsd),
    ['1.25', null, '6.50'],
  );
  const path = web + '/trades/' + trade.id;
  async function read(person) {
    const page = await person.ctx.newPage();
    try {
      await page.goto(path);
      const summary = page.getByRole('region', { name: 'Trade summary' });
      await summary.waitFor();
      assert.equal(
        await page.getByRole('button', { name: 'Accept', exact: true }).count(),
        person === owner ? 1 : 0,
      );
      assert.equal(await summary.getByText('4 cards total').count(), 1);
      const rows = summary.getByRole('listitem');
      assert.equal(await rows.count(), 3);
      const expected = [
        ['TUA', '#021', 'Non-foil', 'Near Mint', '×2', 'USD 1.25'],
        ['TUB', '#087', 'Foil', 'Lightly Played', '×1', 'No reference price'],
        ['TUA', '#021', 'Foil', 'Moderately Played', '×1', 'USD 6.50'],
      ];
      for (const [index, fields] of expected.entries()) {
        const row = rows.nth(index);
        assert.equal(await row.getByRole('heading', { name: 'Island', exact: true }).count(), 1);
        const text = await row.innerText();
        for (const field of [...fields, 'English'])
          assert(text.includes(field), 'Missing ' + field);
        if (index === 1) assert(!text.includes('USD'));
        else
          assert.equal(await row.locator('time').getAttribute('datetime'), observed.toISOString());
      }
      return await summary.innerText();
    } finally {
      await page.close();
    }
  }
  const initial = await read(requester);
  await db.cardCatalog.update({
    where: { id: first.id },
    data: { priceUsd: '4.99', priceUsdFoil: '8.00', setName: 'Revised name' },
  });
  await db.cardCatalog.update({ where: { id: second.id }, data: { priceUsdFoil: '7.77' } });
  assert.equal(await read(owner), initial);
  assert.equal(await read(requester), initial);
  console.log(
    'PASS Trust and Safety: two signed-in players, same-name printings, normal/foil USD quotes, missing foil price, and identical pending summaries after a catalog refresh.',
  );
};
