import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

export type PublicUser = {
  id: string;
  email: string;
  displayName: string;
};

/**
 * Demo accounts, held in memory.
 *
 * TODO (database): replace both lookups below with a real query once the
 * database layer exists. Nothing else in the auth flow has to change —
 * the controller, the cookie and the guard all stay as they are.
 */
const DEMO_USERS: PublicUser[] = [
  { id: 'user-a', email: 'a@example.com', displayName: 'Player A' },
  { id: 'user-b', email: 'b@example.com', displayName: 'Player B' },
];

@Injectable()
export class AuthService {
  constructor(private readonly jwt: JwtService) {}

  /**
   * MVP login: find the account by email and issue a token.
   * No password yet — the two demo accounts are enough for the demo.
   */
  async login(email: string) {
    const user = this.findByEmail(email);

    if (!user) {
      throw new UnauthorizedException('Unknown account');
    }

    // Expiry is configured once in AuthModule's signOptions.
    const token = await this.jwt.signAsync({ sub: user.id, email: user.email });

    return { token, user };
  }

  findById(userId: string): PublicUser {
    const user = DEMO_USERS.find((u) => u.id === userId);

    if (!user) {
      throw new UnauthorizedException('Account no longer exists');
    }

    return user;
  }

  private findByEmail(email: string) {
    const normalised = email.toLowerCase().trim();
    return DEMO_USERS.find((u) => u.email === normalised);
  }
}
