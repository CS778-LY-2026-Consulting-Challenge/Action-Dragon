import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

// Run from frontend/: node --test auth-client.test.mjs
test('auth calls hit the documented endpoints, and ?next only allows in-app paths', async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    logLevel: 'silent',
  });
  try {
    const api = await server.ssrLoadModule('/src/api/auth.ts');
    const { safeNext, authPath } = await server.ssrLoadModule('/src/auth/AuthContext.ts');
    const { ApiError } = await server.ssrLoadModule('/src/api/client.ts');

    const user = { id: 'u1', email: 'a@example.com', displayName: 'A', avatarUrl: null };
    let next = () => Response.json({ data: user, message: 'ok' });
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => next());

    assert.deepEqual(await api.getSession(), user);
    await api.signInWithPassword('a@example.com', 'secret-pass');
    await api.signInWithGoogle('google-id-token');
    await api.startSignup('a@example.com');
    await api.completeSignup({
      email: 'a@example.com',
      code: '123456',
      displayName: 'A',
      password: 'secret-pass',
      ageConfirmed: true,
    });
    await api.signOut();
    await api.signInWithGoogle('google-id-token', true);
    await api.startPasswordReset('a@example.com');
    const reset = { email: 'a@example.com', code: '123456', password: 'new-secret' };
    await api.completePasswordReset(reset);

    const calls = fetchMock.mock.calls.map((call) => call.arguments);
    assert.deepEqual(
      calls.map(([url, init]) => `${init.method ?? 'GET'} ${url}`),
      [
        'GET /api/auth/me',
        'POST /api/auth/login',
        'POST /api/auth/google',
        'POST /api/auth/signup/start',
        'POST /api/auth/signup/complete',
        'POST /api/auth/logout',
        'POST /api/auth/google',
        'POST /api/auth/password/start',
        'POST /api/auth/password/complete',
      ],
    );
    assert.ok(calls.every(([, init]) => init.credentials === 'include'));
    assert.deepEqual(JSON.parse(calls[1][1].body), {
      email: 'a@example.com',
      password: 'secret-pass',
    });
    assert.deepEqual(JSON.parse(calls[2][1].body), { credential: 'google-id-token' });
    assert.equal(calls[5][1].body, undefined);
    assert.deepEqual(JSON.parse(calls[6][1].body), {
      credential: 'google-id-token',
      ageConfirmed: true,
    });
    assert.deepEqual(JSON.parse(calls[7][1].body), { email: 'a@example.com' });
    assert.deepEqual(JSON.parse(calls[8][1].body), reset);

    next = () => Response.json({ message: 'Email or password is incorrect' }, { status: 401 });
    await assert.rejects(
      api.signInWithPassword('a@example.com', 'wrong'),
      (e) =>
        e instanceof ApiError && e.status === 401 && e.message === 'Email or password is incorrect',
    );

    assert.equal(api.isGmail('Someone@GMAIL.com '), true);
    assert.equal(api.isGmail('a@googlemail.com'), true);
    assert.equal(api.isGmail('sni034@aucklanduni.ac.nz'), false);

    assert.equal(safeNext('/collection?tab=spares#top'), '/collection?tab=spares#top');
    for (const unsafe of [
      null,
      '',
      'https://evil.example',
      '//evil.example',
      '/\\evil',
      '/login',
      '/signup?next=/x',
      '/forgot-password',
    ]) {
      assert.equal(safeNext(unsafe), null, String(unsafe));
    }
    assert.equal(
      authPath('/login', '/cards/abc?printing=1'),
      '/login?next=%2Fcards%2Fabc%3Fprinting%3D1',
    );
    assert.equal(authPath('/signup', '/'), '/signup');
    assert.equal(authPath('/login', '//evil.example'), '/login');
  } finally {
    await server.close();
  }
});
