import { Controller, Get, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { MatchingService } from './matching.service';

export class MatchQuery {
  @IsOptional()
  @IsUUID()
  wishlistItemId?: string;

  @IsOptional()
  @IsUUID()
  cursor?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  radiusKm = 25;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 50;
}

@Auth()
@Controller('trades/matches')
export class MatchingController {
  constructor(private readonly matches: MatchingService) {}

  @Get()
  list(@CurrentUser('userId') userId: string, @Query() query: MatchQuery) {
    return this.matches.list(userId, query);
  }
}
