import { Controller, Get } from '@nestjs/common';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { databaseUserId } from '@/common/database-user';
import { DashboardService } from './dashboard.service';

@Auth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}
  @Get('summary')
  summary(@CurrentUser('userId') subject: string) {
    return this.dashboard.summary(databaseUserId(subject));
  }
}
