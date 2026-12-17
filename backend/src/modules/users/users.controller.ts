import { Body, Controller, Get, Patch } from '@nestjs/common';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { UpdateDisplayNameDto, UpdateLocationDto } from './users.dto';
import { UsersService } from './users.service';

@Auth()
@Controller('users/me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('trade-stats')
  tradeStats(@CurrentUser('userId') userId: string) {
    return this.users.tradeStats(userId);
  }

  @Patch()
  updateName(@CurrentUser('userId') userId: string, @Body() body: UpdateDisplayNameDto) {
    return this.users.updateDisplayName(userId, body.displayName);
  }

  // GET /api/users/me/location -> { areaId, locationOptIn }
  @Get('location')
  get(@CurrentUser('userId') userId: string) {
    return this.users.getLocation(userId);
  }

  // PATCH /api/users/me/location  { areaId?, locationOptIn? }
  @Patch('location')
  update(@CurrentUser('userId') userId: string, @Body() body: UpdateLocationDto) {
    return this.users.updateLocation(userId, body);
  }
}
