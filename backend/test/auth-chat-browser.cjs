// Optional Edge regression started by prepare-personal-db.cjs against its own database.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID, randomBytes } = require('node:crypto');
const { createServer } = require('node:net');
const { createInterface } = require('node:readline');
const { setTimeout: delay } = require('node:timers/promises');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');

async function port() {
  const probe = createServer();
  await new Promise((r) => probe.listen(0, '127.0.0.1', r));
  const value = probe.address().port;
  await new Promise((r) => probe.close(r));
  return value;
}

async function main() {
  assert.equal(process.env.NODE_ENV, 'test');
  const target = new URL(process.env.DATABASE_URL);
  assert(['localhost', '127.0.0.1', '[::1]'].includes(target.hostname));
  assert.match(target.pathname, /^\/action_dragon_personal_test_[0-9a-f]{12}$/);
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
  const db = new PrismaClient();
  const apiPort = await port(),
    webPort = await port();
  const base = 'http://127.0.0.1:' + apiPort,
    web = 'http://127.0.0.1:' + webPort;
  const api = spawn(process.execPath, ['dist/main.js'], {
    windowsHide: true,
    env: {
      ...process.env,
      PORT: String(apiPort),
      FRONTEND_URL: web,
      JWT_SECRET: randomBytes(32).toString('hex'),
      SMTP_URL: '',
      GOOGLE_CLIENT_ID: '',
      AUTH_COOKIE_SECURE: 'false',
      AUTH_COOKIE_DOMAIN: '',
      AUTH_COOKIE_SAMESITE: 'lax',
    },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  // The actual test-mode mail transport emits codes locally. Never forward the API log.
  const mail = createInterface({ input: api.stdout });
  let recipient, deliver;
  mail.on('line', (line) => {
    const to = line.match(/\[dev mail\] to ([^:]+):/);
    if (to) recipient = to[1];
    const code = line.match(/Your Action Dragon sign-up code is (\d{6})/);
    if (code && deliver && recipient === deliver.email) deliver.resolve(code[1]);
  });
  const vite = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      '--configLoader',
      'native',
      '--host',
      '127.0.0.1',
      '--port',
      String(webPort),
      '--strictPort',
    ],
    {
      cwd: path.resolve('../frontend'),
      env: {
        ...process.env,
        API_PROXY_TARGET: base,
        VITE_API_BASE_URL: '/api',
        VITE_GOOGLE_CLIENT_ID: '',
      },
      stdio: 'ignore',
      windowsHide: true,
    },
  );
  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (api.exitCode !== null || vite.exitCode !== null) throw Error('Test service stopped');
      try {
        if ((await fetch(web + '/api/health')).ok) {
          ready = true;
          break;
        }
      } catch {
        /* still starting */
      }
      await delay(150);
    }
    assert(ready, 'Test services did not start');
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const run = randomUUID().slice(0, 8);
    async function register(label) {
      const email = label.toLowerCase() + '-' + run + '@example.invalid';
      const displayName = 'Browser ' + label;
      const password = randomBytes(24).toString('hex');
      const ctx = await browser.newContext();
      // Sequential registrations let the listener correlate each message with its recipient.
      const delivered = new Promise((resolve) => {
        deliver = { email, resolve };
      });
      assert.equal(
        (await ctx.request.post(web + '/api/auth/signup/start', { data: { email } })).status(),
        202,
      );
      let timer;
      let code;
      try {
        code = await Promise.race([
          delivered,
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error('Test mail did not arrive')), 5000);
          }),
        ]);
      } finally {
        clearTimeout(timer);
        deliver = null;
      }
      const signup = await ctx.request.post(web + '/api/auth/signup/complete', {
        data: { email, displayName, password, code, ageConfirmed: true },
      });
      assert.equal(signup.status(), 201);
      const { data: user } = await signup.json();
      assert.match(user.id, /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i);
      assert.equal((await ctx.request.post(web + '/api/auth/logout')).status(), 200);
      const page = await ctx.newPage();
      page.setDefaultTimeout(10000);
      await page.goto(web + '/login');
      await page.getByLabel('Email', { exact: true }).fill(email);
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.getByRole('heading', { name: 'Welcome back, ' + displayName }).waitFor();
      assert(
        (await ctx.cookies()).some((c) => c.name === 'actiondragon.access_token' && c.httpOnly),
      );
      const me = await ctx.request.get(web + '/api/auth/me');
      assert.equal((await me.json()).data.id, user.id);
      return { ctx, page, user, password };
    }
    const a = await register('A'),
      b = await register('B'),
      c = await register('C');
    assert.equal(new Set([a.user.id, b.user.id, c.user.id]).size, 3);
    const inbox = require('./inbox-browser.cjs');
    await inbox.profile({ c, web });
    const card = await db.cardCatalog.findFirstOrThrow();
    const binder = await db.collection.create({
      data: { userId: b.user.id, name: 'Browser binder' },
    });
    const item = await db.item.create({
      data: { cardId: card.id, collectionId: binder.id, quantity: 7, tradeQuantity: 3 },
    });
    const created = await a.ctx.request.post(web + '/api/trades/requests', {
      data: { itemId: item.id },
    });
    assert.equal(created.status(), 201);
    const { data: trade } = await created.json();
    await inbox.pending({ b, web, trade });
    const accepted = await b.ctx.request.patch(web + '/api/trades/requests/' + trade.id, {
      data: { status: 'ACCEPTED' },
    });
    assert.equal(accepted.status(), 200);
    for (const [person, total, open] of [
      [a, 0, 1],
      [b, 7, 1],
      [c, 0, 0],
    ]) {
      const { page, user } = person;
      const response = page.waitForResponse(
        (r) => r.url() === web + '/api/dashboard/summary' && r.status() === 200,
      );
      await page.reload();
      const { data } = await (await response).json();
      assert.equal(data.user.id, user.id);
      assert.equal(data.totalCards, total);
      assert.equal(data.openRequests, open);
      await page.getByRole('heading', { name: 'Welcome back, ' + user.displayName }).waitFor();
      assert.deepEqual(await page.locator('main dd').allTextContents(), [
        String(total),
        String(open),
      ]);
      if (total) assert.equal(data.recentItems[0].id, item.id);
    }
    const detail = '/api/trades/requests/' + trade.id,
      history = detail + '/messages',
      room = web + '/trades/' + trade.id + '/chat';
    await a.page.goto(web + '/trades/' + trade.id);
    a.page.once('dialog', (dialog) => dialog.accept());
    await a.page.getByRole('button', { name: 'Mark as no-show' }).click();
    await a.page.getByText('You reported a no-show.').waitFor();
    await a.page.reload();
    await a.page.getByText('You reported a no-show.').waitFor();
    await b.page.goto(web + '/profile');
    await b.page.getByText('Reported no-shows: 1', { exact: true }).waitFor();
    let listReads = 0,
      detailReads = 0;
    for (const { page } of [a, b]) {
      page.on('request', (r) => {
        const u = new URL(r.url());
        if (u.pathname === '/api/trades/requests') listReads++;
        if (u.pathname === detail) detailReads++;
      });
      await page.goto(room);
      await page.getByRole('textbox', { name: 'Message', exact: true }).waitFor();
    }
    const historyCount = await db.message.count({ where: { tradeRequestId: trade.id } });
    async function exchange(sender, receiver, content) {
      const input = sender.page.getByRole('textbox', { name: 'Message', exact: true });
      await input.fill(content);
      const posted = sender.page.waitForResponse(
        (r) => new URL(r.url()).pathname === history && r.request().method() === 'POST',
      );
      await input.press('Enter');
      const post = await posted;
      assert.equal(post.status(), 201);
      const { data } = await post.json();
      assert.equal(data.senderId, sender.user.id);
      // Observe the recipient's next GET without reloading or clicking refresh.
      await receiver.page.waitForResponse(
        async (r) =>
          new URL(r.url()).pathname === history &&
          r.request().method() === 'GET' &&
          r.ok() &&
          (await r.json()).data.items.some((m) => m.id === data.id),
        { timeout: 10000 },
      );
      await receiver.page.locator('[data-message="' + data.id + '"]').waitFor();
      return data.id;
    }
    const first = await exchange(a, b, 'Browser A to B');
    assert.equal(listReads, 0);
    assert(detailReads >= 2);
    // Simulate an unfocused receiver independently of headless tab scheduling.
    await a.page.evaluate(() => {
      Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false });
      window.dispatchEvent(new Event('blur'));
    });
    const second = await exchange(b, a, 'Browser B to A');
    const readAt = async () =>
      (await db.message.findUniqueOrThrow({ where: { id: second } })).readAt;
    await delay(900);
    assert.equal(await readAt(), null);
    await a.page.goto(web + '/notifications');
    await a.page.getByText('New message', { exact: false }).first().waitFor();
    const allRead = a.page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === '/api/notifications/read-all' &&
        r.request().method() === 'PATCH',
    );
    await a.page.getByRole('button', { name: 'Mark all notifications as read' }).click();
    assert.equal((await allRead).status(), 200);
    assert.equal(await readAt(), null);
    await a.page.goto(web + '/chats');
    await a.page
      .locator('main a[href="/trades/' + trade.id + '/chat"]')
      .getByText('1 unread messages')
      .waitFor({ state: 'attached' });
    await a.page.bringToFront();
    const confirmed = a.page.waitForResponse(
      (r) => new URL(r.url()).pathname === history + '/read' && r.request().method() === 'PATCH',
    );
    await a.page.locator('main a[href="/trades/' + trade.id + '/chat"]').click();
    await a.page.locator('[data-message="' + second + '"]').scrollIntoViewIfNeeded();
    assert.equal((await confirmed).status(), 200);
    assert.ok(await readAt());
    console.log(
      'PASS #192 focus guard, notification-only read-all and visible chat acknowledgement',
    );
    await a.page.reload();
    for (const id of [first, second]) await a.page.locator('[data-message="' + id + '"]').waitFor();
    const saved = await db.message.findMany({
      where: { tradeRequestId: trade.id },
      orderBy: { createdAt: 'asc' },
    });
    assert.deepEqual(
      saved.map((m) => [m.id, m.senderId, m.content]),
      [
        [first, a.user.id, 'Browser A to B'],
        [second, b.user.id, 'Browser B to A'],
      ],
    );
    for (const route of [detail, history])
      assert.equal((await c.ctx.request.get(web + route)).status(), 404);
    assert.equal(
      (
        await c.ctx.request.post(web + history, { data: { content: 'not a participant' } })
      ).status(),
      404,
    );
    assert.equal(await db.message.count({ where: { tradeRequestId: trade.id } }), historyCount + 2);

    await b.page.goto(web + '/chats');
    await inbox.inbox({ a, b, c, web, trade, history, room, db });
    if (process.env.AD_BACKGROUND_TEST)
      await require(process.env.AD_BACKGROUND_TEST)({ web, b, a, room, history, db });
    await b.page.goto(room);
    // Separate request: keep the original chat open for the polling/logout checks below.
    // B adds a distinct printing lot via the actual dialog. C requests it by its returned ID.
    const ownerPage = await b.ctx.newPage();
    const buyerPage = await c.ctx.newPage();
    const observerPage = await a.ctx.newPage();
    for (const page of [ownerPage, buyerPage, observerPage]) page.setDefaultTimeout(12000);
    const button = (page, name) => page.getByRole('button', { name, exact: true });
    await ownerPage.goto(web + '/cards/' + card.oracleId);
    await button(ownerPage, 'Add to collection').click();
    const dialog = ownerPage.getByRole('dialog');
    await button(dialog, 'More: Copies owned').click();
    await button(dialog, 'More: Willing to trade').click();
    const added = ownerPage.waitForResponse(
      (r) => r.url() === web + '/api/items' && r.request().method() === 'POST',
    );
    await button(dialog, 'Add to collection').click();
    const addedResponse = await added;
    assert.equal(addedResponse.status(), 201);
    const lot = (await addedResponse.json()).data;
    assert.deepEqual([lot.quantity, lot.tradeQuantity], [2, 1]);
    const request = await c.ctx.request.post(web + '/api/trades/requests', {
      data: { itemId: lot.id },
    });
    assert.equal(request.status(), 201);
    const requestId = (await request.json()).data.id;
    const url = web + '/trades/' + requestId;
    async function act(page, name) {
      const response = page.waitForResponse(
        (r) =>
          r.url() === web + '/api/trades/requests/' + requestId && r.request().method() === 'PATCH',
      );
      await button(page, name).click();
      const result = await response;
      assert.equal(result.status(), 200);
      return (await result.json()).data;
    }
    async function home(page, total, open) {
      await page.goto(web + '/');
      await page.locator('main dd').first().waitFor();
      assert.deepEqual(await page.locator('main dd').allTextContents(), [
        String(total),
        String(open),
      ]);
    }
    await ownerPage.goto(url);
    assert.equal((await act(ownerPage, 'Accept')).status, 'ACCEPTED');
    await ownerPage
      .getByLabel('Public meeting venue')
      .selectOption({ label: 'Test venue — Public library' });
    assert.equal((await act(ownerPage, 'Save venue')).venue.name, 'Test venue');
    await buyerPage.goto(url);
    const receipt = await act(buyerPage, 'Received');
    assert.deepEqual([receipt.status, receipt.viewerStatus], ['ACCEPTED', 'COMPLETED']);
    await buyerPage
      .getByText(/Waiting for the other player/)
      .first()
      .waitFor();
    await home(buyerPage, 0, 1);
    await home(ownerPage, 9, 2);
    await ownerPage.goto(url);
    assert.equal((await act(ownerPage, 'Received')).status, 'COMPLETED');
    await ownerPage.getByText('Completed', { exact: true }).first().waitFor();
    await home(ownerPage, 8, 1);
    await home(buyerPage, 1, 0);
    await home(observerPage, 0, 1);
    const source = await db.item.findUniqueOrThrow({ where: { id: lot.id } });
    assert.deepEqual([source.quantity, source.tradeQuantity], [1, 0]);
    for (const page of [ownerPage, buyerPage, observerPage]) await page.close();
    console.log(
      'PASS Edge: add 2/offer 1, accept, save venue, two receipts, Home B 9/2 to 8/1, C 0/1 to 1/0, A 0/1 unchanged.',
    );
    await require('./trade-summary-browser.cjs')({ db, web, requester: a, owner: b });
    await require('./trade-chat-safety-browser.cjs')({ a, b, c, db, web, tradeId: trade.id });
    await b.page.bringToFront();
    await require('./chat-stability.cjs')({ a, b, c, web, tradeId: trade.id, itemId: item.id });
    await c.page.goto(web + '/chats?preview=1');
    await c.page.getByText('Developer preview · Sample data').waitFor();
    await c.page.getByRole('link', { name: /Mika Chen/ }).click();
    await c.page.getByRole('heading', { name: 'Mika Chen' }).waitFor();
    console.log(
      'PASS three password logins + UUID/Home stats; A/B UI send and polling; reload and SQL persistence; C denied; direct detail (zero list GETs); dev preview.',
    );
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      vite.kill();
      api.kill();
      mail.close();
      await db.$disconnect();
    }
  }
}
main().catch((error) => {
  console.error(error.stack);
  process.exitCode = 1;
});
