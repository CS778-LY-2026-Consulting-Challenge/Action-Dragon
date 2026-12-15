import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

test('Profile, location and areas use authenticated routes and preserve the DTO shape', async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    logLevel: 'silent',
  });
  try {
    const api = await server.ssrLoadModule('/src/api/profile.ts');
    const { ApiError } = await server.ssrLoadModule('/src/api/client.ts');
    const area = { id: 'a', name: 'West', city: 'North Shore', latitude: 1, longitude: 2 };
    const current = { areaId: area.id, locationOptIn: false };
    let result = current;
    const calls = t.mock.method(globalThis, 'fetch', async () =>
      Response.json({ data: result, message: 'ok' }),
    );
    const signal = new AbortController().signal;
    assert.deepEqual(await api.getLocation(signal), current);
    result = { ...current, locationOptIn: true };
    assert.deepEqual(await api.updateLocation({ locationOptIn: true }, signal), result);
    result = [area];
    assert.deepEqual(await api.getAreas({ q: ' North Shore ', limit: 10 }, signal), [area]);
    result = area;
    assert.deepEqual(await api.getArea('a', signal), area);
    result = { id: 'u1', displayName: 'Maya Chen', email: 'maya@example.test', avatarUrl: null };
    assert.deepEqual(await api.updateDisplayName('  Maya Chen  ', signal), result);
    const requests = calls.mock.calls.map((entry) => entry.arguments);
    assert.deepEqual(
      requests.map(([url, init]) => [init.method ?? 'GET', url]),
      [
        ['GET', '/api/users/me/location'],
        ['PATCH', '/api/users/me/location'],
        ['GET', '/api/areas?q=North+Shore&limit=10'],
        ['GET', '/api/areas/a'],
        ['PATCH', '/api/users/me'],
      ],
    );
    assert.ok(
      requests.every(([, init]) => init.credentials === 'include' && init.signal === signal),
    );
    assert.deepEqual(JSON.parse(requests[1][1].body), { locationOptIn: true });
    assert.equal(requests[1][1].headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(requests[4][1].body), { displayName: 'Maya Chen' });
    assert.equal(requests[4][1].headers['Content-Type'], 'application/json');
    for (const status of [400, 401, 404, 500]) {
      calls.mock.mockImplementation(async () =>
        Response.json({ message: 'Request failed' }, { status }),
      );
      await assert.rejects(
        api.updateDisplayName('New'),
        (err) => err instanceof ApiError && err.status === status,
      );
      await assert.rejects(
        api.updateLocation({ locationOptIn: true }),
        (err) => err instanceof ApiError && err.status === status,
      );
    }
  } finally {
    await server.close();
  }
});
