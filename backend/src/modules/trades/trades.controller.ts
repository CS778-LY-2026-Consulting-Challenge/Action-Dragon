import { Body, Controller, Post } from '@nestjs/common';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { CreateTradeRequestDto } from './dto/create-trade-request.dto';
import { TradesService } from './trades.service';

@Auth()
@Controller('trades/requests')
export class TradesController {
  constructor(private readonly trades: TradesService) {}

  @Post()
  create(@CurrentUser('userId') userId: string, @Body() dto: CreateTradeRequestDto) {
    return this.trades.create(userId, dto.itemId);
  }
}
