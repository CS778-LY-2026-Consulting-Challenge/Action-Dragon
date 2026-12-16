// Run with prepare-personal-db.cjs to use fresh, isolated fixtures.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const path = require('node:path');
const net = require('node:net');
const { JwtService } = require('@nestjs/jwt');
const { Client } = require('pg');
const { PrismaClient } = require('@prisma/client');
require('dotenv').config();

async function run() {
  assert.equal(process.env.NODE_ENV, 'test');
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  assert.match(url.pathname, /^\/action_dragon_personal_test_[0-9a-f]{12}$/);
  const db = new PrismaClient();
  const secret = randomBytes(32).toString('hex');
  const jwt = new JwtService({ secret });
  const id = (n) => 'ad000001-0000-4000-8000-' + String(n).padStart(12, '0');
  const session = (n) =>
    'actiondragon.access_token=' + jwt.sign({ sub: id(n) }, { expiresIn: '5m' });
  const probe = net.createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const port = String(probe.address().port);
  await new Promise((resolve) => probe.close(resolve));
  const base = 'http://127.0.0.1:' + port + '/api';
  const app = spawn(process.execPath, ['dist/main.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: port, JWT_SECRET: secret },
    stdio: 'ignore',
  });
  let requests = 0;
  async function check(route, status, { cookie, body, expected, method = 'GET' } = {}) {
    const response = await fetch(base + route, {
      method,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(expected ? { 'X-Expected-User-Id': expected } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(response.status, status, method + ' ' + route);
    requests++;
    if (status === 204) {
      assert.equal(await response.text(), '');
      return;
    }
    const result = await response.json();
    if (status >= 400) {
      assert.equal(result.statusCode, status);
      assert.ok(
        (typeof result.message === 'string' && result.message.length > 0) ||
          (Array.isArray(result.message) &&
            result.message.length > 0 &&
            result.message.every((m) => typeof m === 'string' && m.length > 0)),
        'Error contract requires a message',
      );
      assert.ok(!('stack' in result));
      return;
    }
    assert.equal(result.message, 'ok');
    return result.data;
  }

  try {
    for (let i = 0; i < 100; i++) {
      if (app.exitCode !== null) throw Error('Server failed to start');
      if (
        await fetch(base + '/health')
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await delay(150);
    }
    const A = session(10),
      B = session(11),
      C = session(12);
    const route = (n) => '/trades/requests/' + id(n) + '/messages';
    const post = (n, cookie, body, status) =>
      check(route(n), status, { method: 'POST', cookie, body });
    const dash = '/dashboard/summary';
    const expired = 'actiondragon.access_token=' + jwt.sign({ sub: id(10) }, { expiresIn: -60 });
    for (const path of [dash, '/auth/me', route(60)]) await check(path, 401, { cookie: expired });
    await post(60, expired, { content: 'expired session' }, 401);
    for (const path of ['/items', '/wishlist', '/trades/requests', '/trades/matches'])
      await check(path, 401);
    await check('/import/decklist', 401, { method: 'POST', body: {} });
    await check('/trades/matches', 403, { cookie: C });
    const me = await check(dash, 200, { cookie: A });
    assert.deepEqual(me.user, { id: id(10), displayName: 'Fixture 10', avatarUrl: null });
    assert.equal(me.totalCards, 21);
    assert.deepEqual(
      me.recentItems.map((x) => x.id),
      [106, 105, 104, 103, 102].map(id),
    );
    assert.equal(me.openRequests, 2);
    assert.equal((await check(dash, 200, { cookie: B })).openRequests, 2);
    const empty = await check(dash, 200, { cookie: C });
    assert.equal(empty.totalCards, 0);
    assert.deepEqual(empty.recentItems, []);
    assert.equal(empty.openRequests, 0);
    await check(dash, 401);
    await check(route(60), 401);
    await post(60, undefined, { content: 'no session' }, 401);
    for (const n of [60, 999]) {
      await check(route(n), 404, { cookie: C });
      await post(n, C, { content: 'unrelated' }, 404);
    }
    await check(route(999), 404, { cookie: A });
    await post(999, A, { content: 'missing' }, 404);
    await check('/trades/requests/invalid/messages', 400, { cookie: A });
    const baseline = await db.message.count();
    for (const body of [
      {},
      { content: '' },
      { content: null },
      { content: 123 },
      { content: [] },
      { content: '   \n' },
      { content: '\u0085' },
      { content: 'a\u0000b' },
      { content: '\ud800' },
      { content: '🐉'.repeat(2001) },
      { content: 'forge', senderId: id(11) },
    ]) {
      await post(60, A, body, 400);
    }
    for (const n of [61, 62, 63, 64]) {
      await post(n, A, { content: 'closed' }, 409);
      await check(route(n), 200, { cookie: B });
    }
    assert.equal(await db.message.count(), baseline);
    const sent = await post(60, A, { content: '  hello B 🐉  ' }, 201);
    assert.deepEqual(
      Object.keys(sent).sort(),
      ['id', 'tradeRequestId', 'senderId', 'content', 'createdAt'].sort(),
    );
    assert.equal(sent.senderId, id(10));
    assert.equal(sent.tradeRequestId, id(60));
    assert.equal(sent.content, 'hello B 🐉');
    assert.equal(new Date(sent.createdAt).toISOString(), sent.createdAt);
    const reply = await post(60, B, { content: '🐉'.repeat(2000) }, 201);
    assert.equal(reply.senderId, id(11));
    const stored = await db.message.findUniqueOrThrow({ where: { id: reply.id } });
    assert.equal(stored.content, reply.content);
    for (const cookie of [A, B]) {
      const page = await check(route(60), 200, { cookie });
      assert.ok(page.items.some((row) => row.id === sent.id));
      assert.ok(page.items.some((row) => row.id === reply.id));
    }
    const activity = '/dashboard/activity?tradeIds=' + id(60);
    const inbox = '/notifications';
    const ack = (cookie, expected, messageIds, status = 200) =>
      check(route(60) + '/read', status, {
        method: 'PATCH',
        cookie,
        expected,
        body: { messageIds },
      });
    const note = (path, cookie, expected, status = 200) =>
      check(inbox + path, status, { method: 'PATCH', cookie, expected, body: {} });
    await check(activity, 401);
    await check(inbox, 401);
    await check('/dashboard/activity?tradeIds=bad', 400, { cookie: A });
    const aActivity = await check(activity, 200, { cookie: A });
    const bActivity = await check(activity, 200, { cookie: B });
    assert.equal(aActivity.unreadMessages, 2);
    assert.equal(bActivity.unreadMessages, 2);
    assert.equal(bActivity.conversations[0].unreadCount, 1);
    assert.equal(bActivity.incomingPendingRequests, 1);
    assert.equal(aActivity.outgoingPendingRequests, 1);
    assert.deepEqual((await check(activity, 200, { cookie: C })).conversations, []);
    const unread = await check(route(60) + '?unreadOnly=true', 200, { cookie: B });
    assert.deepEqual(
      unread.items.map((m) => m.id),
      [sent.id],
    );
    assert.equal(unread.items[0].unread, true);
    assert.equal('readAt' in unread.items[0], false);
    await ack(B, id(11), [], 400);
    await ack(B, id(11), [sent.id, sent.id], 400);
    await ack(B, undefined, [sent.id], 400);
    await ack(B, id(10), [sent.id], 409);
    await ack(C, id(12), [sent.id], 404);
    await ack(B, id(11), [sent.id, id(71)], 404);
    await ack(B, id(11), [sent.id, reply.id], 404);
    assert.equal((await check(activity, 200, { cookie: B })).unreadMessages, 2);
    const bInbox = await check(inbox, 200, { cookie: B });
    assert.equal(bInbox.unreadTotal, 1);
    assert.equal(bInbox.unreadTradeEvents, 0);
    const firstPath = '/' + bInbox.items[0].id + '/read';
    await note(firstPath, C, id(12), 404);
    await note('/read-all', B, id(10), 409);
    assert.equal((await note('/read-all', B, id(11))).updatedCount, 1);
    assert.equal((await note('/read-all', B, id(11))).updatedCount, 0);
    assert.equal((await check(activity, 200, { cookie: B })).unreadMessages, 2);
    const simultaneous = await Promise.all([ack(B, id(11), [sent.id]), ack(B, id(11), [sent.id])]);
    assert.deepEqual(simultaneous.map((x) => x.updatedCount).sort(), [0, 1]);
    assert.equal((await check(activity, 200, { cookie: B })).unreadMessages, 1);
    assert.equal((await ack(A, id(10), [reply.id])).updatedCount, 1);
    assert.equal((await check(inbox, 200, { cookie: A })).unreadTotal, 0);
    assert.equal((await check(dash, 200, { cookie: B })).unreadMessages, 1);
    const sameTime = new Date('2090-02-01T00:00:00Z');
    const tied = [];
    for (const content of ['one', 'two']) {
      const row = await db.message.create({
        data: { tradeRequestId: id(60), senderId: id(11), content, createdAt: sameTime },
      });
      tied.push(row.id);
    }
    const first = await check(route(60) + '?limit=1', 200, { cookie: A });
    const second = await check(route(60) + '?limit=1&before=' + first.nextCursor, 200, {
      cookie: B,
    });
    assert.deepEqual([second.items[0].id, first.items[0].id], tied.sort());
    const terminal = await check(route(60) + '?limit=100&before=' + second.nextCursor, 200, {
      cookie: A,
    });
    assert.equal(terminal.nextCursor, null);
    assert.equal(terminal.items.length, 3);
    await check(route(61) + '?before=' + first.nextCursor, 400, { cookie: A });
    for (const query of ['before=broken', 'limit=0', 'limit=101', 'unknown=1'])
      await check(route(60) + '?' + query, 400, { cookie: A });

    // Hold a real, uncommitted status transition. Wait for the application query to block
    // on this connection before committing, so the assertion does not rely on a timer race.
    const blocker = new Client({ connectionString: url.href });
    await blocker.connect();
    let waiting;
    try {
      await blocker.query('BEGIN');
      await blocker.query("UPDATE trade_requests SET status='CANCELLED' WHERE id=$1", [id(60)]);
      const count = await db.message.count();
      waiting = post(60, B, { content: 'racing the cancellation' }, 409);
      waiting.catch(() => {}); // The result is awaited below, including on diagnostic failures.
      let blocked = false;
      for (let i = 0; i < 100; i++) {
        // Refresh PostgreSQL's transaction-local activity snapshot before each lock probe.
        await blocker.query('SELECT pg_stat_clear_snapshot()');
        const result = await blocker.query(
          "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND pg_backend_pid()=ANY(pg_blocking_pids(pid)) AND query LIKE '%FOR SHARE%') AS blocked",
        );
        if (result.rows[0].blocked) {
          blocked = true;
          break;
        }
        await delay(20);
      }
      assert.ok(blocked, 'Expected send to wait on the trade row lock');
      await blocker.query('COMMIT');
      await waiting;
      assert.equal(await db.message.count(), count);
      await check(route(60), 200, { cookie: A });
    } finally {
      await blocker.end();
      if (waiting) await waiting;
    }
    const constraints = await db.$queryRawUnsafe(
      "select contype::text AS kind,count(*)::int AS count from pg_constraint where connamespace='public'::regnamespace and conrelid <> '_prisma_migrations'::regclass and contype in ('p','f','c') group by contype",
    );
    assert.deepEqual(Object.fromEntries(constraints.map((x) => [x.kind, x.count])), {
      p: 12,
      f: 19,
      c: 13,
    });
    await assert.rejects(
      db.message.create({
        data: { tradeRequestId: id(60), senderId: id(12), content: 'third party' },
      }),
      (err) => err.code === 'P2004' || /participant|sender/i.test(err.message),
    );
    await assert.rejects(
      db.item.update({ where: { id: id(41) }, data: { tradeQuantity: 999 } }),
      (err) => err.code === 'P2004' || /items_stock/.test(err.message),
    );
    console.log('Row-lock race, persistence, constraints and dashboard isolation passed.');

    const byOracle = await check('/cards/search?oracleId=' + id(90), 200);
    assert.equal(byOracle.items[0].id, id(20));
    const created = await check('/trades/requests', 201, {
      cookie: C,
      method: 'POST',
      body: { itemId: id(41) },
    });
    assert.equal(created.status, 'PENDING');
    assert.equal(created.venue, null);
    assert.equal(created.owner.id, id(11));
    const outgoing = await check('/trades/requests?direction=outgoing&status=PENDING', 200, {
      cookie: C,
    });
    assert.deepEqual(
      outgoing.items.map((row) => row.id),
      [created.id],
    );
    // Trade 60 was cancelled under a row lock above. The new C → B request is still pending.
    for (const [cookie, expected] of [
      [A, 1],
      [B, 2],
      [C, 1],
    ]) {
      const dashboard = await check(dash, 200, { cookie });
      const listed = await check('/trades/requests', 200, { cookie });
      assert.equal(listed.nextCursor, null);
      const open = listed.items.filter((trade) => ['PENDING', 'ACCEPTED'].includes(trade.status));
      assert.equal(open.length, expected);
      assert.equal(dashboard.openRequests, open.length);
    }
    const stock = await db.item.findUniqueOrThrow({ where: { id: created.itemId } });
    assert.deepEqual([stock.quantity, stock.tradeQuantity], [3, 1]);

    // A new conversation starts empty even when the owner already has other conversations.
    const newRoom = '/trades/requests/' + created.id + '/messages';
    assert.deepEqual(await check(newRoom, 200, { cookie: C }), { items: [], nextCursor: null });
    await check(newRoom, 409, { cookie: B, method: 'POST', body: { content: 'pending' } });
    assert.equal(await db.message.count({ where: { tradeRequestId: created.id } }), 0);
    const closedHistory = await check(route(60), 200, { cookie: A });
    for (const row of [sent, reply])
      assert.ok(
        closedHistory.items.some(
          (saved) =>
            saved.id === row.id && saved.senderId === row.senderId && saved.content === row.content,
        ),
      );

    // Direct fixture mutation isolates the dashboard read path from the Items API.
    const addition = await db.item.create({
      data: {
        collectionId: id(30),
        cardId: id(20),
        quantity: 4,
        tradeQuantity: 1,
        printingConfirmed: true,
        inDeck: false,
      },
    });
    const inventory = await check('/items', 200, { cookie: A });
    assert.equal(inventory.nextCursor, null);
    const added = inventory.items.find((row) => row.id === addition.id);
    assert.ok(added);
    assert.deepEqual([added.printingConfirmed, added.inDeck], [true, false]);
    const updated = await check(dash, 200, { cookie: A });
    assert.equal(updated.totalCards, me.totalCards + 4);
    assert.equal(
      updated.totalCards,
      inventory.items.reduce((sum, row) => sum + row.quantity, 0),
    );
    assert.deepEqual(
      [updated.recentItems[0].id, updated.recentItems[0].quantity, updated.recentItems[0].cardName],
      [addition.id, added.quantity, added.card.name],
    );
    assert.equal((await check(dash, 200, { cookie: B })).totalCards, 6);
    await db.item.update({ where: { id: addition.id }, data: { archivedAt: new Date() } });
    const restored = await check(dash, 200, { cookie: A });
    assert.equal(restored.totalCards, me.totalCards);
    assert.deepEqual(restored.recentItems, me.recentItems);
    assert.ok(
      !(await check('/items', 200, { cookie: A })).items.some((row) => row.id === addition.id),
    );
    console.log(
      'PASS trade-list/dashboard counts, separate and closed chat histories, stock/archive consistency.',
    );
    console.log(
      'HTTP_SAMPLES ' +
        JSON.stringify({
          dashboard: { data: me, message: 'ok' },
          history: { data: first, message: 'ok' },
          send: { data: sent, message: 'ok' },
        }),
    );

    // Verify duplicate increments for the authenticated owner.
    const itemBody = { cardId: id(20), collectionId: id(30), language: 'it', quantity: 2 };
    const newItem = await check('/items', 201, { method: 'POST', cookie: A, body: itemBody });
    const more = await check('/items', 200, { method: 'POST', cookie: A, body: itemBody });
    assert.equal(newItem.quantity, 2);
    assert.equal(more.id, newItem.id);
    assert.equal(more.quantity, 4);
    assert.equal((await check(dash, 200, { cookie: A })).totalCards, me.totalCards + 4);
    assert.equal((await check(dash, 200, { cookie: B })).totalCards, 6);

    // Complete the real C → B request above. No seeded COMPLETED row counts as a transfer.
    const detail = '/trades/requests/' + created.id;
    const change = (cookie, body, status = 200) =>
      check(detail, status, { cookie, method: 'PATCH', body });
    const complete = { status: 'COMPLETED' };
    async function verifySettlement(label, settled) {
      const summary = [];
      for (const [cookie, cards, open] of [
        [A, 25, 1],
        [B, settled ? 5 : 6, settled ? 1 : 2],
        [C, settled ? 1 : 0, settled ? 0 : 1],
      ]) {
        const home = await check(dash, 200, { cookie });
        const lots = await check('/items', 200, { cookie });
        assert.equal(lots.nextCursor, null);
        assert.deepEqual([home.totalCards, home.openRequests], [cards, open]);
        assert.equal(
          lots.items.reduce((sum, row) => sum + row.quantity, 0),
          cards,
        );
        if (cookie === B) {
          const source = lots.items.find((row) => row.id === created.itemId);
          assert.deepEqual([source.quantity, source.tradeQuantity], settled ? [2, 0] : [3, 1]);
          assert.equal(
            home.recentItems.find((row) => row.id === source.id).quantity,
            source.quantity,
          );
        }
        if (cookie === C) {
          assert.equal(home.recentItems.length, settled ? 1 : 0);
          if (settled) {
            const [received] = lots.items;
            assert.deepEqual(
              [received.cardId, received.quantity, received.tradeQuantity],
              [id(20), 1, 0],
            );
            assert.equal(home.recentItems[0].id, received.id);
          }
        }
        summary.push([home.totalCards, home.openRequests]);
      }
      console.log('PASS settlement', label, 'A/B/C [cards,open]', JSON.stringify(summary));
    }
    const tradeEvents = async (cookie) =>
      (await check(inbox, 200, { cookie })).items
        .filter((n) => n.tradeRequestId === created.id && !n.messageId)
        .map((n) => n.type)
        .sort();
    await verifySettlement('pending', false);
    assert.deepEqual(await tradeEvents(B), ['TRADE_REQUESTED']);
    assert.equal((await check(activity, 200, { cookie: B })).incomingPendingRequests, 2);
    await change(A, complete, 404);
    await change(C, complete, 409);
    assert.equal((await change(B, { status: 'ACCEPTED' })).status, 'ACCEPTED');
    assert.equal((await change(C, { venueId: id(2) })).venue.id, id(2));
    await check(newRoom, 201, {
      cookie: B,
      method: 'POST',
      body: { content: 'Meet at the library' },
    });
    await verifySettlement('accepted', false);
    const firstReceipt = await change(C, complete);
    assert.deepEqual(
      [
        firstReceipt.status,
        firstReceipt.viewerStatus,
        firstReceipt.completedAt,
        firstReceipt.canSelectVenue,
      ],
      ['ACCEPTED', 'COMPLETED', null, false],
    );
    assert.ok(firstReceipt.viewerCompletedAt);
    assert.equal((await change(C, complete)).viewerCompletedAt, firstReceipt.viewerCompletedAt);
    assert.equal((await check(detail, 200, { cookie: B })).viewerStatus, 'ACCEPTED');
    await change(B, { status: 'CANCELLED' }, 409);
    await change(B, { venueId: id(2) }, 409);
    await verifySettlement('one receipt + retry', false);
    assert.deepEqual(await tradeEvents(C), ['TRADE_ACCEPTED']);
    assert.equal((await check(activity, 200, { cookie: B })).incomingPendingRequests, 1);
    const closed = await change(B, complete);
    assert.equal(closed.status, 'COMPLETED');
    assert.ok(closed.completedAt);
    await verifySettlement('both receipts', true);
    for (const cookie of [C, B]) {
      const retry = await change(cookie, complete);
      assert.deepEqual(
        [retry.status, retry.completedAt, retry.venue.id],
        ['COMPLETED', closed.completedAt, id(2)],
      );
    }
    await check(newRoom, 409, { cookie: B, method: 'POST', body: { content: 'closed' } });
    assert.deepEqual(
      (await check(newRoom, 200, { cookie: C })).items.map((m) => m.content),
      ['Meet at the library'],
    );
    await verifySettlement('closed retries', true);
    assert.deepEqual(await tradeEvents(C), ['TRADE_ACCEPTED', 'TRADE_COMPLETED']);
    assert.deepEqual(await tradeEvents(B), ['TRADE_REQUESTED']);
    const firstNotice = await check(inbox + '?limit=1', 200, { cookie: C });
    assert.equal(firstNotice.unreadTradeEvents, 2);
    assert.equal(firstNotice.unreadTotal, 3);
    const cursorPath = inbox + '?cursor=' + encodeURIComponent(firstNotice.nextCursor);
    await check(cursorPath, 400, { cookie: A });
    assert.equal((await check(cursorPath, 200, { cookie: C })).items.length, 2);
    const single = '/' + firstNotice.items[0].id + '/read';
    const firstMark = await note(single, C, id(12));
    assert.ok(firstMark.readAt);
    assert.deepEqual(await note(single, C, id(12)), firstMark);
    const terminalPage = await check(newRoom + '?unreadOnly=true', 200, { cookie: C });
    assert.equal(terminalPage.items.length, 1);
    await check(newRoom + '/read', 200, {
      cookie: C,
      method: 'PATCH',
      expected: id(12),
      body: { messageIds: [terminalPage.items[0].id] },
    });
    assert.equal((await check(activity, 200, { cookie: C })).unreadMessages, 0);

    if (process.env.BRU_CLI) {
      // Bruno signs in as A. Each decision needs a separate pending request.
      const makePending = (cookie, itemId) =>
        check('/trades/requests', 201, { cookie, method: 'POST', body: { itemId } });
      const accept = await makePending(B, id(101));
      const decline = await makePending(B, id(102));
      // A already has a pending request for B's second lot. The first lot is now sold out.
      const cancel = await check('/trades/requests/' + id(61), 200, { cookie: A });
      assert.equal(cancel.status, 'PENDING');
      assert.equal(cancel.requester.id, id(10));
      const bruno = spawnSync(
        process.execPath,
        [
          process.env.BRU_CLI,
          'run',
          '--env',
          'Local',
          '--env-var',
          'baseUrl=' + base,
          '--env-var',
          'acceptTradeId=' + accept.id,
          '--env-var',
          'declineTradeId=' + decline.id,
          '--env-var',
          'cancelTradeId=' + cancel.id,
        ],
        { cwd: path.resolve(__dirname, '../../bruno/verified'), stdio: 'inherit' },
      );
      assert.equal(bruno.status, 0);
    }
    console.log(
      requests + ' real HTTP assertions passed. Equal-time pagination and owner scoping verified.',
    );
  } finally {
    app.kill();
    await db.$disconnect();
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
