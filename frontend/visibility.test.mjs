import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readyIds, visiblePoint } from './src/activity/visibility.ts';

const rect = (top, bottom, left = 0, right = 120) => ({ left, right, top, bottom });
test('intersect transcript and viewport before counting 50% visibility', () => {
  assert.equal(visiblePoint(rect(71, 131), rect(10, 140), 120, 100), null);
  assert.equal(visiblePoint(rect(99, 159), rect(99, 300), 120, 100), null);
  assert.deepEqual(visiblePoint(rect(70, 130), rect(10, 140), 120, 100), { x: 60, y: 85 });
  assert.equal(visiblePoint(rect(0, 30), rect(16, 100), 120, 100), null);
  assert.equal(visiblePoint(rect(0, 30, 130, 160), rect(0, 100), 120, 100), null);
});

test('long messages fit the denominator, zero size never counts', () => {
  assert.ok(visiblePoint(rect(-500, 1500), rect(20, 180), 120, 300));
  assert.equal(visiblePoint(rect(5, 5), rect(0, 100), 120, 100), null);
});

test('brief exposure and interruptions do not accumulate', () => {
  const since = new Map();
  const scan = (ids, t) => readyIds(since, new Set(ids), t);
  assert.deepEqual(scan(['a'], 0), []);
  assert.deepEqual(scan(['a', 'b'], 499), []);
  assert.deepEqual(scan(['b'], 500), []);
  assert.deepEqual(scan(['a', 'b'], 999), ['b']);
  assert.deepEqual(scan([], 1000), []);
  assert.deepEqual(scan(['b'], 1500), []);
  assert.deepEqual(scan(['b'], 2000), ['b']);
});

test('each write has at most 100 distinct visible messages', () => {
  const since = new Map();
  const ids = new Set(Array.from({ length: 123 }, (_, i) => String(i)));
  readyIds(since, ids, 0);
  const first = readyIds(since, ids, 500);
  assert.equal(first.length, 100);
  first.forEach((id) => ids.delete(id));
  assert.equal(readyIds(since, ids, 501).length, 23);
});
