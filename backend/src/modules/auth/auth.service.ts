import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { isUUID } from 'class-validator';
import { PrismaService } from '@/prisma/prisma.service';
import { getJwtSecret } from './auth.config';
import type { SignupCompleteDto } from './dto/auth.dto';
import { isGmail, normaliseEmail } from './emails';
import { GoogleVerifier } from './google-verifier';
import { MailService } from './mail.service';
import { hashPassword, verifyPassword } from './passwords';

/** What the frontend gets for the signed-in user (GET /auth/me and every sign-in). */
export type SessionUser = {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
};

export const CODE_MINUTES = 10;
export const RESEND_SECONDS = 60;
export const MAX_CODE_ATTEMPTS = 5;
const MAX_CODES_PER_HOUR = 5;
const MAX_LOGIN_FAILURES = 10;
const LOGIN_WINDOW_MS = 15 * 60_000;

const sessionSelect = { id: true, email: true, displayName: true, avatarUrl: true } as const;

const tooMany = (message: string) => new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);
const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

@Injectable()
export class AuthService {
  private readonly codeSecret: string;
  /** Failed password sign-ins per email, kept in memory (one API process for the MVP). */
  private readonly loginFailures = new Map<string, { count: number; since: number }>();

  constructor(
    private readonly db: PrismaService,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
    private readonly google: GoogleVerifier,
    config: ConfigService,
  ) {
    this.codeSecret = getJwtSecret(config);
  }

  // ---- Email sign-up (non-Gmail addresses) -------------------------------

