const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

module.exports = async function tradeChatSafety({ a, b, c, db, web, tradeId }) {
  const path = '/api/trades/requests/' + tradeId;
  const oracleId = randomUUID();
  const card = await db.cardCatalog.create({
    data: {
      oracleId,
      name: 'Trade safety fixture',
      setCode: 'safe',
      collectorNumber: '1',
    },
  });
  const area = await db.area.findFirstOrThrow();
  async function fixture(person) {
    const api = person.ctx.request;
    assert.equal(
      (
        await api.patch(web + '/api/users/me/location', {
          data: { areaId: area.id, locationOptIn: true },
        })
      ).status(),
      200,
    );
    const wish = await api.post(web + '/api/wishlist', { data: { oracleId } });
    const lot = await api.post(web + '/api/items', {
      data: { cardId: card.id, quantity: 2, tradeQuantity: 2 },
    });
    assert.equal(wish.status(), 201);
    assert.equal(lot.status(), 201);
    return { wish: (await wish.json()).data.id, lot: (await lot.json()).data.id };
  }
  const [af, bf, cf] = await Promise.all([a, b, c].map(fixture));
  const ids = async (person, wish) => {
    const response = await person.ctx.request.get(
      web + '/api/trades/matches?wishlistItemId=' + wish,
    );
    assert.equal(response.status(), 200);
    return (await response.json()).data.items.map((row) => row.itemId).sort();
  };
  const count = async (person, wish) =>
    (await (await person.ctx.request.get(web + '/api/trades/matches/counts')).json()).data.counts[
      wish
    ] ?? 0;
  const sendTrade = (person, data) =>
    person.ctx.request.post(web + '/api/trades/requests', { data });
  const button = (page, name) => page.getByRole('button', { name, exact: true });
  assert.deepEqual(await ids(b, bf.wish), [af.lot, cf.lot].sort());
  const page = await a.ctx.newPage();
  try {
    await page.goto(web + '/trades/' + tradeId + '/chat');
    await button(page, 'Report player').click();
    await page.getByLabel('Reason for reporting').selectOption('SUSPECTED_SCAM');
    await button(page, 'Submit report').click();
    await page.getByText('Report submitted.').waitFor();
    const report = await db.tradeReport.findFirstOrThrow({ where: { tradeId } });
    assert.deepEqual(
      [report.reporterId, report.reportedId, report.reason],
      [a.user.id, b.user.id, 'SUSPECTED_SCAM'],
    );
    assert.equal(await count(a, af.wish), 2);
    await button(page, 'Block player').click();
    await button(page, 'Cancel').click();
    assert.equal(await count(b, bf.wish), 2);
    await button(page, 'Block player').click();
    await button(page, 'Confirm block').click();
    await button(page, 'Unblock player').waitFor();
    await page.reload();
    await button(page, 'Unblock player').waitFor();
    assert.equal(
      await page.getByRole('textbox', { name: 'Message', exact: true }).isDisabled(),
      true,
    );
    assert.deepEqual(await ids(a, af.wish), [cf.lot]);
    assert.deepEqual(await ids(b, bf.wish), [cf.lot]);
    assert.equal(await count(b, bf.wish), 1);
    assert.equal((await sendTrade(b, { itemId: af.lot })).status(), 409);
    assert.equal((await sendTrade(a, { items: [{ itemId: bf.lot, quantity: 1 }] })).status(), 409);
    assert.equal(
      await db.tradeRequest.count({ where: { requesterId: b.user.id, itemId: af.lot } }),
      0,
    );
    assert.equal((await sendTrade(c, { itemId: af.lot })).status(), 201);
    const notices = () =>
      db.notification.count({ where: { tradeRequestId: tradeId, type: 'MESSAGE_RECEIVED' } });
    const beforeBlockedSend = await notices();
    assert.equal(
      (
        await b.ctx.request.post(web + path + '/messages', { data: { content: 'blocked message' } })
      ).status(),
      409,
    );
    assert.equal(await notices(), beforeBlockedSend);
    const history = await b.ctx.request.get(web + path + '/messages');
    assert.equal(history.status(), 200);
    assert((await history.json()).data.items.length > 0);
    assert.equal((await c.ctx.request.put(web + path + '/block')).status(), 404);
    assert.equal(
      (
        await c.ctx.request.post(web + path + '/reports', { data: { reason: 'HARASSMENT' } })
      ).status(),
      404,
    );
    // Removing one player's block must respect an independent block in the other direction.
    assert.equal((await b.ctx.request.put(web + path + '/block')).status(), 200);
    await button(page, 'Unblock player').click();
    await button(page, 'Confirm unblock').click();
    await page.getByText('Your block was removed.').waitFor();
    assert.deepEqual(await ids(a, af.wish), [cf.lot]);
    assert.equal((await b.ctx.request.delete(web + path + '/block')).status(), 200);
    assert.equal(await count(a, af.wish), 2);
    assert.equal((await sendTrade(b, { itemId: af.lot })).status(), 201);
    console.log(
      'PASS three-player chat reports, bilateral blocks, matching counts, stale requests, history and unblock.',
    );
  } finally {
    await page.close();
  }
};
