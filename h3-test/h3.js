import {
  latLngToCell,
  gridDisk,
  cellToLatLng,
  getHexagonEdgeLengthAvg,
  greatCircleDistance,
} from 'h3-js';
import { blurUnits } from './hash.js';

// Config const
const CENTER = { lat: -36.8509, lng: 174.7645 }; // dummy point (central Auckland)
const SPREAD_M = 25000; // users scattered within this distance of CENTER
const N_USERS = 3000;
const N_ITEMS = 30000;
const WISHLIST = 20;
const COLLECTION = 200;
// Search tier (radius in metres) -> H3 resolution used to index/scan that tier (See H3 docs)
// Edge lengths (h3-js 4.x): res 5 ~9.9 km, 6 ~3.7 km, 7 ~1.4 km, 8 ~531 m, 9 ~201 m.
// k = ceil(radius / edge) rings are scanned: 7 cells at k=1, 19 at k=2, 37 at k=3.
const TIERS = { 500: 8, 2000: 7, 5000: 6, 10000: 5, 25000: 5 };
// Per-user blur setting, also an H3 resolution (higher = finer = less privacy).
const BLUR_RES_CHOICES = [9, 8, 7];
const MAX_PINS = 20; // cap on pins returned so the map wouldnt be bloated with many pins
const RATE = { max: 5, windowMs: 10 * 60 * 1000 }; // 5 presses / 10 min / user

// Helper functions
const rand = (n) => Math.floor(Math.random() * n);
const M_PER_DEG = 111320;

function offsetPoint(lat, lng, dxM, dyM) {
  return {
    lat: lat + dyM / M_PER_DEG,
    lng: lng + dxM / (M_PER_DEG * Math.cos((lat * Math.PI) / 180)),
  };
}

// Snap to the centre of the user's blur cell, then add a repeatable offset
// Obfuscating true position for privacy and security reasons.
function obfuscate(lat, lng, blurRes, userId, day = 0) {
  const [cLat, cLng] = cellToLatLng(latLngToCell(lat, lng, blurRes));
  const [u1, u2] = blurUnits(userId, day);
  const edge = getHexagonEdgeLengthAvg(blurRes, 'm');
  const ang = u1 * 2 * Math.PI;
  const r = Math.sqrt(u2) * edge * 0.5; // sqrt -> uniform spread over the disc
  return offsetPoint(cLat, cLng, Math.cos(ang) * r, Math.sin(ang) * r);
}

const distM = (a, b) => greatCircleDistance([a.lat, a.lng], [b.lat, b.lng], 'm');

// Dummy users set ups
function randomItems(count) {
  const s = new Set();
  while (s.size < count) s.add(rand(N_ITEMS));
  return s;
}

const users = Array.from({ length: N_USERS }, (_, id) => {
  const p = offsetPoint(
    CENTER.lat,
    CENTER.lng,
    (Math.random() * 2 - 1) * SPREAD_M,
    (Math.random() * 2 - 1) * SPREAD_M,
  );
  const blurRes = BLUR_RES_CHOICES[rand(BLUR_RES_CHOICES.length)];
  const shown = obfuscate(p.lat, p.lng, blurRes, id); // all that gets stored
  return {
    id,
    blurRes,
    ...shown,
    wishlist: randomItems(WISHLIST),
    collection: randomItems(COLLECTION),
  };
});

// Index: one cell -> users map per resolution
const cellIndex = {}; // res -> Map(cell -> user[])
for (const res of new Set(Object.values(TIERS))) {
  const m = new Map();
  for (const u of users) {
    const c = latLngToCell(u.lat, u.lng, res);
    if (!m.has(c)) m.set(c, []);
    m.get(c).push(u);
  }
  cellIndex[res] = m;
}

// Matching feature when user pressed it
function match(me, radiusM) {
  const res = TIERS[radiusM];
  const edge = getHexagonEdgeLengthAvg(res, 'm');
  const k = Math.ceil(radiusM / edge);
  const cells = gridDisk(latLngToCell(me.lat, me.lng, res), k);

  const pins = [];
  for (const cell of cells) {
    for (const other of cellIndex[res].get(cell) ?? []) {
      if (other.id === me.id) continue;
      const d = distM(me, other); // exact check on blurred positions
      if (d > radiusM) continue;
      const hits = [...me.wishlist].filter((i) => other.collection.has(i));
      if (hits.length) pins.push({ userId: other.id, count: hits.length, items: hits, _d: d });
    }
  }
  return { pins, cellsScanned: cells.length };
}

// ---------- Rate limit + result cap (what the API endpoint would do) ----------
const pressLog = new Map(); // userId -> timestamps of recent presses
function allowPress(userId, now = Date.now()) {
  const recent = (pressLog.get(userId) ?? []).filter((t) => now - t < RATE.windowMs);
  const ok = recent.length < RATE.max;
  if (ok) recent.push(now);
  pressLog.set(userId, recent);
  return ok;
}

const tierList = Object.keys(TIERS).map(Number);
const bucket = (d) => tierList.find((t) => d <= t); // smallest tier covering the distance

function search(me, radiusM, now = Date.now()) {
  if (!allowPress(me.id, now)) return { error: 'rate_limited' };
  const { pins, cellsScanned } = match(me, radiusM);
  pins.sort((a, b) => b.count - a.count || a._d - b._d); // best matches first
  const top = pins
    .slice(0, MAX_PINS)
    .map(({ _d, ...p }) => ({ ...p, approx: `within ${bucket(_d)} m` }));
  return { pins: top, total: pins.length, truncated: pins.length > MAX_PINS, cellsScanned };
}

// Naive matching by scanning everyone
function matchNaive(me, radiusM) {
  const out = [];
  for (const o of users) {
    if (o.id === me.id || distM(me, o) > radiusM) continue;
    const hits = [...me.wishlist].filter((i) => o.collection.has(i));
    if (hits.length) out.push(o.id);
  }
  return out;
}

// Demo
const me = users[0];
for (const radius of tierList) {
  const r = search({ ...me, id: `demo-${radius}` }, radius);
  console.log(
    `\nRadius ${radius} m: scanned ${r.cellsScanned} cells, ${r.total} matches, showing ${r.pins.length}${r.truncated ? ' (capped)' : ''}`,
  );
  for (const p of r.pins.slice(0, 2))
    console.log(`  user ${p.userId}: ${p.count} item(s), ${p.approx}`);
}

const results = Array.from({ length: 7 }, () => search(users[1], 500).error ?? 'ok');
console.log('\nRate limit (7 presses):', results.join(', '));

let mismatches = 0;
for (let i = 0; i < 100; i++) {
  const u = users[rand(N_USERS)];
  const r = tierList[rand(tierList.length)];
  const a = match(u, r)
    .pins.map((p) => p.userId)
    .sort()
    .join();
  const b = matchNaive(u, r).sort().join();
  if (a !== b) mismatches++;
}
console.log(`\nMismatches vs naive (100 samples): ${mismatches}`);

function time(label, fn, runs, radius) {
  const t = performance.now();
  for (let i = 0; i < runs; i++) fn(users[rand(N_USERS)], radius);
  console.log(
    `${label} (${radius} m): ${((performance.now() - t) / runs).toFixed(3)} ms per press`,
  );
}
for (const r of [500, 5000, 25000]) {
  time('indexed', match, 200, r);
  time('naive  ', matchNaive, 10, r);
}

const a = obfuscate(CENTER.lat, CENTER.lng, 8, 'u1');
const b = obfuscate(CENTER.lat, CENTER.lng, 8, 'u1');
console.log('\nSeeded blur stable:', a.lat === b.lat && a.lng === b.lng);
