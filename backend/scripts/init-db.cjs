const { Client } = require('pg');
const { spawnSync } = require('node:child_process');
const { localDatabaseUrl } = require('./local-db.cjs');
async function withClient(url, fn) {
  const client = new Client({
    connectionString: url.href,
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    return await fn(client);
  } finally {
    await client.end();
  }
}
async function main() {
  const target = localDatabaseUrl();
  const name = target.pathname.slice(1);
  const admin = new URL(target);
  admin.pathname = '/postgres';
  await withClient(admin, async (db) => {
    const found = await db.query('SELECT 1 FROM pg_database WHERE datname=$1', [name]);
    if (!found.rowCount) await db.query('CREATE DATABASE "' + name + '"');
  });
  await withClient(target, async (db) => {
    const { rows } = await db.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1",
    );
    console.log('Existing public tables:', rows.map((r) => r.tablename).join(', ') || '(none)');
    if (rows.length && !rows.some((r) => r.tablename === '_prisma_migrations'))
      throw new Error('Unmanaged existing tables. Review with Hardian before baselining.');
    if (rows.some((r) => r.tablename === '_prisma_migrations')) {
      const history = await db.query(
        'SELECT migration_name, finished_at, rolled_back_at FROM public._prisma_migrations ORDER BY started_at',
      );
      console.table(history.rows);
      const fs = require('node:fs');
      const path = require('node:path');
      const crypto = require('node:crypto');
      for (const row of (
        await db.query(
          'SELECT migration_name,checksum FROM public._prisma_migrations WHERE rolled_back_at IS NULL',
        )
      ).rows) {
        const dir = path.join(__dirname, '../prisma/migrations');
        if (!fs.readdirSync(dir).includes(row.migration_name))
          throw new Error('Unknown migration history. Review with Hardian.');
        const sql = fs.readFileSync(path.join(dir, row.migration_name, 'migration.sql'), 'utf8');
        const hashes = [sql, sql.replace(/\r\n/g, '\n'), sql.replace(/\r?\n/g, '\r\n')].map((s) =>
          crypto.createHash('sha256').update(s).digest('hex'),
        );
        if (!hashes.includes(row.checksum))
          throw new Error('Migration checksum conflict. Review with Hardian.');
      }
    }
  });
  const run = spawnSync(
    process.execPath,
    [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
    { stdio: 'inherit' },
  );
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
