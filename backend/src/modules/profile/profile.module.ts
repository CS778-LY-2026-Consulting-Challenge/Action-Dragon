import { Module } from '@nestjs/common';
import { AvatarFilesController, ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';

@Module({
  controllers: [ProfileController, AvatarFilesController],
  providers: [ProfileService],
})
export class ProfileModule {}