  /**
   * Step 1: email a 6-digit code. The reply is the same whether or not the
   * address already has an account, so the endpoint cannot be used to find
   * out who is registered; an existing account gets a "sign in instead" email.
   */
  async startSignup(rawEmail: string) {
    const email = normaliseEmail(rawEmail);
    if (isGmail(email)) {
      throw new BadRequestException('Gmail addresses sign in with Google');
    }

    const now = Date.now();
    const recent = await this.db.emailVerification.findMany({
      where: { email, createdAt: { gt: new Date(now - 60 * 60_000) } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (recent[0] && now - recent[0].createdAt.getTime() < RESEND_SECONDS * 1000) {
      throw tooMany(`Wait ${RESEND_SECONDS} seconds before asking for another code`);
    }
    if (recent.length >= MAX_CODES_PER_HOUR) {
      throw tooMany('Too many codes for this address. Try again in an hour.');
    }

    const existing = await this.db.user.findUnique({ where: { email }, select: { id: true } });
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.db.$transaction([
      // Only the newest code works.
      this.db.emailVerification.updateMany({
        where: { email, consumedAt: null },
        data: { consumedAt: new Date(now) },
      }),
      this.db.emailVerification.create({
        data: {
          email,
          codeHash: this.hashCode(email, code),
          expiresAt: new Date(now + CODE_MINUTES * 60_000),
          // A row is still written for existing accounts so the resend limits apply,
          // but it is already used up and can never complete a sign-up.
          consumedAt: existing ? new Date(now) : null,
        },
      }),
    ]);

    if (existing) await this.mail.sendAlreadyRegistered(email);
    else await this.mail.sendSignupCode(email, code, CODE_MINUTES);

    return {
      message: 'If this address can be used, we have sent a 6-digit code to it.',
      expiresInSeconds: CODE_MINUTES * 60,
      resendAfterSeconds: RESEND_SECONDS,
    };
  }

  /** Step 2: check the code, then create the account with a display name and password. */
  async completeSignup(dto: SignupCompleteDto) {
    const email = normaliseEmail(dto.email);
    if (isGmail(email)) {
      throw new BadRequestException('Gmail addresses sign in with Google');
    }

    const pending = await this.db.emailVerification.findFirst({
      where: { email, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!pending) {
      throw new BadRequestException('This code has expired or was replaced. Ask for a new one.');
    }
    if (!this.codeMatches(email, dto.code, pending.codeHash)) {
      const attempts = pending.attempts + 1;
      await this.db.emailVerification.update({
        where: { id: pending.id },
        data: { attempts, consumedAt: attempts >= MAX_CODE_ATTEMPTS ? new Date() : null },
      });
      const left = MAX_CODE_ATTEMPTS - attempts;
      throw new BadRequestException(
        left > 0
          ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`
          : 'Too many wrong codes. Ask for a new one.',
      );
    }

    const passwordHash = await hashPassword(dto.password);
    try {
      const user = await this.db.$transaction(async (tx) => {
        // Marking the code used inside the same transaction stops it being used twice.
        const used = await tx.emailVerification.updateMany({
          where: { id: pending.id, consumedAt: null },
          data: { consumedAt: new Date() },
        });
        if (used.count === 0) {
          throw new BadRequestException('This code has already been used. Ask for a new one.');
        }
        return tx.user.create({
          data: { email, displayName: dto.displayName, passwordHash, emailVerifiedAt: new Date() },
          select: sessionSelect,
        });
      });
      return this.issue(user);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('An account with this email already exists. Sign in instead.');
      }
      throw error;
    }
  }

  // ---- Email and password ------------------------------------------------

  async login(rawEmail: string, password: string) {
    const email = normaliseEmail(rawEmail);
    const failures = this.loginFailures.get(email);
    if (failures && Date.now() - failures.since > LOGIN_WINDOW_MS) this.loginFailures.delete(email);
    if ((this.loginFailures.get(email)?.count ?? 0) >= MAX_LOGIN_FAILURES) {
      throw tooMany('Too many failed sign-ins. Try again in 15 minutes.');
    }

    const user = await this.db.user.findUnique({
      where: { email },
      select: { ...sessionSelect, passwordHash: true },
    });
    // Google-only accounts have no password, so they fail here like a wrong password.
    if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
      const entry = this.loginFailures.get(email) ?? { count: 0, since: Date.now() };
      this.loginFailures.set(email, { ...entry, count: entry.count + 1 });
      throw new UnauthorizedException('Email or password is incorrect');
    }

    this.loginFailures.delete(email);
    return this.issue({
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
    });
  }

  // ---- Google ------------------------------------------------------------

  /**
   * Signs in with the Google ID token. Finds the account by Google id, then by
   * email (and links Google to it), otherwise creates a new account.
   */
  async googleLogin(credential: string): Promise<{ token: string; user: SessionUser }> {
    const profile = await this.google.verify(credential);
    const email = normaliseEmail(profile.email);

    const byGoogle = await this.db.user.findUnique({
      where: { googleSub: profile.sub },
      select: sessionSelect,
    });
    if (byGoogle) return this.issue(byGoogle);

    const byEmail = await this.db.user.findUnique({
      where: { email },
      select: { ...sessionSelect, googleSub: true, emailVerifiedAt: true },
    });
    if (byEmail) {
      if (byEmail.googleSub && byEmail.googleSub !== profile.sub) {
        throw new ConflictException('This email is linked to a different Google account');
      }
      const linked = await this.db.user.update({
        where: { id: byEmail.id },
        data: {
          googleSub: profile.sub,
          emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date(),
          avatarUrl: byEmail.avatarUrl ?? profile.picture ?? null,
        },
        select: sessionSelect,
      });
      return this.issue(linked);
    }

    try {
      const created = await this.db.user.create({
        data: {
          email,
          googleSub: profile.sub,
          displayName: (profile.name?.trim() || email.split('@')[0]).slice(0, 80),
          avatarUrl: profile.picture ?? null,
          emailVerifiedAt: new Date(),
        },
        select: sessionSelect,
      });
      return this.issue(created);
    } catch (error) {
      // Two sign-ins at the same moment: the other one created the account.
      if (isUniqueViolation(error)) return this.googleLogin(credential);
      throw error;
    }
  }

  // ---- Session -----------------------------------------------------------

  /** GET /auth/me: the signed-in user, read from the users table. */
  async findById(userId: string): Promise<SessionUser> {
    const user = isUUID(userId)
      ? await this.db.user.findUnique({ where: { id: userId }, select: sessionSelect })
      : null;
    if (!user) throw new UnauthorizedException('Sign in again');
    return user;
  }

  private async issue(user: SessionUser) {
    // Expiry is configured once in AuthModule's signOptions.
    const token = await this.jwt.signAsync({ sub: user.id, email: user.email });
    return { token, user };
  }

  private hashCode(email: string, code: string) {
    return createHmac('sha256', this.codeSecret).update(`${email}:${code}`).digest('hex');
  }

  private codeMatches(email: string, code: string, stored: string) {
    const expected = Buffer.from(stored, 'hex');
    const actual = Buffer.from(this.hashCode(email, code), 'hex');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }
}
