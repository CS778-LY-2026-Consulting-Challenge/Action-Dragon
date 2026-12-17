import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { EmailCodePurpose, Prisma } from '@prisma/client';
import { isUUID } from 'class-validator';
import { PrismaService } from '@/prisma/prisma.service';
import { getJwtSecret } from './auth.config';
import type { PasswordCompleteDto, SignupCompleteDto } from './dto/auth.dto';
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
    const email = this.codeEmail(rawEmail);
    const existing = await this.db.user.findUnique({ where: { email }, select: { id: true } });
    const code = await this.createCode(email, EmailCodePurpose.SIGN_UP, !existing);

    if (existing) await this.mail.sendAlreadyRegistered(email);
    else await this.mail.sendSignupCode(email, code, CODE_MINUTES);

    return this.codeSent('If this address can be used, we have sent a 6-digit code to it.');
  }

  /** Step 2: check the code, then create the account with a display name and password. */
  async completeSignup(dto: SignupCompleteDto) {
    const email = this.codeEmail(dto.email);
    const codeId = await this.checkCode(email, EmailCodePurpose.SIGN_UP, dto.code);
    const passwordHash = await hashPassword(dto.password);
    try {
      const user = await this.db.$transaction(async (tx) => {
        await this.useCode(tx, codeId);
        const now = new Date();
        return tx.user.create({
          data: {
            email,
            displayName: dto.displayName,
            passwordHash,
            emailVerifiedAt: now,
            ageConfirmedAt: now,
          },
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

  // ---- Password reset ----------------------------------------------------

  /**
   * Step 1: email a 6-digit code. Like sign-up, the reply never says whether the
   * address has an account. An address without a password still gets an email, so
   * the reply takes as long in every case and its owner learns what to do instead.
   */
  async startPasswordReset(rawEmail: string) {
    const email = this.codeEmail(rawEmail);
    const user = await this.db.user.findUnique({
      where: { email },
      select: { passwordHash: true },
    });
    const hasPassword = Boolean(user?.passwordHash);
    const code = await this.createCode(email, EmailCodePurpose.PASSWORD_RESET, hasPassword);

    if (hasPassword) await this.mail.sendPasswordResetCode(email, code, CODE_MINUTES);
    else await this.mail.sendNoPassword(email);

    return this.codeSent('If this address has a password, we have sent a 6-digit code to it.');
  }

  /** Step 2: check the code, save the new password and sign in. */
  async completePasswordReset(dto: PasswordCompleteDto) {
    const email = this.codeEmail(dto.email);
    const codeId = await this.checkCode(email, EmailCodePurpose.PASSWORD_RESET, dto.code);
    const passwordHash = await hashPassword(dto.password);
    const user = await this.db.$transaction(async (tx) => {
      await this.useCode(tx, codeId);
      return tx.user.update({ where: { email }, data: { passwordHash }, select: sessionSelect });
    });
    // The owner is back in, so earlier wrong passwords no longer block sign-in.
    this.loginFailures.delete(email);
    return this.issue(user);
  }

  // ---- Emailed codes (sign-up and password reset) ------------------------

  private codeEmail(rawEmail: string) {
    const email = normaliseEmail(rawEmail);
    if (isGmail(email)) throw new BadRequestException('Gmail addresses sign in with Google');
    return email;
  }

  /**
   * Applies the resend limits and stores a new code for this purpose. With
   * usable false the row only counts towards the limits: it is already used up,
   * so it can never complete anything.
   */
  private async createCode(email: string, purpose: EmailCodePurpose, usable: boolean) {
    const now = Date.now();
    const recent = await this.db.emailVerification.findMany({
      where: { email, purpose, createdAt: { gt: new Date(now - 60 * 60_000) } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (recent[0] && now - recent[0].createdAt.getTime() < RESEND_SECONDS * 1000) {
      throw tooMany(`Wait ${RESEND_SECONDS} seconds before asking for another code`);
    }
    if (recent.length >= MAX_CODES_PER_HOUR) {
      throw tooMany('Too many codes for this address. Try again in an hour.');
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.db.$transaction([
      // Only the newest code works.
      this.db.emailVerification.updateMany({
        where: { email, purpose, consumedAt: null },
        data: { consumedAt: new Date(now) },
      }),
      this.db.emailVerification.create({
        data: {
          email,
          purpose,
          codeHash: this.hashCode(email, code),
          expiresAt: new Date(now + CODE_MINUTES * 60_000),
          consumedAt: usable ? null : new Date(now),
        },
      }),
    ]);
    return code;
  }

  private codeSent(message: string) {
    return {
      message,
      expiresInSeconds: CODE_MINUTES * 60,
      resendAfterSeconds: RESEND_SECONDS,
    };
  }

  /** Returns the id of the matching code, or throws 400 and counts the wrong try. */
  private async checkCode(email: string, purpose: EmailCodePurpose, code: string) {
    const pending = await this.db.emailVerification.findFirst({
      where: { email, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, codeHash: true },
    });
    if (!pending) {
      throw new BadRequestException('This code has expired or was replaced. Ask for a new one.');
    }
    // Count the try before comparing, in one statement. Reading the count first
    // would let many requests sent at once all guess on the same try.
    const [counted] = await this.db.emailVerification.updateManyAndReturn({
      where: { id: pending.id, consumedAt: null, attempts: { lt: MAX_CODE_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
    if (counted && this.codeMatches(email, code, pending.codeHash)) return pending.id;

    const left = counted ? MAX_CODE_ATTEMPTS - counted.attempts : 0;
    throw new BadRequestException(
      left > 0
        ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`
        : 'Too many wrong codes. Ask for a new one.',
    );
  }

  /** Marks the code used. Inside the caller's transaction, so it cannot be used twice. */
  private async useCode(tx: Prisma.TransactionClient, id: string) {
    const used = await tx.emailVerification.updateMany({
      where: { id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (used.count === 0) {
      throw new BadRequestException('This code has already been used. Ask for a new one.');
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
   * email (and links Google to it), otherwise creates a new account. Only a new
   * account needs ageConfirmed; without it the reply is 403 and nothing is saved.
   */
  async googleLogin(
    credential: string,
    ageConfirmed = false,
  ): Promise<{ token: string; user: SessionUser }> {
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

    if (!ageConfirmed) {
      throw new ForbiddenException('Confirm that you are 18 or older to create an account');
    }
    const now = new Date();
    try {
      const created = await this.db.user.create({
        data: {
          email,
          googleSub: profile.sub,
          displayName: (profile.name?.trim() || email.split('@')[0]).slice(0, 80),
          avatarUrl: profile.picture ?? null,
          emailVerifiedAt: now,
          ageConfirmedAt: now,
        },
        select: sessionSelect,
      });
      return this.issue(created);
    } catch (error) {
      // Two sign-ins at the same moment: the other one created the account.
      if (isUniqueViolation(error)) return this.googleLogin(credential, ageConfirmed);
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
