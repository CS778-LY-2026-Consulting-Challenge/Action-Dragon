import { randomUUID } from 'node:crypto';
import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { ResponseInterceptor } from '@/common/interceptors/response.interceptor';
import { AUTH_COOKIE_NAME } from '@/modules/auth/auth.config';
import { GoogleVerifier, type GoogleProfile } from '@/modules/auth/google-verifier';
import { MailService } from '@/modules/auth/mail.service';
import { PrismaService } from '@/prisma/prisma.service';
import { localDatabaseUrl } from '../scripts/local-db.cjs';

describe('/api/auth', () => {
  const run = randomUUID().slice(0, 8);
  const email = (name: string) => `zz-auth-${run}-${name}@example.com`;
  const sent: { to: string; code?: string; registered?: boolean; noPassword?: boolean }[] = [];
  const googleProfiles = new Map<string, GoogleProfile>();
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;

  const mail = {
    sendSignupCode: async (to: string, code: string) => void sent.push({ to, code }),
    sendAlreadyRegistered: async (to: string) => void sent.push({ to, registered: true }),
    sendPasswordResetCode: async (to: string, code: string) => void sent.push({ to, code }),
    sendNoPassword: async (to: string) => void sent.push({ to, noPassword: true }),
  };
  const google = {
    verify: async (credential: string) => {
      const profile = googleProfiles.get(credential);
      if (!profile) throw new UnauthorizedException('Google sign-in failed. Try again.');
      return profile;
    },
  };

  const api = () => request(app.getHttpServer());
  const lastCode = (to: string) => [...sent].reverse().find((m) => m.to === to && m.code)?.code;
  const cookieOf = (res: request.Response) =>
    ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(AUTH_COOKIE_NAME + '='))
      ?.split(';')[0];
  const signUp = async (to: string, password = 'correct horse 9') => {
    await api().post('/api/auth/signup/start').send({ email: to }).expect(202);
    return api()
      .post('/api/auth/signup/complete')
      .send({
        email: to,
        code: lastCode(to),
        displayName: 'Test Trader',
        password,
        ageConfirmed: true,
      });
  };

  beforeAll(async () => {
    localDatabaseUrl();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue(mail)
      .overrideProvider(GoogleVerifier)
      .useValue(google)
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }),
    );
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();
    db = app.get(PrismaService);
    jwt = app.get(JwtService);
  });

  afterAll(async () => {
    const pattern = { startsWith: `zz-auth-${run}-` };
    await db.emailVerification.deleteMany({ where: { email: pattern } });
    await db.user.deleteMany({ where: { email: pattern } });
    await app.close();
  });

  it('signs up a non-Gmail address with an emailed code, then signs in with the password', async () => {
    const to = email('alice');
    await api().post('/api/auth/signup/start').send({ email: to.toUpperCase() }).expect(202);
    // The address is stored in lower case and only a hash of the code is kept.
    const code = lastCode(to);
    expect(code).toMatch(/^\d{6}$/);
    const row = await db.emailVerification.findFirst({ where: { email: to } });
    expect(row?.codeHash).not.toContain(code);

    await api().post('/api/auth/signup/start').send({ email: to }).expect(429);

    const wrong = code === '000000' ? '111111' : '000000';
    const bad = await api()
      .post('/api/auth/signup/complete')
      .send({
        email: to,
        code: wrong,
        displayName: 'Alice',
        password: 'correct horse 9',
        ageConfirmed: true,
      })
      .expect(400);
    expect(bad.body.message).toContain('4 tries left');

    const done = await api()
      .post('/api/auth/signup/complete')
      .send({
        email: to,
        code,
        displayName: ' Alice ',
        password: 'correct horse 9',
        ageConfirmed: true,
      })
      .expect(201);
    expect(done.body.data).toMatchObject({ email: to, displayName: 'Alice', avatarUrl: null });
    const user = await db.user.findUnique({ where: { email: to } });
    expect(user?.passwordHash).toMatch(/^scrypt:/);
    expect(user?.emailVerifiedAt).toBeInstanceOf(Date);
    expect(user?.ageConfirmedAt).toBeInstanceOf(Date);

    const cookie = cookieOf(done)!;
    const me = await api().get('/api/auth/me').set('Cookie', cookie).expect(200);
    expect(me.body.data.id).toBe(user?.id);
    // The session now carries a real users.id, so database-backed routes accept it.
    await api().get('/api/wishlist').set('Cookie', cookie).expect(200);

    // The same code cannot be used twice.
    await api()
      .post('/api/auth/signup/complete')
      .send({
        email: to,
        code,
        displayName: 'Alice',
        password: 'correct horse 9',
        ageConfirmed: true,
      })
      .expect(400);

    await api().post('/api/auth/login').send({ email: to, password: 'wrong password' }).expect(401);
    const login = await api()
      .post('/api/auth/login')
      .send({ email: ` ${to.toUpperCase()} `, password: 'correct horse 9' })
      .expect(200);
    expect(login.body.data.id).toBe(user?.id);
    expect(cookieOf(login)).toBeDefined();

    const out = await api().post('/api/auth/logout').expect(200);
    expect(String(out.headers['set-cookie'])).toContain(AUTH_COOKIE_NAME + '=;');
  });

  it('sends Gmail addresses to Google sign-in', async () => {
    const res = await api()
      .post('/api/auth/signup/start')
      .send({ email: `zz-auth-${run}@gmail.com` })
      .expect(400);
    expect(res.body.message).toBe('Gmail addresses sign in with Google');
  });

  it('does not reveal existing accounts, and existing accounts cannot sign up again', async () => {
    const to = email('existing');
    await signUp(to).then((res) => expect(res.status).toBe(201));
    await db.emailVerification.updateMany({
      where: { email: to },
      data: { createdAt: new Date(Date.now() - 5 * 60_000) },
    });

    const res = await api().post('/api/auth/signup/start').send({ email: to }).expect(202);
    expect(res.body.data.message).toContain('If this address can be used');
    expect(sent.at(-1)).toEqual({ to, registered: true });
    await api()
      .post('/api/auth/signup/complete')
      .send({
        email: to,
        code: '123456',
        displayName: 'Again',
        password: 'correct horse 9',
        ageConfirmed: true,
      })
      .expect(400);
  });

  it('expires codes and locks a code after 5 wrong tries', async () => {
    const late = email('late');
    await api().post('/api/auth/signup/start').send({ email: late }).expect(202);
    await db.emailVerification.updateMany({
      where: { email: late },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await api()
      .post('/api/auth/signup/complete')
      .send({
        email: late,
        code: lastCode(late),
        displayName: 'Late',
        password: 'correct horse 9',
        ageConfirmed: true,
      })
      .expect(400);

    const guess = email('guess');
    await api().post('/api/auth/signup/start').send({ email: guess }).expect(202);
    const code = lastCode(guess)!;
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      await api()
        .post('/api/auth/signup/complete')
        .send({
          email: guess,
          code: wrong,
          displayName: 'Guess',
          password: 'correct horse 9',
          ageConfirmed: true,
        })
        .expect(400);
    }
    await api()
      .post('/api/auth/signup/complete')
      .send({
        email: guess,
        code,
        displayName: 'Guess',
        password: 'correct horse 9',
        ageConfirmed: true,
      })
      .expect(400);
  });

  it('signs in with Google, creating the account once and linking an existing email', async () => {
    const newEmail = email('google-new');
    googleProfiles.set('token-new-1234567890', {
      sub: `g-${run}-1`,
      email: newEmail,
      name: 'Gina Google',
      picture: 'https://example.com/g.png',
    });
    // A new account needs the 18+ confirmation; without it nothing is created.
    for (const body of [{}, { ageConfirmed: false }]) {
      const asked = await api()
        .post('/api/auth/google')
        .send({ credential: 'token-new-1234567890', ...body })
        .expect(403);
      expect(asked.body.message).toContain('18 or older');
      expect(cookieOf(asked)).toBeUndefined();
    }
    expect(await db.user.findUnique({ where: { email: newEmail } })).toBeNull();
    const first = await api()
      .post('/api/auth/google')
      .send({ credential: 'token-new-1234567890', ageConfirmed: true })
      .expect(200);
    const created = await db.user.findUnique({ where: { email: newEmail } });
    expect(created?.ageConfirmedAt).toBeInstanceOf(Date);
    // Signing in again, or linking Google to an existing account, does not ask.
    expect(first.body.data).toMatchObject({ email: newEmail, displayName: 'Gina Google' });
    const again = await api()
      .post('/api/auth/google')
      .send({ credential: 'token-new-1234567890' })
      .expect(200);
    expect(again.body.data.id).toBe(first.body.data.id);
    // A Google-only account has no password to sign in with.
    await api()
      .post('/api/auth/login')
      .send({ email: newEmail, password: 'anything 123' })
      .expect(401);

    const linkedEmail = email('link');
    await signUp(linkedEmail).then((res) => expect(res.status).toBe(201));
    googleProfiles.set('token-link-1234567890', { sub: `g-${run}-2`, email: linkedEmail });
    const linked = await api()
      .post('/api/auth/google')
      .send({ credential: 'token-link-1234567890' })
      .expect(200);
    const user = await db.user.findUnique({ where: { email: linkedEmail } });
    expect(linked.body.data.id).toBe(user?.id);
    expect(user?.googleSub).toBe(`g-${run}-2`);

    googleProfiles.set('token-other-1234567890', { sub: `g-${run}-3`, email: linkedEmail });
    await api().post('/api/auth/google').send({ credential: 'token-other-1234567890' }).expect(409);
    await api().post('/api/auth/google').send({ credential: 'token-bad-1234567890' }).expect(401);
  });

  it('needs the 18+ confirmation to sign up, and keeps the code for another try', async () => {
    const to = email('age');
    await api().post('/api/auth/signup/start').send({ email: to }).expect(202);
    const body = {
      email: to,
      code: lastCode(to),
      displayName: 'Age',
      password: 'correct horse 9',
    };
    for (const ageConfirmed of [undefined, false, 'true', 1]) {
      const res = await api()
        .post('/api/auth/signup/complete')
        .send({ ...body, ageConfirmed })
        .expect(400);
      expect(String(res.body.message)).toContain('18 or older');
    }
    await api()
      .post('/api/auth/signup/complete')
      .send({ ...body, ageConfirmed: true })
      .expect(201);
  });

  describe('password reset', () => {
    const start = (to: string) => api().post('/api/auth/password/start').send({ email: to });
    const complete = (to: string, code: string | undefined, password = 'new password 42') =>
      api().post('/api/auth/password/complete').send({ email: to, code, password });
    const login = (to: string, password: string) =>
      api().post('/api/auth/login').send({ email: to, password });
    const otherCode = (code: string) => (code === '000000' ? '111111' : '000000');

    it('sets a new password with an emailed code and signs in', async () => {
      const to = email('reset');
      const account = await signUp(to);
      // Locked out by wrong passwords, as someone who forgot theirs may be.
      for (let i = 0; i < 10; i += 1) await login(to, 'wrong password').expect(401);
      await login(to, 'correct horse 9').expect(429);

      const asked = await start(` ${to.toUpperCase()} `).expect(202);
      expect(asked.body.data).toMatchObject({ expiresInSeconds: 600, resendAfterSeconds: 60 });
      const code = lastCode(to)!;
      await start(to).expect(429);
      const bad = await complete(to, otherCode(code)).expect(400);
      expect(bad.body.message).toContain('4 tries left');
      await complete(to, code, 'short').expect(400);

      const done = await complete(to, code).expect(200);
      expect(done.body.data).toEqual(account.body.data);
      await api().get('/api/auth/me').set('Cookie', cookieOf(done)!).expect(200);
      await login(to, 'correct horse 9').expect(401);
      await login(to, 'new password 42').expect(200);
      await complete(to, code, 'another password').expect(400);
    });

    it('gives the same reply for addresses without a password, and their code never works', async () => {
      const known = email('reset-known');
      await signUp(known);
      const googleOnly = email('reset-google');
      await db.user.create({
        data: { email: googleOnly, displayName: 'G', googleSub: `g-${run}-reset` },
      });
      const unknown = email('reset-unknown');
      const replies = [];
      for (const to of [known, googleOnly, unknown]) {
        replies.push((await start(to).expect(202)).body);
      }
      expect(replies[1]).toEqual(replies[0]);
      expect(replies[2]).toEqual(replies[0]);
      for (const to of [googleOnly, unknown]) {
        expect(sent.filter((m) => m.to === to)).toEqual([{ to, noPassword: true }]);
        await complete(to, '123456').expect(400);
        await start(to).expect(429);
      }
      expect((await db.user.findUnique({ where: { email: googleOnly } }))?.passwordHash).toBeNull();
      expect(await db.user.findUnique({ where: { email: unknown } })).toBeNull();
      await start(`zz-auth-${run}@gmail.com`).expect(400);
    });

    it('keeps sign-up codes and reset codes apart', async () => {
      const to = email('reset-apart');
      await signUp(to);
      await start(to).expect(202);
      const code = lastCode(to)!;
      // Someone else typing this address into sign-up must not cancel the reset code.
      await db.emailVerification.updateMany({
        where: { email: to, purpose: 'SIGN_UP' },
        data: { createdAt: new Date(Date.now() - 5 * 60_000) },
      });
      await api().post('/api/auth/signup/start').send({ email: to }).expect(202);
      expect(sent.at(-1)).toEqual({ to, registered: true });
      await complete(to, code).expect(200);

      const fresh = email('reset-signup-code');
      await api().post('/api/auth/signup/start').send({ email: fresh }).expect(202);
      await complete(fresh, lastCode(fresh)).expect(400);
    });

    it('allows 5 tries even when they are sent at the same time', async () => {
      const to = email('reset-guess');
      await signUp(to);
      await start(to).expect(202);
      const code = lastCode(to)!;
      const tries = await Promise.all(
        Array.from({ length: 30 }, () => complete(to, otherCode(code))),
      );
      expect(tries.every((res) => res.status === 400)).toBe(true);
      const counted = tries.map((res) => res.body.message).filter((m) => / left\.$/.test(m));
      expect(counted.sort()).toEqual([
        'That code is not right. 1 try left.',
        'That code is not right. 2 tries left.',
        'That code is not right. 3 tries left.',
        'That code is not right. 4 tries left.',
      ]);
      await complete(to, code).expect(400);
      await login(to, 'correct horse 9').expect(200);
    });

    it('expires codes after 10 minutes', async () => {
      const to = email('reset-late');
      await signUp(to);
      await start(to).expect(202);
      await db.emailVerification.updateMany({
        where: { email: to, purpose: 'PASSWORD_RESET' },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await complete(to, lastCode(to)).expect(400);
    });
  });

  describe('PATCH /api/users/me', () => {
    const path = '/api/users/me';

    it('trims the nickname and persists it in the session and dashboard for this account only', async () => {
      const a = await signUp(email('profile-a'));
      const b = await signUp(email('profile-b'));
      const cookie = cookieOf(a)!;
      const other = cookieOf(b)!;
      const original = await api()
        .get(path + '/location')
        .set('Cookie', cookie)
        .expect(200);
      const updated = await api()
        .patch(path)
        .set('Cookie', cookie)
        .send({ displayName: '  Maya Chen  ' })
        .expect(200);
      expect(updated.body.data).toEqual({ ...a.body.data, displayName: 'Maya Chen' });
      const me = await api().get('/api/auth/me').set('Cookie', cookie).expect(200);
      expect(me.body.data).toEqual(updated.body.data);
      const home = await api().get('/api/dashboard/summary').set('Cookie', cookie).expect(200);
      expect(home.body.data.user.displayName).toBe('Maya Chen');
      const location = await api()
        .get(path + '/location')
        .set('Cookie', cookie)
        .expect(200);
      expect(location.body.data).toEqual(original.body.data);
      await api()
        .patch(path + '/location')
        .set('Cookie', cookie)
        .send({ displayName: 'Ignored' })
        .expect(400);
      for (const extra of [
        { id: b.body.data.id },
        { userId: b.body.data.id },
        { email: b.body.data.email },
        { locationOptIn: true },
      ]) {
        await api()
          .patch(path)
          .set('Cookie', cookie)
          .send({ displayName: 'No', ...extra })
          .expect(400);
      }
      const untouched = await api().get('/api/auth/me').set('Cookie', other).expect(200);
      expect(untouched.body.data).toEqual(b.body.data);
      expect((await api().get('/api/auth/me').set('Cookie', cookie)).body.data).toEqual(
        updated.body.data,
      );
    });

    it('accepts 80 Unicode characters after trimming, rejects invalid values and allows safe retries', async () => {
      const cookie = cookieOf(await signUp(email('profile-limits')))!;
      const displayName = '🐉'.repeat(80);
      for (let i = 0; i < 2; i++) {
        const response = await api()
          .patch(path)
          .set('Cookie', cookie)
          .send({ displayName: ' ' + displayName + ' ' })
          .expect(200);
        expect(response.body.data.displayName).toBe(displayName);
      }
      for (const input of [
        undefined,
        null,
        '',
        '  \t\n　',
        100,
        true,
        ['a'],
        {},
        'a'.repeat(81),
        displayName + 'x',
      ]) {
        await api().patch(path).set('Cookie', cookie).send({ displayName: input }).expect(400);
      }
      const me = await api().get('/api/auth/me').set('Cookie', cookie).expect(200);
      expect(me.body.data.displayName).toBe(displayName);
    });

    it('rejects missing, stale and malformed sessions', async () => {
      await api().patch(path).send({ displayName: 'No' }).expect(401);
      for (const sub of [randomUUID(), 'not-a-user']) {
        const cookie = AUTH_COOKIE_NAME + '=' + jwt.sign({ sub, email: email('gone') });
        await api().patch(path).set('Cookie', cookie).send({ displayName: 'No' }).expect(401);
      }
    });
  });

  it('rejects sessions that are not database users', async () => {
    const demo = AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: 'user-a', email: 'a@example.com' });
    await api().get('/api/auth/me').set('Cookie', demo).expect(401);
    const gone = AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: randomUUID(), email: 'x@example.com' });
    await api().get('/api/auth/me').set('Cookie', gone).expect(401);
    await api().get('/api/auth/me').expect(401);
  });
});
