import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { CreateTradeRequestDto } from './dto/create-trade-request.dto';
import { ListTradeRequestsDto } from './dto/list-trade-requests.dto';
import { UpdateTradeRequestDto } from './dto/update-trade-request.dto';
import { TradesService } from './trades.service';

@Auth()
@Controller('trades/requests')
export class TradesController {
  constructor(private readonly trades: TradesService) {}

  @Get()
  list(@CurrentUser('userId') userId: string, @Query() query: ListTradeRequestsDto) {
    return this.trades.list(userId, query);
  }

  @Get(':id')
  detail(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.trades.detail(userId, id);
  }

  @Patch(':id')
  update(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTradeRequestDto,
  ) {
    return this.trades.update(userId, id, dto.status);
  }

  @Post()
  create(@CurrentUser('userId') userId: string, @Body() dto: CreateTradeRequestDto) {
    return this.trades.create(userId, dto.itemId);
  }
}
