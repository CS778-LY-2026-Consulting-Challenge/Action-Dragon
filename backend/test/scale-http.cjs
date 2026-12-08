// From backend/: npm run build, then node test/scale-http.cjs
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { Client } = require('pg');
const { PrismaClient } = require('@prisma/client');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { metrics: [], plans: [], sizes: [] };
let api, db, pg, probe;
async function startDatabase() {
  const config = require('dotenv').parse(fs.readFileSync('.env'));
  const url = new URL(config.DATABASE_URL);
  assert(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  assert(['postgresql:', 'postgres:'].includes(url.protocol));
  assert.equal(url.pathname, '/action_dragon');
  assert([...url.searchParams].every(([k, v]) => k === 'schema' && v === 'public'));
  url.hostname = '127.0.0.1';
  const name = 'action_dragon_personal_test_' + randomBytes(6).toString('hex');
  url.pathname = '/postgres';
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
  } finally {
    await admin.end();
  }
  url.pathname = '/' + name;
  Object.assign(process.env, {
    DATABASE_URL: url.href,
    NODE_ENV: 'test',
    JWT_SECRET: randomBytes(32).toString('hex'),
  });
  const migrate = spawnSync(
    process.execPath,
    [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
    { stdio: 'inherit' },
  );
  assert.equal(migrate.status, 0);
  pg = new Client({ connectionString: url.href });
  await pg.connect();
  assert.equal((await pg.query('select current_database() as name')).rows[0].name, name);
  db = new PrismaClient();
  probe = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
  report.database = name;
  report.node = process.version;
  report.postgres = (await pg.query('show server_version')).rows[0].server_version;
}
async function run() {
  await startDatabase();
  // Use an ephemeral port. The child runs the compiled Nest routes on loopback only.
  const server = require('net').createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  await new Promise((r) => server.close(r));
  const entry =
    "const {NestFactory}=require('@nestjs/core');const create=NestFactory.create.bind(NestFactory);NestFactory.create=async(...args)=>{const app=await create(...args);const listen=app.listen.bind(app);app.listen=p=>listen(p,'127.0.0.1');return app};require('./dist/main')";
  api = spawn(process.execPath, ['-e', entry], {
    env: { ...process.env, PORT: String(port), SMTP_URL: '', AUTH_COOKIE_SECURE: 'false' },
    stdio: 'ignore',
    windowsHide: true,
  });
  const base = 'http://127.0.0.1:' + port + '/api';
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base + '/health')).ok) break;
    } catch {}
    await sleep(100);
  }
  async function request(user, route, method = 'GET', body) {
    const res = await fetch(base + route, {
      method,
      headers: { 'content-type': 'application/json', ...(user ? { cookie: user.cookie } : {}) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    const json = await res.json();
    return {
      status: res.status,
      data: json.data,
      cookie: res.headers.get('set-cookie')?.split(';')[0],
    };
  }
  const password = randomBytes(32).toString('hex');
  const passwordHash = await require('../dist/modules/auth/passwords').hashPassword(password);
  async function account(name) {
    const email = randomUUID() + '@example.invalid';
    const u = await db.user.create({
      data: { displayName: name, email, passwordHash, emailVerifiedAt: new Date() },
    });
    const session = await request(null, '/auth/login', 'POST', { email, password });
    assert.equal(session.status, 200);
    return { id: u.id, cookie: session.cookie };
  }
  const card = await db.cardCatalog.create({
    data: { name: 'Anchor', oracleId: randomUUID(), setCode: 'qa', collectorNumber: '0' },
  });
  if (!process.argv.includes('--performance-only'))
    report.collections = await require('./default-collection-checks.cjs')({
      account,
      db,
      request,
      cardId: card.id,
    });
  console.log('Collections', JSON.stringify(report.collections));
  const owner = await account('Scale Owner'),
    reader = await account('Scale Reader');
  const folder = await db.collection.create({ data: { userId: owner.id, name: 'My collection' } });
  const initial = await db.item.create({
    data: { collectionId: folder.id, cardId: card.id, quantity: 1, tradeQuantity: 1 },
  });
  const trade = await db.tradeRequest.create({
    data: {
      ownerId: owner.id,
      requesterId: reader.id,
      itemId: initial.id,
      status: 'ACCEPTED',
      createdAt: new Date('2026-01-01'),
      respondedAt: new Date(),
    },
  });
  const history = '/trades/requests/' + trade.id + '/messages';
  const { CardsService } = require('../dist/modules/cards/cards.service'),
    { DashboardService } = require('../dist/modules/dashboard/dashboard.service'),
    { MessagesService } = require('../dist/modules/messages/messages.service');
  const cards = new CardsService(probe),
    dashboard = new DashboardService(probe),
    messages = new MessagesService(probe);
  let captured = [];
  probe.$on('query', (e) => {
    if (/^SELECT/i.test(e.query)) captured.push(e);
  });
  async function plan(op, size, fn) {
    captured = [];
    await fn();
    assert(captured.length > 0);
    for (const e of captured) {
      const params = JSON.parse(e.params);
      const plan = (await pg.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + e.query, params))
        .rows[0]['QUERY PLAN'][0];
      report.plans.push({ op, size, sql: e.query, params, plan });
    }
  }
  async function measure(op, size, route, user, validate) {
    const one = async () => {
      const res = await request(user, route);
      assert.equal(res.status, 200);
      validate(res.data);
    };
    await one();
    for (const clients of [10, 50, 100]) {
      const durations = [],
        errors = {};
      const start = performance.now();
      await Promise.all(
        Array.from({ length: clients }, async () => {
          for (let i = 0; i < 12; i++) {
            const t = performance.now();
            try {
              await one();
            } catch (e) {
              errors[e.message] = (errors[e.message] || 0) + 1;
            }
            durations.push(performance.now() - t);
          }
        }),
      );
      const elapsed = (performance.now() - start) / 1000;
      durations.sort((a, b) => a - b);
      const n = durations.length;
      const row = {
        op,
        size,
        clients,
        n,
        avg: durations.reduce((s, v) => s + v, 0) / n,
        p95: durations[Math.ceil(n * 0.95) - 1],
        rps: n / elapsed,
        errors,
      };
      report.metrics.push(row);
      console.log(op, size, clients, 'p95', row.p95.toFixed(1), JSON.stringify(errors));
    }
  }
  let catalog = 1,
    inventory = 1,
    historyCount = 0;
  for (const [n, m, k] of [
    [1000, 100, 100],
    [10000, 1000, 1000],
    [50000, 10000, 10000],
  ]) {
    // Fixed 1% selectivity. Mix names to avoid clustering matches at the start of alphabetical order.
    await pg.query(
      "insert into card_catalog(oracle_id,name,set_code,collector_number) select gen_random_uuid(),md5(i::text)||case when i%100=0 then ' ember' else ' stone' end,'qa',i::text from generate_series($1::int,$2::int) i",
      [catalog + 1, n],
    );
    catalog = n;
    await pg.query(
      "insert into items(collection_id,card_id,quantity,created_at) select $1,id,1,timestamp '2026-01-01'+collector_number::integer * interval '1 second' from card_catalog where collector_number::integer between $2 and $3",
      [folder.id, inventory + 1, k],
    );
    inventory = k;
    await pg.query(
      "insert into messages(trade_request_id,sender_id,content,created_at) select $1,$2,'message '||i,timestamp '2026-01-01'+i*interval '1 millisecond' from generate_series($3::int,$4::int) i",
      [trade.id, owner.id, historyCount + 1, m],
    );
    historyCount = m;
    for (const table of [
      'card_catalog',
      'items',
      'collections',
      'messages',
      'trade_requests',
      'users',
    ])
      await pg.query('ANALYZE ' + table);
    assert.equal(await db.cardCatalog.count(), n);
    assert.equal(await db.item.count({ where: { collectionId: folder.id } }), k);
    assert.equal(await db.message.count({ where: { tradeRequestId: trade.id } }), m);
    report.sizes.push({ catalog: n, messages: m, inventory: k });
    await plan('search', n, () => cards.search({ q: 'ember', limit: 50 }));
    await measure('search', n, '/cards/search?q=ember', reader, (data) => {
      assert.equal(data.items.length, Math.min(50, n / 100));
      assert(data.items.every((i) => i.name.endsWith(' ember')));
    });
    await plan('dashboard', k, () => dashboard.summary(owner.id));
    await measure('dashboard', k, '/dashboard/summary', owner, (data) => {
      assert.equal(data.totalCards, k);
      assert.equal(data.recentItems.length, 5);
      assert.equal(data.openRequests, 1);
    });
    let before;
    // Traverse real cursors to the last page and check every message, including boundaries.
    for (let end = m; end > 0; end -= 50) {
      const data = (await request(reader, history + (before ? '?before=' + before : ''))).data;
      assert.deepEqual(
        data.items.map((x) => x.content),
        Array.from({ length: 50 }, (_, i) => 'message ' + (end - 49 + i)),
      );
      if (end === 50) {
        assert.equal(data.nextCursor, null);
        break;
      }
      assert(data.nextCursor);
      before = data.nextCursor;
    }
    for (const [op, boundary, end] of [
      ['latest', undefined, m],
      ['oldest', before, 50],
    ]) {
      await plan(op, m, () =>
        messages.history(reader.id, trade.id, { before: boundary, limit: 50 }),
      );
      await measure(op, m, history + (boundary ? '?before=' + boundary : ''), reader, (data) => {
        assert.equal(data.items.length, 50);
        assert.equal(data.items[0].content, 'message ' + (end - 49));
        assert.equal(data.items[49].content, 'message ' + end);
      });
    }
  }
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (api) api.kill();
    if (db) await db.$disconnect();
    if (probe) await probe.$disconnect();
    if (pg) await pg.end();
    if (report.database) {
      const file = path.join(
        __dirname,
        '../../docs',
        'scale-evidence-' + report.database.slice(-12) + '.json',
      );
      fs.writeFileSync(file, JSON.stringify(report, null, 2), { flag: 'wx' });
      console.log(file);
      if (
        report.collections?.race.some((r) => r.saved !== 10 || r.folders !== 1) ||
        (report.collections && report.collections.archivedDefaultStatus !== 201) ||
        report.metrics.some((r) => Object.keys(r.errors).length)
      )
        process.exitCode = 1;
    }
  });
