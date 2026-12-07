const { createReadStream } = require('node:fs');
const { createInterface } = require('node:readline');
const { Client } = require('pg');
const { localDatabaseUrl } = require('./local-db.cjs');

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
function text(value, key) {
  if (value == null) return null;
  if (typeof value !== 'string') throw new Error('Invalid ' + key);
  return value;
}
function object(value, key) {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid ' + key);
  return value;
}
function strings(value, key) {
  const result = object(value, key);
  if (result) for (const v of Object.values(result)) text(v, key);
  return result;
}
function price(value, key) {
  if (value == null) return null;
  if (typeof value !== 'string' || !/^\d{1,8}(?:\.\d{1,2})?$/.test(value))
    throw new Error('Invalid DECIMAL(10,2) for ' + key);
  return value; // pg casts the original decimal string without binary floating-point rounding.
}
function image(uris) {
  return uris?.normal || uris?.large || uris?.png || uris?.small || null;
}
function face(raw) {
  const f = object(raw, 'card_face');
  if (!f || typeof f.name !== 'string') throw new Error('Invalid card face name');
  return {
    name: f.name,
    mana_cost: text(f.mana_cost, 'mana_cost'),
    type_line: text(f.type_line, 'type_line'),
    oracle_text: text(f.oracle_text, 'oracle_text'),
    artist: text(f.artist, 'artist'),
    image_uris: strings(f.image_uris, 'image_uris'),
  };
}
function timestamp(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    throw new Error('Invalid price observation timestamp');
  return new Date(value).toISOString();
}
function catalogRow(card, observedAt) {
  if (!card || !UUID.test(card.id)) throw new Error('Invalid scryfall_id');
  if (card.digital === true) return { skip: 'digital_only', id: card.id };
  if (card.digital !== false) return { skip: 'unknown_digital_status' };
  const faces = card.card_faces;
  if (faces != null && !Array.isArray(faces)) throw new Error('Invalid card_faces');
  let oracle = card.oracle_id;
  if (!oracle && faces?.length && faces.every((f) => f?.oracle_id === faces[0]?.oracle_id))
    oracle = faces[0]?.oracle_id;
  if (!UUID.test(oracle)) return { skip: 'missing_or_invalid_oracle_id' };
  for (const key of ['name', 'set', 'collector_number'])
    if (typeof card[key] !== 'string' || !card[key].trim())
      throw new Error('Missing or invalid ' + key);
  const images = strings(card.image_uris, 'image_uris');
  const cardFaces = faces?.map(face) ?? null;
  const finishes = card.finishes ?? [];
  if (!Array.isArray(finishes) || finishes.some((f) => typeof f !== 'string'))
    throw new Error('Invalid finishes');
  const prices = strings(card.prices, 'prices');
  const released = text(card.released_at, 'released_at');
  if (released && !/^\d{4}-\d{2}-\d{2}$/.test(released)) throw new Error('Invalid released_at');
  return {
    scryfall_id: card.id,
    oracle_id: oracle,
    name: card.name,
    set_code: card.set,
    collector_number: card.collector_number,
    image_url: image(images) || cardFaces?.map((f) => image(f.image_uris)).find(Boolean) || null,
    lang: text(card.lang, 'lang'),
    set_name: text(card.set_name, 'set_name'),
    rarity: text(card.rarity, 'rarity'),
    released_at: released,
    image_uris: images,
    artist: text(card.artist, 'artist'),
    finishes,
    layout: text(card.layout, 'layout'),
    mana_cost: text(card.mana_cost, 'mana_cost'),
    type_line: text(card.type_line, 'type_line'),
    oracle_text: text(card.oracle_text, 'oracle_text'),
    prices,
    price_usd: price(prices?.usd, 'usd'),
    price_usd_foil: price(prices?.usd_foil, 'usd_foil'),
    price_updated_at: prices ? timestamp(card.price_observed_at ?? observedAt) : null,
    digital: false,
    card_faces: cardFaces,
  };
}
const definitions = `scryfall_id uuid, oracle_id uuid, name text, set_code text, collector_number text, image_url text,
lang text, set_name text, rarity text, released_at date, image_uris jsonb, artist text, finishes text[], layout text,
mana_cost text, type_line text, oracle_text text, prices jsonb, price_usd numeric(10,2), price_usd_foil numeric(10,2), price_updated_at timestamptz, digital boolean, card_faces jsonb`;
const columns = [
  'scryfall_id',
  'oracle_id',
  'name',
  'set_code',
  'collector_number',
  'image_url',
  'lang',
  'set_name',
  'rarity',
  'released_at',
  'image_uris',
  'artist',
  'finishes',
  'layout',
  'mana_cost',
  'type_line',
  'oracle_text',
  'prices',
  'price_usd',
  'price_usd_foil',
  'price_updated_at',
  'digital',
  'card_faces',
];
const priceFields = new Set(['prices', 'price_usd', 'price_usd_foil', 'price_updated_at']);
const updates = columns.slice(1);
const incoming = updates.map((k) =>
  priceFields.has(k)
    ? `CASE WHEN excluded.price_updated_at IS NOT NULL AND (c.price_updated_at IS NULL OR excluded.price_updated_at >= c.price_updated_at) THEN excluded.${k} ELSE c.${k} END`
    : `excluded.${k}`,
);
async function flush(db, batch) {
  if (!batch.size) return 0;
  const result = await db.query(
    `INSERT INTO card_catalog AS c (${columns.join(', ')})
     SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(${definitions})
     ON CONFLICT (scryfall_id) DO UPDATE SET
       (${updates.join(', ')}) = (${incoming.join(', ')})
     WHERE ROW(${updates.map((k) => 'c.' + k).join(', ')}) IS DISTINCT FROM ROW(${incoming.join(', ')})`,
    [JSON.stringify([...batch.values()])],
  );
  batch.clear();
  return result.rowCount;
}
async function importCatalog(db, file, observedAt = new Date().toISOString()) {
  const input = createReadStream(file, { encoding: 'utf8' });
  const lines = createInterface({ input, crlfDelay: Infinity });
  const batch = new Map();
  const skipped = {};
  let changed = 0,
    accepted = 0,
    line = 0,
    start = 1;
  try {
    await db.query('BEGIN');
    for await (const raw of lines) {
      line++;
      if (!raw.trim()) continue;
      const result = catalogRow(JSON.parse(raw), observedAt);
      if (result.skip) {
        skipped[result.skip] = (skipped[result.skip] ?? 0) + 1;
        if (skipped[result.skip] <= 5) console.warn('Line ' + line + ': ' + result.skip);
      } else {
        accepted++;
        batch.set(result.scryfall_id.toLowerCase(), result);
      }
      if (batch.size >= 500) {
        changed += await flush(db, batch);
        start = line + 1;
      }
    }
    changed += await flush(db, batch);
    if (!accepted && !Object.keys(skipped).length)
      throw new Error('Input contains no card records');
    await db.query('COMMIT');
    return { accepted, insertedOrUpdated: changed, skipped };
  } catch (e) {
    await db.query('ROLLBACK');
    throw new Error(
      `Lines ${start}–${line} (current line ${line}), import rolled back: ${e.message}`,
    );
  } finally {
    lines.close();
    input.destroy();
  }
}
async function main() {
  const [file, option, value, ...extra] = process.argv.slice(2);
  if (
    !file ||
    extra.length ||
    (option !== undefined &&
      (option !== '--fetched-at' ||
        !value ||
        !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)))
  )
    throw new Error(
      'Usage: db:import-catalog -- <cards.jsonl> [--fetched-at <ISO timestamp with zone>]',
    );
  const observedAt = (value ? new Date(value) : new Date()).toISOString();
  const db = new Client({ connectionString: localDatabaseUrl().href });
  try {
    await db.connect();
    console.log(await importCatalog(db, file, observedAt));
  } finally {
    await db.end();
  }
}
module.exports = { catalogRow, importCatalog };
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
