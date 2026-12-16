const assert = require('node:assert/strict');
const path = require('node:path');
async function shot(page, name) {
  if (!process.env.ISSUE192_OUTPUT) return;
  await page.evaluate(() => document.fonts.ready);
  for (const [suffix, width, height] of [
    ['desktop', 1440, 900],
    ['mobile', 390, 844],
    ['small', 320, 740],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(200);
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      name + ' overflow ' + width,
    );
    if (width > 320)
      await page.screenshot({
        path: path.join(process.env.ISSUE192_OUTPUT, name + '-' + suffix + '.png'),
        fullPage: true,
        animations: 'disabled',
      });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}
async function profile({ c, web }) {
  const p = c.page;
  await p.goto(web + '/profile');
  const pick = p.getByLabel('Choose your area');
  await pick.selectOption({ index: 1 });
  const id = await pick.inputValue();
  await p.getByRole('button', { name: 'Save area' }).click();
  await p.getByRole('switch', { disabled: false }).waitFor();
  await p.getByRole('switch').click();
  await p.getByRole('button', { name: 'Save sharing settings' }).click();
  await p.getByText('Location sharing saved.').waitFor();
  await p.locator('#profile-name').fill('  Taylor Chen  ');
  await p.getByRole('button', { name: 'Save display name' }).click();
  await p.getByText('Display name saved.').waitFor();
  await p.reload();
  await pick.waitFor();
  assert.equal(await pick.inputValue(), id);
  assert.equal(await p.locator('#profile-name').inputValue(), 'Taylor Chen');
  assert.equal(await p.getByRole('switch').getAttribute('aria-checked'), 'true');
  await shot(p, 'Profile');
  await p.locator('#profile-name').fill(c.user.displayName);
  await p.getByRole('button', { name: 'Save display name' }).click();
  await p.getByText('Display name saved.').waitFor();
  await p.getByRole('switch').click();
  await p.getByRole('button', { name: 'Save sharing settings' }).click();
  await p.getByText('Location sharing saved.').waitFor();
  await p.goto(web + '/');
  console.log('PASS Profile area picker + name + sharing persisted after reload');
}
async function pending({ b, web, trade }) {
  const p = await b.ctx.newPage();
  p.setDefaultTimeout(10000);
  try {
    await p.goto(web + '/');
    const link = p.getByRole('link', { name: /Pending Requests.*1/ });
    await link.waitFor();
    await link.click();
    await p
      .locator('main a[href="/trades/' + trade.id + '"]')
      .first()
      .waitFor();
    assert.equal(new URL(p.url()).searchParams.get('status'), 'PENDING');
    await p.locator('a[href="/notifications"]').first().click();
    await p
      .getByRole('link', { name: /New trade request/ })
      .first()
      .click();
    await p.waitForURL(web + '/trades/' + trade.id);
    console.log('PASS pending filter and trade notification deep link');
  } finally {
    await p.close();
  }
}
async function inbox({ a, b, c, web, trade, history, room, db }) {
  const p = await b.ctx.newPage();
  p.setDefaultTimeout(12000);
  const page = await b.ctx.newPage();
  page.setDefaultTimeout(12000);
  const check = async (person) =>
    (await (await person.ctx.request.get(web + '/api/dashboard/activity')).json()).data;
  try {
    const before = await check(a);
    for (const content of [
      'Can we meet after class?',
      'The library works for me.',
      'I will bring my cards.',
    ])
      assert.equal((await a.ctx.request.post(web + history, { data: { content } })).status(), 201);
    assert.equal((await check(a)).unreadMessages, before.unreadMessages);
    assert.equal((await check(b)).unreadMessages, 3);
    await p.goto(web + '/');
    await p.getByRole('link', { name: /Unread Messages.*3/ }).waitFor();
    await shot(p, 'Home');
    await page.goto(web + '/chats');
    await page.locator('main').getByText('3 unread messages').waitFor({ state: 'attached' });
    await shot(page, 'Chats');
    await page.locator('a[href="/notifications"]').first().click();
    await page
      .getByRole('link', { name: /New message/ })
      .first()
      .waitFor();
    await shot(page, 'Notifications');
    await page.getByRole('button', { name: 'Mark as read', exact: true }).first().click();
    await page.getByText(/2 unread ·/).waitFor();
    assert.equal((await check(b)).unreadMessages, 3);
    await page
      .getByRole('link', { name: /New message/ })
      .first()
      .click();
    await page.waitForURL(room);
    await page.getByText('I will bring my cards.').first().waitFor();
    await shot(page, 'Chat');
    await p.getByRole('link', { name: /Unread Messages.*0/ }).waitFor({ timeout: 6000 });
    assert.equal((await check(b)).unreadMessages, 0);
    console.log(
      'PASS sender excluded, badge counts, single read, chat deep link and cross-tab sync',
    );
    await page.goto(web + '/profile');
    await page.locator('main').getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.waitForURL(web + '/');
    assert.equal((await b.ctx.request.get(web + '/api/dashboard/activity')).status(), 401);
    const login = async (person) => {
      const resp = await b.ctx.request.post(web + '/api/auth/login', {
        data: { email: person.user.email, password: person.password },
      });
      assert.equal(resp.status(), 200);
    };
    await login(c);
    await page.goto(web + '/notifications');
    await page.getByText('No notifications yet.').waitFor();
    await login(b);
    await page.reload();
    await page
      .getByRole('link', { name: /New message/ })
      .first()
      .waitFor();
    assert.equal((await check(b)).unreadMessages, 0);
    console.log('PASS logout, other account isolation and sign-in persistence');
  } finally {
    await page.close();
    await p.close();
  }
}
async function reviews({
  ownerPage: author,
  buyerPage: recipient,
  observerPage: observer,
  web,
  url,
}) {
  const text = 'The cards matched the listing and the handover was easy.';
  await author.goto(url);
  const submit = author.getByRole('button', { name: 'Submit review' });
  await submit.waitFor();
  assert(await submit.isDisabled());
  await author.getByRole('radio', { name: '5 stars' }).press('Space');
  await author.getByLabel('Comment (optional)').fill(text);
  await shot(author, 'Review-form');
  await submit.click();
  await author.getByText('Review submitted.').waitFor();
  await author.reload();
  await author.getByText(text).waitFor();
  await recipient.goto(web + '/notifications');
  await recipient
    .getByRole('link', { name: /New trade review/ })
    .first()
    .click();
  await recipient.waitForURL(url);
  await recipient.getByText(text).waitFor();
  await shot(recipient, 'Review-received');
  await recipient.goto(web + '/profile');
  await recipient.getByText('5.0 / 5', { exact: false }).waitFor();
  await recipient.getByText(text).waitFor();
  await shot(recipient, 'Reputation');
  await observer.goto(web + '/profile');
  await observer.getByText('No ratings yet.').waitFor();
  assert.equal(await observer.getByText(text).count(), 0);
  await author.getByRole('button', { name: 'Delete review' }).click();
  await author.getByRole('button', { name: 'Confirm deletion' }).click();
  await author.getByText('Review deleted.').waitFor();
  await recipient.reload();
  await recipient.getByText('No ratings yet.').waitFor();
  assert.equal(await recipient.getByText(text).count(), 0);
  console.log(
    'PASS #178 completed trade, keyboard rating, review reload, notification deep link, profile average, isolation and deletion.',
  );
}
module.exports = { profile, pending, inbox, reviews };
