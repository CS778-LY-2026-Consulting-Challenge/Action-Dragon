import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { CreateTradeRequestDto } from './dto/create-trade-request.dto';
import { ListTradeRequestsDto } from './dto/list-trade-requests.dto';
import { TradesService } from './trades.service';

@Auth()
@Controller('trades/requests')
export class TradesController {
  constructor(private readonly trades: TradesService) {}

  @Get()
  list(@CurrentUser('userId') userId: string, @Query() query: ListTradeRequestsDto) {
    return this.trades.list(userId, query);
  }

  @Post()
  create(@CurrentUser('userId') userId: string, @Body() dto: CreateTradeRequestDto) {
    return this.trades.create(userId, dto.itemId);
  }
}
