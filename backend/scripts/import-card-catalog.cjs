const { createReadStream } = require('node:fs');
const { createInterface } = require('node:readline');
const { Client } = require('pg');
const { localDatabaseUrl } = require('./local-db.cjs');

function catalogRow(card) {
  const faces = card.card_faces ?? [];
  let oracleId = card.oracle_id;
  // Reversible printings can store their shared Oracle ID on both faces.
  if (!oracleId && faces.length && faces.every((face) => face.oracle_id === faces[0].oracle_id)) {
    oracleId = faces[0].oracle_id;
  }
  const row = {
    scryfall_id: card.id,
    oracle_id: oracleId,
    name: card.name,
    set_code: card.set,
    collector_number: card.collector_number,
  };
  for (const [field, value] of Object.entries(row)) {
    if (typeof value !== 'string' || !value.trim()) throw new Error('Missing or invalid ' + field);
  }
  row.image_url =
    card.image_uris?.normal ?? faces.find((f) => f.image_uris?.normal)?.image_uris.normal ?? null;
  return row;
}

async function writeBatch(db, rows) {
  // The internal catalog ID stays stable when a printing is imported again.
  const result = await db.query(
    `INSERT INTO card_catalog AS c (scryfall_id, oracle_id, name, set_code, collector_number, image_url)
     SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(
       scryfall_id uuid, oracle_id uuid, name text, set_code text, collector_number text, image_url text)
     ON CONFLICT (scryfall_id) DO UPDATE SET
       (oracle_id, name, set_code, collector_number, image_url) =
       (EXCLUDED.oracle_id, EXCLUDED.name, EXCLUDED.set_code, EXCLUDED.collector_number, EXCLUDED.image_url)
     WHERE (c.oracle_id, c.name, c.set_code, c.collector_number, c.image_url) IS DISTINCT FROM
       (EXCLUDED.oracle_id, EXCLUDED.name, EXCLUDED.set_code, EXCLUDED.collector_number, EXCLUDED.image_url)`,
    [JSON.stringify(rows)],
  );
  return result.rowCount;
}

async function run() {
  const [file] = process.argv.slice(2);
  if (!file || process.argv.length !== 3)
    throw new Error('Usage: npm run db:import-catalog -- <cards.jsonl>');
  const db = new Client({ connectionString: localDatabaseUrl().href });
  let lineNumber = 0;
  let processed = 0;
  let changed = 0;
  await db.connect();
  try {
    // A malformed line or failed batch rolls back the entire import.
    await db.query('BEGIN');
    const input = createReadStream(file, { encoding: 'utf8' });
    const lines = createInterface({ input, crlfDelay: Infinity });
    const batch = [];
    try {
      for await (const line of lines) {
        lineNumber++;
        if (!line.trim()) continue;
        try {
          batch.push(catalogRow(JSON.parse(line)));
        } catch (error) {
          throw new Error(`Line ${lineNumber}: ${error.message}`);
        }
        processed++;
        if (batch.length === 500) {
          changed += await writeBatch(db, batch);
          batch.length = 0;
        }
      }
      if (batch.length) changed += await writeBatch(db, batch);
      if (!processed) throw new Error('Input contains no card records.');
    } finally {
      lines.close();
      input.destroy();
    }
    await db.query('COMMIT');
    console.log(
      `Processed ${processed}; inserted or updated ${changed}; unchanged ${processed - changed}.`,
    );
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
}

run().catch((error) => {
  console.error('Catalog import failed:', error.message);
  process.exitCode = 1;
});
