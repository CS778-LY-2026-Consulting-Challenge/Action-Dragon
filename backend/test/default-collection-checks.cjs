const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

// Run only through scale-http.cjs, which creates a fresh loopback database.
module.exports = async function checkCollections({ db, account, request, cardId }) {
  const add = (user, extra = {}) =>
    request(user, '/items', 'POST', { cardId, quantity: 1, ...extra });
  const a = await account('A'),
    b = await account('B');
  const folders = (user) => db.collection.findMany({ where: { userId: user.id } });
  assert.equal((await folders(a)).length, 0);
  const first = await add(a);
  assert.equal(first.status, 201);
  const [folder] = await folders(a);
  assert.equal(folder.name, 'My collection');
  assert.equal(first.data.collectionId, folder.id);
  const again = await add(a);
  assert.equal(again.status, 200);
  assert.deepEqual([again.data.id, again.data.quantity], [first.data.id, 2]);
  assert.equal((await folders(a)).length, 1);
  const other = await add(b);
  assert.equal(other.status, 201);
  assert.notEqual(other.data.collectionId, folder.id);
  for (const [user, expected] of [
    [a, first],
    [b, other],
  ]) {
    const list = await request(user, '/items');
    assert.deepEqual(
      list.data.items.map((i) => i.id),
      [expected.data.id],
    );
  }
  const make = (name, year, archived = false) =>
    db.collection.create({
      data: {
        userId: a.id,
        name,
        createdAt: new Date(year + '-01-01Z'),
        archivedAt: archived ? new Date() : null,
      },
    });
  const archived = await make('Archived first', 2000, true),
    oldest = await make('Oldest active', 2001);
  for (const collectionId of [archived.id, other.data.collectionId, randomUUID()]) {
    assert.equal((await add(a, { collectionId })).status, 404);
  }
  const fallback = await add(a);
  assert.equal(fallback.status, 201);
  assert.equal(fallback.data.collectionId, oldest.id);
  const explicit = await add(a, { collectionId: folder.id });
  assert.equal(explicit.status, 200);
  assert.equal(explicit.data.quantity, 3);
  const d = await account('Only archived');
  await db.collection.create({
    data: { userId: d.id, name: 'Old binder', archivedAt: new Date() },
  });
  const recovered = await add(d);
  assert.equal(recovered.status, 201);
  assert.equal(
    (await db.collection.findUnique({ where: { id: recovered.data.collectionId } })).name,
    'My collection',
  );
  const e = await account('Archived default');
  await db.collection.create({
    data: { userId: e.id, name: 'My collection', archivedAt: new Date() },
  });
  const archivedDefaultStatus = (await add(e)).status;
  const race = [];
  for (let round = 0; round < 5; round++) {
    const fresh = await account('Concurrent ' + round);
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) => add(fresh, { language: 'q' + i })),
    );
    const rows = await folders(fresh);
    const saved = await db.item.count({ where: { collection: { userId: fresh.id } } });
    race.push({ statuses: responses.map((r) => r.status), folders: rows.length, saved });
  }
  return { sequential: 'passed', archivedDefaultStatus, race };
};
