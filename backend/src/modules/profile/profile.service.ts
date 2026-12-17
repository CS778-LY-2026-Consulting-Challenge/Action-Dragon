import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { PrismaService } from '@/prisma/prisma.service';
import { DISPLAY_NAME_MAX } from './profile.dto';

// PSA: make this match what GET /api/auth/me returns, I personally haven't tested it (I will come back to it later) -hardian
const SESSION_SELECT = { id: true, email: true, displayName: true, avatarUrl: true } as const;

// <userId>-<12 hex chars>.webp; lookup regex (regular expression)
export const AVATAR_FILE = /^[0-9a-f-]{36}-[0-9a-f]{12}\.webp$/;

@Injectable()
export class ProfileService {
  readonly avatarDir: string;
  private readonly publicBase: string;

  constructor(
    private readonly db: PrismaService,
    config: ConfigService,
  ) {
    this.avatarDir = config.get<string>('AVATAR_DIR') || join(process.cwd(), 'uploads', 'avatars');
    const port = config.get<number>('PORT') || 3000;
    this.publicBase =
      (config.get<string>('API_PUBLIC_URL') || `http://localhost:${port}`) + '/api/users/avatars/';
  }

  async updateDisplayName(userId: string, displayName: string) {
    if (Array.from(displayName).length > DISPLAY_NAME_MAX) {
      throw new BadRequestException(`Use no more than ${DISPLAY_NAME_MAX} characters.`);
    }
    return this.db.user.update({
      where: { id: userId },
      data: { displayName },
      select: SESSION_SELECT,
    });
  }

  async setAvatar(userId: string, upload: Buffer) {
    let image: Buffer;
    try {
      image = await sharp(upload, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize(256, 256, { fit: 'cover' })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      throw new BadRequestException('That file is not a supported image.');
    }

    const filename = `${userId}-${createHash('sha256').update(image).digest('hex').slice(0, 12)}.webp`;
    await mkdir(this.avatarDir, { recursive: true });
    await writeFile(join(this.avatarDir, filename), image);

    const previous = await this.currentAvatar(userId);
    const user = await this.db.user.update({
      where: { id: userId },
      data: { avatarUrl: this.publicBase + filename },
      select: SESSION_SELECT,
    });
    await this.deleteOurFile(previous, filename);
    return user;
  }

  async removeAvatar(userId: string) {
    const previous = await this.currentAvatar(userId);
    const user = await this.db.user.update({
      where: { id: userId },
      data: { avatarUrl: null },
      select: SESSION_SELECT,
    });
    await this.deleteOurFile(previous);
    return user;
  }

  private async currentAvatar(userId: string): Promise<string | null> {
    const row = await this.db.user.findUnique({
      where: { id: userId },
      select: { avatarUrl: true },
    });
    if (!row) throw new NotFoundException('User not found.');
    return row.avatarUrl;
  }

  private async deleteOurFile(url: string | null, keep?: string) {
    if (!url?.startsWith(this.publicBase)) return;
    const name = url.slice(this.publicBase.length);
    if (name === keep || !AVATAR_FILE.test(name)) return;
    await unlink(join(this.avatarDir, name)).catch(() => undefined);
  }
}
