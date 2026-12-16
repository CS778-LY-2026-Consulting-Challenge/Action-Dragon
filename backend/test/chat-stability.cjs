// Additional checks on real sessions created by auth-chat-browser.cjs.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

module.exports = async function checkChatStability({ a, b, c, web, tradeId, itemId }) {
  const page = b.page;
  const detail = '/api/trades/requests/' + tradeId;
  const history = web + detail + '/messages';
  // Count only the chat's three-second intervals inside this test document.
  await page.addInitScript(() => {
    const timers = new Set();
    const schedule = window.setInterval.bind(window);
    const cancel = window.clearInterval.bind(window);
    window.chatTimers = timers;
    window.setInterval = (fn, ms, ...args) => {
      const timer = schedule(fn, ms, ...args);
      if (ms === 3000) timers.add(timer);
      return timer;
    };
    window.clearInterval = (timer) => {
      timers.delete(timer);
      cancel(timer);
    };
  });
  await page.reload();
  await page.getByRole('textbox', { name: 'Message', exact: true }).waitFor();

  // Count account reads between consecutive steady-state history requests.
  const traffic = [];
  const record = (req) => traffic.push(new URL(req.url()).pathname);
  page.on('request', record);
  const isHistory = (url) => url.origin + url.pathname === history;
  const nextHistory = () =>
    page.waitForRequest((req) => isHistory(new URL(req.url())) && req.method() === 'GET');
  await nextHistory();
  await nextHistory();
  page.off('request', record);
  const ticks = traffic.flatMap((path, i) => (path === detail + '/messages' ? [i] : []));
  assert.equal(
    traffic.slice(ticks[0] + 1, ticks[1]).filter((path) => path === '/api/auth/me').length,
    1,
  );

  const literal =
    '<b data-chat-canary>Only text & markup</b><script data-chat-canary type="text/plain">inert</script>';
  let missedId;
  await b.ctx.setOffline(true);
  try {
    await page.getByText('Messages may be out of date.').waitFor();
    const posted = await a.ctx.request.post(history, { data: { content: literal } });
    assert.equal(posted.status(), 201);
    missedId = (await posted.json()).data.id;
  } finally {
    await b.ctx.setOffline(false);
  }
  const received = page.locator('[data-message="' + missedId + '"]');
  await received.waitFor();
  const text = await received.locator('p').evaluate((p) =>
    Array.from(p.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent)
      .join(''),
  );
  assert.equal(text, literal);
  assert.equal(await received.count(), 1);
  assert.equal(await page.locator('[data-chat-canary]').count(), 0);
  await page.getByText('Messages may be out of date.').waitFor({ state: 'hidden' });

  // Open a second participant conversation through the SPA while a poll is delayed.
  const created = await c.ctx.request.post(web + '/api/trades/requests', { data: { itemId } });
  assert.equal(created.status(), 201);
  const second = (await created.json()).data.id;
  let holds = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const started = nextHistory();
  await page.route(isHistory, async (route) => {
    holds++;
    await gate;
    await route.continue();
  });
  try {
    await started;
    await delay(3400);
    assert.equal(holds, 1, 'A slow poll must not overlap the next tick');
    const aborted = page.waitForEvent('requestfailed', (req) => isHistory(new URL(req.url())));
    await page.getByRole('link', { name: 'Back to chats' }).click();
    release();
    await aborted;
    await page.locator('a[href="/trades/' + second + '/chat"]').click();
    await page.getByRole('heading', { name: c.user.displayName }).waitFor();
    assert.equal(await page.locator('[data-message]').count(), 0);
    assert.equal(await received.count(), 0);
  } finally {
    release();
    await page.unroute(isHistory);
  }

  // A terminal 404 leaves the error screen mounted. Its interval must already be gone.
  await page.goto(web + '/trades/' + randomUUID() + '/chat');
  await page.getByRole('heading', { name: 'Conversation unavailable' }).waitFor();
  assert.equal(await page.evaluate(() => window.chatTimers.size), 0);
  await page.goto(web + '/trades/' + second + '/chat');
  await page.getByRole('heading', { name: c.user.displayName }).waitFor();

  // A logout in the same cookie jar must also stop an already open room.
  assert.equal((await b.ctx.request.post(web + '/api/auth/logout')).status(), 200);
  const denied = await b.ctx.request.get(web + '/api/dashboard/summary');
  assert.equal(denied.status(), 401);
  assert.equal((await denied.json()).statusCode, 401);
  await page.getByRole('heading', { name: 'Sign in to see your conversations' }).waitFor();
  assert.equal(await page.evaluate(() => window.chatTimers.size), 0);
  const afterLogout = [];
  const observe = (req) => {
    if (new URL(req.url()).pathname.startsWith('/api/')) afterLogout.push(req.url());
  };
  page.on('request', observe);
  await delay(3400);
  page.off('request', observe);
  assert.deepEqual(
    afterLogout.map((url) => new URL(url).pathname),
    [],
  );
  console.log(
    'PASS steady poll: one identity check; offline catch-up and literal HTML; slow request cancelled on room switch; empty new room; logout cleared timers and API traffic.',
  );
};
