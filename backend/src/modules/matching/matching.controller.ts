import { Controller, Get, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { MatchingService } from './matching.service';

export class MatchCountQuery {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  radiusKm = 25;
}

export class MatchQuery extends MatchCountQuery {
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

  /** Match counts per wishlist item, for the badges on the Wishlist page. */
  @Get('counts')
  counts(@CurrentUser('userId') userId: string, @Query() query: MatchCountQuery) {
    return this.matches.counts(userId, query);
  }
}
