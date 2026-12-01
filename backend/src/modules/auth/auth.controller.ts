import { Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';

import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { AuthService } from './auth.service';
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
   * The token is written as an HttpOnly cookie and never returned in the
   * body, so frontend JavaScript can never read it.
   */
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const { token, user } = await this.auth.login(dto.email);

    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions(this.config));

    return user;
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
}
