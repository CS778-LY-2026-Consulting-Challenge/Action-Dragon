import { Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { AuthService, type SessionUser } from './auth.service';
import {
  GoogleLoginDto,
  PasswordCompleteDto,
  PasswordStartDto,
  SignupCompleteDto,
  SignupStartDto,
} from './dto/auth.dto';
import { LoginDto } from './dto/login.dto';
import { AUTH_COOKIE_NAME, getAuthCookieOptions } from './auth.config';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  /**
   * POST /api/auth/login
   *
   * Email and password. The token is written as an HttpOnly cookie and never
   * returned in the body, so frontend JavaScript can never read it.
   */
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    return this.signIn(res, await this.auth.login(dto.email, dto.password));
  }

  /**
   * POST /api/auth/google
   *
   * Body: the credential (ID token) from the Sign in with Google button.
   * 403 means this would create an account and needs ageConfirmed: true.
   */
  @Post('google')
  @HttpCode(200)
  async google(@Body() dto: GoogleLoginDto, @Res({ passthrough: true }) res: Response) {
    return this.signIn(res, await this.auth.googleLogin(dto.credential, dto.ageConfirmed));
  }

  /**
   * POST /api/auth/signup/start
   *
   * Emails a 6-digit code to a non-Gmail address (Gmail uses Google sign-in).
   */
  @Post('signup/start')
  @HttpCode(202)
  startSignup(@Body() dto: SignupStartDto) {
    return this.auth.startSignup(dto.email);
  }

  /**
   * POST /api/auth/signup/complete
   *
   * Checks the code, creates the account and signs it in.
   */
  @Post('signup/complete')
  @HttpCode(201)
  async completeSignup(@Body() dto: SignupCompleteDto, @Res({ passthrough: true }) res: Response) {
    return this.signIn(res, await this.auth.completeSignup(dto));
  }

  /**
   * POST /api/auth/password/start
   *
   * Emails a 6-digit code for setting a new password.
   */
  @Post('password/start')
  @HttpCode(202)
  startPasswordReset(@Body() dto: PasswordStartDto) {
    return this.auth.startPasswordReset(dto.email);
  }

  /**
   * POST /api/auth/password/complete
   *
   * Checks the code, saves the new password and signs the user in.
   */
  @Post('password/complete')
  @HttpCode(200)
  async completePasswordReset(
    @Body() dto: PasswordCompleteDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.signIn(res, await this.auth.completePasswordReset(dto));
  }

  /**
   * GET /api/auth/me
   *
   * Called once on app start to restore the session from the cookie.
   */
  @Get('me')
  @Auth()
  me(@CurrentUser('userId') userId: string) {
    return this.auth.findById(userId);
  }

  /**
   * POST /api/auth/logout
   */
  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(AUTH_COOKIE_NAME, getAuthCookieOptions(this.config));
    return { ok: true };
  }

  private signIn(res: Response, { token, user }: { token: string; user: SessionUser }) {
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions(this.config));
    return user;
  }
}
