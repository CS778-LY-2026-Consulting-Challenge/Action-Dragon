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
  const area = await db.area.findFirstOrThrow();
  for (const actor of [owner, requester]) {
    const enabled = await actor.ctx.request.patch(web + '/api/users/me/location', {
      data: { areaId: area.id, locationOptIn: true },
    });
    assert.equal(enabled.status(), 200);
  }
  const wish = await requester.ctx.request.post(web + '/api/wishlist', { data: { oracleId } });
  assert.equal(wish.status(), 201);
  const wishId = (await wish.json()).data.id;
  const lotPath = web + '/api/items/' + items[1].itemId;
  const setDeck = async (inDeck) =>
    assert.equal((await owner.ctx.request.patch(lotPath, { data: { inDeck } })).status(), 200);
  await setDeck(true);
  const matches = async () =>
    (
      await (
        await requester.ctx.request.get(web + '/api/trades/matches?wishlistItemId=' + wishId)
      ).json()
    ).data.items;
  assert(!(await matches()).some((row) => row.itemId === items[1].itemId));
  const counts = async () =>
    (await (await requester.ctx.request.get(web + '/api/trades/matches/counts')).json()).data
      .counts[wishId];
  assert.equal(await counts(), 2);
  assert.equal(
    (await requester.ctx.request.post(web + '/api/trades/requests', { data: { items } })).status(),
    404,
  );
  await setDeck(false);
  assert.equal(await counts(), 3);
  const nearby = await requester.ctx.newPage();
  let trade;
  try {
    await nearby.goto(web + '/nearby?wishlistItemId=' + wishId);
    for (const version of [
      /TUA.*#021.*Non-foil.*Near Mint/,
      /TUB.*#087.*Foil.*Lightly Played/,
      /TUA.*#021.*Foil.*Moderately Played/,
    ]) {
      await nearby.getByRole('checkbox', { name: version }).waitFor();
      assert(await nearby.getByText(version).isVisible());
    }
    const single = nearby.getByRole('button', { name: 'Review request', exact: true }).first();
    await single.click();
    await nearby.getByRole('button', { name: 'Edit selection' }).click();
    for (const checkbox of await nearby.getByRole('checkbox').all()) await checkbox.check();
    await nearby
      .getByRole('article')
      .filter({ hasText: /TUA.*Non-foil/ })
      .getByRole('spinbutton')
      .fill('2');
    await nearby.getByRole('button', { name: 'Review selected cards' }).click();
    await nearby.getByText('USD 9.00 · 3 of 4 copies priced', { exact: true }).waitFor();
    assert((await matches()).every((m) => !m.activeRequestId));
    // A price refresh between review and send must roll back every card in the basket.
    await db.cardCatalog.update({ where: { id: first.id }, data: { priceUsd: '1.26' } });
    await nearby.getByRole('button', { name: 'Send trade request' }).click();
    await nearby.getByRole('alert').filter({ hasText: 'This offer changed' }).waitFor();
    assert((await matches()).every((m) => !m.activeRequestId));
    await db.cardCatalog.update({ where: { id: first.id }, data: { priceUsd: '1.25' } });
    await nearby.reload();
    // Select in a known order so the saved multi-card summary can be compared line by line.
    for (const version of [/TUA.*Non-foil/, /TUB.*Foil/, /TUA.*Foil.*Moderately Played/])
      await nearby.getByRole('checkbox', { name: version }).check();
    await nearby
      .getByRole('article')
      .filter({ hasText: /TUA.*Non-foil/ })
      .getByRole('spinbutton')
      .fill('2');
    await nearby.getByRole('button', { name: 'Review selected cards' }).click();
    const sent = nearby.waitForResponse(
      (r) => r.url().endsWith('/api/trades/requests') && r.request().method() === 'POST',
    );
    await nearby.getByRole('button', { name: 'Send trade request' }).click();
    const response = await sent;
    assert.equal(response.status(), 201);
    trade = (await response.json()).data;
    await nearby.goto(web + '/trades?direction=outgoing');
    await nearby.getByLabel('Status', { exact: true }).selectOption('PENDING');
    await nearby
      .getByRole('listitem')
      .filter({ hasText: trade.id })
      .getByText('View details')
      .click();
    await nearby.getByText('Back to trade requests').click();
    assert.equal(await nearby.getByLabel('Status', { exact: true }).inputValue(), 'PENDING');
    await nearby.getByLabel('Status', { exact: true }).selectOption('DECLINED');
    await nearby
      .getByRole('region', { name: 'Outgoing requests' })
      .getByRole('button', { name: 'Refresh' })
      .waitFor();
    await nearby.waitForFunction(
      () => !document.body.textContent.includes('Loading outgoing requests'),
    );
    assert.equal(await nearby.getByText(trade.id, { exact: true }).count(), 0);
  } finally {
    await nearby.close();
  }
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
  const api = web + '/api/trades/requests/' + trade.id;
  const accept = () => owner.ctx.request.patch(api, { data: { status: 'ACCEPTED' } });
  await setDeck(true);
  assert.equal((await accept()).status(), 409);
  assert.equal((await (await requester.ctx.request.get(api)).json()).data.itemUnavailable, true);
  await setDeck(false);
  const initial = await read(requester);
  await db.cardCatalog.update({
    where: { id: first.id },
    data: { priceUsd: '4.99', priceUsdFoil: '8.00', setName: 'Revised name' },
  });
  await db.cardCatalog.update({ where: { id: second.id }, data: { priceUsdFoil: '7.77' } });
  assert.equal(await read(owner), initial);
  assert.equal(await read(requester), initial);
  const ownerPage = await owner.ctx.newPage(),
    requesterPage = await requester.ctx.newPage();
  const setPrinting = async (confirmed) =>
    assert.equal(
      (
        await owner.ctx.request.patch(web + '/api/items/' + items[0].itemId, {
          data: { printingConfirmed: confirmed },
        })
      ).status(),
      200,
    );
  const inspect = async (actor) => (await (await actor.ctx.request.get(api)).json()).data;
  const reviewButton = (page) =>
    page.getByRole('button', { name: 'I reviewed the updated printing' });
  try {
    await setPrinting(false);
    const revised = await inspect(owner);
    assert.equal(revised.items[0].unitPriceUsd, null);
    assert.equal(revised.items[0].printingConfirmed, false);
    assert.equal((await accept()).status(), 409);
    for (const page of [ownerPage, requesterPage]) {
      await page.goto(path);
      await page.getByText('Printing confirmation withdrawn').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Accept', exact: true }).count(), 0);
    }
    await requesterPage.getByRole('button', { name: 'I reviewed the updated printing' }).click();
    await requesterPage.getByText(/Requester: Reviewed/).waitFor();
    assert.equal((await accept()).status(), 409);
    await setPrinting(true);
    await setPrinting(false);
    assert.equal(
      (
        await requester.ctx.request.patch(api, {
          data: { reviewRevision: revised.printingReview.revision },
        })
      ).status(),
      409,
    );
    const latest = await inspect(owner);
    assert(!latest.printingReview.ownerReviewed && !latest.printingReview.requesterReviewed);
    await Promise.all([ownerPage.reload(), requesterPage.reload()]);
    await reviewButton(ownerPage).click();
    await ownerPage.getByText(/Owner: Reviewed/).waitFor();
    assert.equal((await accept()).status(), 409);
    await reviewButton(requesterPage).click();
    const ownerAccept = ownerPage.getByRole('button', { name: 'Accept', exact: true });
    await ownerAccept.click();
    await ownerPage.getByText('Accepted', { exact: true }).waitFor();
    assert.equal((await inspect(requester)).status, 'ACCEPTED');
  } finally {
    await Promise.all([ownerPage.close(), requesterPage.close()]);
  }
  console.log(
    'PASS Nearby distinguishes same-name lots, excludes in-deck stock and blocks stale requests. Both accounts reviewed the same revision before acceptance.',
  );
  console.log(
    'PASS Trust and Safety: two signed-in players, same-name printings, normal/foil USD quotes, missing foil price, and identical pending summaries after a catalog refresh.',
  );
};
