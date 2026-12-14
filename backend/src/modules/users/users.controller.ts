import { Body, Controller, Get, Patch } from '@nestjs/common';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { UpdateLocationDto } from './users.dto';
import { UsersService } from './users.service';

@Auth()
@Controller('users/me/location')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  // GET /api/users/me/location -> { areaId, locationOptIn }
  @Get()
  get(@CurrentUser('userId') userId: string) {
    return this.users.getLocation(userId);
  }

  // PATCH /api/users/me/location  { areaId?, locationOptIn? }
  @Patch()
  update(@CurrentUser('userId') userId: string, @Body() body: UpdateLocationDto) {
    return this.users.updateLocation(userId, body);
  }
}
