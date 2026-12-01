import type { CookieOptions } from 'express';
import type { ConfigService } from '@nestjs/config';

/** Name of the cookie that carries the access token. */
export const AUTH_COOKIE_NAME = 'actiondragon.access_token';

type Config = Pick<ConfigService, 'get'>;

export function getJwtSecret(config: Config): string {
  const secret = config.get<string>('JWT_SECRET');
  const nodeEnv = config.get<string>('NODE_ENV');

  if (!secret) {
    throw new Error('JWT_SECRET is not defined');
  }

  if (nodeEnv === 'production' && secret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }

  return secret;
}

/**
 * How long an access token lasts, in seconds.
 *
 * JWT_ACCESS_EXPIRES_IN is written the human way in .env ("15m", "7d").
 * This turns it into the number of seconds that @nestjs/jwt expects.
 */
export function getAccessTokenSeconds(config: Config): number {
  const raw = config.get<string>('JWT_ACCESS_EXPIRES_IN') || '7d';
  const match = raw.trim().match(/^(\d+)([smhd])$/);

  if (!match) {
    throw new Error(`JWT_ACCESS_EXPIRES_IN must look like 30s, 15m, 2h or 7d (got "${raw}")`);
  }

  const amount = Number(match[1]);
  const perUnit = { s: 1, m: 60, h: 3600, d: 86400 }[match[2] as 's' | 'm' | 'h' | 'd'];

  return amount * perUnit;
}

/**
 * Options for the auth cookie.
 *
 * In production the frontend and the API sit behind the same domain through
 * nginx, so `sameSite: lax` is enough and no cross-site cookie is needed.
 * Keep it that way: if the API ever moves to its own domain, this has to
 * become `sameSite: none; secure`, which modern Chrome restricts.
 */
export function getAuthCookieOptions(config: Config, expiresAt?: Date): CookieOptions {
  const nodeEnv = config.get<string>('NODE_ENV');
  const secureEnv = config.get<string>('AUTH_COOKIE_SECURE');

  return {
    httpOnly: true, // never readable by frontend JavaScript
    secure: secureEnv === undefined ? nodeEnv === 'production' : secureEnv === 'true',
    sameSite: (config.get<string>('AUTH_COOKIE_SAMESITE') || 'lax') as 'lax' | 'strict' | 'none',
    path: '/',
    domain: config.get<string>('AUTH_COOKIE_DOMAIN') || undefined,
    expires: expiresAt,
  };
}
