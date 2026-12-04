import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';

export interface GoogleProfile {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

/**
 * Checks the ID token (credential) that the Sign in with Google button gives
 * the frontend: Google's signature, expiry, and that it was issued for our
 * GOOGLE_CLIENT_ID. Tests replace this class with a fake.
 */
@Injectable()
export class GoogleVerifier {
  private readonly clientId: string | undefined;
  private readonly client = new OAuth2Client();

  constructor(config: ConfigService) {
    this.clientId = config.get<string>('GOOGLE_CLIENT_ID') || undefined;
  }

  async verify(credential: string): Promise<GoogleProfile> {
    if (!this.clientId) {
      throw new ServiceUnavailableException('Google sign-in is not set up on this server');
    }
    let payload;
    try {
      const ticket = await this.client.verifyIdToken({
        idToken: credential,
        audience: this.clientId,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Google sign-in failed. Try again.');
    }
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      throw new UnauthorizedException('Google could not confirm this email address');
    }
    return { sub: payload.sub, email: payload.email, name: payload.name, picture: payload.picture };
  }
}
