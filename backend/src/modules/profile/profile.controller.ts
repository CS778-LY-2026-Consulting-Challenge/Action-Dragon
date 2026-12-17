import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { UpdateDisplayNameDto } from './profile.dto';
import { AVATAR_FILE, ProfileService } from './profile.service';

@Auth()
@Controller('users/me')
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  // PATCH /api/users/me  { displayName }
  @Patch()
  updateDisplayName(@CurrentUser('userId') userId: string, @Body() body: UpdateDisplayNameDto) {
    return this.profile.updateDisplayName(userId, body.displayName);
  }

  // POST /api/users/me/avatar  (multipart, field "file")
  @Post('avatar')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024, files: 1 } }))
  uploadAvatar(@CurrentUser('userId') userId: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Choose an image to upload.');
    return this.profile.setAvatar(userId, file.buffer);
  }

  // DELETE /api/users/me/avatar
  @Delete('avatar')
  removeAvatar(@CurrentUser('userId') userId: string) {
    return this.profile.removeAvatar(userId);
  }
}

// Public on purpose: other players' avatars must load in <img> tags without a cookie.
@Controller('users/avatars')
export class AvatarFilesController {
  constructor(private readonly profile: ProfileService) {}

  // GET /api/users/avatars/<userId>-<hash>.webp
  @Get(':file')
  serve(@Param('file') file: string, @Res() res: Response) {
    if (!AVATAR_FILE.test(file)) throw new BadRequestException('Invalid file name.');
    // The name contains a content hash, so a changed photo gets a new URL and can be cached forever.
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    // Avatars are loaded from the frontend's origin, so allow cross-origin embedding.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.sendFile(file, { root: this.profile.avatarDir }, (error) => {
      if (error && !res.headersSent) res.status(404).end();
    });
  }
}
