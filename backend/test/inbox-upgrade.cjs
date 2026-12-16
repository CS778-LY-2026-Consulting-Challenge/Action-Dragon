// Optional #192 rehearsal. Called only immediately after CREATE DATABASE by prepare-personal-db.
const { Client } = require('pg');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');

module.exports = async function rehearse(env) {
  const url = new URL(env.DATABASE_URL);
  assert.equal(env.NODE_ENV, 'test');
  assert.match(url.pathname, /^\/action_dragon_personal_test_[a-f0-9]{12}$/);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  assert.ok([...url.searchParams].every(([k, v]) => k === 'schema' && v === 'public'));
  const db = new Client({ connectionString: url.href });
  await db.connect();
  const tmp = fs.mkdtempSync(path.join(tmpdir(), 'ad-rehearsal-'));
  try {
    const server = (
      await db.query(`SELECT current_database() AS name,
      inet_server_addr() IN ('127.0.0.1'::inet, '::1'::inet) AS local,
      to_regclass('public._prisma_migrations') AS history,
      EXISTS(SELECT 1 FROM pg_available_extensions WHERE name='pg_trgm') AS trgm`)
    ).rows[0];
    assert.equal(server.name, url.pathname.slice(1));
    assert.equal(server.local, true);
    assert.equal(server.history, null, 'Rehearsal requires a new empty database');
    assert.equal(server.trgm, true, 'This local PostgreSQL installation needs pg_trgm');
    const source = path.resolve('prisma/migrations');
    const names = fs
      .readdirSync(source, { withFileTypes: true })
      .filter((f) => f.isDirectory())
      .map((f) => f.name)
      .sort();
    assert.equal(names[7], '20261208000200_trade_card_snapshot');
    assert.equal(names[11], '20261215000300_trade_printing_review');
    assert.equal(names[12], '20261216000100_password_reset_and_age_check');
    assert.equal(names[13], '20261216000100_trade_chat_safety');
    assert.equal(names[14], '20261216000200_issue_192_inbox');
    assert.equal(names[15], '20261216000300_trade_ratings');
    const migrations = path.join(tmp, 'migrations');
    const schema = path.join(tmp, 'schema.prisma');
    fs.mkdirSync(migrations);
    fs.copyFileSync('prisma/schema.prisma', schema);
    const lock = 'migration_lock.toml';
    if (fs.existsSync(path.join(source, lock)))
      fs.copyFileSync(path.join(source, lock), path.join(migrations, lock));
    async function stage(from, to) {
      for (const name of names.slice(from, to))
        fs.cpSync(path.join(source, name), path.join(migrations, name), { recursive: true });
      const result = spawnSync(
        process.execPath,
        [require.resolve('prisma/build/index.js'), 'migrate', 'deploy', '--schema', schema],
        { env, stdio: 'inherit' },
      );
      assert.equal(result.status, 0, 'Migration failed at stage ' + to);
      const rows = (
        await db.query(
          'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name',
        )
      ).rows;
      assert.deepEqual(
        rows.map((r) => r.migration_name),
        names.slice(0, to),
      );
    }
    await stage(0, 8);
    const [owner, buyer, card, binder, lot, trade, message] = Array.from({ length: 7 }, () =>
      randomUUID(),
    );
    await db.query(
      "INSERT INTO users(id, display_name, email) VALUES ($1,'Owner','owner@ad.invalid'),($2,'Buyer','buyer@ad.invalid')",
      [owner, buyer],
    );
    await db.query(
      "INSERT INTO card_catalog(id,oracle_id,name,set_code,collector_number) VALUES ($1, gen_random_uuid(), 'Sample','TEST','1')",
      [card],
    );
    await db.query("INSERT INTO collections(id,user_id,name) VALUES ($1,$2,'Sample')", [
      binder,
      owner,
    ]);
    await db.query(
      'INSERT INTO items(id,collection_id,card_id,quantity,trade_quantity) VALUES ($1,$2,$3,1,1)',
      [lot, binder, card],
    );
    await db.query(
      "INSERT INTO trade_requests(id,owner_id,requester_id,item_id,status,responded_at) VALUES ($1,$2,$3,$4,'ACCEPTED',CURRENT_TIMESTAMP)",
      [trade, owner, buyer, lot],
    );
    await db.query(
      "INSERT INTO messages(id,trade_request_id,sender_id,content) VALUES ($1,$2,$3,'Legacy')",
      [message, trade, buyer],
    );
    await stage(8, 12);
    const lines = await db.query(
      'SELECT l.printing_revision,t.owner_reviewed_revision FROM trade_lines l JOIN trade_requests t ON l.trade_id=t.id WHERE t.id=$1',
      [trade],
    );
    assert.deepEqual(lines.rows, [{ printing_revision: 0, owner_reviewed_revision: 0 }]);
    await stage(12, 13);
    await stage(13, 14);
    await stage(14, 15);
    await stage(15, 16);
    const old = await db.query('SELECT read_at,content FROM messages WHERE id=$1', [message]);
    assert.ok(old.rows[0].read_at);
    assert.equal(old.rows[0].content, 'Legacy');
    const fresh = await db.query(
      "INSERT INTO messages(trade_request_id,sender_id,content) VALUES ($1,$2,'New') RETURNING read_at",
      [trade, buyer],
    );
    assert.equal(fresh.rows[0].read_at, null);
    assert.equal((await db.query('SELECT 1 FROM notifications LIMIT 1')).rowCount, 0);
    // Remove only this synthetic record graph before the normal HTTP fixtures are inserted.
    await db.query('DELETE FROM messages WHERE trade_request_id=$1', [trade]);
    await db.query('DELETE FROM trade_requests WHERE id=$1', [trade]);
    await db.query('DELETE FROM items WHERE id=$1', [lot]);
    await db.query('DELETE FROM collections WHERE id=$1', [binder]);
    await db.query('DELETE FROM card_catalog WHERE id=$1', [card]);
    await db.query('DELETE FROM users WHERE id IN ($1,$2)', [owner, buyer]);
    console.log(
      'PASS #192 migration rehearsal 8 -> 12 -> 13 -> 14 -> 15 -> 16 and read-state cutover',
    );
  } finally {
    await db.end();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};
