import { hashPassword, verifyPassword } from './passwords';
import { isGmail, normaliseEmail } from './emails';

describe('passwords', () => {
  it('hashes with a random salt and verifies only the right password', async () => {
    const a = await hashPassword('correct horse 9');
    const b = await hashPassword('correct horse 9');
    expect(a).toMatch(/^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(a).not.toBe(b);
    await expect(verifyPassword('correct horse 9', a)).resolves.toBe(true);
    await expect(verifyPassword('correct horse 8', a)).resolves.toBe(false);
  });

  it('rejects hashes in an unknown format', async () => {
    await expect(verifyPassword('x', 'bcrypt:abc')).resolves.toBe(false);
    await expect(verifyPassword('x', '')).resolves.toBe(false);
  });
});

describe('emails', () => {
  it('normalises case and spaces and spots Gmail domains', () => {
    expect(normaliseEmail('  Pony@Example.COM ')).toBe('pony@example.com');
    expect(isGmail('someone@gmail.com')).toBe(true);
    expect(isGmail('Someone@GoogleMail.com')).toBe(true);
    expect(isGmail('someone@aucklanduni.ac.nz')).toBe(false);
  });
});
