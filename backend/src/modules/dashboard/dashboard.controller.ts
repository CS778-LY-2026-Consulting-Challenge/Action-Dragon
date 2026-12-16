import { ActivityDto, parseTrades } from './activity';
import { Controller, Get, Query } from '@nestjs/common';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { databaseUserId } from '@/common/database-user';
import { DashboardService } from './dashboard.service';

@Auth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}
  @Get('activity')
  activity(@CurrentUser('userId') subject: string, @Query() query: ActivityDto) {
    return this.dashboard.activity(databaseUserId(subject), parseTrades(query.tradeIds));
  }

  @Get('summary')
  summary(@CurrentUser('userId') subject: string) {
    return this.dashboard.summary(databaseUserId(subject));
  }
}
