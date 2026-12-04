import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleVerifier } from './google-verifier';

const config = (values: Record<string, string>) =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;

describe('GoogleVerifier', () => {
  it('reports that Google sign-in is not set up when GOOGLE_CLIENT_ID is missing', async () => {
    await expect(new GoogleVerifier(config({})).verify('x'.repeat(30))).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('rejects a credential Google did not sign', async () => {
    const verifier = new GoogleVerifier(
      config({ GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com' }),
    );
    await expect(verifier.verify('not-a-real-google-token')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
