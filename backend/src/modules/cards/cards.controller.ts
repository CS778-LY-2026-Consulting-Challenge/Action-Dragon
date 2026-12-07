import { Controller, Get, Query } from '@nestjs/common';

import { Public } from '@/common/decorators/public.decorator';
import { CardsService } from './cards.service';
import { SearchCardsDto } from './dto/search-cards.dto';

@Controller('cards')
export class CardsController {
  constructor(private readonly cards: CardsService) {}

  /**
   * GET /api/cards/search?q=lightning&setCode=2x2&limit=20&cursor=...
   *
   * Public: the card catalogue holds no user data.
   */
  @Public()
  @Get('search')
  search(@Query() query: SearchCardsDto) {
    return this.cards.search(query);
  }
}
